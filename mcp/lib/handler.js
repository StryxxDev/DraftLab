import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { verifyDraftLabAccessToken, MCP_RESOURCE_URL } from './oauth.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { CLASS_CATALOG, createRbxmx } from './rbxmx.js';
import { normalizeEditorProject } from './editor-project.js';
import { listEditorProjects, getEditorProject, queueEditorProjectEdit, EditorProjectStoreError } from './editor-project-store.js';

const MAX_BODY_BYTES = 1_100_000;

function createServer(ownerTokenHash = null) {
  const server = new McpServer({
    name: 'draftlab',
    version: '1.0.0'
  });

  server.registerTool('draftlab_class_catalog', {
    title: 'Catálogo de classes do DraftLab',
    description: 'Lista as classes de UI Roblox que o exportador MCP do DraftLab sabe gerar como RBXMX.',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    inputSchema: {}
  }, async () => ({
    content: [{ type: 'text', text: JSON.stringify(CLASS_CATALOG, null, 2) }]
  }));

  server.registerTool('draftlab_export_rbxmx', {
    title: 'Exportar interface como RBXMX',
    description: 'Gera XML RBXMX importável no Roblox Studio a partir de um projeto UI JSON. Use ScreenGui como raiz implícita; informe elementos em elements. A resposta contém o conteúdo completo do arquivo DraftLab_UI.rbxmx.',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    inputSchema: {
      projectJson: z.string().min(2).max(1_000_000).describe('JSON: {"name":"Meu HUD","screenGuiProperties":{},"elements":[{"className":"Frame","name":"Painel","properties":{"Size":{"xScale":0,"xOffset":320,"yScale":0,"yOffset":180},"BackgroundColor3":"#202840"},"children":[]}]}')
    }
  }, async ({ projectJson }) => {
    try {
      const project = JSON.parse(projectJson);
      const xml = createRbxmx(project);
      return {
        content: [{ type: 'text', text: xml }],
        structuredContent: { filename: 'DraftLab_UI.rbxmx', mimeType: 'application/xml', xml }
      };
    } catch (error) {
      return {
        isError: true,
        content: [{ type: 'text', text: `Não foi possível exportar RBXMX: ${error?.message || 'JSON inválido.'}` }]
      };
    }
  });

  server.registerTool('draftlab_project_schema', {
    title: 'Formato de projeto UI do DraftLab',
    description: 'Retorna as regras e exemplos para montar um projeto que pode ser convertido para RBXMX pelo DraftLab.',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    inputSchema: {}
  }, async () => ({
    content: [{
      type: 'text',
      text: JSON.stringify({
        root: 'ScreenGui implícito; não coloque ScreenGui dentro de elements.',
        node: { className: 'Classe Roblox suportada', name: 'Nome no Explorer', properties: 'Propriedades nativas tipadas', children: 'Lista opcional de objetos filhos' },
        propertyFormats: {
          color3: '#RRGGBB',
          UDim: { scale: 0, offset: 12 },
          UDim2: { xScale: 0, xOffset: 320, yScale: 0, yOffset: 180 },
          Vector2: { x: 0.5, y: 0.5 },
          Vector3: { x: 0, y: 3, z: 0 },
          Enum: 'Nome do item, por exemplo Crop ou Horizontal',
          Image: 'rbxassetid://123456789'
        },
        limits: { maxElements: 200, maxDepth: 20, maxInputCharacters: 1_000_000 },
        example: {
          name: 'HUD',
          screenGuiProperties: { ResetOnSpawn: false, IgnoreGuiInset: true },
          elements: [{
            className: 'Frame', name: 'Painel',
            properties: { Size: { xScale: 0, xOffset: 320, yScale: 0, yOffset: 180 }, Position: { xScale: 0.5, xOffset: -160, yScale: 0, yOffset: -90 }, BackgroundColor3: '#202840' },
            children: [{ className: 'TextLabel', name: 'Título', properties: { Text: 'Olá, Roblox!', TextSize: 24, TextColor3: '#FFFFFF', BackgroundTransparency: 1, Size: { xScale: 1, xOffset: 0, yScale: 0, yOffset: 48 } } }]
          }]
        }
      }, null, 2)
    }]
  }));

  server.registerTool('draftlab_editor_projects', {
    title: 'Projetos compartilhados com o DraftLab MCP',
    description: 'Lista somente os projetos que o usuário compartilhou explicitamente com o MCP dentro do DraftLab.',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    inputSchema: {}
  }, async () => {
    if (!ownerTokenHash) return { isError: true, content: [{ type: 'text', text: 'Esta conexão não está vinculada a uma chave pessoal. No DraftLab, crie uma chave pessoal e compartilhe o projeto atual com o MCP.' }] };
    try {
      const projects = await listEditorProjects(ownerTokenHash);
      return { content: [{ type: 'text', text: JSON.stringify(projects, null, 2) }], structuredContent: { projects } };
    } catch (error) {
      return { isError: true, content: [{ type: 'text', text: error instanceof EditorProjectStoreError ? error.message : 'Não foi possível listar os projetos compartilhados.' }] };
    }
  });

  server.registerTool('draftlab_editor_read_project', {
    title: 'Ler projeto compartilhado do DraftLab',
    description: 'Lê o conteúdo atual de um projeto que o usuário compartilhou com o MCP. Inclui os elementos nativos do editor DraftLab e uma revisão pendente, se houver.',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    inputSchema: { projectId: z.string().min(1).max(80).describe('ID retornado por draftlab_editor_projects') }
  }, async ({ projectId }) => {
    if (!ownerTokenHash) return { isError: true, content: [{ type: 'text', text: 'Esta conexão não está vinculada a uma chave pessoal.' }] };
    try {
      const state = await getEditorProject(ownerTokenHash, projectId);
      if (!state) return { isError: true, content: [{ type: 'text', text: 'Projeto não compartilhado ou removido.' }] };
      const project = state.pendingProject || state.project;
      return { content: [{ type: 'text', text: JSON.stringify({ revision: state.pendingRevision || state.revision, pending: !!state.pendingProject, project }, null, 2) }], structuredContent: { revision: state.pendingRevision || state.revision, pending: !!state.pendingProject, project } };
    } catch (error) {
      return { isError: true, content: [{ type: 'text', text: error instanceof EditorProjectStoreError ? error.message : 'Não foi possível ler o projeto compartilhado.' }] };
    }
  });

  server.registerTool('draftlab_editor_replace_project', {
    title: 'Editar projeto no DraftLab',
    description: 'Enfileira uma substituição validada do conteúdo de um projeto compartilhado. O DraftLab aplica a alteração quando estiver aberto e sincronizado. Leia primeiro o projeto e preserve os elementos que não devem mudar. O usuário pode interromper o compartilhamento a qualquer momento.',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    inputSchema: {
      projectId: z.string().min(1).max(80).describe('ID retornado por draftlab_editor_projects'),
      expectedRevision: z.number().int().min(1).describe('Revisão lida imediatamente antes desta edição; evita sobrescrever mudanças mais recentes'),
      projectJson: z.string().min(2).max(900_000).describe('JSON completo do projeto DraftLab, incluindo id, name e nodes; baseado na versão de draftlab_editor_read_project')
    }
  }, async ({ projectId, expectedRevision, projectJson }) => {
    if (!ownerTokenHash) return { isError: true, content: [{ type: 'text', text: 'Esta conexão não está vinculada a uma chave pessoal.' }] };
    try {
      const project = normalizeEditorProject(projectJson, projectId);
      const result = await queueEditorProjectEdit(ownerTokenHash, projectId, expectedRevision, project);
      return { content: [{ type: 'text', text: `Edição enfileirada. Abra ou retorne ao DraftLab; a revisão ${result.pendingRevision} será aplicada ao projeto ${project.name}.` }], structuredContent: { ...result, projectName: project.name, queued: true } };
    } catch (error) {
      return { isError: true, content: [{ type: 'text', text: error instanceof EditorProjectStoreError ? error.message : error.message || 'Não foi possível enfileirar a edição.' }] };
    }
  });

  return server;
}

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-Id');
  res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id, Mcp-Protocol-Version, WWW-Authenticate');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method === 'OPTIONS') { res.statusCode = 204; res.end(); return; }
  if (req.method !== 'POST' && req.method !== 'GET') { res.statusCode = 405; res.setHeader('Allow', 'GET, POST, OPTIONS'); res.end(); return; }

  const expectedToken = process.env.MCP_BEARER_TOKEN;
  if (!expectedToken && process.env.NODE_ENV === 'production') {
    sendJson(res, 503, { error: 'MCP_BEARER_TOKEN precisa ser configurado antes de expor o servidor.' });
    return;
  }
  const match = /^Bearer (.+)$/i.exec(String(req.headers.authorization || ''));
  let access = null;
  try {
    access = !expectedToken && process.env.NODE_ENV !== 'production' ? { keyHash: null } : match && await verifyDraftLabAccessToken(match[1], expectedToken || undefined);
  } catch {
    sendJson(res, 503, { error: 'Serviço de autenticação MCP indisponível.' });
    return;
  }
  if (!access) {
    const invalid = match ? ', error="invalid_token"' : '';
    res.setHeader('WWW-Authenticate', `Bearer resource_metadata="${MCP_RESOURCE_URL.replace('/api/mcp', '/.well-known/oauth-protected-resource/api/mcp')}"${invalid}`);
    sendJson(res, 401, { error: 'Autorização Bearer inválida ou ausente.' });
    return;
  }
  if (req.method === 'GET') { res.statusCode = 405; res.setHeader('Allow', 'POST, OPTIONS'); res.end(); return; }

  const rawLength = Number(req.headers['content-length'] || 0);
  if (rawLength > MAX_BODY_BYTES) {
    sendJson(res, 413, { jsonrpc: '2.0', error: { code: -32600, message: 'Requisição muito grande.' }, id: null });
    return;
  }

  const server = createServer(access.keyHash || null);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
    res.on('close', () => { void transport.close(); void server.close(); });
  } catch (error) {
    console.error('DraftLab MCP request failed:', error);
    if (!res.headersSent) sendJson(res, 500, { jsonrpc: '2.0', error: { code: -32603, message: 'Erro interno no DraftLab MCP.' }, id: null });
    void transport.close();
    void server.close();
  }
}
