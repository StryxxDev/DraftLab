import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hashMcpToken,
  isMcpTokenShape,
  registerIndividualMcpToken,
  revokeIndividualMcpToken,
  rotateIndividualMcpToken,
  verifyIndividualMcpToken
} from '../lib/token-store.js';
import keysHandler from '../pages/api/keys/[[...path]].js';

async function withMockRpc(run) {
  const saved = {
    url: process.env.SUPABASE_URL,
    key: process.env.SUPABASE_PUBLISHABLE_KEY,
    fetch: globalThis.fetch
  };
  process.env.SUPABASE_URL = 'https://supabase.test';
  process.env.SUPABASE_PUBLISHABLE_KEY = 'test-publishable-key';
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options, body: JSON.parse(options.body) });
    let result = false;
    if (String(url).endsWith('/rpc/mcp_register_access_token')) {
      result = { id: 'key-id', token: 'dlm_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijk123456', token_suffix: '3456', label: 'Test client' };
    } else if (String(url).endsWith('/rpc/mcp_rotate_access_token')) {
      result = { id: 'key-id', token: 'dlm_' + 'B'.repeat(43), token_suffix: 'BBBB' };
    } else if (String(url).endsWith('/rpc/mcp_revoke_access_token')) {
      result = true;
    } else if (String(url).endsWith('/rpc/mcp_check_access_token_hash')) {
      result = calls.at(-1).body.p_token_hash === hashMcpToken('dlm_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijk123456');
    }
    return new Response(JSON.stringify(result), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try { await run(calls); }
  finally {
    globalThis.fetch = saved.fetch;
    if (saved.url === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = saved.url;
    if (saved.key === undefined) delete process.env.SUPABASE_PUBLISHABLE_KEY; else process.env.SUPABASE_PUBLISHABLE_KEY = saved.key;
  }
}

test('creates individual MCP keys through the registry without putting them in the URL', async () => {
  await withMockRpc(async (calls) => {
    const req = { headers: { 'x-real-ip': '192.0.2.10' }, socket: {} };
    const key = await registerIndividualMcpToken(req, 'Test client');
    assert.equal(key.id, 'key-id');
    assert.ok(key.token.startsWith('dlm_'));
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /\/rpc\/mcp_register_access_token$/);
    assert.equal(calls[0].options.headers.apikey, 'test-publishable-key');
    assert.equal(calls[0].body.p_label, 'Test client');
    assert.match(calls[0].body.p_ip_hash, /^[a-f0-9]{64}$/);
  });
});

test('validates, rotates, and revokes only personal MCP keys', async () => {
  await withMockRpc(async (calls) => {
    assert.equal(await verifyIndividualMcpToken('not-a-token'), false);
    assert.equal(await verifyIndividualMcpToken('dlm_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijk123456'), true);
    const rotated = await rotateIndividualMcpToken('dlm_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijk123456');
    assert.ok(rotated.token.startsWith('dlm_'));
    assert.equal(await revokeIndividualMcpToken('dlm_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijk123456'), true);
    assert.deepEqual(calls.map(({ url }) => url.split('/').at(-1)), [
      'mcp_check_access_token_hash', 'mcp_rotate_access_token', 'mcp_revoke_access_token'
    ]);
  });
});

test('enforces token format and rejects bad credentials for rotation or revoke', async () => {
  await withMockRpc(async (calls) => {
    assert.equal(isMcpTokenShape('nope'), false);
    await assert.rejects(rotateIndividualMcpToken('nope'), { status: 401 });
    await assert.rejects(revokeIndividualMcpToken('nope'), { status: 401 });
    assert.equal(calls.length, 0);
  });
});

test('public key endpoint issues a personal key and returns no-store headers', async () => {
  await withMockRpc(async () => {
    const req = { method: 'POST', query: { path: [] }, headers: { 'x-real-ip': '192.0.2.10' }, body: { label: 'My phone' }, socket: {} };
    const res = { headers: {}, statusCode: 200, setHeader(name, value) { this.headers[name.toLowerCase()] = value; }, end(body) { this.body = body; } };
    await keysHandler(req, res);
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.ok(JSON.parse(res.body).token.startsWith('dlm_'));
  });
});

test('personal key endpoint rotates and revokes the bearer credential', async () => {
  await withMockRpc(async (calls) => {
    const original = 'dlm_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijk123456';
    const makeReq = (action) => ({ method: 'POST', query: { path: [action] }, headers: { authorization: `Bearer ${original}` }, body: {} });
    const makeRes = () => ({ headers: {}, statusCode: 200, setHeader(name, value) { this.headers[name.toLowerCase()] = value; }, end(body) { this.body = body; } });
    const rotated = makeRes();
    await keysHandler(makeReq('rotate'), rotated);
    assert.equal(rotated.statusCode, 200);
    assert.ok(JSON.parse(rotated.body).token.startsWith('dlm_'));
    const revoked = makeRes();
    await keysHandler(makeReq('revoke'), revoked);
    assert.deepEqual(JSON.parse(revoked.body), { revoked: true });
    assert.deepEqual(calls.map(({ url }) => url.split('/').at(-1)), ['mcp_rotate_access_token', 'mcp_revoke_access_token']);
  });
});
