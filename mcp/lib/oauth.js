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
    return { token, clientId: 'draftlab-legacy-bearer', scopes: ['mcp:tools'], expiresAt: undefined, resource: new URL(MCP_RESOURCE_URL), keyHash: null };
  }
  const data = readSignedPayload(token, 'dla', secret);
  if (data && data.typ === 'access' && data.aud === MCP_RESOURCE_URL && typeof data.client_id === 'string') {
    if (data.key_hash && !(await verifyIndividualMcpTokenHash(data.key_hash))) return null;
    return {
      token,
      clientId: data.client_id,
      scopes: Array.isArray(data.scopes) ? data.scopes : [],
      expiresAt: data.exp,
      resource: new URL(data.aud),
      keyHash: typeof data.key_hash === 'string' ? data.key_hash : null
    };
  }
  if (await verifyIndividualMcpToken(token)) {
    return { token, clientId: `draftlab-key-${createHash('sha256').update(token).digest('hex').slice(0, 12)}`, scopes: ['mcp:tools'], expiresAt: undefined, resource: new URL(MCP_RESOURCE_URL), keyHash: hashMcpToken(token) };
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

function loginPage(requestToken, error = '', errorTitle = 'Não autorizada') {
  const alert = error
    ? `<div class="notice" role="alert"><span class="notice-mark" aria-hidden="true">!</span><div><strong>${safeHtml(errorTitle)}</strong><p>${safeHtml(error)}</p></div></div>`
    : '';
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#101114"><title>Conectar ao DraftLab MCP</title><style>
    *{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:radial-gradient(ellipse at 50% 15%,#252932 0,#101114 58%);color:#f4f5f7;font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}.card{width:min(460px,100%);padding:clamp(24px,6vw,34px);border:1px solid #343740;border-radius:24px;background:linear-gradient(145deg,#1d2026,#17191e);box-shadow:0 24px 80px #0008}header{display:flex;align-items:center;gap:14px;margin-bottom:20px}.brand{display:grid;place-items:center;width:46px;height:46px;flex:none;border:1px solid #ff5b3d55;border-radius:15px;background:linear-gradient(145deg,#ff6748,#d92d14);box-shadow:0 8px 24px #e63b2438}h1{margin:0;font-size:clamp(21px,5vw,25px);letter-spacing:-.4px}.eyebrow{margin:0 0 3px;color:#ff9b82;font-size:11px;font-weight:800;letter-spacing:1.4px;text-transform:uppercase}.muted{color:#aab0ba;line-height:1.65;font-size:14px}label{display:block;margin:22px 0 8px;font-size:13px;font-weight:750}input{width:100%;min-height:50px;padding:13px 14px;border:1px solid #414650;border-radius:12px;background:#101216;color:#fff;font:500 15px system-ui;outline:none}input:focus{border-color:#fb6d52;box-shadow:0 0 0 3px #fb6d5226}button,.button{display:flex;align-items:center;justify-content:center;gap:9px;width:100%;min-height:52px;margin-top:15px;padding:12px 16px;border:0;border-radius:13px;background:linear-gradient(180deg,#fff,#e8e9ec);color:#17181b;text-decoration:none;font:750 15px system-ui;cursor:pointer;transition:transform .15s,filter .15s}button:hover,.button:hover{filter:brightness(1.04);transform:translateY(-1px)}button:active,.button:active{transform:translateY(0)}.notice{display:flex;align-items:flex-start;gap:12px;margin:18px 0 2px;padding:14px;border:1px solid #ff687055;border-radius:14px;background:linear-gradient(120deg,#ff536512,#ff536508)}.notice-mark{display:grid;place-items:center;width:26px;height:26px;flex:none;border-radius:50%;background:#ff536522;color:#ff8791;font-weight:900}.notice strong{display:block;color:#ff9aa2;font-size:14px}.notice p{margin:3px 0 0;color:#c6c0c5;font-size:13px;line-height:1.5}.footnote{display:flex;gap:10px;margin:18px 0 0;padding-top:17px;border-top:1px solid #ffffff12;color:#969ca7;font-size:12px;line-height:1.6}.footnote svg{flex:none;margin-top:1px;color:#8792a2}.success-card{text-align:center}.success-card .brand{margin:0 auto 20px;border-color:#48d69a55;background:linear-gradient(145deg,#27c987,#15875d);box-shadow:0 8px 28px #23c98338}.success-card .eyebrow{color:#74e6b5}.success-card h1{font-size:clamp(25px,6vw,30px)}.success-card .muted{margin:10px 0 0}.status-pill{display:inline-flex;align-items:center;gap:8px;margin-top:22px;padding:8px 13px;border:1px solid #36d59845;border-radius:999px;background:#27c98712;color:#91edc2;font-size:12px;font-weight:750}.status-pill i{width:8px;height:8px;border-radius:50%;background:#43d99a;box-shadow:0 0 12px #43d99a}.redirect-note{margin:18px 0 0;color:#9299a5;font-size:12px}.success-card .button{margin-top:17px;background:linear-gradient(180deg,#b9f6d9,#79dcae)}.lock-note{display:flex;align-items:center;gap:8px;margin:20px 0 0;color:#9299a5;font-size:12px}
    @media(max-width:420px){body{padding:15px}.card{border-radius:20px}.brand{width:42px;height:42px}}
  </style><main class="card"><header><span class="brand" aria-hidden="true"><svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 12h8M12 8v8"/><circle cx="12" cy="12" r="9"/></svg></span><div><p class="eyebrow">Conexão segura</p><h1>Autorizar DraftLab MCP</h1></div></header><p class="muted">Confirme sua chave pessoal para conectar este cliente ao DraftLab. A chave é validada com segurança e não fica salva nesta página.</p>${alert}<form method="post" action="/api/oauth/authorize/complete"><input type="hidden" name="request" value="${safeHtml(requestToken)}"><label for="access_code">Chave pessoal do DraftLab MCP</label><input id="access_code" name="access_code" type="password" autocomplete="off" required autofocus placeholder="dlm_••••••••••"><button type="submit"><span>Autorizar conexão</span><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg></button></form><p class="footnote"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></svg><span>Gere uma chave pessoal no painel MCP do DraftLab. Nunca compartilhe sua chave com outras pessoas.</span></p></main></html>`;
}

function authorizationSuccessPage(clientName, callbackUrl) {
  const label = clientName ? `O cliente ${safeHtml(clientName)} foi conectado com sucesso ao DraftLab MCP.` : 'Seu cliente foi conectado com sucesso ao DraftLab MCP.';
  const safeCallback = safeHtml(callbackUrl);
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#101114"><meta http-equiv="refresh" content="3;url=${safeCallback}"><title>Conexão autorizada · DraftLab MCP</title><style>
    *{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:radial-gradient(ellipse at 50% 15%,#252932 0,#101114 58%);color:#f4f5f7;font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}.card{width:min(460px,100%);padding:clamp(26px,7vw,40px);border:1px solid #343740;border-radius:24px;background:linear-gradient(145deg,#1d2026,#17191e);box-shadow:0 24px 80px #0008;text-align:center}.icon{display:grid;place-items:center;width:76px;height:76px;margin:0 auto 22px;border:1px solid #48d69a55;border-radius:25px;background:linear-gradient(145deg,#27c987,#15875d);box-shadow:0 12px 32px #23c98335;color:white}.eyebrow{margin:0 0 5px;color:#74e6b5;font-size:11px;font-weight:850;letter-spacing:1.5px;text-transform:uppercase}h1{margin:0;font-size:clamp(25px,6vw,32px);letter-spacing:-.7px}.muted{margin:11px 0 0;color:#aab0ba;font-size:14px;line-height:1.65}.pill{display:inline-flex;align-items:center;gap:8px;margin-top:23px;padding:8px 14px;border:1px solid #36d59845;border-radius:999px;background:#27c98712;color:#91edc2;font-size:12px;font-weight:750}.pill i{width:8px;height:8px;border-radius:50%;background:#43d99a;box-shadow:0 0 12px #43d99a}.note{margin:18px 0 0;color:#9299a5;font-size:12px}.button{display:flex;align-items:center;justify-content:center;gap:9px;width:100%;min-height:52px;margin-top:17px;padding:12px 16px;border-radius:13px;background:linear-gradient(180deg,#b9f6d9,#79dcae);color:#10231a;text-decoration:none;font-weight:800;transition:transform .15s,filter .15s}.button:hover{filter:brightness(1.04);transform:translateY(-1px)}.secure{margin:18px 0 0;padding-top:16px;border-top:1px solid #ffffff12;color:#9299a5;font-size:11px}
    @media(max-width:420px){body{padding:15px}.card{border-radius:20px}}
  </style><main class="card" role="status" aria-live="polite"><span class="icon" aria-hidden="true"><svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 4 4L19 6"/></svg></span><p class="eyebrow">Tudo certo</p><h1>Conexão autorizada</h1><p class="muted">${label}</p><span class="pill"><i></i>Autorizada com segurança</span><p class="note">Voltando ao aplicativo em instantes…</p><a class="button" href="${safeCallback}">Voltar ao aplicativo <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg></a><p class="secure">Sua chave pessoal não é exibida nem armazenada nesta página.</p></main></html>`;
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
      sendHtml(res, status, loginPage(String(body.request || ''), message, status === 429 ? 'Validação temporariamente limitada' : 'Validação indisponível'));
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
  sendHtml(res, 200, authorizationSuccessPage(client.client_name, callback.toString()));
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
