import { verifyDraftLabAccessToken } from '../../../lib/oauth.js';
import { normalizeEditorProject } from '../../../lib/editor-project.js';
import {
  acknowledgeEditorProjectEdit,
  getEditorProject,
  listEditorProjects,
  publishEditorProject,
  reportEditorHeartbeat,
  unshareEditorProject,
  EditorProjectStoreError
} from '../../../lib/editor-project-store.js';

export const config = { api: { bodyParser: { sizeLimit: '1mb' } } };

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

function bearer(req) {
  return /^Bearer\s+(.+)$/i.exec(String(req.headers.authorization || ''))?.[1] || '';
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') { res.statusCode = 204; res.end(); return; }

  const suppliedToken = bearer(req);
  if (!suppliedToken) { sendJson(res, 401, { error: 'missing_bearer_token' }); return; }
  let access;
  try { access = await verifyDraftLabAccessToken(suppliedToken); }
  catch { sendJson(res, 503, { error: 'authentication_unavailable' }); return; }
  if (!access) { sendJson(res, 401, { error: 'invalid_bearer_token' }); return; }
  if (!access.keyHash) { sendJson(res, 403, { error: 'personal_key_required', message: 'Use uma chave pessoal DraftLab para sincronizar projetos.' }); return; }

  const path = Array.isArray(req.query?.path) ? req.query.path : String(req.query?.path || '').split('/').filter(Boolean);
  try {
    if (path.length === 1 && path[0] === 'projects' && req.method === 'GET') {
      sendJson(res, 200, { projects: await listEditorProjects(access.keyHash) });
      return;
    }
    if (path.length === 1 && path[0] === 'projects' && req.method === 'POST') {
      const project = normalizeEditorProject(req.body?.project);
      const result = await publishEditorProject(access.keyHash, project.id, project);
      sendJson(res, 200, result);
      return;
    }
    if (path.length === 2 && path[0] === 'projects' && req.method === 'GET') {
      const projectId = path[1];
      const result = await getEditorProject(access.keyHash, projectId);
      if (!result) { sendJson(res, 404, { error: 'project_not_shared' }); return; }
      sendJson(res, 200, result);
      return;
    }
    if (path.length === 3 && path[0] === 'projects' && path[2] === 'heartbeat' && req.method === 'POST') {
      const error = typeof req.body?.error === 'string' ? req.body.error.slice(0, 300) : null;
      const recorded = await reportEditorHeartbeat(access.keyHash, path[1], error);
      sendJson(res, recorded ? 200 : 404, { recorded: !!recorded });
      return;
    }
    if (path.length === 3 && path[0] === 'projects' && path[2] === 'ack' && req.method === 'POST') {
      const revision = Number(req.body?.revision);
      if (!Number.isSafeInteger(revision) || revision < 1) { sendJson(res, 400, { error: 'invalid_revision' }); return; }
      const acknowledged = await acknowledgeEditorProjectEdit(access.keyHash, path[1], revision);
      sendJson(res, acknowledged ? 200 : 409, { acknowledged: !!acknowledged });
      return;
    }
    if (path.length === 2 && path[0] === 'projects' && req.method === 'DELETE') {
      const removed = await unshareEditorProject(access.keyHash, path[1]);
      sendJson(res, 200, { unshared: !!removed });
      return;
    }
    res.setHeader('Allow', 'GET, POST, DELETE, OPTIONS');
    sendJson(res, 404, { error: 'not_found' });
  } catch (error) {
    if (error instanceof EditorProjectStoreError) {
      sendJson(res, error.status, { error: error.message });
      return;
    }
    sendJson(res, 400, { error: 'invalid_project_request' });
  }
}
