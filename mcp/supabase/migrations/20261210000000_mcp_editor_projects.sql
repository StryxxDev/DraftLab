create table if not exists public.mcp_editor_projects (
  id uuid primary key default gen_random_uuid(),
  owner_token_id uuid not null references public.mcp_access_tokens(id) on delete cascade,
  editor_project_id text not null,
  project_data jsonb not null,
  revision bigint not null default 1,
  pending_data jsonb,
  pending_revision bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_token_id, editor_project_id),
  check (octet_length(project_data::text) <= 1000000),
  check (pending_data is null or octet_length(pending_data::text) <= 1000000)
);

create index if not exists mcp_editor_projects_owner_updated_idx
  on public.mcp_editor_projects (owner_token_id, updated_at desc);

create or replace function public.mcp_editor_purge_revoked_token_projects()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.revoked_at is null and new.revoked_at is not null then
    delete from public.mcp_editor_projects where owner_token_id = new.id;
  end if;
  return new;
end;
$$;

revoke all on function public.mcp_editor_purge_revoked_token_projects() from public, anon, authenticated;
drop trigger if exists mcp_editor_purge_revoked_token_projects on public.mcp_access_tokens;
create trigger mcp_editor_purge_revoked_token_projects
  after update of revoked_at on public.mcp_access_tokens
  for each row execute function public.mcp_editor_purge_revoked_token_projects();

alter table public.mcp_editor_projects enable row level security;
revoke all on table public.mcp_editor_projects from public, anon, authenticated;

create or replace function public.mcp_editor_owner_id(p_token_hash text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner_id uuid;
begin
  select id into v_owner_id
  from public.mcp_access_tokens
  where token_hash = p_token_hash
    and revoked_at is null
    and expires_at > now();
  if v_owner_id is null then
    raise exception using errcode = '28000', message = 'invalid_mcp_key';
  end if;
  return v_owner_id;
end;
$$;

revoke all on function public.mcp_editor_owner_id(text) from public, anon, authenticated;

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
  insert into public.mcp_editor_projects (owner_token_id, editor_project_id, project_data)
  values (v_owner_id, p_project_id, p_project)
  on conflict (owner_token_id, editor_project_id) do update
    set project_data = excluded.project_data,
        revision = public.mcp_editor_projects.revision + 1,
        updated_at = now()
    where public.mcp_editor_projects.pending_revision is null
  returning jsonb_build_object('revision', revision, 'updatedAt', updated_at) into v_result;
  return v_result;
end;
$$;

create or replace function public.mcp_editor_queue_project_edit(p_token_hash text, p_project_id text, p_project jsonb)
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
    or jsonb_typeof(p_project) <> 'object'
    or (p_project->>'id') is distinct from p_project_id
    or jsonb_typeof(p_project->'nodes') <> 'array'
    or octet_length(p_project::text) > 1000000 then
    raise exception using errcode = '22023', message = 'invalid_project';
  end if;
  select * into v_row from public.mcp_editor_projects
  where owner_token_id = v_owner_id and editor_project_id = p_project_id
  for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'project_not_shared';
  end if;
  if v_row.pending_revision is not null then
    raise exception using errcode = '55000', message = 'pending_edit_not_applied';
  end if;
  v_next_revision := v_row.revision + 1;
  update public.mcp_editor_projects
    set pending_data = p_project, pending_revision = v_next_revision, updated_at = now()
    where id = v_row.id;
  return jsonb_build_object('pendingRevision', v_next_revision, 'projectId', p_project_id);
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
        updated_at = now()
    where owner_token_id = v_owner_id
      and editor_project_id = p_project_id
      and pending_revision = p_revision;
  return found;
end;
$$;

create or replace function public.mcp_editor_unshare_project(p_token_hash text, p_project_id text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner_id uuid := public.mcp_editor_owner_id(p_token_hash);
begin
  delete from public.mcp_editor_projects
  where owner_token_id = v_owner_id and editor_project_id = p_project_id;
  return found;
end;
$$;

revoke all on function public.mcp_editor_list_projects(text) from public;
revoke all on function public.mcp_editor_get_project(text, text) from public;
revoke all on function public.mcp_editor_publish_project(text, text, jsonb) from public;
revoke all on function public.mcp_editor_queue_project_edit(text, text, jsonb) from public;
revoke all on function public.mcp_editor_ack_project_edit(text, text, bigint) from public;
revoke all on function public.mcp_editor_unshare_project(text, text) from public;
grant execute on function public.mcp_editor_list_projects(text) to anon, authenticated;
grant execute on function public.mcp_editor_get_project(text, text) to anon, authenticated;
grant execute on function public.mcp_editor_publish_project(text, text, jsonb) to anon, authenticated;
grant execute on function public.mcp_editor_queue_project_edit(text, text, jsonb) to anon, authenticated;
grant execute on function public.mcp_editor_ack_project_edit(text, text, bigint) to anon, authenticated;
grant execute on function public.mcp_editor_unshare_project(text, text) to anon, authenticated;
