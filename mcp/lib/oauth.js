import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { hashMcpToken, verifyIndividualMcpToken, verifyIndividualMcpTokenHash } from './token-store.js';

export const MCP_ORIGIN = 'https://draftlab-mcp.vercel.app';
export const MCP_RESOURCE_URL = `${MCP_ORIGIN}/api/mcp`;
const OAUTH_ISSUER = MCP_ORIGIN;
const ACCESS_TTL_SECONDS = 60 * 60;
const AUTH_CODE_TTL_SECONDS = 120;
const LOGIN_TTL_SECONDS = 10 * 60;
const usedAuthorizationCodes = new Map();
const rateBuckets = new Map();

function secretValue() {
  const secret = process.env.MCP_BEARER_TOKEN || '';
  if (!secret && process.env.NODE_ENV === 'production') throw new Error('MCP_BEARER_TOKEN is not configured.');
  return secret || 'draftlab-local-mcp-development-secret';
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ''));
  const b = Buffer.from(String(right || ''));
  return a.length === b.length && timingSafeEqual(a, b);
}

function signPayload(prefix, value, secret = secretValue()) {
  const encoded = Buffer.from(JSON.stringify(value)).toString('base64url');
  const body = `${prefix}.${encoded}`;
  const signature = createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${signature}`;
}

function readSignedPayload(token, prefix, secret = secretValue()) {
  if (typeof token !== 'string' || token.length > 12_000) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== prefix) return null;
  const body = `${parts[0]}.${parts[1]}`;
  const expected = createHmac('sha256', secret).update(body).digest('base64url');
  if (!safeEqual(parts[2], expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (!payload || typeof payload !== 'object' || !Number.isFinite(payload.exp) || payload.exp < Date.now() / 1000) return null;
    return payload;
  } catch {
    return null;
  }
}

function allowedRedirectUri(value) {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    const url = new URL(value);
    if (url.username || url.password || url.hash) return false;
    if (url.protocol === 'https:') return true;
    return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch {
    return false;
  }
}

function getRegisteredClient(clientId) {
  const client = readSignedPayload(clientId, 'dlc');
  if (!client || !Array.isArray(client.redirect_uris) || client.token_endpoint_auth_method !== 'none') return null;
  client.client_id = clientId;
  return client;
}

export function registerOAuthClient(metadata) {
  const secret = secretValue();
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) throw new Error('Invalid client metadata.');
  if (metadata.token_endpoint_auth_method && metadata.token_endpoint_auth_method !== 'none') throw new Error('Only public OAuth clients are supported.');
  if (!Array.isArray(metadata.redirect_uris) || metadata.redirect_uris.length < 1 || metadata.redirect_uris.length > 12 || !metadata.redirect_uris.every(allowedRedirectUri)) {
    throw new Error('Client must register one or more valid HTTPS or loopback redirect URIs.');
  }
  const client = {
    client_name: typeof metadata.client_name === 'string' ? metadata.client_name.slice(0, 120) : 'MCP client',
    redirect_uris: [...new Set(metadata.redirect_uris)],
    token_endpoint_auth_method: 'none',
    grant_types: ['authorization_code'],
    response_types: ['code'],
    client_id_issued_at: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 10 * 365 * 24 * 60 * 60
  };
  client.client_id = signPayload('dlc', client, secret);
  return client;
}

export async function verifyDraftLabAccessToken(token, secret = secretValue()) {
  if (process.env.MCP_BEARER_TOKEN && safeEqual(token, process.env.MCP_BEARER_TOKEN)) {
    return { token, clientId: 'draftlab-legacy-bearer', scopes: ['mcp:tools'], expiresAt: undefined, resource: new URL(MCP_RESOURCE_URL) };
  }
  const data = readSignedPayload(token, 'dla', secret);
  if (data && data.typ === 'access' && data.aud === MCP_RESOURCE_URL && typeof data.client_id === 'string') {
    if (data.key_hash && !(await verifyIndividualMcpTokenHash(data.key_hash))) return null;
    return {
      token,
      clientId: data.client_id,
      scopes: Array.isArray(data.scopes) ? data.scopes : [],
      expiresAt: data.exp,
      resource: new URL(data.aud)
    };
  }
  if (await verifyIndividualMcpToken(token)) {
    return { token, clientId: `draftlab-key-${createHash('sha256').update(token).digest('hex').slice(0, 12)}`, scopes: ['mcp:tools'], expiresAt: undefined, resource: new URL(MCP_RESOURCE_URL) };
  }
  return null;
}

function safeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

function sendHtml(res, status, html) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
  res.end(html);
}

function loginPage(requestToken, error = '') {
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Conectar ao DraftLab MCP</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#101114;color:#f4f5f7;font:16px system-ui,-apple-system,Segoe UI,sans-serif}.card{box-sizing:border-box;width:min(420px,calc(100% - 28px));padding:26px;border:1px solid #30343c;border-radius:20px;background:#191b20;box-shadow:0 18px 60px #0008}h1{margin:0 0 8px;font-size:21px}.muted{color:#aab0ba;line-height:1.5;font-size:14px}label{display:block;margin:20px 0 7px;font-size:13px;font-weight:700}input{box-sizing:border-box;width:100%;padding:12px;border:1px solid #444955;border-radius:10px;background:#101114;color:#fff;font:inherit}button{width:100%;margin-top:14px;padding:12px;border:0;border-radius:10px;background:#f0f1f3;color:#111;font:700 14px system-ui;cursor:pointer}.err{margin-top:12px;color:#ff8290;font-size:13px}</style><main class="card"><h1>Autorizar DraftLab MCP</h1><p class="muted">Informe sua chave pessoal do MCP. Ela é validada pelo servidor e não é salva neste navegador.</p><form method="post" action="/api/oauth/authorize/complete"><input type="hidden" name="request" value="${safeHtml(requestToken)}"><label for="access_code">Chave pessoal do DraftLab MCP</label><input id="access_code" name="access_code" type="password" autocomplete="off" required autofocus><button type="submit">Autorizar conexão</button>${error ? `<p class="err">${safeHtml(error)}</p>` : ''}</form><p class="muted">Gere uma chave pessoal no painel MCP do DraftLab. Também é possível usar a chave de administrador.</p></main></html>`;
}

function requestBase(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.socket?.remoteAddress || 'unknown';
}

function rateAllowed(req, key, limit, windowMs) {
  const now = Date.now();
  const bucketKey = `${key}:${requestBase(req)}`;
  let bucket = rateBuckets.get(bucketKey);
  if (!bucket || bucket.until <= now) bucket = { count: 0, until: now + windowMs };
  bucket.count++;
  rateBuckets.set(bucketKey, bucket);
  if (rateBuckets.size > 2000) {
    for (const [k, v] of rateBuckets) if (v.until <= now) rateBuckets.delete(k);
  }
  return bucket.count <= limit;
}

async function readBody(req, maxBytes = 32_768) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new Error('Request body too large.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function formBody(req, raw) {
  const type = String(req.headers['content-type'] || '').toLowerCase();
  if (type.includes('application/json')) return JSON.parse(raw || '{}');
  return Object.fromEntries(new URLSearchParams(raw));
}

function normalizeResource(value) {
  if (!value) return MCP_RESOURCE_URL;
  try {
    const url = new URL(value);
    return url.href.replace(/\/$/, '') === MCP_RESOURCE_URL.replace(/\/$/, '') ? MCP_RESOURCE_URL : null;
  } catch {
    return null;
  }
}

function metadata() {
  return {
    issuer: OAUTH_ISSUER,
    authorization_endpoint: `${OAUTH_ISSUER}/authorize`,
    token_endpoint: `${OAUTH_ISSUER}/token`,
    registration_endpoint: `${OAUTH_ISSUER}/register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code'],
    token_endpoint_auth_methods_supported: ['none'],
    code_challenge_methods_supported: ['S256'],
    scopes_supported: ['mcp:tools']
  };
}

async function handleAuthorize(req, res) {
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); sendJson(res, 405, { error: 'method_not_allowed' }); return; }
  if (!rateAllowed(req, 'authorize', 30, 15 * 60_000)) { sendJson(res, 429, { error: 'too_many_requests' }); return; }
  const query = req.query || {};
  const client = getRegisteredClient(String(query.client_id || ''));
  const redirectUri = String(query.redirect_uri || '');
  const challenge = String(query.code_challenge || '');
  const state = query.state == null ? undefined : String(query.state);
  const resource = normalizeResource(query.resource == null ? '' : String(query.resource));
  if (!client || query.response_type !== 'code' || query.code_challenge_method !== 'S256' || !/^[A-Za-z0-9_-]{43,128}$/.test(challenge) || !client.redirect_uris.includes(redirectUri) || !resource || (state && state.length > 1024)) {
    sendJson(res, 400, { error: 'invalid_request', error_description: 'OAuth request is invalid or its client is not registered.' });
    return;
  }
  let secret;
  try { secret = secretValue(); } catch { sendJson(res, 503, { error: 'server_not_configured' }); return; }
  const now = Math.floor(Date.now() / 1000);
  const transaction = signPayload('dlt', {
    typ: 'login', exp: now + LOGIN_TTL_SECONDS, client_id: client.client_id,
    redirect_uri: redirectUri, challenge, state, scope: String(query.scope || 'mcp:tools').slice(0, 512), resource
  }, secret);
  sendHtml(res, 200, loginPage(transaction));
}

async function handleAuthorizeComplete(req, res) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); sendJson(res, 405, { error: 'method_not_allowed' }); return; }
  if (!rateAllowed(req, 'login', 10, 15 * 60_000)) { sendHtml(res, 429, '<!doctype html><meta charset="utf-8"><p>Muitas tentativas. Aguarde alguns minutos e tente novamente.</p>'); return; }
  let body;
  try { body = formBody(req, await readBody(req)); } catch { sendJson(res, 400, { error: 'invalid_request' }); return; }
  let secret;
  try { secret = secretValue(); } catch { sendJson(res, 503, { error: 'server_not_configured' }); return; }
  const transaction = readSignedPayload(String(body.request || ''), 'dlt', secret);
  const client = transaction && getRegisteredClient(transaction.client_id);
  if (!transaction || transaction.typ !== 'login' || !client || !client.redirect_uris.includes(transaction.redirect_uri)) {
    sendJson(res, 400, { error: 'invalid_request' });
    return;
  }
  const accessCode = String(body.access_code || '');
  const hasAdminKey = safeEqual(accessCode, secret);
  let hasPersonalKey = false;
  if (!hasAdminKey) {
    try {
      hasPersonalKey = await verifyIndividualMcpToken(accessCode);
    } catch (error) {
      const status = Number.isInteger(error?.status) && error.status >= 400 && error.status < 600 ? error.status : 503;
      const message = status === 429
        ? 'Muitas tentativas de validação. Aguarde alguns minutos e tente novamente.'
        : 'Não foi possível validar a chave agora. Verifique sua conexão e tente novamente.';
      sendHtml(res, status, loginPage(String(body.request || ''), message));
      return;
    }
  }
  if (!hasAdminKey && !hasPersonalKey) {
    sendHtml(res, 401, loginPage(String(body.request || ''), 'Chave inválida ou revogada. Gere ou confira sua chave pessoal no painel MCP do DraftLab.'));
    return;
  }
  const now = Math.floor(Date.now() / 1000);
  const code = signPayload('dlcode', {
    typ: 'authorization_code', exp: now + AUTH_CODE_TTL_SECONDS, jti: randomUUID(),
    client_id: client.client_id, redirect_uri: transaction.redirect_uri,
    challenge: transaction.challenge, scope: transaction.scope, resource: transaction.resource,
    key_hash: hasPersonalKey ? hashMcpToken(accessCode) : undefined
  }, secret);
  const callback = new URL(transaction.redirect_uri);
  callback.searchParams.set('code', code);
  if (transaction.state !== undefined) callback.searchParams.set('state', transaction.state);
  res.statusCode = 303;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Location', callback.toString());
  res.end();
}

async function handleRegister(req, res) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); sendJson(res, 405, { error: 'method_not_allowed' }); return; }
  if (!rateAllowed(req, 'register', 20, 60 * 60_000)) { sendJson(res, 429, { error: 'too_many_requests' }); return; }
  let body;
  try { body = JSON.parse(await readBody(req)); } catch { sendJson(res, 400, { error: 'invalid_client_metadata' }); return; }
  try {
    const client = registerOAuthClient(body);
    sendJson(res, 201, client);
  } catch (error) {
    sendJson(res, 400, { error: 'invalid_client_metadata', error_description: error.message });
  }
}

async function handleToken(req, res) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); sendJson(res, 405, { error: 'method_not_allowed' }); return; }
  if (!rateAllowed(req, 'token', 60, 15 * 60_000)) { sendJson(res, 429, { error: 'too_many_requests' }); return; }
  let body;
  try { body = formBody(req, await readBody(req)); } catch { sendJson(res, 400, { error: 'invalid_request' }); return; }
  let secret;
  try { secret = secretValue(); } catch { sendJson(res, 503, { error: 'server_not_configured' }); return; }
  const client = getRegisteredClient(String(body.client_id || ''));
  if (!client) { sendJson(res, 401, { error: 'invalid_client' }); return; }
  if (body.grant_type !== 'authorization_code') { sendJson(res, 400, { error: 'unsupported_grant_type' }); return; }

  const grant = readSignedPayload(String(body.code || ''), 'dlcode', secret);
  if (!grant || grant.typ !== 'authorization_code' || grant.client_id !== client.client_id || grant.redirect_uri !== String(body.redirect_uri || '') || !client.redirect_uris.includes(grant.redirect_uri)) {
    sendJson(res, 400, { error: 'invalid_grant' });
    return;
  }
  if (grant.key_hash && !(await verifyIndividualMcpTokenHash(grant.key_hash))) { sendJson(res, 400, { error: 'invalid_grant' }); return; }
  const resource = normalizeResource(body.resource == null ? grant.resource : String(body.resource));
  const verifier = String(body.code_verifier || '');
  if (!resource || resource !== grant.resource || verifier.length < 43 || verifier.length > 128 || !/^[A-Za-z0-9._~-]+$/.test(verifier)) {
    sendJson(res, 400, { error: 'invalid_grant' });
    return;
  }
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  if (!safeEqual(challenge, grant.challenge)) { sendJson(res, 400, { error: 'invalid_grant' }); return; }
  const now = Math.floor(Date.now() / 1000);
  if (usedAuthorizationCodes.has(grant.jti)) { sendJson(res, 400, { error: 'invalid_grant' }); return; }
  usedAuthorizationCodes.set(grant.jti, grant.exp);
  if (usedAuthorizationCodes.size > 5000) {
    for (const [id, exp] of usedAuthorizationCodes) if (exp < now) usedAuthorizationCodes.delete(id);
  }
  const accessToken = signPayload('dla', {
    typ: 'access', aud: MCP_RESOURCE_URL, client_id: client.client_id,
    scopes: String(grant.scope || 'mcp:tools').split(/\s+/).filter(Boolean), iat: now,
    exp: now + ACCESS_TTL_SECONDS, key_hash: grant.key_hash
  }, secret);
  sendJson(res, 200, { access_token: accessToken, token_type: 'Bearer', expires_in: ACCESS_TTL_SECONDS, scope: String(grant.scope || 'mcp:tools') });
}

export async function handleOAuth(req, res) {
  const path = Array.isArray(req.query?.path) ? req.query.path.join('/') : String(req.query?.path || '');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') { res.statusCode = 204; res.end(); return; }
  try {
    if (path === 'metadata' && req.method === 'GET') { sendJson(res, 200, metadata()); return; }
    if (path === 'resource-metadata' && req.method === 'GET') {
      sendJson(res, 200, { resource: MCP_RESOURCE_URL, authorization_servers: [OAUTH_ISSUER], bearer_methods_supported: ['header'], scopes_supported: ['mcp:tools'], resource_name: 'DraftLab MCP' });
      return;
    }
    if (path === 'register') { await handleRegister(req, res); return; }
    if (path === 'authorize') { await handleAuthorize(req, res); return; }
    if (path === 'authorize/complete') { await handleAuthorizeComplete(req, res); return; }
    if (path === 'token') { await handleToken(req, res); return; }
    sendJson(res, 404, { error: 'not_found' });
  } catch (error) {
    console.error('DraftLab MCP OAuth request failed:', error);
    if (!res.headersSent) sendJson(res, 500, { error: 'server_error' });
  }
}
