import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import editorHandler from '../pages/api/editor/[[...path]].js';

const personalToken = `dlm_${'A'.repeat(43)}`;

async function withApi(run) {
  const previous = {
    NODE_ENV: process.env.NODE_ENV,
    MCP_BEARER_TOKEN: process.env.MCP_BEARER_TOKEN,
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY,
    fetch: globalThis.fetch
  };
  process.env.NODE_ENV = 'test';
  process.env.MCP_BEARER_TOKEN = '';
  process.env.SUPABASE_URL = 'https://supabase.test';
  process.env.SUPABASE_PUBLISHABLE_KEY = 'test-publishable';
  const calls = [];
  const requestFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    const name = new URL(url).pathname.split('/').at(-1);
    const args = JSON.parse(options.body);
    calls.push({ name, args });
    if (name === 'mcp_check_access_token_hash') return new Response('true', { status: 200 });
    if (name === 'mcp_editor_publish_project') return new Response(JSON.stringify({ revision: 1, updatedAt: '2026-12-10T00:00:00Z' }), { status: 200 });
    if (name === 'mcp_editor_get_project') return new Response('null', { status: 200 });
    if (name === 'mcp_editor_heartbeat') return new Response('true', { status: 200 });
    return new Response('false', { status: 200 });
  };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    req.query = { path: url.pathname.split('/').slice(3).filter(Boolean) };
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString('utf8');
    req.body = raw ? JSON.parse(raw) : undefined;
    await editorHandler(req, res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try { await run(`http://127.0.0.1:${server.address().port}/api/editor`, calls, requestFetch); }
  finally {
    await new Promise((resolve) => server.close(resolve));
    globalThis.fetch = previous.fetch;
    for (const key of ['NODE_ENV', 'MCP_BEARER_TOKEN', 'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY']) {
      if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
    }
  }
}

test('publishes only a validated project under the authenticated personal key', async () => {
  await withApi(async (url, calls, requestFetch) => {
    const project = { id: 'p_123', name: 'Minha interface', nodes: [] };
    const response = await requestFetch(`${url}/projects`, {
      method: 'POST',
      headers: { authorization: `Bearer ${personalToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ project })
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).revision, 1);
    assert.equal(calls[0].name, 'mcp_check_access_token_hash');
    assert.equal(calls[0].args.p_token_hash, createHash('sha256').update(personalToken).digest('hex'));
    assert.equal(calls[1].name, 'mcp_editor_publish_project');
    assert.deepEqual(calls[1].args.p_project, project);
  });
});

test('records an authenticated editor heartbeat and caps diagnostic errors', async () => {
  await withApi(async (url, calls, requestFetch) => {
    const response = await requestFetch(`${url}/projects/p_123/heartbeat`, {
      method: 'POST',
      headers: { authorization: `Bearer ${personalToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ error: 'x'.repeat(500) })
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).recorded, true);
    const heartbeat = calls.find((call) => call.name === 'mcp_editor_heartbeat');
    assert.equal(heartbeat.args.p_project_id, 'p_123');
    assert.equal(heartbeat.args.p_error.length, 300);
  });
});

test('does not allow the administrative bearer secret to access user projects', async () => {
  await withApi(async (url, _calls, requestFetch) => {
    process.env.MCP_BEARER_TOKEN = 'administrative-secret';
    const response = await requestFetch(`${url}/projects`, { headers: { authorization: 'Bearer administrative-secret' } });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error, 'personal_key_required');
  });
});
