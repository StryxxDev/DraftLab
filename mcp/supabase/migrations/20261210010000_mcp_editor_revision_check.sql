drop function if exists public.mcp_editor_queue_project_edit(text, text, jsonb);

create or replace function public.mcp_editor_queue_project_edit(
  p_token_hash text,
  p_project_id text,
  p_expected_revision bigint,
  p_project jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner_id uuid := public.mcp_editor_owner_id(p_token_hash);
  v_row public.mcp_editor_projects%rowtype;
  v_next_revision bigint;
begin
  if p_project_id is null or length(p_project_id) > 80
    or p_expected_revision is null or p_expected_revision < 1
    or jsonb_typeof(p_project) <> 'object'
    or (p_project->>'id') is distinct from p_project_id
    or jsonb_typeof(p_project->'nodes') <> 'array'
    or octet_length(p_project::text) > 1000000 then
    raise exception using errcode = '22023', message = 'invalid_project';
  end if;
  select * into v_row
  from public.mcp_editor_projects
  where owner_token_id = v_owner_id and editor_project_id = p_project_id
  for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'project_not_shared';
  end if;
  if v_row.pending_revision is not null then
    raise exception using errcode = '55000', message = 'pending_edit_not_applied';
  end if;
  if v_row.revision <> p_expected_revision then
    raise exception using errcode = '40001', message = 'project_revision_conflict';
  end if;
  v_next_revision := v_row.revision + 1;
  update public.mcp_editor_projects
    set pending_data = p_project, pending_revision = v_next_revision, updated_at = now()
    where id = v_row.id;
  return jsonb_build_object('pendingRevision', v_next_revision, 'projectId', p_project_id);
end;
$$;

revoke all on function public.mcp_editor_queue_project_edit(text, text, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.mcp_editor_queue_project_edit(text, text, bigint, jsonb) to anon, authenticated;
