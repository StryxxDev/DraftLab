import {
  registerIndividualMcpToken,
  revokeIndividualMcpToken,
  rotateIndividualMcpToken,
  TokenStoreError
} from '../../../lib/token-store.js';

export const config = { api: { bodyParser: { sizeLimit: '4kb' } } };

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

function bearerToken(req) {
  const match = /^Bearer\s+(.+)$/i.exec(String(req.headers.authorization || ''));
  return match?.[1] || '';
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') { res.statusCode = 204; res.end(); return; }
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST, OPTIONS'); sendJson(res, 405, { error: 'method_not_allowed' }); return; }

  const action = Array.isArray(req.query?.path) ? req.query.path.join('/') : String(req.query?.path || '');
  try {
    if (!action) {
      const token = await registerIndividualMcpToken(req, req.body?.label);
      sendJson(res, 201, token);
      return;
    }
    const currentToken = bearerToken(req);
    if (!currentToken) { sendJson(res, 401, { error: 'missing_bearer_token' }); return; }
    if (action === 'rotate') {
      sendJson(res, 200, await rotateIndividualMcpToken(currentToken));
      return;
    }
    if (action === 'revoke') {
      const revoked = await revokeIndividualMcpToken(currentToken);
      if (!revoked) { sendJson(res, 401, { error: 'invalid_or_revoked_key' }); return; }
      sendJson(res, 200, { revoked: true });
      return;
    }
    sendJson(res, 404, { error: 'not_found' });
  } catch (error) {
    if (error instanceof TokenStoreError) {
      sendJson(res, error.status, { error: error.status === 429 ? 'rate_limited' : error.status === 401 ? 'invalid_key' : 'token_service_unavailable' });
      return;
    }
    console.error('DraftLab MCP key operation failed:', error?.name || 'Error');
    sendJson(res, 500, { error: 'server_error' });
  }
}
