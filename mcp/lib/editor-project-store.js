import { normalizeEditorProject } from './editor-project.js';

class EditorProjectStoreError extends Error {
  constructor(message, status = 503) { super(message); this.name = 'EditorProjectStoreError'; this.status = status; }
}

function config() {
  const url = String(process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const key = process.env.SUPABASE_PUBLISHABLE_KEY || '';
  if (!url || !key) throw new EditorProjectStoreError('O armazenamento MCP de projetos não está configurado.');
  return { url, key };
}

async function rpc(name, args) {
  const { url, key } = config();
  let response;
  try {
    response = await fetch(`${url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: key, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(8_000)
    });
  } catch {
    throw new EditorProjectStoreError('O armazenamento de projetos do MCP está temporariamente indisponível.');
  }
  const text = await response.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!response.ok) {
    const message = String(data?.message || '');
    if (message.includes('invalid_mcp_key')) throw new EditorProjectStoreError('A chave pessoal foi revogada ou expirou.', 401);
    if (message.includes('project_not_shared')) throw new EditorProjectStoreError('O projeto não está compartilhado com o MCP. Abra-o no DraftLab e permita o acesso do MCP.', 404);
    if (message.includes('pending_edit_not_applied')) throw new EditorProjectStoreError('Há uma edição anterior aguardando sincronização no DraftLab.', 409);
    if (message.includes('project_revision_conflict')) throw new EditorProjectStoreError('O projeto mudou depois da leitura da IA. Leia a versão atual antes de tentar editar novamente.', 409);
    if (message.includes('invalid_project')) throw new EditorProjectStoreError('O projeto enviado não passou pela validação de segurança.', 400);
    throw new EditorProjectStoreError('Não foi possível acessar o projeto compartilhado.');
  }
  return data;
}

export async function listEditorProjects(tokenHash) {
  return await rpc('mcp_editor_list_projects', { p_token_hash: tokenHash }) || [];
}

export async function getEditorProject(tokenHash, projectId) {
  return rpc('mcp_editor_get_project', { p_token_hash: tokenHash, p_project_id: projectId });
}

export async function publishEditorProject(tokenHash, projectId, input) {
  let project;
  try { project = normalizeEditorProject(input, projectId); }
  catch (error) { throw new EditorProjectStoreError(error.message, 400); }
  const result = await rpc('mcp_editor_publish_project', { p_token_hash: tokenHash, p_project_id: projectId, p_project: project });
  if (!result) throw new EditorProjectStoreError('Há uma edição da IA aguardando sincronização; o DraftLab precisa recebê-la antes de publicar novas alterações.', 409);
  return result;
}

export async function queueEditorProjectEdit(tokenHash, projectId, expectedRevision, input) {
  let project;
  try { project = normalizeEditorProject(input, projectId); }
  catch (error) { throw new EditorProjectStoreError(error.message, 400); }
  return rpc('mcp_editor_queue_project_edit', { p_token_hash: tokenHash, p_project_id: projectId, p_expected_revision: expectedRevision, p_project: project });
}

export async function acknowledgeEditorProjectEdit(tokenHash, projectId, revision) {
  return rpc('mcp_editor_ack_project_edit', { p_token_hash: tokenHash, p_project_id: projectId, p_revision: revision });
}

export async function unshareEditorProject(tokenHash, projectId) {
  return rpc('mcp_editor_unshare_project', { p_token_hash: tokenHash, p_project_id: projectId });
}

export async function reportEditorHeartbeat(tokenHash, projectId, error = null) {
  return rpc('mcp_editor_heartbeat', {
    p_token_hash: tokenHash,
    p_project_id: projectId,
    p_error: typeof error === 'string' ? error.slice(0, 300) : null
  });
}

export { EditorProjectStoreError };
