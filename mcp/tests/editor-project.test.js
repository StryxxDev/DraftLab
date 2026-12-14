import test from 'node:test';
import assert from 'node:assert/strict';
import { EDITOR_PROJECT_LIMIT_BYTES, EDITOR_PROJECT_SCHEMA, normalizeEditorProject } from '../lib/editor-project.js';

const valid = () => ({
  id: 'project_123', name: 'Painel inicial', nodes: [
    { id: 'frame_1', type: 'frame', name: 'Tela', x: 0, y: 0, w: 400, h: 300, fill: '#ffffff', fillOn: true },
    { id: 'text_1', type: 'text', name: 'Título', parent: 'frame_1', x: 10, y: 10, w: 100, h: 24, text: 'Olá', fs: 16, color: '#111111' }
  ]
});

test('documents a separate native editor format and every supported node type', () => {
  assert.match(EDITOR_PROJECT_SCHEMA.format, /not the RBXMX/);
  assert.deepEqual(EDITOR_PROJECT_SCHEMA.commonNode.types, ['shape', 'frame', 'rect', 'ellipse', 'text', 'image', 'art']);
  const project = { id: 'project_123', name: 'Exemplos nativos', nodes: structuredClone(EDITOR_PROJECT_SCHEMA.nodeExamples) };
  assert.equal(normalizeEditorProject(project).nodes.length, 7);
});

test('normalizes valid native editor fields without dropping them', () => {
  const project = valid();
  project.anim = { clips: [], cur: null };
  project.nodes[0].gx = { LayoutOrder: 2, Active: true };
  project.nodes[1].rp = { Text: 'Olá' };
  project.nodes[1].mods = [{ id: 'modifier_1', k: 'UICorner', p: { off: 4 } }];
  assert.deepEqual(normalizeEditorProject(project), project);
  const savedWithoutAnimation = valid(); savedWithoutAnimation.anim = null;
  assert.deepEqual(normalizeEditorProject(savedWithoutAnimation), savedWithoutAnimation);
});

test('rejects malformed JSON, mismatched IDs and unsupported node types with accepted types', () => {
  assert.throws(() => normalizeEditorProject('{'), /JSON válido/);
  assert.throws(() => normalizeEditorProject(valid(), 'other'), /não corresponde/);
  const project = valid(); project.nodes[0].type = 'script';
  assert.throws(() => normalizeEditorProject(project), /Tipos aceitos: shape, frame, rect, ellipse, text, image, art/);
});

test('requires geometry and visible, type-appropriate content', () => {
  const noGeometry = valid(); delete noGeometry.nodes[0].x;
  assert.throws(() => normalizeEditorProject(noGeometry), /x é obrigatório/);
  const emptyFrame = valid(); emptyFrame.nodes[0] = { id: 'frame_1', type: 'frame', name: 'Tela', x: 0, y: 0, w: 400, h: 300 };
  assert.throws(() => normalizeEditorProject(emptyFrame), /preenchimento ou contorno visível/);
  const noText = valid(); noText.nodes[1].text = '  ';
  assert.throws(() => normalizeEditorProject(noText), /text precisa conter/);
  const shape = valid(); shape.nodes[1] = { id: 'shape_1', type: 'shape', name: 'Forma', x: 0, y: 0, w: 80, h: 60, fill: '#ff0000', fillOn: true };
  assert.throws(() => normalizeEditorProject(shape), /pts é obrigatório/);
});

test('rejects unknown project and node fields instead of silently accepting them', () => {
  const extraProjectField = valid(); extraProjectField.privateData = 'unexpected';
  assert.throws(() => normalizeEditorProject(extraProjectField), /campo\(s\) desconhecido\(s\): privateData/);
  const extraNodeField = valid(); extraNodeField.nodes[0].unexpectedVisual = true;
  assert.throws(() => normalizeEditorProject(extraNodeField), /campo\(s\) desconhecido\(s\): unexpectedVisual/);
  const extraGxField = valid(); extraGxField.nodes[0].gx = { MysteryFlag: true };
  assert.throws(() => normalizeEditorProject(extraGxField), /gx contém campo\(s\) desconhecido/);
  const invalidGxType = valid(); invalidGxType.nodes[0].gx = { Active: 'yes' };
  assert.throws(() => normalizeEditorProject(invalidGxType), /gx.Active deve ser boolean/);
  const invalidOptionalType = valid(); invalidOptionalType.nodes[0].fx = 'false';
  assert.throws(() => normalizeEditorProject(invalidOptionalType), /fx deve ser boolean/);
  const invalidAnimation = valid(); invalidAnimation.anim = { clips: [{ id: 'clip_1', name: 'Idle', dur: 2, loop: 'forever', speed: 1, auto: false, tr: {} }], cur: 'clip_1' };
  assert.throws(() => normalizeEditorProject(invalidAnimation), /loop deve ser once, loop ou pingpong/);
});

test('accepts DraftLab animation and project metadata; rejects invalid types', () => {
  const project = valid();
  project.z = 1; project.px = 80; project.py = 70; project.updated = 1_800_000_000_000; project.thumb = '';
  project.anim = { clips: [{ id: 'clip_1', name: 'Entrada', dur: 1.5, loop: 'pingpong', speed: 1, auto: false, tr: { text_1: { x: [{ t: 0, v: 10, e: 'Quad.InOut' }, { t: 1, v: 40, e: 'Sine.Out' }], fill: [{ t: 0, v: '#111111' }, { t: 1, v: '#ffffff' }] } } }], cur: 'clip_1' };
  assert.deepEqual(normalizeEditorProject(project), project);
  const badRoot = structuredClone(project); badRoot.px = '80';
  assert.throws(() => normalizeEditorProject(badRoot), /px do projeto deve ser um número/);
  const badCurrentClip = structuredClone(project); badCurrentClip.anim.cur = 'missing';
  assert.throws(() => normalizeEditorProject(badCurrentClip), /id de uma animação existente/);
  const unsortedTrack = structuredClone(project); unsortedTrack.anim.clips[0].tr.text_1.x.reverse();
  assert.throws(() => normalizeEditorProject(unsortedTrack), /t deve estar em ordem crescente/);
  const unknownTrack = structuredClone(project); unknownTrack.anim.clips[0].tr.text_1.opacity = [{ t: 0, v: 0.5 }];
  assert.throws(() => normalizeEditorProject(unknownTrack), /campo\(s\) desconhecido\(s\): opacity/);
});

test('rejects duplicate/orphan parents, unsafe styles and invalid dimensions', () => {
  const duplicate = valid(); duplicate.nodes[1].id = duplicate.nodes[0].id;
  assert.throws(() => normalizeEditorProject(duplicate), /id único/);
  const orphan = valid(); orphan.nodes[1].parent = 'missing';
  assert.throws(() => normalizeEditorProject(orphan), /parent inexistente/);
  const cycle = valid(); cycle.nodes[0].parent = 'text_1';
  assert.throws(() => normalizeEditorProject(cycle), /ciclo de parents/);
  const unsafe = valid(); unsafe.nodes[0].cls = 'Frame; alert(1)';
  assert.throws(() => normalizeEditorProject(unsafe), /letras, números/);
  const zeroWidth = valid(); zeroWidth.nodes[0].w = 0;
  assert.throws(() => normalizeEditorProject(zeroWidth), /w é obrigatório/);
  const prototype = JSON.parse('{"id":"project_123","name":"x","nodes":[],"__proto__":{"polluted":true}}');
  assert.throws(() => normalizeEditorProject(prototype), /campos não permitidos/);
});

test('enforces the size limit and only accepts safe image sources', () => {
  assert.equal(EDITOR_PROJECT_LIMIT_BYTES, 900_000);
  assert.throws(() => normalizeEditorProject(JSON.stringify({ ...valid(), thumb: 'x'.repeat(900_001) })), /900 KB/);
  const remoteImage = valid(); remoteImage.nodes.push({ id: 'img_1', type: 'image', name: 'Imagem', x: 0, y: 0, w: 10, h: 10, src: 'https://example.com/image.png' });
  assert.equal(normalizeEditorProject(remoteImage).nodes[2].src, 'https://example.com/image.png');
  const invalidImage = structuredClone(remoteImage); invalidImage.nodes[2].src = 'javascript:alert(1)';
  assert.throws(() => normalizeEditorProject(invalidImage), /src como imagem Base64 segura/);
  const cssImage = structuredClone(remoteImage); cssImage.nodes[2].src = 'https://example.com/\" ); color:red; (';
  assert.throws(() => normalizeEditorProject(cssImage), /src como imagem Base64 segura/);
  const malformedData = structuredClone(remoteImage); malformedData.nodes[2].src = 'data:image/png;base64,abc\" )';
  assert.throws(() => normalizeEditorProject(malformedData), /src como imagem Base64 segura/);
});
