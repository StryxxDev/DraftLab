const MAX_PROJECT_BYTES = 900_000;
const MAX_NODES = 1_000;
const NODE_TYPES = new Set(['shape', 'frame', 'rect', 'ellipse', 'text', 'image', 'art']);
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const IMAGE_DATA = /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]*={0,2}$/i;

function inspectJson(value, depth = 0) {
  if (depth > 24) throw new Error('O projeto tem profundidade de dados excessiva.');
  if (typeof value === 'string') {
    if (value.length > 700_000) throw new Error('Um campo de texto/imagem é grande demais.');
    return;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('O projeto contém um número inválido.');
    return;
  }
  if (value === null || typeof value === 'boolean') return;
  if (Array.isArray(value)) {
    if (value.length > 20_000) throw new Error('O projeto contém uma lista grande demais.');
    value.forEach((item) => inspectJson(item, depth + 1));
    return;
  }
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) {
    throw new Error('O projeto contém um valor inválido.');
  }
  const keys = Object.keys(value);
  if (keys.length > 2_000 || keys.some((key) => FORBIDDEN_KEYS.has(key))) throw new Error('O projeto contém campos não permitidos.');
  for (const key of keys) inspectJson(value[key], depth + 1);
}

export function normalizeEditorProject(input, expectedId = null) {
  let project = input;
  if (typeof input === 'string') {
    if (Buffer.byteLength(input, 'utf8') > MAX_PROJECT_BYTES) throw new Error('O projeto excede o limite de 900 KB para sincronização MCP.');
    try { project = JSON.parse(input); } catch { throw new Error('O conteúdo do projeto não é um JSON válido.'); }
  }
  if (!project || typeof project !== 'object' || Array.isArray(project) || Object.getPrototypeOf(project) !== Object.prototype) {
    throw new Error('O projeto deve ser um objeto JSON.');
  }
  inspectJson(project);
  const serialized = JSON.stringify(project);
  if (Buffer.byteLength(serialized, 'utf8') > MAX_PROJECT_BYTES) throw new Error('O projeto excede o limite de 900 KB para sincronização MCP.');
  if (typeof project.id !== 'string' || !SAFE_ID.test(project.id) || (expectedId && project.id !== expectedId)) {
    throw new Error('O ID do projeto está ausente ou não corresponde ao projeto compartilhado.');
  }
  if (typeof project.name !== 'string' || !project.name.trim() || project.name.length > 80) {
    throw new Error('O projeto precisa ter um nome de até 80 caracteres.');
  }
  if (!Array.isArray(project.nodes) || project.nodes.length > MAX_NODES) {
    throw new Error(`O projeto deve conter uma lista de até ${MAX_NODES} elementos.`);
  }
  const ids = new Set();
  for (const [index, node] of project.nodes.entries()) {
    if (!node || typeof node !== 'object' || Array.isArray(node) || Object.getPrototypeOf(node) !== Object.prototype) {
      throw new Error(`O elemento ${index + 1} é inválido.`);
    }
    if (typeof node.id !== 'string' || !SAFE_ID.test(node.id) || ids.has(node.id)) {
      throw new Error(`O elemento ${index + 1} tem um ID inválido ou repetido.`);
    }
    ids.add(node.id);
    if (!NODE_TYPES.has(node.type)) throw new Error(`O tipo do elemento ${index + 1} não é suportado pelo DraftLab.`);
    for (const key of ['x', 'y', 'w', 'h']) {
      if (node[key] !== undefined && (typeof node[key] !== 'number' || !Number.isFinite(node[key]) || Math.abs(node[key]) > 100_000)) {
        throw new Error(`A posição ou o tamanho do elemento ${index + 1} é inválido.`);
      }
    }
    if (node.name !== undefined && (typeof node.name !== 'string' || node.name.length > 120)) {
      throw new Error(`O nome do elemento ${index + 1} deve ter até 120 caracteres.`);
    }
    if (node.cls !== undefined && (typeof node.cls !== 'string' || node.cls.length > 80 || !/^[A-Za-z0-9_-]*$/.test(node.cls))) {
      throw new Error(`A classe do elemento ${index + 1} contém caracteres não permitidos.`);
    }
    if (node.parent !== undefined && node.parent !== null && (typeof node.parent !== 'string' || !SAFE_ID.test(node.parent))) {
      throw new Error(`O contêiner do elemento ${index + 1} é inválido.`);
    }
    if (node.src !== undefined && node.src !== '') {
      let safeRemoteImage = false;
      if (typeof node.src === 'string' && node.src.startsWith('https://')) {
        try { const url = new URL(node.src); safeRemoteImage = url.protocol === 'https:' && !!url.hostname && !url.username && !url.password && !/[\s"'()<>\\]/.test(node.src); } catch {}
      }
      if (typeof node.src !== 'string' || (!IMAGE_DATA.test(node.src) && !safeRemoteImage)) {
        throw new Error(`A imagem do elemento ${index + 1} deve ser uma imagem PNG, JPEG, WebP ou GIF embutida, ou uma URL HTTPS válida.`);
      }
    }
  }
  for (const [index, node] of project.nodes.entries()) {
    if (node.parent && !ids.has(node.parent)) throw new Error(`O elemento ${index + 1} aponta para um contêiner inexistente.`);
    if (node.parent === node.id) throw new Error(`O elemento ${index + 1} não pode ser pai de si mesmo.`);
  }
  return JSON.parse(serialized);
}

export const EDITOR_PROJECT_LIMIT_BYTES = MAX_PROJECT_BYTES;
