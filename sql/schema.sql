-- ============================================================
--  QA Office Requests — full database setup
--  This is a copy of the 5 migrations already applied to Supabase
--  project besvswicmvfecwzmxrtx, in order. You do NOT need to run it
--  again there. Use it only to rebuild on a NEW, EMPTY project
--  (Supabase → SQL Editor → paste → Run).
-- ============================================================

-- ─────────── 1. qa_requests_schema ───────────
create extension if not exists pgcrypto with schema extensions;

create table public.staff (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  name       text not null check (length(name) between 1 and 120),
  role       text not null check (role in ('qa','oop')),
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.requests (
  id              uuid primary key default gen_random_uuid(),
  kind            text not null check (kind in ('SR','DR')),
  tracking_no     text unique,
  token_hash      text not null unique,          -- sha256 of the private tracking token (token itself is only emailed)
  finalize_hash   text,                          -- sha256 of one-time upload-finalize secret
  status          text not null default 'pending_upload'
                  check (status in ('pending_upload','pending_confirmation','received','in_progress',
                                    'for_president','signed','released','claimed','returned')),
  needs_president boolean not null default false,
  email           text not null check (length(email) <= 160),
  name            text not null check (length(name) between 1 and 120),
  position        text not null check (length(position) between 1 and 120),
  office          text not null check (length(office) between 1 and 120),
  purpose         text not null check (length(purpose) between 1 and 1000),
  choice          text check (choice in ('Review of documents','Request for activity/program evaluation','Documents for signature')),
  doc_type        text check (doc_type in ('Original copy','Photocopy','E-Copy','Link (Google Form)')),
  link            text check (link is null or link ~* '^https://(docs\.google\.com/forms/|forms\.gle/)[^\s<>"'']+$'),
  copies          text check (copies is null or length(copies) <= 20),
  specific        text check (specific is null or length(specific) <= 220),
  fiscal_year     text check (fiscal_year is null or fiscal_year ~ '^\d{4}(-\d{4})?$'),
  semester        text check (semester is null or semester in ('1st Semester','2nd Semester','Summer')),
  file_path       text,
  file_name       text,
  file_size       integer,
  record_path     text,      -- final copy kept for QA records only (never shown to requester)
  record_name     text,
  record_size     integer,
  claimed_by      text check (claimed_by is null or length(claimed_by) <= 120),
  created_at      timestamptz not null default now(),
  confirmed_at    timestamptz,
  confirm_expires timestamptz not null default now() + interval '24 hours',
  constraint sr_fields check (kind <> 'SR' or (choice is not null)),
  constraint dr_fields check (kind <> 'DR' or (doc_type is not null and copies is not null and specific is not null))
);
create index on public.requests (status);
create index on public.requests (created_at desc);

create table public.request_history (
  id         bigint generated always as identity primary key,
  request_id uuid not null references public.requests(id) on delete cascade,
  status     text not null,
  at         timestamptz not null default now(),
  actor_role text not null check (actor_role in ('requester','system','qa','oop')),
  actor_id   uuid,
  actor_name text not null,
  note       text check (note is null or length(note) <= 1200)
);
create index on public.request_history (request_id, at);

-- History is append-only, for everyone (including the API).
create or replace function public.history_is_append_only() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.requests where id = old.request_id) then
    return old;   -- allowed only as part of deleting an expired, never-confirmed request
  end if;
  raise exception 'request_history is append-only';
end $$;
create trigger history_no_update before update or delete on public.request_history
  for each row execute function public.history_is_append_only();

create table public.rate_events (
  id       bigint generated always as identity primary key,
  bucket   text not null,
  key_hash text not null,
  at       timestamptz not null default now()
);
create index on public.rate_events (bucket, key_hash, at);

alter table public.staff           enable row level security;
alter table public.requests        enable row level security;
alter table public.request_history enable row level security;
alter table public.rate_events     enable row level security;

create or replace function public.my_staff_role() returns text
language sql stable security definer set search_path = '' as $$
  select role from public.staff where user_id = auth.uid() and active
$$;
revoke all on function public.my_staff_role() from public;
grant execute on function public.my_staff_role() to authenticated;

create policy staff_read_self on public.staff for select to authenticated
  using (user_id = auth.uid());

create policy requests_qa_read on public.requests for select to authenticated
  using (public.my_staff_role() = 'qa' and status not in ('pending_upload','pending_confirmation'));
create policy requests_oop_read on public.requests for select to authenticated
  using (public.my_staff_role() = 'oop' and exists (
    select 1 from public.request_history h where h.request_id = requests.id and h.status = 'for_president'));
create policy history_qa_read on public.request_history for select to authenticated
  using (public.my_staff_role() = 'qa' and exists (
    select 1 from public.requests r where r.id = request_id and r.status not in ('pending_upload','pending_confirmation')));
create policy history_oop_read on public.request_history for select to authenticated
  using (public.my_staff_role() = 'oop' and exists (
    select 1 from public.request_history h where h.request_id = request_history.request_id and h.status = 'for_president'));

revoke all on public.requests, public.request_history, public.staff, public.rate_events from anon;
revoke insert, update, delete on public.requests, public.request_history, public.staff, public.rate_events from authenticated;
revoke select (token_hash, finalize_hash) on public.requests from authenticated;

-- ─────────── 2. qa_requests_functions ───────────
-- Staff may read every column EXCEPT the token hashes.
revoke select on public.requests from authenticated;
grant select (id, kind, tracking_no, status, needs_president, email, name, position, office, purpose,
              choice, doc_type, link, copies, specific, fiscal_year, semester, file_path, file_name, file_size,
              record_path, record_name, record_size, claimed_by, created_at, confirmed_at)
  on public.requests to authenticated;
grant select on public.request_history to authenticated;
grant select on public.staff to authenticated;

create or replace function public.rate_hit(p_bucket text, p_key_hash text, p_max int, p_window interval)
returns boolean language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  delete from public.rate_events where at < now() - interval '1 day';
  select count(*) into n from public.rate_events
   where bucket = p_bucket and key_hash = p_key_hash and at > now() - p_window;
  if n >= p_max then return false; end if;
  insert into public.rate_events(bucket, key_hash) values (p_bucket, p_key_hash);
  return true;
end $$;

create or replace function public.new_tracking_no(p_kind text) returns text
language plpgsql set search_path = '' as $$
declare chars text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; b bytea; code text; i int; t text;
begin
  loop
    b := extensions.gen_random_bytes(6); code := '';
    for i in 0..5 loop code := code || substr(chars, (get_byte(b, i) % length(chars)) + 1, 1); end loop;
    t := p_kind || '-' || to_char(now() at time zone 'Asia/Manila', 'YYYY') || '-' || code;
    exit when not exists (select 1 from public.requests where tracking_no = t);
  end loop;
  return t;
end $$;

create or replace function public.cleanup_expired() returns setof text
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with gone as (
    delete from public.requests
     where status in ('pending_upload','pending_confirmation') and confirm_expires < now()
    returning file_path)
  select file_path from gone where file_path is not null;
end $$;

create or replace function public.confirm_request(p_token_hash text)
returns table (id uuid, tracking_no text, email text, name text, already boolean)
language plpgsql security definer set search_path = '' as $$
declare r public.requests;
begin
  select * into r from public.requests q where q.token_hash = p_token_hash for update;
  if not found then return; end if;
  if r.status = 'pending_confirmation' then
    if r.confirm_expires < now() then return; end if;
    update public.requests q set tracking_no = public.new_tracking_no(r.kind), status = 'received', confirmed_at = now()
     where q.id = r.id returning * into r;
    insert into public.request_history(request_id, status, actor_role, actor_name, note)
      values (r.id, 'received', 'system', 'System', 'Email confirmed');
    return query select r.id, r.tracking_no, r.email, r.name, false;
  elsif r.status <> 'pending_upload' then
    return query select r.id, r.tracking_no, r.email, r.name, true;
  end if;
end $$;

create or replace function public.public_track(p_tracking_no text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'tracking_no', r.tracking_no, 'kind', r.kind, 'status', r.status, 'needs_president', r.needs_president,
    'steps', (select coalesce(jsonb_agg(jsonb_build_object('status', h.status, 'at', h.at) order by h.at), '[]')
                from public.request_history h where h.request_id = r.id and h.actor_role <> 'requester'))
  from public.requests r
  where r.tracking_no = upper(p_tracking_no) and r.status not in ('pending_upload','pending_confirmation')
$$;

create or replace function public.staff_action(
  p_actor uuid, p_request uuid, p_action text, p_note text default null,
  p_flag boolean default null, p_claimed_by text default null,
  p_record_path text default null, p_record_name text default null, p_record_size int default null)
returns table (status text, tracking_no text, email text, name text, note text)
language plpgsql security definer set search_path = '' as $$
declare
  s public.staff; r public.requests; nxt text; v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into s from public.staff where user_id = p_actor and active;
  if not found then raise exception 'not_staff'; end if;
  select * into r from public.requests where id = p_request for update;
  if not found or r.status in ('pending_upload','pending_confirmation') then raise exception 'not_found'; end if;
  if s.role = 'oop' and not exists (select 1 from public.request_history h where h.request_id = r.id and h.status = 'for_president') then
    raise exception 'not_found';
  end if;
  if length(coalesce(v_note, '')) > 1000 then raise exception 'note_too_long'; end if;

  if s.role = 'qa' then
    case p_action
      when 'start'    then if r.status <> 'received' then raise exception 'bad_state'; end if; nxt := 'in_progress';
      when 'needs_president' then
        if r.status <> 'in_progress' or p_flag is null then raise exception 'bad_state'; end if;
        update public.requests set needs_president = p_flag where id = r.id;
        return query select r.status, r.tracking_no, r.email, r.name, null::text; return;
      when 'forward'  then if r.status <> 'in_progress' or not r.needs_president then raise exception 'bad_state'; end if;
                           nxt := 'for_president'; v_note := 'Initialed by QA and forwarded' || coalesce(': ' || v_note, '');
      when 'ready'    then if not ((r.status = 'in_progress' and not r.needs_president) or r.status = 'signed') then raise exception 'bad_state'; end if;
                           nxt := 'released';
                           update public.requests set record_path = p_record_path, record_name = p_record_name, record_size = p_record_size where id = r.id;
      when 'return'   then if r.status <> 'in_progress' or v_note is null then raise exception 'reason_required'; end if; nxt := 'returned';
      when 'claim'    then if r.status <> 'released' or nullif(btrim(coalesce(p_claimed_by,'')), '') is null then raise exception 'name_required'; end if;
                           nxt := 'claimed'; update public.requests set claimed_by = left(btrim(p_claimed_by), 120) where id = r.id;
      when 'reopen'   then if r.status not in ('released','claimed','returned') or v_note is null then raise exception 'reason_required'; end if;
                           nxt := 'in_progress'; v_note := 'Re-opened: ' || v_note;
                           update public.requests set claimed_by = null where id = r.id;
      else raise exception 'bad_action';
    end case;
  else
    case p_action
      when 'sign'       then if r.status <> 'for_president' then raise exception 'bad_state'; end if; nxt := 'signed';
      when 'oop_return' then if r.status <> 'for_president' or v_note is null then raise exception 'reason_required'; end if;
                             nxt := 'in_progress'; v_note := 'Returned unsigned by the Office of the President: ' || v_note;
      else raise exception 'bad_action';
    end case;
  end if;

  update public.requests set status = nxt where id = r.id;
  insert into public.request_history(request_id, status, actor_role, actor_id, actor_name, note)
    values (r.id, nxt, s.role, s.user_id, s.name, v_note);
  return query select nxt, r.tracking_no, r.email, r.name, v_note;
end $$;

revoke all on function public.rate_hit(text,text,int,interval), public.new_tracking_no(text), public.cleanup_expired(),
  public.confirm_request(text), public.public_track(text),
  public.staff_action(uuid,uuid,text,text,boolean,text,text,text,int) from public, anon, authenticated;
grant execute on function public.rate_hit(text,text,int,interval), public.cleanup_expired(),
  public.confirm_request(text), public.public_track(text),
  public.staff_action(uuid,uuid,text,text,boolean,text,text,text,int) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('request-files', 'request-files', false, 10485760,
        array['application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/pdf'])
on conflict (id) do nothing;

-- ─────────── 3 + 4. RLS helpers in a private schema (no recursion, not callable through the API) ───────────
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.my_staff_role() returns text
language sql stable security definer set search_path = '' as $$
  select role from public.staff where user_id = auth.uid() and active
$$;
create or replace function private.was_forwarded(p_request uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.request_history h where h.request_id = p_request and h.status = 'for_president')
$$;
create or replace function private.is_confirmed(p_request uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.requests r where r.id = p_request and r.status not in ('pending_upload','pending_confirmation'))
$$;
revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;

drop policy requests_qa_read on public.requests;
drop policy requests_oop_read on public.requests;
drop policy history_qa_read on public.request_history;
drop policy history_oop_read on public.request_history;
create policy requests_qa_read on public.requests for select to authenticated
  using (private.my_staff_role() = 'qa' and status not in ('pending_upload','pending_confirmation'));
create policy requests_oop_read on public.requests for select to authenticated
  using (private.my_staff_role() = 'oop' and private.was_forwarded(id));
create policy history_qa_read on public.request_history for select to authenticated
  using (private.my_staff_role() = 'qa' and private.is_confirmed(request_id));
create policy history_oop_read on public.request_history for select to authenticated
  using (private.my_staff_role() = 'oop' and private.was_forwarded(request_id));

drop function public.my_staff_role();

-- ─────────── 5. Private tracking link (only notes meant for the requester) ───────────
create or replace function public.private_track(p_token_hash text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'tracking_no', r.tracking_no, 'kind', r.kind, 'status', r.status, 'needs_president', r.needs_president,
    'request', coalesce(r.choice, r.specific),
    'steps', (select coalesce(jsonb_agg(jsonb_build_object('status', h.status, 'at', h.at,
                 'by', case h.actor_role when 'qa' then 'QA Office' when 'oop' then 'Office of the President' else null end,
                 'note', case when h.actor_role in ('qa','oop') and h.status in ('returned','in_progress','released') then h.note end)
                 order by h.at), '[]')
                from public.request_history h where h.request_id = r.id and h.actor_role <> 'requester'))
  from public.requests r
  where r.token_hash = p_token_hash and r.status not in ('pending_upload','pending_confirmation')
$$;
revoke all on function public.private_track(text) from public, anon, authenticated;
grant execute on function public.private_track(text) to service_role;

-- ─────────── Adding a staff account (after creating the user in Authentication → Users) ───────────
-- insert into public.staff (user_id, name, role)
-- select id, 'Full Name Here', 'qa'   -- or 'oop'
-- from auth.users where email = 'person@example.com';
