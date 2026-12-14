const escapeXml = (value) => String(value).replace(/[&<>"']/g, (ch) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'
}[ch]));

const COLOR_PROPS = new Set([
  'BackgroundColor3', 'BorderColor3', 'TextColor3', 'PlaceholderColor3',
  'ImageColor3', 'ScrollBarImageColor3', 'Color', 'GroupColor3', 'Ambient',
  'LightColor', 'VideoColor3'
]);
const BOOL_PROPS = new Set([
  'Enabled', 'Visible', 'ResetOnSpawn', 'IgnoreGuiInset', 'Active', 'Selectable',
  'ClipsDescendants', 'TextWrapped', 'TextScaled', 'RichText', 'AutoButtonColor',
  'Modal', 'ClearTextOnFocus', 'MultiLine', 'TextEditable', 'ScrollingEnabled',
  'Wraps', 'Animated', 'Circular', 'TouchInputEnabled', 'GamepadInputEnabled',
  'ScrollWheelInputEnabled', 'FillEmptySpaceColumns', 'FillEmptySpaceRows', 'Looped'
]);
const INT_PROPS = new Set([
  'DisplayOrder', 'BorderSizePixel', 'ZIndex', 'LayoutOrder', 'TextSize',
  'ScrollBarThickness', 'FillDirectionMaxCells', 'MinTextSize', 'MaxTextSize',
  'CursorPosition'
]);
const FLOAT_PROPS = new Set([
  'BackgroundTransparency', 'TextTransparency', 'ImageTransparency',
  'ScrollBarImageTransparency', 'GroupTransparency', 'LightInfluence',
  'MaxDistance', 'PixelsPerStud', 'HoldDuration', 'MaxActivationDistance',
  'Volume', 'TimePosition', 'PlaybackSpeed', 'Thickness', 'Transparency',
  'Rotation', 'TweenTime', 'Scale', 'AspectRatio'
]);
const STRING_PROPS = new Set([
  'Text', 'PlaceholderText', 'ActionText', 'ObjectText', 'Name'
]);
const CONTENT_PROPS = new Set(['Image', 'Video', 'CursorIcon']);
const VECTOR2_PROPS = new Set(['AnchorPoint', 'CanvasPosition', 'ImageRectOffset', 'ImageRectSize', 'MinSize', 'MaxSize']);
const VECTOR3_PROPS = new Set(['StudsOffset', 'ExtentsOffset', 'LightDirection']);
const UDIM_PROPS = new Set(['Padding', 'PaddingTop', 'PaddingBottom', 'PaddingLeft', 'PaddingRight', 'CornerRadius']);
const UDIM2_PROPS = new Set(['Size', 'Position', 'CanvasSize', 'CellSize', 'CellPadding', 'TileSize']);
const ENUMS = {
  ZIndexBehavior: { Sibling: 1, Global: 0 },
  ScaleType: { Stretch: 0, Slice: 1, Tile: 2, Fit: 3, Crop: 4 },
  Font: { Legacy: 0, Arial: 1, ArialBold: 2, SourceSans: 3, SourceSansBold: 4, Gotham: 5, GothamBold: 6, GothamBlack: 7, Roboto: 8, RobotoMono: 9, Code: 10, Fantasy: 11 },
  TextXAlignment: { Left: 0, Center: 1, Right: 2 },
  TextYAlignment: { Top: 0, Center: 1, Bottom: 2 },
  FillDirection: { Horizontal: 0, Vertical: 1 },
  HorizontalAlignment: { Left: 0, Center: 1, Right: 2 },
  VerticalAlignment: { Top: 0, Center: 1, Bottom: 2 },
  SortOrder: { Name: 0, Custom: 1, LayoutOrder: 2 },
  ApplyStrokeMode: { Contextual: 0, Border: 1 },
  LineJoinMode: { Round: 0, Bevel: 1, Miter: 2 },
  BorderStrokePosition: { Outer: 0, Center: 1, Inner: 2 },
  DominantAxis: { Width: 0, Height: 1 },
  AutomaticCanvasSize: { None: 0, X: 1, Y: 2, XY: 3 },
  ScrollingDirection: { X: 1, Y: 2, XY: 4 },
  ElasticBehavior: { WhenScrollable: 0, Always: 1, Never: 2 },
  Face: { Right: 0, Top: 1, Back: 2, Left: 3, Bottom: 4, Front: 5 }
};

export const CLASS_CATALOG = [
  ['ScreenGui', 'Interface raiz para UI 2D do jogador.'],
  ['Frame', 'Contêiner retangular básico para elementos de interface.'],
  ['ScrollingFrame', 'Contêiner com área rolável.'],
  ['CanvasGroup', 'Contêiner que aplica transparência de grupo.'],
  ['TextLabel', 'Texto não interativo.'],
  ['TextButton', 'Botão com texto.'],
  ['TextBox', 'Campo de texto editável.'],
  ['ImageLabel', 'Imagem não interativa.'],
  ['ImageButton', 'Botão baseado em imagem.'],
  ['ViewportFrame', 'Janela de visualização 3D.'],
  ['VideoFrame', 'Reprodutor de vídeo.'],
  ['UIListLayout', 'Organiza os filhos em lista.'],
  ['UIGridLayout', 'Organiza os filhos em grade.'],
  ['UIPageLayout', 'Organiza os filhos como páginas.'],
  ['UITableLayout', 'Organiza os filhos em linhas e colunas.'],
  ['UIPadding', 'Aplica espaçamento interno.'],
  ['UICorner', 'Arredonda os cantos do objeto pai.'],
  ['UIStroke', 'Aplica contorno ao objeto pai.'],
  ['UIGradient', 'Aplica gradiente ao objeto pai.'],
  ['UIScale', 'Escala o objeto pai.'],
  ['UIAspectRatioConstraint', 'Mantém uma proporção entre largura e altura.'],
  ['UISizeConstraint', 'Limita o tamanho mínimo e máximo.'],
  ['UITextSizeConstraint', 'Limita o tamanho do texto.'],
  ['UIFlexItem', 'Define comportamento flexível em layouts compatíveis.']
].map(([name, description]) => ({ name, description }));

const GUI_CLASSES = new Set([
  'ScreenGui', 'Frame', 'ScrollingFrame', 'CanvasGroup', 'TextLabel', 'TextButton',
  'TextBox', 'ImageLabel', 'ImageButton', 'ViewportFrame', 'VideoFrame'
]);
const DECORATOR_CLASSES = new Set(CLASS_CATALOG.map((x) => x.name).filter((x) => x.startsWith('UI')));
const CONTAINER_CLASSES = new Set(['ScreenGui', ...[...GUI_CLASSES].filter((x) => x !== 'ScreenGui')]);
const SUPPORTED = new Set(CLASS_CATALOG.map((x) => x.name));
const MAX_NODES = 200;
const MAX_DEPTH = 20;

function num(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${label} deve ser número finito.`);
  return String(value);
}
function attr(name, value) { return `<${name}>${value}</${name}>`; }
function scalarProperty(name, value) {
  if (BOOL_PROPS.has(name)) {
    if (typeof value !== 'boolean') throw new Error(`${name} deve ser booleano.`);
    return `<bool name="${name}">${value}</bool>`;
  }
  if (INT_PROPS.has(name)) {
    if (!Number.isInteger(value)) throw new Error(`${name} deve ser inteiro.`);
    return `<int name="${name}">${value}</int>`;
  }
  if (FLOAT_PROPS.has(name)) return `<float name="${name}">${num(value, name)}</float>`;
  if (STRING_PROPS.has(name)) {
    if (typeof value !== 'string') throw new Error(`${name} deve ser texto.`);
    return `<string name="${name}">${escapeXml(value)}</string>`;
  }
  if (CONTENT_PROPS.has(name)) {
    if (typeof value !== 'string') throw new Error(`${name} deve ser texto.`);
    const url = value.trim();
    if (url && !/^(rbxassetid:\/\/\d+|https:\/\/[^\s<>]+)$/.test(url)) throw new Error(`${name} deve ser um rbxassetid:// válido ou uma URL HTTPS.`);
    return `<Content name="${name}"><url>${escapeXml(url)}</url></Content>`;
  }
  if (COLOR_PROPS.has(name)) {
    if (typeof value !== 'string' || !/^#[\da-f]{6}$/i.test(value)) throw new Error(`${name} deve ser uma cor hexadecimal #RRGGBB.`);
    const r = parseInt(value.slice(1, 3), 16) / 255, g = parseInt(value.slice(3, 5), 16) / 255, b = parseInt(value.slice(5, 7), 16) / 255;
    return `<Color3 name="${name}">${attr('R', r)}${attr('G', g)}${attr('B', b)}</Color3>`;
  }
  if (ENUMS[name]) {
    const token = typeof value === 'string' ? ENUMS[name][value] : value;
    if (!Number.isInteger(token) || !Object.values(ENUMS[name]).includes(token)) throw new Error(`${name} tem enum inválido.`);
    return `<token name="${name}">${token}</token>`;
  }
  if (UDIM2_PROPS.has(name)) {
    if (!value || typeof value !== 'object') throw new Error(`${name} deve ter xScale, xOffset, yScale e yOffset.`);
    return `<UDim2 name="${name}">${attr('XS', num(value.xScale, `${name}.xScale`))}${attr('XO', num(value.xOffset, `${name}.xOffset`))}${attr('YS', num(value.yScale, `${name}.yScale`))}${attr('YO', num(value.yOffset, `${name}.yOffset`))}</UDim2>`;
  }
  if (UDIM_PROPS.has(name)) {
    if (!value || typeof value !== 'object') throw new Error(`${name} deve ter scale e offset.`);
    return `<UDim name="${name}">${attr('S', num(value.scale, `${name}.scale`))}${attr('O', num(value.offset, `${name}.offset`))}</UDim>`;
  }
  if (VECTOR2_PROPS.has(name)) {
    if (!value || typeof value !== 'object') throw new Error(`${name} deve ter x e y.`);
    const x = value.x ?? value.X, y = value.y ?? value.Y;
    return `<Vector2 name="${name}">${attr('X', num(x, `${name}.x`))}${attr('Y', num(y, `${name}.y`))}</Vector2>`;
  }
  if (VECTOR3_PROPS.has(name)) {
    if (!value || typeof value !== 'object') throw new Error(`${name} deve ter x, y e z.`);
    const x = value.x ?? value.X, y = value.y ?? value.Y, z = value.z ?? value.Z;
    return `<Vector3 name="${name}">${attr('X', num(x, `${name}.x`))}${attr('Y', num(y, `${name}.y`))}${attr('Z', num(z, `${name}.z`))}</Vector3>`;
  }
  throw new Error(`Propriedade não suportada: ${name}.`);
}

function propertiesFor(className, name, properties = {}) {
  if (!properties || typeof properties !== 'object' || Array.isArray(properties)) throw new Error(`properties de ${name} deve ser um objeto.`);
  const props = { Name: name, ...properties };
  const tags = [];
  for (const [key, value] of Object.entries(props)) {
    if (key === 'Name') tags.push(`<string name="Name">${escapeXml(String(value))}</string>`);
    else tags.push(scalarProperty(key, value));
  }
  if (className === 'TextLabel' || className === 'TextButton' || className === 'TextBox') {
    if (!Object.hasOwn(props, 'Text')) tags.push('<string name="Text"></string>');
  }
  return tags;
}

function normalizeNode(node, depth, count) {
  if (depth > MAX_DEPTH) throw new Error(`A hierarquia excede ${MAX_DEPTH} níveis.`);
  if (!node || typeof node !== 'object' || Array.isArray(node)) throw new Error('Cada elemento deve ser um objeto JSON.');
  if (!SUPPORTED.has(node.className) || node.className === 'ScreenGui') throw new Error(`Classe não suportada como filho: ${node.className}.`);
  count.value++;
  if (count.value > MAX_NODES) throw new Error(`O projeto excede ${MAX_NODES} elementos.`);
  const name = typeof node.name === 'string' && node.name.trim() ? node.name.trim() : node.className;
  const children = node.children ?? [];
  if (!Array.isArray(children)) throw new Error(`children de ${name} deve ser uma lista.`);
  if (children.length && !CONTAINER_CLASSES.has(node.className)) throw new Error(`${node.className} não aceita filhos.`);
  const normalized = { className: node.className, name, propertiesFor: propertiesFor(node.className, name, node.properties || {}), children: [] };
  normalized.children = children.map((child) => normalizeNode(child, depth + 1, count));
  return normalized;
}

export function createRbxmx(project) {
  if (!project || typeof project !== 'object' || Array.isArray(project)) throw new Error('Envie um objeto JSON com name e elements.');
  const projectName = typeof project.name === 'string' && project.name.trim() ? project.name.trim() : 'DraftLab';
  const elements = project.elements ?? [];
  if (!Array.isArray(elements)) throw new Error('elements deve ser uma lista.');
  const count = { value: 0 };
  const children = elements.map((node) => normalizeNode(node, 1, count));
  const rootProps = propertiesFor('ScreenGui', projectName, {
    ResetOnSpawn: false,
    IgnoreGuiInset: true,
    ...(project.screenGuiProperties || {})
  });
  let referent = 0;
  const item = (className, props, nested, id) => `<Item class="${className}" referent="RBX${id}"><Properties>${props.join('')}</Properties>${nested.join('')}</Item>`;
  const serialize = (node) => {
    const id = referent++;
    const nested = node.children.map(serialize);
    return item(node.className, node.propertiesFor, nested, id);
  };
  const rootId = referent++;
  const screen = item('ScreenGui', rootProps, children.map(serialize), rootId);
  return `<?xml version="1.0" encoding="utf-8"?>\n<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">\n${screen}\n</roblox>`;
}
