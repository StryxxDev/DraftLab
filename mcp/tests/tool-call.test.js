import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import handler from '../lib/handler.js';

async function request(url, body) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify(body)
  });
  const raw = await response.text();
  if (response.headers.get('content-type')?.includes('application/json')) return JSON.parse(raw);
  const line = raw.split(/\r?\n/).find((x) => x.startsWith('data:'));
  return JSON.parse(line.slice(5).trim());
}

test('exposes safe tool annotations and returns structured RBXMX output', async () => {
  const server = createServer(async (req, res) => { req.body = JSON.parse(await new Promise((resolve) => { let s='';req.on('data',c=>s+=c);req.on('end',()=>resolve(s)); })); await handler(req, res); });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/api/mcp`;
  try {
    const listed = await request(url, { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
    const tool = listed.result.tools.find((t) => t.name === 'draftlab_export_rbxmx');
    assert.equal(tool.annotations.readOnlyHint, true);
    const projectTools = listed.result.tools.filter((t) => t.name.startsWith('draftlab_editor_'));
    assert.deepEqual(projectTools.map((t) => t.name).sort(), ['draftlab_editor_project_schema', 'draftlab_editor_projects', 'draftlab_editor_read_project', 'draftlab_editor_replace_project']);
    const schemaTool = projectTools.find((t) => t.name === 'draftlab_editor_project_schema');
    assert.match(schemaTool.description, /formato nativo/);
    const nativeSchema = await request(url, { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'draftlab_editor_project_schema', arguments: {} } });
    assert.match(nativeSchema.result.content[0].text, /commonNode/);
    assert.match(nativeSchema.result.content[0].text, /shape.*frame.*rect.*ellipse.*text.*image.*art/s);
    const editTool = projectTools.find((t) => t.name === 'draftlab_editor_replace_project');
    assert.equal(editTool.annotations.destructiveHint, true);
    assert.ok(editTool.inputSchema.required.includes('expectedRevision'));
    const denied = await request(url, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'draftlab_editor_projects', arguments: {} } });
    assert.equal(denied.result.isError, true);
    assert.match(denied.result.content[0].text, /chave pessoal/);
    const called = await request(url, {
      jsonrpc: '2.0', id: 2, method: 'tools/call',
      params: { name: 'draftlab_export_rbxmx', arguments: { projectJson: JSON.stringify({ name: 'Teste', elements: [] }) } }
    });
    assert.equal(called.result.structuredContent.filename, 'DraftLab_UI.rbxmx');
    assert.match(called.result.structuredContent.xml, /<Item class="ScreenGui"/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
