-- =============================================================================
-- MIBC swim lessons: waitlist rules, Google Form waitlist, group programs and
-- instructor points (Dec 15). Run AFTER supabase/team-features.sql.
--
-- SAFE ON THE SHARED DATABASE: only ADDS tables, columns and functions, and
-- you can run it again at any time. In Supabase, open SQL Editor, paste this
-- whole file, and click Run.
--
-- Order for a brand-new database: schema.sql, team-features.sql,
-- sample-data.sql, then this file.
--
-- What it adds:
--   1. Membership type on the club member list, and the club's waitlist rules
--      by membership type (who goes first, who can't join).
--   2. The lesson waitlist, filled from the club's Google Form (the
--      google-waitlist function reads the form's response sheet).
--   3. Annual group programs (summer groups, Little Waves, offseason) and
--      family signups, with a waitlist once a program is full.
--   4. Instructor points, with balances for the June to May year.
-- =============================================================================

-- ---- 1. Membership type and waitlist rules -------------------------------------

alter table public.club_members add column if not exists membership_type text;

create or replace function public.club_member_json(m public.club_members) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'memberId', m.member_id, 'lastName', m.last_name, 'firstName', m.first_name, 'email', m.email,
    'status', m.status, 'membershipType', m.membership_type, 'addedAt', m.added_at,
    'registered', exists (select 1 from public.profiles p where upper(p.member_id) = m.member_id)
                  or exists (select 1 from public.families f where upper(f.member_id) = m.member_id)))
$$;

-- Same as team-features.sql, plus membershipType (kept when a row leaves it out).
create or replace function public.save_club_members(p_rows jsonb, p_replace boolean default false) returns int
language plpgsql security definer set search_path = public as $$
declare r jsonb; n int := 0; ids text[] := '{}';
begin
  perform public.require_role('manager');
  for r in select value from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) loop
    if trim(coalesce(r ->> 'memberId', '')) = '' or trim(coalesce(r ->> 'lastName', '')) = '' then continue; end if;
    -- Same rule as sign-up (register_family): plain letters, digits and dashes.
    if upper(trim(r ->> 'memberId')) !~ '^[A-Z0-9-]{1,40}$' then
      raise exception 'Membership number "%" can only use letters, digits and dashes (at most 40).', left(trim(r ->> 'memberId'), 44)
        using errcode = '22023';
    end if;
    insert into public.club_members (member_id, last_name, first_name, email, status, membership_type)
    values (upper(trim(r ->> 'memberId')), trim(r ->> 'lastName'), nullif(trim(coalesce(r ->> 'firstName', '')), ''),
      nullif(lower(trim(coalesce(r ->> 'email', ''))), ''), coalesce(nullif(r ->> 'status', ''), 'active'),
      nullif(trim(coalesce(r ->> 'membershipType', '')), ''))
    on conflict (member_id) do update set last_name = excluded.last_name, first_name = excluded.first_name,
      email = excluded.email, status = excluded.status,
      membership_type = coalesce(excluded.membership_type, public.club_members.membership_type), updated_at = now();
    ids := ids || upper(trim(r ->> 'memberId'));
    n := n + 1;
  end loop;
  if n = 0 then
    raise exception 'Add at least one member with a membership number and last name.' using errcode = '22023';
  end if;
  if p_replace then
    update public.club_members set status = 'inactive', updated_at = now() where not (member_id = any (ids));
  end if;
  return n;
end $$;

-- The club's waitlist rules. Lower priority goes first; "Non-member" is the
-- rule for numbers that aren't on the list or are inactive.
create table if not exists public.membership_rules (
  type text primary key check (length(trim(type)) > 0),
  priority int not null default 1 check (priority between 1 and 99),
  can_join_waitlist boolean not null default true,
  note text
);
insert into public.membership_rules (type, priority, can_join_waitlist, note) values
  ('Family', 1, true, null),
  ('Individual', 2, true, null),
  ('Junior', 2, true, null),
  ('Social', 3, true, 'After full members'),
  ('Non-member', 9, false, 'Members only')
on conflict (type) do nothing;

create or replace function public.get_membership_rules() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_role('family', 'instructor', 'manager');
  return coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'type', r.type, 'priority', r.priority, 'canJoinWaitlist', r.can_join_waitlist, 'note', r.note))
    order by r.priority, r.type) from public.membership_rules r), '[]'::jsonb);
end $$;

-- Manager replaces every rule: [{type, priority, canJoinWaitlist, note?}].
create or replace function public.save_membership_rules(p_rules jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare r jsonb; n int := 0;
begin
  perform public.require_role('manager');
  create temp table if not exists new_rules (like public.membership_rules) on commit drop;
  delete from new_rules;
  for r in select value from jsonb_array_elements(coalesce(p_rules, '[]'::jsonb)) loop
    if trim(coalesce(r ->> 'type', '')) = '' then continue; end if;
    insert into new_rules values (trim(r ->> 'type'),
      least(99, greatest(1, coalesce((r ->> 'priority')::numeric, 1)::int)),
      coalesce((r ->> 'canJoinWaitlist')::boolean, true), nullif(trim(coalesce(r ->> 'note', '')), ''))
    on conflict do nothing;
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Add at least one membership type.' using errcode = '22023'; end if;
  delete from public.membership_rules;
  insert into public.membership_rules select distinct on (lower(type)) * from new_rules;
end $$;

-- ---- 2. Lesson waitlist (from the Google Form) ------------------------------------

create table if not exists public.waitlist_entries (
  id text primary key default 'wl-' || substr(gen_random_uuid()::text, 1, 8),
  submitted_at timestamptz not null default now(),
  source text not null default 'google-form' check (source in ('google-form', 'manual')),
  parent_name text not null check (length(trim(parent_name)) > 0),
  email text,
  phone text,
  member_id text,
  swimmer_name text not null check (length(trim(swimmer_name)) > 0),
  swimmer_age int check (swimmer_age between 0 and 99),
  level text,
  wants text not null default 'either' check (wants in ('one-time', 'recurring', 'either')),
  preferred_times text,
  notes text,
  status text not null default 'waiting' check (status in ('waiting', 'offered', 'placed', 'removed')),
  updated_at timestamptz not null default now()
);
-- The same form response imported twice is skipped.
create unique index if not exists waitlist_entries_once on public.waitlist_entries
  (lower(coalesce(email, '')), lower(trim(swimmer_name)), date_trunc('minute', submitted_at at time zone 'UTC'));

create or replace function public.waitlist_json(w public.waitlist_entries) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', w.id, 'submittedAt', w.submitted_at, 'source', w.source, 'parentName', w.parent_name,
    'email', w.email, 'phone', w.phone, 'memberId', w.member_id, 'swimmerName', w.swimmer_name,
    'swimmerAge', w.swimmer_age, 'level', w.level, 'wants', w.wants, 'preferredTimes', w.preferred_times,
    'notes', w.notes, 'status', w.status, 'updatedAt', w.updated_at))
$$;

create or replace function public.get_waitlist() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_role('manager');
  return coalesce((select jsonb_agg(public.waitlist_json(w) order by w.submitted_at) from public.waitlist_entries w), '[]'::jsonb);
end $$;

-- Manager imports rows from the form. Returns how many were new.
create or replace function public.import_waitlist(p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare r jsonb; n int := 0; c int;
begin
  perform public.require_role('manager');
  for r in select value from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) loop
    if trim(coalesce(r ->> 'swimmerName', '')) = '' or trim(coalesce(r ->> 'parentName', '')) = '' then continue; end if;
    insert into public.waitlist_entries (submitted_at, source, parent_name, email, phone, member_id, swimmer_name,
      swimmer_age, level, wants, preferred_times, notes)
    values (coalesce((r ->> 'submittedAt')::timestamptz, now()),
      case when r ->> 'source' = 'manual' then 'manual' else 'google-form' end,
      trim(r ->> 'parentName'), nullif(lower(trim(coalesce(r ->> 'email', ''))), ''), nullif(trim(coalesce(r ->> 'phone', '')), ''),
      nullif(upper(trim(coalesce(r ->> 'memberId', ''))), ''), trim(r ->> 'swimmerName'),
      case when (r ->> 'swimmerAge') ~ '^\d{1,2}$' then (r ->> 'swimmerAge')::int end,
      nullif(trim(coalesce(r ->> 'level', '')), ''),
      case when r ->> 'wants' in ('one-time', 'recurring') then r ->> 'wants' else 'either' end,
      nullif(trim(coalesce(r ->> 'preferredTimes', '')), ''), nullif(trim(coalesce(r ->> 'notes', '')), ''))
    on conflict do nothing;
    get diagnostics c = row_count;
    n := n + c;
  end loop;
  return n;
end $$;

create or replace function public.set_waitlist_status(p_id text, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_role('manager');
  update public.waitlist_entries set status = p_status, updated_at = now() where id = p_id;
  if not found then raise exception 'That waitlist entry is gone.' using errcode = 'P0002'; end if;
end $$;

-- ---- 3. Group programs ----------------------------------------------------------

create table if not exists public.group_programs (
  id text primary key default 'prg-' || substr(gen_random_uuid()::text, 1, 8),
  name text not null check (length(trim(name)) > 0),
  season text not null check (season in ('summer', 'school-year', 'offseason')),
  description text,
  schedule text not null,
  starts_on date not null,
  ends_on date not null check (ends_on >= starts_on),
  min_age int check (min_age between 0 and 99),
  max_age int check (max_age between 0 and 99),
  capacity int not null check (capacity > 0),
  price_cents int check (price_cents >= 0),
  status text not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default now()
);

create table if not exists public.program_signups (
  id text primary key default 'psu-' || substr(gen_random_uuid()::text, 1, 8),
  program_id text not null references public.group_programs (id) on delete cascade,
  family_id text not null references public.families (id) on delete cascade,
  swimmer_id text not null references public.swimmers (id) on delete cascade,
  status text not null check (status in ('pending', 'enrolled', 'waitlisted', 'declined', 'cancelled')),
  created_at timestamptz not null default now()
);

-- Signups wait for a manager's approval (pending) and can be declined. Databases made
-- before that only allow enrolled, waitlisted and cancelled: widen the check.
do $$ begin
  alter table public.program_signups drop constraint if exists program_signups_status_check;
  alter table public.program_signups add constraint program_signups_status_check
    check (status in ('pending', 'enrolled', 'waitlisted', 'declined', 'cancelled'));
end $$;

-- Re-running schema.sql drops families and swimmers, and with them these links. Put them back.
do $$ begin
  alter table public.program_signups add constraint program_signups_family_id_fkey
    foreign key (family_id) references public.families (id) on delete cascade;
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.program_signups add constraint program_signups_swimmer_id_fkey
    foreign key (swimmer_id) references public.swimmers (id) on delete cascade;
exception when duplicate_object then null; end $$;
-- One live signup per swimmer per program.
create unique index if not exists program_signups_once on public.program_signups (program_id, swimmer_id)
  where status <> 'cancelled';

create or replace function public.program_json(p public.group_programs) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', p.id, 'name', p.name, 'season', p.season, 'description', p.description, 'schedule', p.schedule,
    'startsOn', p.starts_on, 'endsOn', p.ends_on, 'minAge', p.min_age, 'maxAge', p.max_age,
    'capacity', p.capacity, 'priceCents', p.price_cents, 'status', p.status, 'createdAt', p.created_at,
    -- So families can see when it's full: spots signed up or held for approval, and the waitlist.
    'spotsTaken', (select count(*) from public.program_signups s where s.program_id = p.id and s.status in ('enrolled', 'pending')),
    'waitlistCount', (select count(*) from public.program_signups s where s.program_id = p.id and s.status = 'waitlisted')))
$$;

create or replace function public.signup_json(s public.program_signups) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_strip_nulls(jsonb_build_object('id', s.id, 'programId', s.program_id, 'familyId', s.family_id,
    'swimmerId', s.swimmer_id, 'status', s.status, 'createdAt', s.created_at,
    'waitlistPosition', case when s.status = 'waitlisted' then (select count(*) from public.program_signups w
      where w.program_id = s.program_id and w.status = 'waitlisted' and (w.created_at, w.id) <= (s.created_at, s.id)) end))
$$;

create or replace function public.get_programs() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_role('family', 'instructor', 'manager');
  return coalesce((select jsonb_agg(public.program_json(p) order by p.starts_on, p.name) from public.group_programs p), '[]'::jsonb);
end $$;

-- Spots taken or held for a manager's approval.
create or replace function public.program_spots_held(p_program_id text) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.program_signups where program_id = p_program_id and status in ('enrolled', 'pending')
$$;

-- While a program has a free spot, the first waitlisted swimmer moves up to wait for a
-- manager's approval. The family and the managers are told. Call with the program locked.
create or replace function public.move_program_waitlist_up(p_program_id text) returns void
language plpgsql security definer set search_path = public as $$
declare p public.group_programs; nxt public.program_signups; who text;
begin
  select * into p from public.group_programs where id = p_program_id;
  if not found then return; end if;
  while public.program_spots_held(p.id) < p.capacity loop
    select * into nxt from public.program_signups where program_id = p.id and status = 'waitlisted'
      order by created_at limit 1 for update;
    exit when not found;
    update public.program_signups set status = 'pending' where id = nxt.id;
    select name into who from public.swimmers where id = nxt.swimmer_id;
    perform public.push_notification(nxt.family_id, 'A spot opened in ' || p.name,
      coalesce(who, 'Your swimmer') || ' is off the waitlist and waiting for a manager to approve the spot.', 'request');
    perform public.push_notification('managers', 'Group program signup to approve',
      'A spot opened in ' || p.name || '. ' || coalesce(who, 'A swimmer') || ' was next on the waitlist. Approve it under Group programs.', 'request');
  end loop;
end $$;

create or replace function public.save_program(p_program jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.group_programs; v_id text := nullif(p_program ->> 'id', '');
begin
  perform public.require_role('manager');
  if trim(coalesce(p_program ->> 'name', '')) = '' then raise exception 'Give the program a name.' using errcode = '22023'; end if;
  -- Same checks as checkProgram() in src/features/programs/checks.ts, so a bad value gets a
  -- plain message instead of a database error.
  if trim(coalesce(p_program ->> 'schedule', '')) = '' then
    raise exception 'Say when it meets, for example "Mon and Wed, 4:00 to 4:45 PM".' using errcode = '22023';
  end if;
  begin
    if coalesce(p_program ->> 'startsOn', '') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(p_program ->> 'endsOn', '') !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception using errcode = '22007';
    end if;
    perform (p_program ->> 'startsOn')::date, (p_program ->> 'endsOn')::date; -- 2027-02-31 fails here
  exception when others then
    raise exception 'Enter the first and last dates as YYYY-MM-DD (real dates).' using errcode = '22023';
  end;
  if coalesce(p_program ->> 'capacity', '') !~ '^\d{1,3}$' or (p_program ->> 'capacity')::int not between 1 and 500 then
    raise exception 'Enter how many swimmers fit (1 to 500).' using errcode = '22023';
  end if;
  if coalesce(p_program ->> 'minAge', '0') !~ '^\d{1,2}$' or coalesce(p_program ->> 'maxAge', '0') !~ '^\d{1,2}$' then
    raise exception 'Enter ages as whole numbers from 0 to 99.' using errcode = '22023';
  end if;
  if (p_program ->> 'maxAge')::int < (p_program ->> 'minAge')::int then
    raise exception 'The oldest age is below the youngest age.' using errcode = '22023';
  end if;
  if coalesce(p_program ->> 'priceCents', '0') !~ '^\d{1,7}$' or (p_program ->> 'priceCents')::int > 1000000 then
    raise exception 'Enter a price from $0 to $10,000.' using errcode = '22023';
  end if;
  if (p_program ->> 'endsOn')::date < (p_program ->> 'startsOn')::date then
    raise exception 'The last date is before the first date.' using errcode = '22023';
  end if;
  if coalesce((p_program ->> 'capacity')::int, 0) < 1 then
    raise exception 'Enter how many swimmers fit (1 or more).' using errcode = '22023';
  end if;
  if v_id is null then
    insert into public.group_programs (name, season, description, schedule, starts_on, ends_on, min_age, max_age, capacity, price_cents, status)
    values (trim(p_program ->> 'name'), p_program ->> 'season', nullif(trim(coalesce(p_program ->> 'description', '')), ''),
      trim(p_program ->> 'schedule'), (p_program ->> 'startsOn')::date, (p_program ->> 'endsOn')::date,
      (p_program ->> 'minAge')::int, (p_program ->> 'maxAge')::int, (p_program ->> 'capacity')::int,
      (p_program ->> 'priceCents')::int, coalesce(p_program ->> 'status', 'open'))
    returning * into v;
  else
    update public.group_programs set name = trim(p_program ->> 'name'), season = p_program ->> 'season',
      description = nullif(trim(coalesce(p_program ->> 'description', '')), ''), schedule = trim(p_program ->> 'schedule'),
      starts_on = (p_program ->> 'startsOn')::date, ends_on = (p_program ->> 'endsOn')::date,
      min_age = (p_program ->> 'minAge')::int, max_age = (p_program ->> 'maxAge')::int,
      capacity = (p_program ->> 'capacity')::int, price_cents = (p_program ->> 'priceCents')::int,
      status = coalesce(p_program ->> 'status', 'open')
    where id = v_id returning * into v;
    if not found then raise exception 'That program is gone.' using errcode = 'P0002'; end if;
    -- More spots: the waitlist moves up for approval.
    perform public.move_program_waitlist_up(v.id);
  end if;
  return public.program_json(v);
end $$;

-- A family sees its own signups; a manager sees every signup.
create or replace function public.get_program_signups(p_family_id text default null, p_program_id text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r text := public.require_role('family', 'manager'); fam text := p_family_id;
begin
  if r = 'family' then fam := public.my_family_id(); end if;
  return coalesce((select jsonb_agg(public.signup_json(s) order by s.created_at) from public.program_signups s
    where (fam is null or s.family_id = fam) and (p_program_id is null or s.program_id = p_program_id)), '[]'::jsonb);
end $$;

-- Family asks for a spot. While there's room it's held for a manager to approve
-- (pending); once every spot is taken or held, the swimmer goes on the waitlist.
create or replace function public.sign_up_for_program(p_program_id text, p_swimmer_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.group_programs; sw public.swimmers; s public.program_signups; fam text;
begin
  perform public.require_role('family');
  fam := public.my_family_id();
  select * into p from public.group_programs where id = p_program_id for update;
  if not found then raise exception 'That program is gone.' using errcode = 'P0002'; end if;
  if p.status <> 'open' then raise exception 'Signups for this program are closed.' using errcode = '22023'; end if;
  select * into sw from public.swimmers where id = p_swimmer_id and family_id = fam;
  if not found then raise exception 'Pick one of your swimmers.' using errcode = '22023'; end if;
  if p.min_age is not null and sw.age < p.min_age then
    raise exception 'This program starts at age %.', p.min_age using errcode = '22023';
  end if;
  if p.max_age is not null and sw.age > p.max_age then
    raise exception 'This program is for ages up to %.', p.max_age using errcode = '22023';
  end if;
  select * into s from public.program_signups where program_id = p.id and swimmer_id = sw.id and status <> 'cancelled';
  if found and s.status = 'declined' then
    raise exception 'A manager didn''t approve % for this program. Ask the club if anything changed.', sw.name using errcode = '22023';
  end if;
  if found then return public.signup_json(s); end if;
  insert into public.program_signups (program_id, family_id, swimmer_id, status)
  values (p.id, fam, sw.id, case when public.program_spots_held(p.id) < p.capacity then 'pending' else 'waitlisted' end)
  returning * into s;
  if s.status = 'pending' then
    perform public.push_notification('managers', 'Group program signup to approve',
      sw.name || ' asked for a spot in ' || p.name || '. Approve it under Group programs.', 'request');
  else
    perform public.push_notification('managers', 'Group program waitlist',
      sw.name || ' joined the waitlist for ' || p.name || ' (it''s full).', 'request');
  end if;
  return public.signup_json(s);
end $$;

-- Cancel; the first swimmer on the program's waitlist moves up for approval.
create or replace function public.cancel_program_signup(p_id text) returns void
language plpgsql security definer set search_path = public as $$
declare r text := public.require_role('family', 'manager'); s public.program_signups;
begin
  select * into s from public.program_signups where id = p_id
    and (r = 'manager' or family_id = public.my_family_id());
  if not found or s.status = 'cancelled' then raise exception 'That signup is gone.' using errcode = 'P0002'; end if;
  if s.status = 'declined' then raise exception 'A manager already said no to this signup.' using errcode = '22023'; end if;
  perform 1 from public.group_programs where id = s.program_id for update;
  update public.program_signups set status = 'cancelled' where id = s.id;
  perform public.move_program_waitlist_up(s.program_id);
end $$;

-- Manager: approve a waiting signup (it already holds a spot), or a waitlisted one
-- when a spot is free.
create or replace function public.approve_program_signup(p_id text) returns void
language plpgsql security definer set search_path = public as $$
declare s public.program_signups; p public.group_programs; pid text; who text; enrolled int;
begin
  perform public.require_role('manager');
  -- Lock the program first, like signing up and cancelling, so two taps can't both take the last spot.
  select program_id into pid from public.program_signups where id = p_id;
  select * into p from public.group_programs where id = pid for update;
  select * into s from public.program_signups where id = p_id for update;
  if not found or s.status = 'cancelled' then raise exception 'That signup is gone.' using errcode = 'P0002'; end if;
  if s.status = 'enrolled' then return; end if;
  if s.status = 'declined' then raise exception 'This signup was already declined.' using errcode = '22023'; end if;
  select count(*) into enrolled from public.program_signups where program_id = p.id and status = 'enrolled';
  if enrolled >= p.capacity or (s.status = 'waitlisted' and public.program_spots_held(p.id) >= p.capacity) then
    raise exception '% is full. Add spots to the program, or approve when someone cancels.', p.name using errcode = '22023';
  end if;
  update public.program_signups set status = 'enrolled' where id = s.id;
  select name into who from public.swimmers where id = s.swimmer_id;
  perform public.push_notification(s.family_id, 'Approved: ' || coalesce(who, 'your swimmer') || ' in ' || p.name,
    coalesce(who, 'Your swimmer') || ' has a spot. ' || p.schedule || ', starting ' || p.starts_on || '.', 'request');
end $$;

-- Manager: say no to a waiting or waitlisted signup. The next waitlisted swimmer moves up.
create or replace function public.decline_program_signup(p_id text, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare s public.program_signups; p public.group_programs; pid text; who text;
begin
  perform public.require_role('manager');
  -- Lock the program first, like signing up and cancelling, so two taps can't both take the last spot.
  select program_id into pid from public.program_signups where id = p_id;
  select * into p from public.group_programs where id = pid for update;
  select * into s from public.program_signups where id = p_id for update;
  if not found or s.status = 'cancelled' then raise exception 'That signup is gone.' using errcode = 'P0002'; end if;
  if s.status = 'declined' then return; end if;
  if s.status = 'enrolled' then
    raise exception 'This swimmer is already signed up. Use Remove to take them out.' using errcode = '22023';
  end if;
  update public.program_signups set status = 'declined' where id = s.id;
  select name into who from public.swimmers where id = s.swimmer_id;
  perform public.push_notification(s.family_id, 'Not approved: ' || coalesce(who, 'your swimmer') || ' in ' || p.name,
    coalesce('Reason: ' || nullif(trim(p_reason), ''), 'A manager didn''t approve this signup. Ask the club if you have questions.'), 'request');
  perform public.move_program_waitlist_up(p.id);
end $$;

-- ---- 4. Instructor points ------------------------------------------------------

create table if not exists public.instructor_points (
  id text primary key default 'pt-' || substr(gen_random_uuid()::text, 1, 8),
  instructor_id text not null references public.instructors (id) on delete cascade,
  points numeric(8, 2) not null check (points <> 0),
  reason text not null check (length(trim(reason)) > 0),
  earned_on date not null,
  created_by text,
  created_at timestamptz not null default now()
);

-- Re-running schema.sql drops instructors, and with them this link. Put it back.
do $$ begin
  alter table public.instructor_points add constraint instructor_points_instructor_id_fkey
    foreign key (instructor_id) references public.instructors (id) on delete cascade;
exception when duplicate_object then null; end $$;
create index if not exists instructor_points_idx on public.instructor_points (instructor_id, earned_on);

create or replace function public.point_json(p public.instructor_points) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'instructorId', p.instructor_id, 'points', p.points,
    'reason', p.reason, 'earnedOn', p.earned_on, 'createdAt', p.created_at)
$$;

-- An instructor sees their own points; a manager sees everyone's.
create or replace function public.get_point_entries(p_instructor_id text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r text := public.require_role('instructor', 'manager'); ins text := p_instructor_id;
begin
  if r = 'instructor' then ins := public.my_instructor_id(); end if;
  return coalesce((select jsonb_agg(public.point_json(p) order by p.earned_on desc, p.created_at desc)
    from public.instructor_points p where ins is null or p.instructor_id = ins), '[]'::jsonb);
end $$;

create or replace function public.add_point_entry(p_instructor_id text, p_points numeric, p_reason text, p_earned_on date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.instructor_points;
begin
  perform public.require_role('manager');
  -- Same checks as checkPointEntry() in src/features/points/checks.ts.
  if coalesce(p_points, 0) = 0 or abs(p_points) > 1000 then
    raise exception 'Enter points from -1000 to 1000 (use a minus sign to take points away).' using errcode = '22023';
  end if;
  if p_points <> round(p_points, 1) then raise exception 'Use at most one decimal place, like 2.5.' using errcode = '22023'; end if;
  if trim(coalesce(p_reason, '')) = '' then raise exception 'Say what the points are for.' using errcode = '22023'; end if;
  if length(trim(p_reason)) > 200 then raise exception 'Keep the reason under 200 characters.' using errcode = '22023'; end if;
  if p_earned_on is null then raise exception 'Enter the date the points were earned.' using errcode = '22023'; end if;
  if not exists (select 1 from public.instructors where id = p_instructor_id) then
    raise exception 'Pick an instructor.' using errcode = '22023';
  end if;
  insert into public.instructor_points (instructor_id, points, reason, earned_on, created_by)
  values (p_instructor_id, p_points, trim(p_reason), p_earned_on, public.my_account_id())
  returning * into v;
  return public.point_json(v);
end $$;

-- ---- Sample rows (test database only) ---------------------------------------------
-- Only where sample-data.sql has been run (it creates reset_sample_data()),
-- and only where the table is empty, so the club's real database never gets
-- the fictional waitlist, programs or points.

update public.club_members set membership_type = t.kind
from (values ('MIBC-1001', 'Family'), ('MIBC-1002', 'Family'), ('MIBC-1003', 'Individual'), ('MIBC-1004', 'Family'),
  ('MIBC-2001', 'Family'), ('MIBC-2002', 'Social'), ('MIBC-2003', 'Junior'), ('MIBC-2004', 'Family')) as t(id, kind)
where member_id = t.id and membership_type is null;

insert into public.waitlist_entries (id, submitted_at, parent_name, email, phone, member_id, swimmer_name, swimmer_age, level, wants, preferred_times, notes)
select * from (values
  ('wl-1', '2026-11-02T18:04:00Z'::timestamptz, 'Priya Patel', 'priya.patel@example.com', '(206) 555-0142', 'MIBC-2002', 'Arjun Patel', 7, 'Can swim a little with a noodle', 'recurring', 'Weekday afternoons after 3:30', null),
  ('wl-2', '2026-11-09T02:31:00Z', 'Jamie Okafor', 'jamie.okafor@example.com', '(206) 555-0177', 'MIBC-2001', 'Zara Okafor', 5, 'Brand new, a little nervous', 'either', 'Saturday mornings', 'Would like a female instructor if possible.'),
  ('wl-3', '2026-11-20T16:45:00Z', 'Diego Garcia', 'diego.garcia@example.com', null, 'MIBC-2003', 'Lucia Garcia', 10, 'Swims freestyle, working on backstroke', 'one-time', 'Any weekday 4–6 PM', null),
  ('wl-4', '2026-10-28T20:10:00Z', 'Robin Lee', 'robin.lee@example.com', null, 'MIBC-2004', 'Theo Lee', 8, 'Intermediate', 'recurring', null, null),
  ('wl-5', '2026-12-01T19:22:00Z', 'Sam Ortiz', 'sam.ortiz@example.com', null, null, 'Mia Ortiz', 6, 'Beginner', 'recurring', 'Tuesdays or Thursdays', null)
) as v(id, submitted_at, parent_name, email, phone, member_id, swimmer_name, swimmer_age, level, wants, preferred_times, notes)
where not exists (select 1 from public.waitlist_entries)
  and to_regprocedure('public.reset_sample_data()') is not null;

insert into public.group_programs (id, name, season, description, schedule, starts_on, ends_on, min_age, max_age, capacity, price_cents)
select * from (values
  ('prg-1', 'Summer group lessons, session 1', 'summer', 'Small groups by level, four swimmers per instructor.', 'Mon to Thu, 10:00 to 10:45 AM', '2027-06-21'::date, '2027-07-01'::date, 4, 12, 24, 18000),
  ('prg-2', 'Little Waves coaching', 'school-year', 'Pre-team coaching for swimmers who can swim a full length.', 'Tue and Thu, 4:30 to 5:30 PM', '2027-09-14', '2028-05-27', 7, 12, 16, 95000),
  ('prg-3', 'Offseason group lessons', 'offseason', 'Keep skills up over the winter.', 'Saturdays, 9:00 to 9:45 AM', '2027-10-02', '2028-03-25', 4, 10, 2, 42000)
) as v(id, name, season, description, schedule, starts_on, ends_on, min_age, max_age, capacity, price_cents)
where not exists (select 1 from public.group_programs)
  and to_regprocedure('public.reset_sample_data()') is not null;

insert into public.instructor_points (id, instructor_id, points, reason, earned_on)
select v.* from (values
  ('pt-1', 'ins-1', 10, 'Summer group lessons, session 1', '2026-07-01'::date),
  ('pt-2', 'ins-1', 5, 'Covered an SOS lesson', '2026-10-14'),
  ('pt-3', 'ins-2', 8, 'Little Waves coaching, fall', '2026-09-30'),
  ('pt-4', 'ins-2', 4, 'Last year: summer session 2', '2026-05-20')
) as v(id, instructor_id, points, reason, earned_on)
where not exists (select 1 from public.instructor_points)
  and to_regprocedure('public.reset_sample_data()') is not null
  and exists (select 1 from public.instructors i where i.id = v.instructor_id);

-- ---- Who can read what --------------------------------------------------------
-- Everything goes through the functions above; no direct table access.

alter table public.membership_rules enable row level security;
alter table public.waitlist_entries enable row level security;
alter table public.group_programs enable row level security;
alter table public.program_signups enable row level security;
alter table public.instructor_points enable row level security;
revoke all on public.membership_rules, public.waitlist_entries, public.group_programs,
  public.program_signups, public.instructor_points from anon, authenticated;

revoke execute on function public.club_member_json(public.club_members), public.waitlist_json(public.waitlist_entries),
  public.program_json(public.group_programs), public.signup_json(public.program_signups),
  public.point_json(public.instructor_points), public.program_spots_held(text),
  public.move_program_waitlist_up(text) from public, anon, authenticated;
revoke execute on function public.get_membership_rules(), public.save_membership_rules(jsonb), public.get_waitlist(),
  public.import_waitlist(jsonb), public.set_waitlist_status(text, text), public.get_programs(), public.save_program(jsonb),
  public.get_program_signups(text, text), public.sign_up_for_program(text, text), public.cancel_program_signup(text),
  public.approve_program_signup(text), public.decline_program_signup(text, text),
  public.get_point_entries(text), public.add_point_entry(text, numeric, text, date),
  public.save_club_members(jsonb, boolean) from public, anon;
grant execute on function public.get_membership_rules(), public.save_membership_rules(jsonb), public.get_waitlist(),
  public.import_waitlist(jsonb), public.set_waitlist_status(text, text), public.get_programs(), public.save_program(jsonb),
  public.get_program_signups(text, text), public.sign_up_for_program(text, text), public.cancel_program_signup(text),
  public.approve_program_signup(text), public.decline_program_signup(text, text),
  public.get_point_entries(text), public.add_point_entry(text, numeric, text, date),
  public.save_club_members(jsonb, boolean) to authenticated;
