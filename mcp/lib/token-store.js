import { createHash, createHmac } from 'node:crypto';

const MAX_TOKEN_LENGTH = 128;
const RPC_TIMEOUT_MS = 5_000;

class TokenStoreError extends Error {
  constructor(message, status = 503) {
    super(message);
    this.name = 'TokenStoreError';
    this.status = status;
  }
}

function supabaseConfig() {
  const url = String(process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const key = process.env.SUPABASE_PUBLISHABLE_KEY || '';
  if (!url || !key) throw new TokenStoreError('MCP token registry is not configured.');
  return { url, key };
}

async function rpc(name, args) {
  const { url, key } = supabaseConfig();
  let response;
  try {
    response = await fetch(`${url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: key, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(RPC_TIMEOUT_MS)
    });
  } catch {
    throw new TokenStoreError('MCP token registry is unavailable.');
  }
  const text = await response.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!response.ok) {
    if (data?.message === 'rate_limited' || data?.hint === 'rate_limited') throw new TokenStoreError('Too many key registrations. Try again later.', 429);
    throw new TokenStoreError('MCP token registry rejected the request.');
  }
  return data;
}

export function hashMcpToken(token) {
  return createHash('sha256').update(String(token || '')).digest('hex');
}

export function isMcpTokenShape(token) {
  return typeof token === 'string' && /^dlm_[A-Za-z0-9_-]{43}$/.test(token) && token.length <= MAX_TOKEN_LENGTH;
}

export async function verifyIndividualMcpTokenHash(tokenHash) {
  if (typeof tokenHash !== 'string' || !/^[a-f0-9]{64}$/.test(tokenHash)) return false;
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_PUBLISHABLE_KEY) return false;
  return (await rpc('mcp_check_access_token_hash', { p_token_hash: tokenHash })) === true;
}

export async function verifyIndividualMcpToken(token) {
  if (!isMcpTokenShape(token)) return false;
  return verifyIndividualMcpTokenHash(hashMcpToken(token));
}

function ipHash(req) {
  const raw = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
  const salt = process.env.MCP_BEARER_TOKEN || 'draftlab-local-token-issue-salt';
  return createHmac('sha256', salt).update(raw).digest('hex');
}

export async function registerIndividualMcpToken(req, label) {
  const safeLabel = String(label || 'DraftLab MCP').trim().slice(0, 80) || 'DraftLab MCP';
  const token = await rpc('mcp_register_access_token', { p_ip_hash: ipHash(req), p_label: safeLabel });
  if (!token || typeof token.token !== 'string' || !token.token.startsWith('dlm_')) throw new TokenStoreError('MCP token registry returned an invalid response.');
  return token;
}

export async function rotateIndividualMcpToken(currentToken) {
  if (!isMcpTokenShape(currentToken)) throw new TokenStoreError('Invalid or expired MCP key.', 401);
  const token = await rpc('mcp_rotate_access_token', { p_current_token: currentToken });
  if (!token || typeof token.token !== 'string' || !token.token.startsWith('dlm_')) throw new TokenStoreError('Invalid or revoked MCP key.', 401);
  return token;
}

export async function revokeIndividualMcpToken(currentToken) {
  if (!isMcpTokenShape(currentToken)) throw new TokenStoreError('Invalid or expired MCP key.', 401);
  return (await rpc('mcp_revoke_access_token', { p_current_token: currentToken })) === true;
}

export { TokenStoreError };
