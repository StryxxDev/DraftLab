import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { handleOAuth, MCP_RESOURCE_URL, verifyDraftLabAccessToken } from '../lib/oauth.js';
import { hashMcpToken } from '../lib/token-store.js';

async function withOAuthServer(run) {
  const previousToken = process.env.MCP_BEARER_TOKEN;
  const previousEnv = process.env.NODE_ENV;
  process.env.MCP_BEARER_TOKEN = 'test-bearer-secret-for-oauth-tests-32bytes';
  process.env.NODE_ENV = 'test';
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    req.query = { path: url.pathname.replace(/^\/api\/oauth\/?/, '').split('/').filter(Boolean) };
    for (const [key, value] of url.searchParams) req.query[key] = value;
    await handleOAuth(req, res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/oauth`;
  try { await run(base); }
  finally {
    await new Promise((resolve) => server.close(resolve));
    if (previousToken === undefined) delete process.env.MCP_BEARER_TOKEN; else process.env.MCP_BEARER_TOKEN = previousToken;
    if (previousEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previousEnv;
  }
}

async function postForm(url, form, options = {}) {
  return fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form), ...options });
}

test('routes the browser consent form back to the OAuth completion endpoint', () => {
  const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const completionRoute = config.rewrites.find((route) => route.source === '/authorize/complete');
  assert.deepEqual(completionRoute, { source: '/authorize/complete', destination: '/api/oauth/authorize/complete' });
});

test('publishes OAuth authorization-server and protected-resource metadata for Claude discovery', async () => {
  await withOAuthServer(async (base) => {
    const server = await fetch(`${base}/metadata`);
    assert.equal(server.status, 200);
    const metadata = await server.json();
    assert.equal(metadata.issuer, 'https://draftlab-mcp.vercel.app');
    assert.equal(metadata.authorization_endpoint, 'https://draftlab-mcp.vercel.app/authorize');
    assert.equal(metadata.registration_endpoint, 'https://draftlab-mcp.vercel.app/register');
    assert.deepEqual(metadata.code_challenge_methods_supported, ['S256']);

    const resource = await fetch(`${base}/resource-metadata`);
    assert.equal(resource.status, 200);
    const resourceMetadata = await resource.json();
    assert.equal(resourceMetadata.resource, MCP_RESOURCE_URL);
    assert.deepEqual(resourceMetadata.authorization_servers, ['https://draftlab-mcp.vercel.app']);
  });
});

test('supports OAuth client registration, access-key consent, PKCE exchange, and rejects code replay', async () => {
  await withOAuthServer(async (base) => {
    const redirectUri = 'https://claude.ai/api/mcp/callback';
    const registration = await fetch(`${base}/register`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ client_name: 'Claude', redirect_uris: [redirectUri], token_endpoint_auth_method: 'none', grant_types: ['authorization_code'], response_types: ['code'] })
    });
    assert.equal(registration.status, 201);
    const client = await registration.json();
    assert.equal(client.token_endpoint_auth_method, 'none');
    assert.ok(client.client_id);
    assert.equal(client.client_secret, undefined);

    const verifier = 'claude-test-code-verifier-abcdefghijklmnopqrstuvwxyz0123456789';
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const authorize = new URL(`${base}/authorize`);
    authorize.search = new URLSearchParams({ client_id: client.client_id, response_type: 'code', redirect_uri: redirectUri, code_challenge: challenge, code_challenge_method: 'S256', state: 'csrf-state', resource: MCP_RESOURCE_URL }).toString();
    const loginPage = await fetch(authorize, { redirect: 'manual' });
    assert.equal(loginPage.status, 200);
    const html = await loginPage.text();
    assert.match(html, /Autorizar DraftLab MCP/);
    assert.match(html, /action="\/api\/oauth\/authorize\/complete"/);
    const requestToken = /name="request" value="([^"]+)"/.exec(html)?.[1];
    assert.ok(requestToken);

    const completionUrl = `${new URL(base).origin}/api/oauth/authorize/complete`;
    const badLogin = await postForm(completionUrl, { request: requestToken, access_code: 'wrong-secret' });
    assert.equal(badLogin.status, 401);
    const deniedHtml = await badLogin.text();
    assert.match(deniedHtml, /Não autorizada/);
    assert.match(deniedHtml, /role="alert"/);
    assert.match(deniedHtml, /Chave inválida/);

    const login = await postForm(completionUrl, { request: requestToken, access_code: process.env.MCP_BEARER_TOKEN }, { redirect: 'manual' });
    assert.equal(login.status, 200);
    const successHtml = await login.text();
    assert.match(successHtml, /Conexão autorizada/);
    assert.match(successHtml, /Autorizada com segurança/);
    assert.match(successHtml, /http-equiv="refresh" content="3;url=/);
    const callbackHref = /<a class="button" href="([^"]+)"/.exec(successHtml)?.[1]?.replace(/&amp;/g, '&');
    assert.ok(callbackHref);
    const callback = new URL(callbackHref);
    assert.equal(callback.origin + callback.pathname, redirectUri);
    assert.equal(callback.searchParams.get('state'), 'csrf-state');
    const code = callback.searchParams.get('code');
    assert.ok(code);

    const exchanged = await postForm(`${base}/token`, { grant_type: 'authorization_code', client_id: client.client_id, code, code_verifier: verifier, redirect_uri: redirectUri, resource: MCP_RESOURCE_URL });
    assert.equal(exchanged.status, 200);
    const tokens = await exchanged.json();
    assert.equal(tokens.token_type, 'Bearer');
    assert.equal(tokens.expires_in, 3600);
    assert.ok(await verifyDraftLabAccessToken(tokens.access_token));

    const replay = await postForm(`${base}/token`, { grant_type: 'authorization_code', client_id: client.client_id, code, code_verifier: verifier, redirect_uri: redirectUri, resource: MCP_RESOURCE_URL });
    assert.equal(replay.status, 400);
    assert.deepEqual(await replay.json(), { error: 'invalid_grant' });
  });
});

test('OAuth access tokens tied to a personal key stop working after key rotation or revocation', async () => {
  const previousUrl = process.env.SUPABASE_URL;
  const previousKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  const previousFetch = globalThis.fetch;
  process.env.SUPABASE_URL = 'https://supabase.test';
  process.env.SUPABASE_PUBLISHABLE_KEY = 'test-publishable-key';
  const personalKey = 'dlm_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijk123456';
  const activeHashes = new Set([hashMcpToken(personalKey)]);
  globalThis.fetch = async (_url, options) => new Response(JSON.stringify(activeHashes.has(JSON.parse(options.body).p_token_hash)), { status: 200 });
  try {
    const payload = { typ: 'access', aud: MCP_RESOURCE_URL, client_id: 'test-client', exp: Math.floor(Date.now() / 1000) + 300, key_hash: hashMcpToken(personalKey) };
    const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const body = `dla.${encoded}`;
    const signature = createHmac('sha256', 'test-signing-secret').update(body).digest('base64url');
    const token = `${body}.${signature}`;
    const verified = await verifyDraftLabAccessToken(token, 'test-signing-secret');
    assert.equal(verified.keyHash, hashMcpToken(personalKey));
    activeHashes.clear();
    assert.equal(await verifyDraftLabAccessToken(token, 'test-signing-secret'), null);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.SUPABASE_PUBLISHABLE_KEY; else process.env.SUPABASE_PUBLISHABLE_KEY = previousKey;
  }
});
