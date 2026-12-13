-- =============================================================================
-- MIBC swim lessons: test backend schema for Supabase.
--
-- HOW TO USE: in your Supabase project, open SQL Editor, paste this whole file,
-- and click Run. Then paste and run supabase/sample-data.sql. See
-- docs/backend.md for the full steps.
--
-- Running this file again WIPES the app's tables and starts over. Test
-- accounts in Supabase Auth are kept.
--
-- How it is organised:
--   1. Tables (the same shapes as src/types/booking.ts, in snake_case)
--   2. Who-am-I helpers (role, family, instructor of the signed-in account)
--   3. Row Level Security: who can READ what
--   4. Functions (RPCs): the ONLY way to WRITE. Each one checks the caller's
--      role and the booking rules (no double booking, denial reason
--      required, checkout only after approval, and so on).
--   5. Realtime, so every phone sees changes as they happen
--
-- Times: lesson start times are stored as Pacific wall-clock time
-- (timestamp without time zone), e.g. 2027-01-12 16:00 means 4 PM in
-- Los Angeles. The club is in one time zone, so this keeps "4 PM" meaning 4 PM.
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;
create extension if not exists btree_gist with schema extensions;

drop table if exists public.calendar_sync cascade;
drop table if exists public.lesson_records cascade;
drop table if exists public.vouchers cascade;
drop table if exists public.app_settings cascade;
drop table if exists public.requests cascade;
drop table if exists public.slots cascade;
drop table if exists public.swimmers cascade;
drop table if exists public.families cascade;
drop table if exists public.instructors cascade;
drop table if exists public.profiles cascade;

-- ---- 1. Tables --------------------------------------------------------------

create table public.instructors (
  id text primary key default 'ins-' || substr(gen_random_uuid()::text, 1, 8),
  name text not null check (length(trim(name)) > 0),
  photo_url text,
  gender text not null default 'unspecified'
    check (gender in ('female', 'male', 'nonbinary', 'unspecified')),
  age int check (age between 14 and 100),
  years_experience int not null default 0 check (years_experience >= 0),
  bio text not null default '',
  preferred_age_min int not null default 3,
  preferred_age_max int not null default 17,
  levels_taught text[] not null default '{beginner}',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (preferred_age_min <= preferred_age_max)
);

create table public.families (
  id text primary key default 'fam-' || substr(gen_random_uuid()::text, 1, 8),
  member_id text not null unique,
  guardian_name text not null,
  email text not null default '',
  phone text not null default '',
  preferred_instructor_gender text
    check (preferred_instructor_gender in ('female', 'male', 'nonbinary', 'unspecified'))
);

create table public.swimmers (
  id text primary key default 'sw-' || substr(gen_random_uuid()::text, 1, 8),
  family_id text not null references public.families (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  pronouns text,
  photo_url text,
  age int not null check (age between 0 and 99),
  parent_estimated_level text not null
    check (parent_estimated_level in ('beginner', 'intermediate', 'advanced', 'swim-team')),
  assessed_level text
    check (assessed_level in ('beginner', 'intermediate', 'advanced', 'swim-team')),
  experience text not null default '',
  goals text not null default '',
  assigned_instructor_id text references public.instructors (id) on delete set null,
  on_waitlist boolean not null default false
);

create table public.slots (
  id text primary key default 'slot-' || substr(gen_random_uuid()::text, 1, 8),
  instructor_id text not null references public.instructors (id) on delete cascade,
  start_at timestamp not null, -- Pacific wall-clock time
  length_minutes int not null check (length_minutes in (30, 60)),
  end_at timestamp generated always as (start_at + make_interval(mins => length_minutes)) stored,
  booking_type text not null check (booking_type in ('one-time', 'recurring')),
  recurrence jsonb,
  status text not null default 'open'
    check (status in ('open', 'pending', 'confirmed', 'cancelled')),
  note text,
  created_at timestamptz not null default now(),
  check (booking_type = 'one-time' or recurrence is not null),
  -- OVERLAP RULE: one instructor can't have two live slots at the same time.
  -- Cancelled slots don't count.
  constraint slots_no_overlap exclude using gist (
    instructor_id with =,
    tsrange(start_at, end_at) with &&
  ) where (status <> 'cancelled')
);

create table public.requests (
  id text primary key default 'req-' || substr(gen_random_uuid()::text, 1, 8),
  family_id text not null references public.families (id) on delete cascade,
  swimmer_id text not null references public.swimmers (id) on delete cascade,
  slot_id text references public.slots (id) on delete set null,
  instructor_id text references public.instructors (id) on delete set null,
  path text not null
    check (path in ('assigned-back-to-back', 'waitlist-drop-in', 'waitlist-recurring')),
  booking_type text not null check (booking_type in ('one-time', 'recurring')),
  length_minutes int not null check (length_minutes in (30, 60)),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'denied', 'confirmed', 'cancelled')),
  denial_reason text,
  decided_by uuid,
  paid_at timestamptz,
  payment_ref text,     -- Stripe Checkout session id, or 'sample' / 'manager'
  amount_cents int check (amount_cents >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- DENIAL RULE: a denied request always carries a reason for the family.
  constraint requests_denial_needs_reason
    check (status <> 'denied' or length(trim(coalesce(denial_reason, ''))) > 0),
  -- CHECKOUT RULE: a confirmed lesson always went through (sample) payment.
  constraint requests_confirmed_needs_payment
    check (status <> 'confirmed' or paid_at is not null)
);

-- DUPLICATE RULE: at most one live request per slot. A second tap, a second
-- phone, or a second family can't book the same slot twice.
create unique index requests_one_live_per_slot
  on public.requests (slot_id)
  where slot_id is not null and status in ('pending', 'approved', 'confirmed');

create index requests_family_idx on public.requests (family_id);
create index requests_instructor_idx on public.requests (instructor_id);
create index slots_instructor_idx on public.slots (instructor_id, start_at);

-- Which app account is which person. One row per login.
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  member_id text not null unique,
  role text not null check (role in ('family', 'instructor', 'manager')),
  family_id text,     -- set for family accounts
  instructor_id text, -- set for instructor accounts
  display_name text not null,
  check (role <> 'family' or family_id is not null),
  check (role <> 'instructor' or instructor_id is not null)
);

-- Club-wide settings (one row).
--   payments_mode: 'sample'      = the Pay button books the lesson, no money moves
--                  'stripe-test' = families pay on Stripe Checkout in test mode
--                  'stripe-live' = real payments (only after the club approves prices)
-- Change it in the SQL Editor:  update public.app_settings set payments_mode = 'stripe-test';
create table public.app_settings (
  id boolean primary key default true check (id),
  payments_mode text not null default 'sample'
    check (payments_mode in ('sample', 'stripe-test', 'stripe-live'))
);
insert into public.app_settings default values;

-- A coach's turn-in for a pay period (replaces handing in the signed slips).
create table public.vouchers (
  id text primary key default 'vch-' || substr(gen_random_uuid()::text, 1, 8),
  instructor_id text not null references public.instructors (id) on delete cascade,
  turned_in_at timestamptz not null default now(),
  status text not null default 'turned-in' check (status in ('turned-in', 'approved')),
  approved_at timestamptz,
  approved_by uuid
);

-- After-lesson record. Replaces the paper slip: the instructor fills it in
-- (most of it is filled in for them from the booking), then the parent signs
-- on the instructor's phone or later in their own app. Once signed it is locked.
create table public.lesson_records (
  id text primary key default 'rec-' || substr(gen_random_uuid()::text, 1, 8),
  request_id text not null references public.requests (id) on delete cascade,
  slot_id text references public.slots (id) on delete set null,
  swimmer_id text not null references public.swimmers (id) on delete cascade,
  family_id text not null references public.families (id) on delete cascade,
  instructor_id text references public.instructors (id) on delete set null,
  lesson_at timestamp not null, -- Pacific wall-clock time of this lesson
  length_minutes int not null check (length_minutes in (30, 60)),
  attendance text not null default 'attended' check (attendance in ('attended', 'no-show')),
  level_worked_on text not null
    check (level_worked_on in ('beginner', 'intermediate', 'advanced', 'swim-team')),
  skills text[] not null default '{}',
  notes text not null default '',
  filled_at timestamptz not null default now(),
  filled_by uuid,
  signed_name text,
  signature_path text,  -- the drawn signature as SVG path data
  signed_at timestamptz,
  signed_via text check (signed_via in ('in-person', 'family-app')),
  -- The parent tapped "Not me" on a signature made on the coach's phone.
  disputed_at timestamptz,
  dispute_reason text,
  voucher_id text references public.vouchers (id) on delete set null,
  unique (request_id, lesson_at),
  check (signed_at is null or (length(trim(coalesce(signed_name, ''))) > 0 and signature_path is not null))
);
-- What the google-sync Edge Function last sent to Google Calendar for each
-- booking, so it only updates events that changed. Only the server reads it.
create table public.calendar_sync (
  request_id text primary key,
  event_id text not null,
  content_hash text not null,
  synced_at timestamptz not null default now()
);

create index lesson_records_family_idx on public.lesson_records (family_id);
create index lesson_records_instructor_idx on public.lesson_records (instructor_id);

-- ---- 2. Who-am-I helpers ----------------------------------------------------

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where user_id = auth.uid()
$$;

create or replace function public.my_family_id() returns text
language sql stable security definer set search_path = public as $$
  select family_id from public.profiles where user_id = auth.uid()
$$;

create or replace function public.my_instructor_id() returns text
language sql stable security definer set search_path = public as $$
  select instructor_id from public.profiles where user_id = auth.uid()
$$;

create or replace function public.require_role(variadic allowed text[]) returns text
language plpgsql stable security definer set search_path = public as $$
declare r text := public.my_role();
begin
  if r is null then
    raise exception 'Please sign in first.' using errcode = '28000';
  end if;
  if not (r = any (allowed)) then
    raise exception 'Your account (%) is not allowed to do that.', r using errcode = '42501';
  end if;
  return r;
end $$;

-- ---- 3. Row Level Security (reads) ------------------------------------------
-- Nobody writes to tables directly; writes go through the functions below.

alter table public.instructors enable row level security;
alter table public.families enable row level security;
alter table public.swimmers enable row level security;
alter table public.slots enable row level security;
alter table public.requests enable row level security;
alter table public.profiles enable row level security;
alter table public.app_settings enable row level security;
alter table public.lesson_records enable row level security;
alter table public.vouchers enable row level security;
alter table public.calendar_sync enable row level security; -- no policies: server only

revoke all on public.instructors, public.families, public.swimmers,
  public.slots, public.requests, public.profiles, public.app_settings,
  public.lesson_records, public.calendar_sync, public.vouchers from anon, authenticated;
grant select on public.instructors, public.families, public.swimmers,
  public.slots, public.requests, public.profiles, public.app_settings,
  public.lesson_records, public.vouchers to authenticated;

create policy "vouchers by role" on public.vouchers
  for select to authenticated
  using (instructor_id = public.my_instructor_id() or public.my_role() = 'manager');

create policy "signed in can read settings" on public.app_settings
  for select to authenticated using (public.my_role() is not null);

-- Lesson records: the family, the lesson's instructor, and managers.
create policy "lesson records by role" on public.lesson_records
  for select to authenticated
  using (
    family_id = public.my_family_id()
    or instructor_id = public.my_instructor_id()
    or public.my_role() = 'manager'
  );

-- Everyone signed in sees instructors and the slot calendar.
create policy "signed in can read instructors" on public.instructors
  for select to authenticated using (public.my_role() is not null);
create policy "signed in can read slots" on public.slots
  for select to authenticated using (public.my_role() is not null);

-- Families see only their own family and swimmers. Staff see everyone.
create policy "family or staff reads families" on public.families
  for select to authenticated
  using (id = public.my_family_id() or public.my_role() in ('instructor', 'manager'));
create policy "family or staff reads swimmers" on public.swimmers
  for select to authenticated
  using (family_id = public.my_family_id() or public.my_role() in ('instructor', 'manager'));

-- Requests: a family sees its own, an instructor sees the ones for them,
-- a manager sees all.
create policy "requests by role" on public.requests
  for select to authenticated
  using (
    family_id = public.my_family_id()
    or instructor_id = public.my_instructor_id()
    or public.my_role() = 'manager'
  );

create policy "own profile or manager" on public.profiles
  for select to authenticated
  using (user_id = auth.uid() or public.my_role() = 'manager');

-- ---- 4. Functions (writes) --------------------------------------------------

-- Turn a row into the JSON shape the app's TypeScript types use.
create or replace function public.slot_json(s public.slots) returns jsonb
language sql stable as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', s.id, 'instructorId', s.instructor_id,
    'start', to_char(s.start_at, 'YYYY-MM-DD"T"HH24:MI:SS'),
    'lengthMinutes', s.length_minutes, 'bookingType', s.booking_type,
    'recurrence', s.recurrence, 'status', s.status, 'note', s.note,
    'createdAt', s.created_at))
$$;

create or replace function public.request_json(r public.requests) returns jsonb
language sql stable as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', r.id, 'familyId', r.family_id, 'swimmerId', r.swimmer_id,
    'slotId', r.slot_id, 'instructorId', r.instructor_id, 'path', r.path,
    'bookingType', r.booking_type, 'lengthMinutes', r.length_minutes,
    'status', r.status, 'denialReason', r.denial_reason, 'paidAt', r.paid_at,
    'paymentRef', r.payment_ref, 'amountCents', r.amount_cents,
    'createdAt', r.created_at, 'updatedAt', r.updated_at))
$$;

-- Instructor (for themselves) or manager (for anyone) opens a slot.
create or replace function public.create_slot(
  p_instructor_id text, p_start timestamp, p_length_minutes int,
  p_booking_type text, p_recurrence jsonb default null, p_note text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r text := public.require_role('instructor', 'manager'); s public.slots;
begin
  if r = 'instructor' and p_instructor_id is distinct from public.my_instructor_id() then
    raise exception 'Instructors can only open slots for themselves.' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.slots
    where instructor_id = p_instructor_id and status <> 'cancelled'
      and tsrange(start_at, end_at) && tsrange(p_start, p_start + make_interval(mins => p_length_minutes))
  ) then
    raise exception 'That time overlaps another slot for this instructor.' using errcode = '23P01';
  end if;
  insert into public.slots (instructor_id, start_at, length_minutes, booking_type, recurrence, note)
  values (p_instructor_id, p_start, p_length_minutes, p_booking_type, p_recurrence, nullif(trim(p_note), ''))
  returning * into s;
  return public.slot_json(s);
end $$;

-- Withdraw a slot. Any live request on it is cancelled too.
create or replace function public.cancel_slot(p_slot_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r text := public.require_role('instructor', 'manager'); s public.slots;
begin
  select * into s from public.slots where id = p_slot_id for update;
  if not found then raise exception 'Slot % not found', p_slot_id using errcode = 'P0002'; end if;
  if r = 'instructor' and s.instructor_id is distinct from public.my_instructor_id() then
    raise exception 'Instructors can only cancel their own slots.' using errcode = '42501';
  end if;
  update public.requests set status = 'cancelled', updated_at = now()
    where slot_id = p_slot_id and status in ('pending', 'approved', 'confirmed');
  update public.slots set status = 'cancelled' where id = p_slot_id returning * into s;
  return public.slot_json(s);
end $$;

-- Family requests a slot (or asks for any eligible instructor).
-- Tapping twice returns the same request instead of making a second one.
create or replace function public.create_request(
  p_family_id text, p_swimmer_id text, p_slot_id text, p_instructor_id text,
  p_path text, p_booking_type text, p_length_minutes int
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r text := public.require_role('family', 'manager');
  s public.slots;
  existing public.requests;
  q public.requests;
  instructor text := p_instructor_id;
begin
  if r = 'family' and p_family_id is distinct from public.my_family_id() then
    raise exception 'You can only request lessons for your own family.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.swimmers where id = p_swimmer_id and family_id = p_family_id) then
    raise exception 'That swimmer is not in this family.' using errcode = '42501';
  end if;

  if p_slot_id is not null then
    -- Lock the slot so two taps at the same moment line up one after the other.
    select * into s from public.slots where id = p_slot_id for update;
    if not found then raise exception 'Slot % not found', p_slot_id using errcode = 'P0002'; end if;

    select * into existing from public.requests
      where slot_id = p_slot_id and swimmer_id = p_swimmer_id
        and status in ('pending', 'approved', 'confirmed');
    if found then return public.request_json(existing); end if; -- duplicate tap

    if s.status <> 'open' then
      raise exception 'That slot is no longer open.' using errcode = '23505';
    end if;

    -- A swimmer can't be in two lessons at the same time.
    if exists (
      select 1 from public.requests q2 join public.slots s2 on s2.id = q2.slot_id
      where q2.swimmer_id = p_swimmer_id and q2.status in ('pending', 'approved', 'confirmed')
        and tsrange(s2.start_at, s2.end_at) && tsrange(s.start_at, s.end_at)
    ) then
      raise exception 'This swimmer already has a lesson at that time.' using errcode = '23P01';
    end if;

    instructor := s.instructor_id;
    update public.slots set status = 'pending' where id = p_slot_id;
  else
    -- "Any instructor" request: block an identical open one from a double tap.
    select * into existing from public.requests
      where slot_id is null and swimmer_id = p_swimmer_id and status = 'pending'
        and path = p_path and booking_type = p_booking_type
        and length_minutes = p_length_minutes
        and instructor_id is not distinct from p_instructor_id;
    if found then return public.request_json(existing); end if;
  end if;

  insert into public.requests (family_id, swimmer_id, slot_id, instructor_id, path, booking_type, length_minutes)
  values (p_family_id, p_swimmer_id, p_slot_id, instructor, p_path, p_booking_type, p_length_minutes)
  returning * into q;
  return public.request_json(q);
end $$;

-- Manager approves. The family then does forms and (sample) checkout.
create or replace function public.approve_request(p_request_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare q public.requests;
begin
  perform public.require_role('manager');
  select * into q from public.requests where id = p_request_id for update;
  if not found then raise exception 'Request % not found', p_request_id using errcode = 'P0002'; end if;
  if q.status = 'approved' then return public.request_json(q); end if; -- duplicate tap
  if q.status <> 'pending' then
    raise exception 'Only pending requests can be approved (this one is %).', q.status using errcode = '22023';
  end if;
  update public.requests
    set status = 'approved', denial_reason = null, decided_by = auth.uid(), updated_at = now()
    where id = p_request_id returning * into q;
  return public.request_json(q);
end $$;

-- Manager denies. A reason is required and is shown to the family.
create or replace function public.deny_request(p_request_id text, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare q public.requests;
begin
  perform public.require_role('manager');
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'A denial reason is required.' using errcode = '22023';
  end if;
  select * into q from public.requests where id = p_request_id for update;
  if not found then raise exception 'Request % not found', p_request_id using errcode = 'P0002'; end if;
  if q.status = 'denied' then return public.request_json(q); end if; -- duplicate tap
  if q.status not in ('pending', 'approved') then
    raise exception 'Only pending or approved requests can be denied (this one is %).', q.status using errcode = '22023';
  end if;
  update public.requests
    set status = 'denied', denial_reason = trim(p_reason), decided_by = auth.uid(), updated_at = now()
    where id = p_request_id returning * into q;
  if q.slot_id is not null then
    update public.slots set status = 'open' where id = q.slot_id and status = 'pending';
  end if;
  return public.request_json(q);
end $$;

-- Sample checkout: the family "pays" (no real money) and the lesson is booked.
-- Only works after a manager approved the request.
create or replace function public.confirm_request(p_request_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r text := public.require_role('family', 'manager'); q public.requests;
begin
  select * into q from public.requests where id = p_request_id for update;
  if not found then raise exception 'Request % not found', p_request_id using errcode = 'P0002'; end if;
  if r = 'family' and q.family_id is distinct from public.my_family_id() then
    raise exception 'You can only check out your own requests.' using errcode = '42501';
  end if;
  if q.status = 'confirmed' then return public.request_json(q); end if; -- duplicate tap
  if q.status <> 'approved' then
    raise exception 'Checkout opens after a manager approves the request (this one is %).', q.status
      using errcode = '22023';
  end if;
  -- With online payments on, families pay through Stripe (mark_request_paid).
  -- A manager can still mark a lesson paid by hand (cash or check).
  if r = 'family' and (select payments_mode from public.app_settings) <> 'sample' then
    raise exception 'Please pay online with the Pay button to book this lesson.' using errcode = '42501';
  end if;
  update public.requests
    set status = 'confirmed', paid_at = now(), updated_at = now(),
        payment_ref = case when r = 'manager' then 'manager' else 'sample' end
    where id = p_request_id returning * into q;
  if q.slot_id is not null then
    update public.slots set status = 'confirmed' where id = q.slot_id;
  end if;
  return public.request_json(q);
end $$;

-- Family edits their swimmer's details (or a manager does it for them).
create or replace function public.update_swimmer(p_swimmer_id text, p_details jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r text := public.require_role('family', 'manager'); sw public.swimmers;
begin
  select * into sw from public.swimmers where id = p_swimmer_id for update;
  if not found then raise exception 'Swimmer % not found', p_swimmer_id using errcode = 'P0002'; end if;
  if r = 'family' and sw.family_id is distinct from public.my_family_id() then
    raise exception 'You can only edit your own swimmers.' using errcode = '42501';
  end if;
  update public.swimmers set
    name = case when p_details ? 'name' then p_details ->> 'name' else name end,
    pronouns = case when p_details ? 'pronouns' then nullif(p_details ->> 'pronouns', '') else pronouns end,
    age = case when p_details ? 'age' then (p_details ->> 'age')::int else age end,
    experience = case when p_details ? 'experience' then coalesce(p_details ->> 'experience', '') else experience end
  where id = p_swimmer_id returning * into sw;
  return to_jsonb(sw);
end $$;

-- Test login helper: makes a Supabase Auth email + password account.
-- Not callable from the app; used by setup and by create_instructor_account.
create or replace function public.make_login(p_email text, p_password text) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid;
begin
  select id into uid from auth.users where email = lower(p_email);
  if found then return uid; end if;
  uid := gen_random_uuid();
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token)
  values (
    '00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated',
    lower(p_email), extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text,
    jsonb_build_object('sub', uid::text, 'email', lower(p_email), 'email_verified', true),
    'email', now(), now(), now());
  return uid;
end $$;
revoke all on function public.make_login(text, text) from public, anon, authenticated;

-- The email behind a member ID. The app signs in with member ID + password
-- and turns the member ID into this email. Keep in sync with memberEmail()
-- in src/data/backends/supabase.ts.
create or replace function public.member_email(p_member_id text) returns text
language sql immutable as $$
  select 'member-' || lower(trim(p_member_id)) || '@example.com'
$$;

-- Manager adds an instructor who can sign in. Returns the new instructor and
-- the member ID to sign in with.
create or replace function public.create_instructor_account(
  p_name text, p_password text, p_gender text default 'unspecified',
  p_years_experience int default 0, p_bio text default '',
  p_levels_taught text[] default '{beginner}',
  p_preferred_age_min int default 3, p_preferred_age_max int default 17
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  ins public.instructors;
  member text;
  uid uuid;
begin
  perform public.require_role('manager');
  if length(coalesce(p_password, '')) < 8 then
    raise exception 'The password needs at least 8 characters.' using errcode = '22023';
  end if;
  -- Next free two-digit member ID (06, 07, ...).
  select lpad((coalesce(max(member_id::int), 0) + 1)::text, 2, '0') into member
    from public.profiles where member_id ~ '^\d+$';
  insert into public.instructors (name, gender, years_experience, bio, levels_taught,
    preferred_age_min, preferred_age_max)
  values (trim(p_name), p_gender, p_years_experience, coalesce(p_bio, ''), p_levels_taught,
    p_preferred_age_min, p_preferred_age_max)
  returning * into ins;
  uid := public.make_login(public.member_email(member), p_password);
  insert into public.profiles (user_id, member_id, role, instructor_id, display_name)
  values (uid, member, 'instructor', ins.id, ins.name);
  return jsonb_build_object('memberId', member, 'instructorId', ins.id);
end $$;

-- Who am I? Called right after sign-in.
create or replace function public.whoami() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'role', role,
    'accountId', coalesce(family_id, instructor_id, 'mgr-' || member_id),
    'displayName', display_name, 'memberId', member_id)
  from public.profiles where user_id = auth.uid()
$$;

-- ---- 4b. Payments and lesson records ----------------------------------------

create or replace function public.lesson_record_json(x public.lesson_records) returns jsonb
language sql stable as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', x.id, 'requestId', x.request_id, 'slotId', x.slot_id,
    'swimmerId', x.swimmer_id, 'familyId', x.family_id, 'instructorId', x.instructor_id,
    'lessonAt', to_char(x.lesson_at, 'YYYY-MM-DD"T"HH24:MI:SS'),
    'lengthMinutes', x.length_minutes, 'attendance', x.attendance,
    'levelWorkedOn', x.level_worked_on, 'skills', to_jsonb(x.skills), 'notes', x.notes,
    'filledAt', x.filled_at, 'signedName', x.signed_name,
    'signaturePath', x.signature_path, 'signedAt', x.signed_at, 'signedVia', x.signed_via,
    'disputedAt', x.disputed_at, 'disputeReason', x.dispute_reason, 'voucherId', x.voucher_id))
$$;

-- Stripe told us the family paid (called by the stripe-webhook Edge Function
-- with the service role key; the app can't call it). Safe to call twice.
create or replace function public.mark_request_paid(
  p_request_id text, p_payment_ref text, p_amount_cents int
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare q public.requests;
begin
  select * into q from public.requests where id = p_request_id for update;
  if not found then raise exception 'Request % not found', p_request_id using errcode = 'P0002'; end if;
  if q.status = 'confirmed' then return public.request_json(q); end if; -- webhook retry
  if q.status <> 'approved' then
    raise exception 'Request % is %, so it was not booked. Refund it in Stripe.', p_request_id, q.status
      using errcode = '22023';
  end if;
  update public.requests
    set status = 'confirmed', paid_at = now(), updated_at = now(),
        payment_ref = p_payment_ref, amount_cents = p_amount_cents
    where id = p_request_id returning * into q;
  if q.slot_id is not null then
    update public.slots set status = 'confirmed' where id = q.slot_id;
  end if;
  return public.request_json(q);
end $$;

-- Instructor (for their own lesson) or manager fills in the after-lesson
-- record. Saving again updates it, until the parent signs.
create or replace function public.save_lesson_record(
  p_request_id text, p_lesson_at timestamp, p_attendance text, p_level text,
  p_skills text[], p_notes text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r text := public.require_role('instructor', 'manager');
  q public.requests;
  s public.slots;
  x public.lesson_records;
begin
  select * into q from public.requests where id = p_request_id;
  if not found then raise exception 'Request % not found', p_request_id using errcode = 'P0002'; end if;
  if r = 'instructor' and q.instructor_id is distinct from public.my_instructor_id() then
    raise exception 'You can only fill in records for your own lessons.' using errcode = '42501';
  end if;
  if q.status <> 'confirmed' then
    raise exception 'Only booked lessons get a lesson record (this one is %).', q.status using errcode = '22023';
  end if;
  select * into s from public.slots where id = q.slot_id;

  select * into x from public.lesson_records where request_id = p_request_id and lesson_at = p_lesson_at for update;
  if found and x.signed_at is not null then
    raise exception 'This record is already signed, so it can''t be changed.' using errcode = '22023';
  end if;

  insert into public.lesson_records (request_id, slot_id, swimmer_id, family_id, instructor_id,
    lesson_at, length_minutes, attendance, level_worked_on, skills, notes, filled_by)
  values (q.id, q.slot_id, q.swimmer_id, q.family_id, coalesce(q.instructor_id, s.instructor_id),
    p_lesson_at, q.length_minutes, p_attendance, p_level, coalesce(p_skills, '{}'),
    coalesce(trim(p_notes), ''), auth.uid())
  on conflict (request_id, lesson_at) do update set
    attendance = excluded.attendance, level_worked_on = excluded.level_worked_on,
    skills = excluded.skills, notes = excluded.notes, filled_at = now(), filled_by = auth.uid()
  returning * into x;
  return public.lesson_record_json(x);
end $$;

-- The parent signs the record: on the instructor's phone at the pool
-- ('in-person', instructor or manager signed in) or in their own app
-- ('family-app', family signed in). Signing twice returns the signed record.
create or replace function public.sign_lesson_record(
  p_record_id text, p_signed_name text, p_signature_path text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r text := public.require_role('family', 'instructor', 'manager'); x public.lesson_records;
begin
  select * into x from public.lesson_records where id = p_record_id for update;
  if not found then raise exception 'Lesson record % not found', p_record_id using errcode = 'P0002'; end if;
  if r = 'family' and x.family_id is distinct from public.my_family_id() then
    raise exception 'You can only sign your own lesson records.' using errcode = '42501';
  end if;
  if r = 'instructor' and x.instructor_id is distinct from public.my_instructor_id() then
    raise exception 'You can only collect signatures for your own lessons.' using errcode = '42501';
  end if;
  if x.signed_at is not null then return public.lesson_record_json(x); end if;
  if length(trim(coalesce(p_signed_name, ''))) = 0 then
    raise exception 'Type the parent''s name to sign.' using errcode = '22023';
  end if;
  if length(coalesce(p_signature_path, '')) < 10 then
    raise exception 'Please sign in the box first.' using errcode = '22023';
  end if;
  update public.lesson_records set
    signed_name = trim(p_signed_name), signature_path = p_signature_path, signed_at = now(),
    signed_via = case when r = 'family' then 'family-app' else 'in-person' end
  where id = p_record_id returning * into x;
  return public.lesson_record_json(x);
end $$;

-- The parent says a signature made on the coach's phone wasn't them. The
-- lesson comes off the coach's voucher (unless already approved) and a
-- manager follows up.
create or replace function public.dispute_lesson_record(p_record_id text, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare x public.lesson_records;
begin
  perform public.require_role('family');
  select * into x from public.lesson_records where id = p_record_id for update;
  if not found or x.family_id is distinct from public.my_family_id() then
    raise exception 'Lesson record % not found', p_record_id using errcode = 'P0002';
  end if;
  if x.disputed_at is not null then return public.lesson_record_json(x); end if;
  if x.signed_via is distinct from 'in-person' then
    raise exception 'Only a signature made on the coach''s phone can be reported.' using errcode = '22023';
  end if;
  update public.lesson_records set
    disputed_at = now(), dispute_reason = nullif(trim(coalesce(p_reason, '')), ''),
    voucher_id = case when exists (select 1 from public.vouchers v where v.id = x.voucher_id and v.status = 'approved')
                      then voucher_id else null end
  where id = p_record_id returning * into x;
  return public.lesson_record_json(x);
end $$;

create or replace function public.voucher_json(v public.vouchers) returns jsonb
language sql stable as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', v.id, 'instructorId', v.instructor_id, 'turnedInAt', v.turned_in_at,
    'status', v.status, 'approvedAt', v.approved_at,
    'recordIds', coalesce((select jsonb_agg(x.id order by x.lesson_at)
                           from public.lesson_records x where x.voucher_id = v.id), '[]'::jsonb)))
$$;

-- Coach turns in every signed, undisputed lesson not turned in yet.
create or replace function public.turn_in_voucher() returns jsonb
language plpgsql security definer set search_path = public as $$
declare me text; v public.vouchers;
begin
  perform public.require_role('instructor');
  me := public.my_instructor_id();
  if not exists (
    select 1 from public.lesson_records
    where instructor_id = me and signed_at is not null and disputed_at is null and voucher_id is null
  ) then
    raise exception 'There are no signed lessons to turn in yet.' using errcode = '22023';
  end if;
  insert into public.vouchers (instructor_id) values (me) returning * into v;
  update public.lesson_records set voucher_id = v.id
    where instructor_id = me and signed_at is not null and disputed_at is null and voucher_id is null;
  return public.voucher_json(v);
end $$;

-- Manager approves a turned-in voucher for billing.
create or replace function public.approve_voucher(p_voucher_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.vouchers;
begin
  perform public.require_role('manager');
  update public.vouchers set status = 'approved', approved_at = coalesce(approved_at, now()), approved_by = auth.uid()
    where id = p_voucher_id returning * into v;
  if not found then raise exception 'Voucher % not found', p_voucher_id using errcode = 'P0002'; end if;
  return public.voucher_json(v);
end $$;

-- Functions are callable only when signed in. Each one checks the role itself.
revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.my_role(), public.my_family_id(), public.my_instructor_id(), public.whoami(),
  public.create_slot(text, timestamp, int, text, jsonb, text),
  public.cancel_slot(text),
  public.create_request(text, text, text, text, text, text, int),
  public.approve_request(text), public.deny_request(text, text), public.confirm_request(text),
  public.update_swimmer(text, jsonb),
  public.save_lesson_record(text, timestamp, text, text, text[], text),
  public.sign_lesson_record(text, text, text),
  public.dispute_lesson_record(text, text),
  public.turn_in_voucher(), public.approve_voucher(text),
  public.create_instructor_account(text, text, text, int, text, text[], int, int)
to authenticated;
-- Only the Stripe webhook (service role) marks a lesson paid.
revoke execute on function public.mark_request_paid(text, text, int) from authenticated;
grant execute on function public.mark_request_paid(text, text, int) to service_role;

-- ---- 5. Realtime ------------------------------------------------------------
-- Phones subscribe to these tables, so a change on one phone shows up on the
-- others within a second. Realtime respects the read rules above.
do $$
declare t text;
begin
  foreach t in array array['instructors', 'families', 'swimmers', 'slots', 'requests', 'lesson_records', 'vouchers'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
