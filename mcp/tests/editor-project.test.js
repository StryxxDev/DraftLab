import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeEditorProject, EDITOR_PROJECT_LIMIT_BYTES } from '../lib/editor-project.js';

const valid = () => ({
  id: 'project_123', name: 'Painel inicial', nodes: [
    { id: 'frame_1', type: 'frame', x: 0, y: 0, w: 400, h: 300 },
    { id: 'text_1', type: 'text', parent: 'frame_1', x: 10, y: 10, w: 100, h: 24, text: 'Olá' }
  ]
});

test('normalizes a valid editor project without dropping native editor fields', () => {
  const project = valid();
  project.custom = { nested: ['textura', 4, true] };
  assert.deepEqual(normalizeEditorProject(project), project);
});

test('rejects malformed JSON, project ID mismatch and unsupported nodes', () => {
  assert.throws(() => normalizeEditorProject('{'), /JSON válido/);
  assert.throws(() => normalizeEditorProject(valid(), 'other'), /não corresponde/);
  const project = valid(); project.nodes[0].type = 'script';
  assert.throws(() => normalizeEditorProject(project), /não é suportado/);
});

test('rejects duplicate/missing parent references and unsafe values', () => {
  const duplicate = valid(); duplicate.nodes[1].id = duplicate.nodes[0].id;
  assert.throws(() => normalizeEditorProject(duplicate), /repetido/);
  const orphan = valid(); orphan.nodes[1].parent = 'missing';
  assert.throws(() => normalizeEditorProject(orphan), /inexistente/);
  const unsafe = valid(); unsafe.nodes[0].cls = 'Frame; alert(1)';
  assert.throws(() => normalizeEditorProject(unsafe), /caracteres não permitidos/);
  const prototype = JSON.parse('{"id":"project_123","name":"x","nodes":[],"__proto__":{"polluted":true}}');
  assert.throws(() => normalizeEditorProject(prototype), /campos não permitidos/);
});

test('enforces the project size and safe image source rules', () => {
  assert.equal(EDITOR_PROJECT_LIMIT_BYTES, 900_000);
  assert.throws(() => normalizeEditorProject(JSON.stringify({ ...valid(), oversized: 'x'.repeat(900_001) })), /900 KB/);
  const remoteImage = valid(); remoteImage.nodes[1].src = 'https://example.com/image.png';
  assert.equal(normalizeEditorProject(remoteImage).nodes[1].src, 'https://example.com/image.png');
  const invalidImage = valid(); invalidImage.nodes[1].src = 'javascript:alert(1)';
  assert.throws(() => normalizeEditorProject(invalidImage), /URL HTTPS válida/);
  const cssImage = valid(); cssImage.nodes[1].src = 'https://example.com/\" ); color:red; (';
  assert.throws(() => normalizeEditorProject(cssImage), /URL HTTPS válida/);
  const malformedData = valid(); malformedData.nodes[1].src = 'data:image/png;base64,abc\" )';
  assert.throws(() => normalizeEditorProject(malformedData), /URL HTTPS válida/);
});
