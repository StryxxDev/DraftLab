const MAX_PROJECT_BYTES = 900_000;
const MAX_NODES = 1_000;
const MAX_POINTS = 400;
const NODE_TYPES = Object.freeze(['shape', 'frame', 'rect', 'ellipse', 'text', 'image', 'art']);
const NODE_TYPE_SET = new Set(NODE_TYPES);
const PROJECT_FIELDS = new Set(['id', 'name', 'nodes', 'anim', 'z', 'px', 'py', 'updated', 'thumb']);
const NODE_FIELDS = new Set([
  'id', 'type', 'name', 'x', 'y', 'w', 'h', 'fill', 'fillOn', 'stroke', 'sw', 'r', 'op', 'sh',
  'vis', 'lock', 'parent', 'text', 'fs', 'fw', 'color', 'align', 'ff', 'fit', 'src', 'mods',
  'cont', 'cls', 'fixH', 'tex', 'closed', 'kind', 'pts', 'sm', 'mir', 'texId', 'texImg',
  'texc', 'texo', 'texs', 'rot', 'as', 'fx', 'fy', 'vAlign', 'rp', 'gx', 'ev',
  '_flexBaseW', '_flexBaseH', '_pageVisible'
]);
const MOD_FIELDS = new Set(['id', 'k', 'p']);
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;
const HEX_COLOR = /^#[\da-f]{6}$/i;
const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const IMAGE_DATA = /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]*={0,2}$/i;
const SHADOWS = new Set(['nenhuma', 'suave', 'média', 'forte']);
const ALIGNMENTS = new Set(['left', 'center', 'right']);
const IMAGE_FITS = new Set(['cover', 'contain', 'fill']);
const DEFAULT_GEOMETRY = { x: 0, y: 0, w: 160, h: 90 };

export const EDITOR_PROJECT_SCHEMA = Object.freeze({
  format: 'DraftLab editor project JSON (not the RBXMX export schema)',
  project: {
    required: ['id', 'name', 'nodes'],
    optional: ['anim', 'z', 'px', 'py', 'updated', 'thumb'],
    fieldTypes: { id: 'string', name: 'string (1–80 chars)', nodes: 'array of native editor nodes', anim: 'null or {clips:[clip],cur:clipId|null}', z: 'number', px: 'number', py: 'number', updated: 'timestamp in milliseconds or number', thumb: 'empty string, safe Base64 image, or HTTPS URL' },
    maxNodes: MAX_NODES,
    maxBytes: MAX_PROJECT_BYTES,
    example: { id: 'projeto_01', name: 'Minha tela', nodes: [] }
  },
  commonNode: {
    required: ['id', 'type', 'name', 'x', 'y', 'w', 'h'],
    types: NODE_TYPES,
    fields: {
      fill: 'Cor #RRGGBB; usada com fillOn=true.',
      fillOn: 'boolean; habilita o preenchimento. Formas também podem ser visíveis com sw > 0.',
      stroke: 'Cor #RRGGBB do contorno.', sw: 'Largura do contorno, >= 0.', r: 'Raio dos cantos.',
      op: 'Opacidade de 0 a 1.', sh: ['nenhuma', 'suave', 'média', 'forte'],
      vis: 'Visibilidade; default true.', lock: 'Bloqueio de edição.', parent: 'ID de outro nó contêiner ou null.',
      cls: 'Classe nativa do Roblox ou string vazia.', cont: 'Se o nó aceita filhos.',
      mods: 'Modificadores DraftLab: lista de {id, k, p}.', rp: 'Propriedades Roblox do nó nativo, indexadas pelo nome da propriedade.',
      gx: 'Propriedades de ordem/recorte: ZIndex, LayoutOrder, ClipsDescendants, Active.',
      ev: 'Eventos nativos, indexados por nome e com código Luau em texto.',
      ff: 'Família de fonte em texto.', fixH: 'boolean; fixa altura de texto.', closed: 'boolean; recolhe o nó no Explorer.',
      sm: 'boolean; suaviza contorno de shape.', mir: 'Eixo de espelhamento em texto.', rot: 'Rotação em graus.',
      fx: 'boolean; espelhamento horizontal.', fy: 'boolean; espelhamento vertical.', as: 'Escala adicional positiva.',
      tex: 'Identificador de textura DraftLab em texto.', texId: 'ID numérico Roblox da textura.',
      texImg: 'Imagem Base64 segura ou URL HTTPS da textura própria.', texc: 'Cor da textura #RRGGBB.',
      texo: 'Opacidade de textura entre 0 e 1.', texs: 'Escala de textura positiva.',
      vAlign: 'Alinhamento vertical em texto.', _flexBaseW: 'Largura-base de layout positiva.', _flexBaseH: 'Altura-base de layout positiva.',
      _pageVisible: 'boolean; estado auxiliar de página.'
    }
  },
  nodeExamples: [
    { id: 'frame_1', type: 'frame', name: 'Tela', x: 0, y: 0, w: 390, h: 844, fill: '#111827', fillOn: true, parent: null },
    { id: 'rect_1', type: 'rect', name: 'Cartão', x: 20, y: 24, w: 350, h: 150, fill: '#202a40', fillOn: true, stroke: '#3b82f6', sw: 1, r: 16, parent: 'frame_1' },
    { id: 'ellipse_1', type: 'ellipse', name: 'Avatar', x: 32, y: 40, w: 56, h: 56, fill: '#7c3aed', fillOn: true, parent: 'frame_1' },
    { id: 'text_1', type: 'text', name: 'Título', x: 104, y: 44, w: 240, h: 36, text: 'Olá, DraftLab', fs: 26, fw: 700, color: '#ffffff', align: 'left', parent: 'frame_1' },
    { id: 'image_1', type: 'image', name: 'Imagem', x: 20, y: 190, w: 350, h: 200, src: 'https://example.com/image.png', fit: 'cover', parent: 'frame_1' },
    { id: 'shape_1', type: 'shape', name: 'Triângulo', x: 30, y: 410, w: 80, h: 70, kind: 'triangulo', pts: [[0.5, 0], [1, 1], [0, 1]], fill: '#f97316', fillOn: true, parent: 'frame_1' },
    { id: 'art_1', type: 'art', name: 'Arte vetorial', x: 130, y: 410, w: 80, h: 70, pts: [[0.5, 0], [1, 1], [0, 1]], fill: '#22c55e', fillOn: true, parent: 'frame_1' }
  ],
  animation: { optional: 'anim={clips:[...],cur:<clip id|null>}', clip: { id: 'ID seguro', name: 'texto', dur: 'duração positiva em segundos', loop: ['once', 'loop', 'pingpong'], speed: 'velocidade positiva', auto: 'boolean', tr: 'mapa nodeId -> propriedade -> [{t,v,e?}]' }, trackExample: { nodeId: { x: [{ t: 0, v: 0, e: 'Quad.InOut' }, { t: 1, v: 100, e: 'Quad.InOut' }], fill: [{ t: 0, v: '#ffffff' }, { t: 1, v: '#ff0000' }] } }, keyframeProps: ['x', 'y', 'w', 'h', 'rot', 'op', 'r', 's', 'fill'] },
  constraints: [
    'IDs únicos de até 80 caracteres; x/y/w/h são obrigatórios e w/h devem ser positivos.',
    'Frames e formas precisam de preenchimento ou contorno visível; texto precisa de texto, tamanho e cor; imagens precisam de src HTTPS/data válido ou rp.Image Roblox.',
    'shape e art precisam de 2 a 400 pontos normalizados [x,y] ou [x,y,curva], com coordenadas entre 0 e 1.',
    'Campos desconhecidos na raiz do projeto ou do nó são recusados. rp/mods preservam estruturas nativas específicas do DraftLab/Roblox.',
    'Referências parent devem apontar para um nó existente; imagens embutidas precisam ser PNG, JPEG, WebP ou GIF em Base64.'
  ]
});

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

function rejectUnknownFields(value, allowed, where) {
  const unknown = Object.keys(value).filter((key) => !allowed.has(key));
  if (unknown.length) throw new Error(`${where} contém campo(s) desconhecido(s): ${unknown.slice(0, 8).join(', ')}. Remova-os; o MCP só aceita o formato nativo documentado.`);
}

function finiteNumber(value, min, max) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function validColor(value) { return typeof value === 'string' && HEX_COLOR.test(value); }

function validImageSource(src) {
  if (typeof src !== 'string' || !src) return false;
  if (IMAGE_DATA.test(src)) return true;
  if (!src.startsWith('https://')) return false;
  try {
    const url = new URL(src);
    return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password && !/[\s"'()<>\\]/.test(src);
  } catch { return false; }
}

function validateNode(node, index, ids) {
  const label = `O nó ${index + 1}`;
  if (!node || typeof node !== 'object' || Array.isArray(node) || Object.getPrototypeOf(node) !== Object.prototype) {
    throw new Error(`${label} não é um objeto válido.`);
  }
  rejectUnknownFields(node, NODE_FIELDS, label);
  if (typeof node.id !== 'string' || !SAFE_ID.test(node.id) || ids.has(node.id)) {
    throw new Error(`${label} deve ter um id único de 1 a 80 caracteres (letras, números, _ ou -).`);
  }
  ids.add(node.id);
  if (typeof node.type !== 'string' || !NODE_TYPE_SET.has(node.type)) {
    throw new Error(`${label}: type inválido. Tipos aceitos: ${NODE_TYPES.join(', ')}.`);
  }
  if (typeof node.name !== 'string' || !node.name.trim() || node.name.length > 120) {
    throw new Error(`${label}: name é obrigatório e deve ter até 120 caracteres.`);
  }
  for (const key of ['x', 'y']) {
    if (!finiteNumber(node[key], -100_000, 100_000)) throw new Error(`${label}: ${key} é obrigatório e deve ser um número entre -100000 e 100000.`);
  }
  for (const key of ['w', 'h']) {
    if (!finiteNumber(node[key], 0.01, 100_000)) throw new Error(`${label}: ${key} é obrigatório e deve ser maior que zero (máximo 100000).`);
  }
  if (node.parent !== undefined && node.parent !== null && (typeof node.parent !== 'string' || !SAFE_ID.test(node.parent))) {
    throw new Error(`${label}: parent deve ser null ou o id válido de um contêiner.`);
  }
  if (node.cls !== undefined && (typeof node.cls !== 'string' || node.cls.length > 80 || !/^[A-Za-z0-9_-]*$/.test(node.cls))) {
    throw new Error(`${label}: cls só pode conter letras, números, _ e - (máximo 80).`);
  }
  if (node.fill !== undefined && !validColor(node.fill)) throw new Error(`${label}: fill deve ser uma cor hexadecimal #RRGGBB.`);
  if (node.stroke !== undefined && !validColor(node.stroke)) throw new Error(`${label}: stroke deve ser uma cor hexadecimal #RRGGBB.`);
  if (node.color !== undefined && !validColor(node.color)) throw new Error(`${label}: color deve ser uma cor hexadecimal #RRGGBB.`);
  if (node.fillOn !== undefined && typeof node.fillOn !== 'boolean') throw new Error(`${label}: fillOn deve ser boolean.`);
  if (node.sw !== undefined && !finiteNumber(node.sw, 0, 1_000)) throw new Error(`${label}: sw deve ser um número entre 0 e 1000.`);
  if (node.r !== undefined && !finiteNumber(node.r, 0, 100_000)) throw new Error(`${label}: r deve ser um número entre 0 e 100000.`);
  if (node.op !== undefined && !finiteNumber(node.op, 0, 1)) throw new Error(`${label}: op deve estar entre 0 e 1.`);
  if (node.sh !== undefined && !SHADOWS.has(node.sh)) throw new Error(`${label}: sh deve ser um de ${[...SHADOWS].join(', ')}.`);
  if (node.vis !== undefined && typeof node.vis !== 'boolean') throw new Error(`${label}: vis deve ser boolean.`);
  if (node.lock !== undefined && typeof node.lock !== 'boolean') throw new Error(`${label}: lock deve ser boolean.`);
  if (node.cont !== undefined && typeof node.cont !== 'boolean') throw new Error(`${label}: cont deve ser boolean.`);
  if (node.fit !== undefined && !IMAGE_FITS.has(node.fit)) throw new Error(`${label}: fit deve ser cover, contain ou fill.`);
  if (node.align !== undefined && !ALIGNMENTS.has(node.align)) throw new Error(`${label}: align deve ser left, center ou right.`);
  for (const key of ['fixH', 'closed', 'sm', 'fx', 'fy', '_pageVisible']) {
    if (node[key] !== undefined && typeof node[key] !== 'boolean') throw new Error(`${label}: ${key} deve ser boolean.`);
  }
  const numericRanges = {
    rot: [-360, 360], as: [0.01, 100], texs: [0.01, 10_000], texo: [0, 1],
    _flexBaseW: [0.01, 100_000], _flexBaseH: [0.01, 100_000]
  };
  for (const [key, [min, max]] of Object.entries(numericRanges)) {
    if (node[key] !== undefined && !finiteNumber(node[key], min, max)) throw new Error(`${label}: ${key} deve ser um número entre ${min} e ${max}.`);
  }
  for (const key of ['ff', 'tex', 'texId', 'mir', 'kind', 'texImg', 'vAlign']) {
    if (node[key] !== undefined && (typeof node[key] !== 'string' || node[key].length > 700_000)) throw new Error(`${label}: ${key} deve ser texto com até 700000 caracteres.`);
  }
  if (node.texId !== undefined && !/^\\d*$/.test(node.texId)) throw new Error(`${label}: texId deve conter somente dígitos.`);
  if (node.texImg !== undefined && !validImageSource(node.texImg)) throw new Error(`${label}: texImg deve ser uma imagem Base64 segura ou URL HTTPS.`);
  if (node.texc !== undefined && !validColor(node.texc)) throw new Error(`${label}: texc deve ser uma cor hexadecimal #RRGGBB.`);

  if (['frame', 'rect', 'ellipse', 'shape', 'art'].includes(node.type)) {
    if (typeof node.fillOn !== 'boolean') throw new Error(`${label} (${node.type}): informe fillOn e pelo menos um preenchimento ou contorno visível.`);
    const visibleFill = node.fillOn && validColor(node.fill);
    const visibleStroke = finiteNumber(node.sw, 0.01, 1_000) && validColor(node.stroke);
    if (!visibleFill && !visibleStroke) throw new Error(`${label} (${node.type}) não tem aparência visível: defina fillOn=true e fill=#RRGGBB, ou sw>0 e stroke=#RRGGBB.`);
  }
  if (node.type === 'text') {
    if (typeof node.text !== 'string' || !node.text.trim() || node.text.length > 20_000) throw new Error(`${label} (text): text precisa conter até 20000 caracteres e não pode estar vazio.`);
    if (!finiteNumber(node.fs, 1, 512)) throw new Error(`${label} (text): fs é obrigatório e deve estar entre 1 e 512.`);
    if (!validColor(node.color)) throw new Error(`${label} (text): color é obrigatório e deve ser #RRGGBB.`);
    if (node.fw !== undefined && !finiteNumber(node.fw, 100, 900)) throw new Error(`${label} (text): fw deve estar entre 100 e 900.`);
  }
  if (node.type === 'image') {
    const nativeImage = typeof node.rp?.Image === 'string' && /^rbxassetid:\/\/\d+$/.test(node.rp.Image);
    if (!validImageSource(node.src) && !nativeImage) throw new Error(`${label} (image): informe src como imagem Base64 segura ou URL HTTPS, ou rp.Image como rbxassetid://<id>.`);
  }
  if (node.type === 'shape' || node.type === 'art') {
    if (!Array.isArray(node.pts) || node.pts.length < 2 || node.pts.length > MAX_POINTS) throw new Error(`${label} (${node.type}): pts é obrigatório e deve conter de 2 a ${MAX_POINTS} pontos normalizados.`);
    for (const [pointIndex, point] of node.pts.entries()) {
      if (!Array.isArray(point) || (point.length !== 2 && point.length !== 3)
        || !finiteNumber(point[0], 0, 1) || !finiteNumber(point[1], 0, 1)
        || (point.length === 3 && point[2] !== 0 && point[2] !== 1)) {
        throw new Error(`${label}: pts[${pointIndex}] deve ser [x,y] ou [x,y,curva], com x/y entre 0 e 1.`);
      }
    }
  }
  if (node.mods !== undefined) {
    if (!Array.isArray(node.mods) || node.mods.length > 100) throw new Error(`${label}: mods deve ser uma lista de até 100 modificadores.`);
    for (const [modIndex, mod] of node.mods.entries()) {
      if (!mod || typeof mod !== 'object' || Array.isArray(mod)) throw new Error(`${label}: mods[${modIndex}] deve ser um objeto.`);
      rejectUnknownFields(mod, MOD_FIELDS, `${label} mods[${modIndex}]`);
      if (typeof mod.k !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(mod.k) || !mod.p || typeof mod.p !== 'object' || Array.isArray(mod.p) || Object.getPrototypeOf(mod.p) !== Object.prototype) {
        throw new Error(`${label}: mods[${modIndex}] precisa de k e p válidos.`);
      }
    }
  }
  if (node.gx !== undefined) {
    if (!node.gx || typeof node.gx !== 'object' || Array.isArray(node.gx) || Object.getPrototypeOf(node.gx) !== Object.prototype) throw new Error(`${label}: gx deve ser um objeto Roblox.`);
    const gxFields = new Set(['ZIndex', 'LayoutOrder', 'ClipsDescendants', 'Active']);
    rejectUnknownFields(node.gx, gxFields, `${label} gx`);
    for (const key of ['ZIndex', 'LayoutOrder']) {
      if (node.gx[key] !== undefined && (!Number.isInteger(node.gx[key]) || !finiteNumber(node.gx[key], -100_000, 100_000))) throw new Error(`${label}: gx.${key} deve ser um inteiro entre -100000 e 100000.`);
    }
    for (const key of ['ClipsDescendants', 'Active']) {
      if (node.gx[key] !== undefined && typeof node.gx[key] !== 'boolean') throw new Error(`${label}: gx.${key} deve ser boolean.`);
    }
  }
  if (node.ev !== undefined) {
    if (!node.ev || typeof node.ev !== 'object' || Array.isArray(node.ev)) throw new Error(`${label}: ev deve ser um objeto de eventos Luau.`);
    for (const [event, code] of Object.entries(node.ev)) {
      if (!/^[A-Za-z][A-Za-z0-9]{0,79}$/.test(event) || typeof code !== 'string' || code.length > 20_000) {
        throw new Error(`${label}: cada ev deve mapear um nome de evento para até 20000 caracteres de código Luau.`);
      }
    }
  }
  if (node.rp !== undefined && (!node.rp || typeof node.rp !== 'object' || Array.isArray(node.rp))) {
    throw new Error(`${label}: rp deve ser um objeto de propriedades nativas Roblox.`);
  }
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
  rejectUnknownFields(project, PROJECT_FIELDS, 'A raiz do projeto');
  const projectNumericRanges = { z: [0.0001, 1_000], px: [-100_000_000, 100_000_000], py: [-100_000_000, 100_000_000], updated: [0, 8_640_000_000_000_000] };
  for (const [key, [min, max]] of Object.entries(projectNumericRanges)) {
    if (project[key] !== undefined && !finiteNumber(project[key], min, max)) throw new Error(`O campo ${key} do projeto deve ser um número entre ${min} e ${max}.`);
  }
  if (project.thumb !== undefined && project.thumb !== '' && !validImageSource(project.thumb)) throw new Error('thumb deve ser vazio ou uma imagem Base64 segura ou URL HTTPS.');
  if (project.anim !== undefined && project.anim !== null) {
    const anim = project.anim;
    if (!anim || typeof anim !== 'object' || Array.isArray(anim) || Object.getPrototypeOf(anim) !== Object.prototype) throw new Error('anim deve ser um objeto {clips, cur}.');
    rejectUnknownFields(anim, new Set(['clips', 'cur']), 'anim');
    if (!Array.isArray(anim.clips) || anim.clips.length > 100) throw new Error('anim.clips deve ser uma lista de até 100 animações.');
    const clipIds = new Set();
    for (const [index, clip] of anim.clips.entries()) {
      const where = `anim.clips[${index}]`;
      if (!clip || typeof clip !== 'object' || Array.isArray(clip) || Object.getPrototypeOf(clip) !== Object.prototype) throw new Error(`${where} deve ser um objeto.`);
      rejectUnknownFields(clip, new Set(['id', 'name', 'dur', 'loop', 'speed', 'auto', 'tr']), where);
      if (typeof clip.id !== 'string' || !SAFE_ID.test(clip.id) || clipIds.has(clip.id)) throw new Error(`${where}.id deve ser único e válido.`);
      clipIds.add(clip.id);
      if (typeof clip.name !== 'string' || !clip.name.trim() || clip.name.length > 120) throw new Error(`${where}.name deve conter até 120 caracteres.`);
      if (!finiteNumber(clip.dur, 0.01, 10_000)) throw new Error(`${where}.dur deve estar entre 0.01 e 10000 segundos.`);
      if (!['once', 'loop', 'pingpong'].includes(clip.loop)) throw new Error(`${where}.loop deve ser once, loop ou pingpong.`);
      if (!finiteNumber(clip.speed, 0.01, 100)) throw new Error(`${where}.speed deve estar entre 0.01 e 100.`);
      if (typeof clip.auto !== 'boolean') throw new Error(`${where}.auto deve ser boolean.`);
      if (!clip.tr || typeof clip.tr !== 'object' || Array.isArray(clip.tr) || Object.getPrototypeOf(clip.tr) !== Object.prototype) throw new Error(`${where}.tr deve ser um mapa de tracks.`);
      const trackProps = new Set(['x', 'y', 'w', 'h', 'rot', 'op', 'r', 's', 'fill']);
      const easing = /^(?:Linear|Sine|Quad|Cubic|Quart|Quint|Expo|Circ|Back|Elastic|Bounce)(?:\.(?:In|Out|InOut))?$/;
      for (const [nodeId, tracks] of Object.entries(clip.tr)) {
        if (!SAFE_ID.test(nodeId) || !tracks || typeof tracks !== 'object' || Array.isArray(tracks) || Object.getPrototypeOf(tracks) !== Object.prototype) throw new Error(`${where}.tr deve mapear IDs de nó a objetos de propriedades.`);
        rejectUnknownFields(tracks, trackProps, `${where}.tr.${nodeId}`);
        for (const [property, frames] of Object.entries(tracks)) {
          if (!Array.isArray(frames) || frames.length > 1_000) throw new Error(`${where}.tr.${nodeId}.${property} deve ser uma lista de até 1000 keyframes.`);
          let previousTime = -1;
          for (const [frameIndex, frame] of frames.entries()) {
            const frameWhere = `${where}.tr.${nodeId}.${property}[${frameIndex}]`;
            if (!frame || typeof frame !== 'object' || Array.isArray(frame) || Object.getPrototypeOf(frame) !== Object.prototype) throw new Error(`${frameWhere} deve ser um objeto.`);
            rejectUnknownFields(frame, new Set(['t', 'v', 'e']), frameWhere);
            if (!finiteNumber(frame.t, 0, clip.dur) || frame.t <= previousTime) throw new Error(`${frameWhere}.t deve estar em ordem crescente entre 0 e a duração.`);
            previousTime = frame.t;
            if (property === 'fill') {
              if (!validColor(frame.v)) throw new Error(`${frameWhere}.v deve ser uma cor #RRGGBB.`);
            } else {
              const ranges = { x: [-100_000, 100_000], y: [-100_000, 100_000], w: [0.01, 100_000], h: [0.01, 100_000], rot: [-360, 360], op: [0, 1], r: [0, 100_000], s: [0.01, 100] };
              if (!finiteNumber(frame.v, ...ranges[property])) throw new Error(`${frameWhere}.v tem um valor inválido para ${property}.`);
            }
            if (frame.e !== undefined && (typeof frame.e !== 'string' || !easing.test(frame.e))) throw new Error(`${frameWhere}.e contém uma curva de suavização inválida.`);
          }
        }
      }
    }
    if (anim.cur !== undefined && anim.cur !== null && (typeof anim.cur !== 'string' || !clipIds.has(anim.cur))) throw new Error('anim.cur deve ser null ou o id de uma animação existente.');
  }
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
  project.nodes.forEach((node, index) => validateNode(node, index, ids));
  const nodesById = new Map(project.nodes.map((node) => [node.id, node]));
  for (const [index, node] of project.nodes.entries()) {
    if (node.parent && !ids.has(node.parent)) throw new Error(`O nó ${index + 1} aponta para um parent inexistente (${node.parent}).`);
    const visited = new Set([node.id]);
    let parentId = node.parent;
    while (parentId) {
      if (visited.has(parentId)) throw new Error(`A hierarquia do nó ${index + 1} contém um ciclo de parents (${parentId}).`);
      visited.add(parentId);
      parentId = nodesById.get(parentId)?.parent || null;
    }
  }
  return JSON.parse(serialized);
}

export const EDITOR_PROJECT_LIMIT_BYTES = MAX_PROJECT_BYTES;
export const EDITOR_PROJECT_NODE_TYPES = NODE_TYPES;
