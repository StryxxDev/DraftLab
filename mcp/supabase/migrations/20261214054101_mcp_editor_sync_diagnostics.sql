alter table public.mcp_editor_projects
  add column if not exists editor_heartbeat_at timestamptz,
  add column if not exists last_synced_at timestamptz,
  add column if not exists last_applied_at timestamptz,
  add column if not exists pending_created_at timestamptz,
  add column if not exists last_sync_error text;

update public.mcp_editor_projects
set last_synced_at = coalesce(last_synced_at, created_at),
    pending_created_at = case when pending_revision is not null then coalesce(pending_created_at, updated_at) else null end;

create or replace function public.mcp_editor_list_projects(p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner_id uuid := public.mcp_editor_owner_id(p_token_hash);
  v_result jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', editor_project_id,
    'name', project_data->>'name',
    'revision', revision,
    'pending', pending_revision is not null,
    'pendingSince', pending_created_at,
    'pendingAgeSeconds', case when pending_created_at is null then null else greatest(0, floor(extract(epoch from (now() - pending_created_at)))::integer) end,
    'syncStatus', jsonb_build_object(
      'editorConnected', editor_heartbeat_at > now() - interval '20 seconds',
      'lastSeenAt', editor_heartbeat_at,
      'lastSyncedAt', last_synced_at,
      'lastAppliedAt', last_applied_at,
      'lastSyncError', last_sync_error
    ),
    'updatedAt', updated_at
  ) order by updated_at desc), '[]'::jsonb)
  into v_result
  from public.mcp_editor_projects
  where owner_token_id = v_owner_id;
  return v_result;
end;
$$;

create or replace function public.mcp_editor_get_project(p_token_hash text, p_project_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner_id uuid := public.mcp_editor_owner_id(p_token_hash);
  v_result jsonb;
begin
  select jsonb_build_object(
    'project', project_data,
    'revision', revision,
    'pendingProject', pending_data,
    'pendingRevision', pending_revision,
    'pendingSince', pending_created_at,
    'pendingAgeSeconds', case when pending_created_at is null then null else greatest(0, floor(extract(epoch from (now() - pending_created_at)))::integer) end,
    'syncStatus', jsonb_build_object(
      'editorConnected', editor_heartbeat_at > now() - interval '20 seconds',
      'lastSeenAt', editor_heartbeat_at,
      'lastSyncedAt', last_synced_at,
      'lastAppliedAt', last_applied_at,
      'lastSyncError', last_sync_error
    ),
    'updatedAt', updated_at
  ) into v_result
  from public.mcp_editor_projects
  where owner_token_id = v_owner_id and editor_project_id = p_project_id;
  return v_result;
end;
$$;

create or replace function public.mcp_editor_publish_project(p_token_hash text, p_project_id text, p_project jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner_id uuid := public.mcp_editor_owner_id(p_token_hash);
  v_result jsonb;
begin
  if p_project_id is null or length(p_project_id) > 80
    or jsonb_typeof(p_project) <> 'object'
    or (p_project->>'id') is distinct from p_project_id
    or jsonb_typeof(p_project->'nodes') <> 'array'
    or octet_length(p_project::text) > 1000000 then
    raise exception using errcode = '22023', message = 'invalid_project';
  end if;
  insert into public.mcp_editor_projects (owner_token_id, editor_project_id, project_data, last_synced_at, last_sync_error)
  values (v_owner_id, p_project_id, p_project, now(), null)
  on conflict (owner_token_id, editor_project_id) do update
    set project_data = excluded.project_data,
        revision = public.mcp_editor_projects.revision + 1,
        last_synced_at = now(),
        last_sync_error = null,
        updated_at = now()
    where public.mcp_editor_projects.pending_revision is null
  returning jsonb_build_object('revision', revision, 'updatedAt', updated_at, 'lastSyncedAt', last_synced_at) into v_result;
  return v_result;
end;
$$;

create or replace function public.mcp_editor_queue_project_edit(p_token_hash text, p_project_id text, p_expected_revision bigint, p_project jsonb)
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
  select * into v_row from public.mcp_editor_projects
  where owner_token_id = v_owner_id and editor_project_id = p_project_id
  for update;
  if not found then raise exception using errcode = 'P0002', message = 'project_not_shared'; end if;
  if v_row.pending_revision is not null then raise exception using errcode = '55000', message = 'pending_edit_not_applied'; end if;
  if v_row.revision <> p_expected_revision then raise exception using errcode = '40001', message = 'project_revision_conflict'; end if;
  v_next_revision := v_row.revision + 1;
  update public.mcp_editor_projects
    set pending_data = p_project, pending_revision = v_next_revision, pending_created_at = now(), updated_at = now()
    where id = v_row.id;
  return jsonb_build_object('pendingRevision', v_next_revision, 'pendingSince', now(), 'projectId', p_project_id);
end;
$$;

create or replace function public.mcp_editor_ack_project_edit(p_token_hash text, p_project_id text, p_revision bigint)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner_id uuid := public.mcp_editor_owner_id(p_token_hash);
begin
  update public.mcp_editor_projects
    set project_data = pending_data,
        revision = pending_revision,
        pending_data = null,
        pending_revision = null,
        pending_created_at = null,
        last_applied_at = now(),
        last_synced_at = now(),
        last_sync_error = null,
        updated_at = now()
    where owner_token_id = v_owner_id
      and editor_project_id = p_project_id
      and pending_revision = p_revision;
  return found;
end;
$$;

create or replace function public.mcp_editor_heartbeat(p_token_hash text, p_project_id text, p_error text default null)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner_id uuid := public.mcp_editor_owner_id(p_token_hash);
begin
  update public.mcp_editor_projects
    set editor_heartbeat_at = now(),
        last_sync_error = case
          when nullif(btrim(p_error), '') is not null then left(btrim(p_error), 300)
          when pending_revision is null then null
          else last_sync_error
        end
    where owner_token_id = v_owner_id and editor_project_id = p_project_id;
  return found;
end;
$$;

revoke all on function public.mcp_editor_heartbeat(text, text, text) from public, anon, authenticated;
grant execute on function public.mcp_editor_heartbeat(text, text, text) to anon, authenticated;
