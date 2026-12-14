import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import handler from '../lib/handler.js';

test('allows browser MCP clients to send Authorization during CORS preflight', async () => {
  const server = createServer((req, res) => handler(req, res));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/mcp`, {
      method: 'OPTIONS',
      headers: { origin: 'https://draftlab.example', 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization,content-type' }
    });
    assert.equal(response.status, 204);
    assert.match(response.headers.get('access-control-allow-headers'), /authorization/i);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
