import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import handler from '../lib/handler.js';

async function requestWithEnvironment(env, authorization) {
  const previous = { NODE_ENV: process.env.NODE_ENV, MCP_BEARER_TOKEN: process.env.MCP_BEARER_TOKEN };
  Object.assign(process.env, env);
  const httpServer = createServer(async (req, res) => { await handler(req, res); });
  await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${httpServer.address().port}/api/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(authorization ? { authorization } : {}) },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'auth-test', version: '1' } } })
    });
    const body = await response.text();
    return { status: response.status, body, headers: response.headers };
  } finally {
    await new Promise((resolve) => httpServer.close(resolve));
    if (previous.NODE_ENV === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous.NODE_ENV;
    if (previous.MCP_BEARER_TOKEN === undefined) delete process.env.MCP_BEARER_TOKEN; else process.env.MCP_BEARER_TOKEN = previous.MCP_BEARER_TOKEN;
  }
}

test('fails closed in production until a bearer secret is configured', async () => {
  const response = await requestWithEnvironment({ NODE_ENV: 'production', MCP_BEARER_TOKEN: '' });
  assert.equal(response.status, 503);
});

test('requires the configured bearer token before MCP requests', async () => {
  const unauthorized = await requestWithEnvironment({ NODE_ENV: 'production', MCP_BEARER_TOKEN: 'test-secret' });
  assert.equal(unauthorized.status, 401);
  assert.match(unauthorized.headers.get('www-authenticate'), /resource_metadata="https:\/\/draftlab-mcp\.vercel\.app\/\.well-known\/oauth-protected-resource\/api\/mcp"/);
  const authorized = await requestWithEnvironment({ NODE_ENV: 'production', MCP_BEARER_TOKEN: 'test-secret' }, 'Bearer test-secret');
  assert.equal(authorized.status, 200);
});
