import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import handler from '../lib/handler.js';

async function withServer(run) {
  const httpServer = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const text = Buffer.concat(chunks).toString('utf8');
    req.body = text ? JSON.parse(text) : undefined;
    await handler(req, res);
  });
  await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const { port } = httpServer.address();
  try { await run(`http://127.0.0.1:${port}/api/mcp`); }
  finally { await new Promise((resolve) => httpServer.close(resolve)); }
}

const headers = {
  'content-type': 'application/json',
  accept: 'application/json, text/event-stream'
};

test('serves MCP initialize and the DraftLab tools over Streamable HTTP', async () => {
  await withServer(async (url) => {
    const response = await fetch(url, {
      method: 'POST', headers,
      body: JSON.stringify({
        jsonrpc: '2.0', id: 1, method: 'initialize',
        params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test-client', version: '1' } }
      })
    });
    assert.equal(response.status, 200);
    const text = await response.text();
    assert.match(text, /draftlab/);

    const tools = await fetch(url, {
      method: 'POST', headers,
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })
    });
    assert.equal(tools.status, 200);
    const body = await tools.text();
    assert.match(body, /draftlab_export_rbxmx/);
    assert.match(body, /draftlab_class_catalog/);
  });
});
