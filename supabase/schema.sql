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

-- SAFETY CHECK: this file wipes the app's tables. Refuse to run on a
-- database that looks like the club's real one (live payments, real card
-- payments, or more families than the test data has). To wipe anyway, on
-- purpose, run this first in the same SQL Editor tab:
--   set mibc.allow_wipe = 'yes';
do $$
declare why text; hit boolean;
begin
  if coalesce(current_setting('mibc.allow_wipe', true), '') = 'yes' then return; end if;
  -- Dynamic SQL, so a brand-new database (no tables yet) passes.
  if to_regclass('public.app_settings') is not null then
    execute 'select exists (select 1 from public.app_settings where payments_mode = ''stripe-live'')' into hit;
    if hit then why := 'payments are set to stripe-live'; end if;
  end if;
  if why is null and to_regclass('public.requests') is not null then
    execute 'select exists (select 1 from public.requests where payment_ref like ''cs_live_%'' or payment_ref like ''pi_%'')' into hit;
    if hit then why := 'it has real card payments'; end if;
  end if;
  if why is null and to_regclass('public.families') is not null then
    execute 'select count(*) > 50 from public.families' into hit;
    if hit then why := 'it has more than 50 families'; end if;
  end if;
  if why is not null then
    raise exception 'Stopped: schema.sql would erase this database, and it looks like the real one (%). Nothing was changed. Back it up first; to wipe it anyway, run  set mibc.allow_wipe = ''yes'';  then this file again.', why;
  end if;
end $$;

drop table if exists public.email_codes cascade;
drop table if exists public.manager_profiles cascade;
drop table if exists public.account_photos cascade;
drop table if exists public.offer_replies cascade;
drop table if exists public.offers cascade;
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

-- Team-features tables (supabase/team-features.sql) have no foreign keys to
-- the tables above, so dropping those leaves their rows behind, pointing at
-- families and requests that no longer exist. A stale pending member charge
-- could then end up on a real member's statement. Running this file starts
-- over, so clear them too (only if team-features.sql has been run before).
do $$
begin
  if to_regclass('public.member_charges') is not null then
    truncate public.member_charges;
  end if;
  if to_regclass('public.notes') is not null then
    truncate public.notes;
  end if;
  if to_regclass('public.notifications') is not null then
    truncate public.notifications;
  end if;
  if to_regclass('public.shift_trades') is not null then
    truncate public.shift_trades;
  end if;
  -- club-programs.sql tables: their links to families, swimmers and instructors are dropped
  -- with those tables above, so clear them too (club-programs.sql puts the links back).
  if to_regclass('public.program_signups') is not null then
    truncate public.program_signups;
  end if;
  if to_regclass('public.instructor_points') is not null then
    truncate public.instructor_points;
  end if;
end $$;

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
  -- Price list and slip: junior = blue slip; director / coordinator = white slip.
  tier text not null default 'junior' check (tier in ('junior', 'director', 'coordinator')),
  title text, -- e.g. 'Aquatics Director', printed on the slip
  -- Weekly availability: [{"weekday": "tue", "from": "15:30", "to": "18:30"}, ...]
  availability jsonb not null default '[]'::jsonb,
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
    check (preferred_instructor_gender in ('female', 'male', 'nonbinary', 'unspecified')),
  photo_url text,
  -- Days and times that usually work: same shape as instructors.availability.
  preferred_times jsonb not null default '[]'::jsonb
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
  notes text not null default '', -- medical, allergies, fears: anything the instructor should know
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
  recurrence jsonb, -- {weekday, startTime, startDate, endDate, exceptions: {"2027-01-20": "2027-01-21T16:00:00" | null}}
  -- private = 1 swimmer; semi-private = up to 2 swimmers, priced per person
  lesson_type text not null default 'private' check (lesson_type in ('private', 'semi-private')),
  status text not null default 'open'
    check (status in ('open', 'pending', 'confirmed', 'cancelled')),
  note text,
  -- How many swimmers are in it (live requests). Families can't read other families' requests,
  -- so this is how they see "1 of 2 places free" on a semi-private lesson. Kept by a trigger.
  places_taken int not null default 0,
  created_at timestamptz not null default now(),
  check (booking_type = 'one-time' or (recurrence is not null and recurrence ? 'endDate')),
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
  lesson_type text not null default 'private' check (lesson_type in ('private', 'semi-private')),
  preferred_times text,   -- "any instructor" requests: days and times that work
  picked_up_at timestamptz, -- an instructor picked up an "any instructor" request
  offer_id text,          -- set when it came from a manager's offer
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'denied', 'confirmed', 'cancelled')),
  denial_reason text,
  decided_by uuid,
  paid_at timestamptz,
  payment_ref text,     -- Stripe Checkout session id, or 'sample' / 'manager'
  amount_cents int check (amount_cents >= 0),
  -- The Stripe Checkout page made for this request, so tapping Pay again
  -- reuses it instead of opening a second one (create-checkout).
  checkout_session_id text,
  checkout_session_expires_at timestamptz,
  -- A Stripe payment that arrived when the lesson was already paid (or was
  -- cancelled). A manager refunds it in Stripe. Set by mark_request_paid.
  refund_needed_ref text,
  refund_needed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- DENIAL RULE: a denied request always carries a reason for the family.
  constraint requests_denial_needs_reason
    check (status <> 'denied' or length(trim(coalesce(denial_reason, ''))) > 0),
  -- CHECKOUT RULE: a confirmed lesson always went through (sample) payment.
  constraint requests_confirmed_needs_payment
    check (status <> 'confirmed' or paid_at is not null)
);

-- DUPLICATE RULE: a swimmer has at most one live request per slot. A second
-- tap or a second phone can't book it twice. How many swimmers fit in a slot
-- (1 private, 2 semi-private) is checked in create_request with the slot locked,
-- so two families can't both take the last place.
create unique index requests_one_live_per_slot_swimmer
  on public.requests (slot_id, swimmer_id)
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
  -- True until they finish first-time setup (details, swimmers, availability).
  needs_setup boolean not null default false,
  -- The email they proved is theirs with an emailed code (lower case).
  email text,
  email_verified_at timestamptz,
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
  lesson_type text not null default 'private' check (lesson_type in ('private', 'semi-private')),
  price_cents int check (price_cents >= 0), -- per person, from the instructor's tier
  -- The instructor's own signature on the slip. Both signatures complete it.
  instructor_signed_name text,
  instructor_signature_path text,
  instructor_signed_at timestamptz,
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

-- A manager's offer of times to families (recurring match, or back-to-back
-- times for assigned families). Held-back times go out only when released.
create table public.offers (
  id text primary key default 'off-' || substr(gen_random_uuid()::text, 1, 8),
  kind text not null check (kind in ('recurring-match', 'back-to-back')),
  instructor_id text not null references public.instructors (id) on delete cascade,
  slot_ids text[] not null check (cardinality(slot_ids) > 0),
  fallback_slot_ids text[] not null default '{}',
  fallback_released_at timestamptz,
  swimmer_ids text[] not null check (cardinality(swimmer_ids) > 0),
  status text not null default 'open' check (status in ('open', 'closed')),
  note text,
  created_by uuid,
  created_at timestamptz not null default now()
);

create table public.offer_replies (
  offer_id text not null references public.offers (id) on delete cascade,
  swimmer_id text not null references public.swimmers (id) on delete cascade,
  family_id text not null references public.families (id) on delete cascade,
  answer text not null check (answer in ('accepted', 'declined')),
  slot_id text references public.slots (id) on delete set null,
  request_id text references public.requests (id) on delete set null,
  at timestamptz not null default now(),
  primary key (offer_id, swimmer_id)
);

-- Profile pictures, one per sign-in account (fam-1, ins-1, mgr-03). Small
-- JPEG data: URLs made in the app (256 px), so no storage bucket is needed.
create table public.account_photos (
  account_id text primary key,
  photo_url text not null check (length(photo_url) <= 400000),
  updated_at timestamptz not null default now()
);

-- A manager's own profile, filled in on first sign-in. Managers who also
-- teach add their weekly availability (same shape as instructors.availability).
create table public.manager_profiles (
  account_id text primary key, -- mgr-<member id>
  name text not null check (length(trim(name)) > 0),
  title text not null default '',
  email text not null default '',
  phone text not null default '',
  teaches boolean not null default false,
  availability jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- Emailed 6-digit codes waiting to be checked, one per login. Only a hash of
-- the code is kept. No one can read this table from the app.
create table public.email_codes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  tries int not null default 0,
  sent_at timestamptz not null default now()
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

-- Is this one of the fictional sample families? Used by sample checkout
-- (confirm_request). This version says no to everyone; supabase/sample-data.sql
-- replaces it with one that lists the sample family ids (generated by
-- scripts/make-sample-sql.ts from src/data/sample-data.ts). Real families get
-- ids like 'fam-1a2b3c4d', so they are never on that list.
create or replace function public.is_sample_family(p_family_id text) returns boolean
language sql immutable set search_path = public as $$
  select false
$$;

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
alter table public.offers enable row level security;
alter table public.offer_replies enable row level security;
alter table public.account_photos enable row level security;
alter table public.manager_profiles enable row level security;
alter table public.email_codes enable row level security; -- no policies: server only

revoke all on public.instructors, public.families, public.swimmers,
  public.slots, public.requests, public.profiles, public.app_settings,
  public.lesson_records, public.calendar_sync, public.vouchers,
  public.offers, public.offer_replies, public.account_photos, public.manager_profiles from anon, authenticated;
-- Email codes are server only (Edge Functions with the service role). No
-- access at all for app users, not even TRUNCATE, which RLS doesn't cover.
revoke all on public.email_codes from anon, authenticated;
grant select on public.instructors, public.families, public.swimmers,
  public.slots, public.requests, public.profiles, public.app_settings,
  public.lesson_records, public.vouchers,
  public.offers, public.offer_replies, public.account_photos, public.manager_profiles to authenticated;

-- Offers: the families they were sent to, the instructor, and managers.
create policy "offers by role" on public.offers
  for select to authenticated
  using (
    public.my_role() = 'manager'
    or instructor_id = public.my_instructor_id()
    or exists (select 1 from public.swimmers w
               where w.id = any (offers.swimmer_ids) and w.family_id = public.my_family_id())
  );
create policy "offer replies by role" on public.offer_replies
  for select to authenticated
  using (
    public.my_role() = 'manager'
    or family_id = public.my_family_id()
    or exists (select 1 from public.offers o where o.id = offer_id and o.instructor_id = public.my_instructor_id())
  );

-- Everyone signed in sees profile pictures (they show on the calendar and menus).
create policy "signed in can read photos" on public.account_photos
  for select to authenticated using (public.my_role() is not null);

-- Staff see managers' profiles (who teaches, and when).
create policy "staff read manager profiles" on public.manager_profiles
  for select to authenticated using (public.my_role() in ('instructor', 'manager'));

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

-- Does the signed-in instructor work with this family? True when they have a
-- request or booking with them (on any of their slots), a lesson record, an
-- assigned swimmer, an offer that went to one of their swimmers, or the family
-- has an open "any instructor" request the instructor could pick up.
create or replace function public.instructor_works_with_family(p_family_id text) returns boolean
language sql stable security definer set search_path = public as $$
  with me as (select public.my_instructor_id() as id)
  select (select id from me) is not null and (
    exists (
      select 1 from public.requests q left join public.slots s on s.id = q.slot_id
      where q.family_id = p_family_id
        and (q.instructor_id = (select id from me) or s.instructor_id = (select id from me)
             or (q.status = 'pending' and q.slot_id is null and q.instructor_id is null)))
    or exists (select 1 from public.lesson_records x
               where x.family_id = p_family_id and x.instructor_id = (select id from me))
    or exists (select 1 from public.swimmers w
               where w.family_id = p_family_id and w.assigned_instructor_id = (select id from me))
    or exists (select 1 from public.offers o join public.swimmers w on w.id = any (o.swimmer_ids)
               where w.family_id = p_family_id and o.instructor_id = (select id from me))
  )
$$;

-- Families see only their own family and swimmers. Managers see everyone.
-- Instructors see the full record (phone, email, swimmer notes) only for
-- families they work with; for everyone else they get the short directory
-- from instructor_family_directory() / instructor_swimmer_directory().
create policy "family or staff reads families" on public.families
  for select to authenticated
  using (id = public.my_family_id() or public.my_role() = 'manager' or public.instructor_works_with_family(id));
create policy "family or staff reads swimmers" on public.swimmers
  for select to authenticated
  using (family_id = public.my_family_id() or public.my_role() = 'manager'
         or public.instructor_works_with_family(family_id));

-- Requests: a family sees its own, an instructor sees the ones for them,
-- a manager sees all.
create policy "requests by role" on public.requests
  for select to authenticated
  using (
    family_id = public.my_family_id()
    or instructor_id = public.my_instructor_id()
    or public.my_role() = 'manager'
    -- Instructors see requests opened to any eligible instructor, so they can pick them up.
    or (public.my_role() = 'instructor' and status = 'pending' and slot_id is null and instructor_id is null)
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
    'lessonType', s.lesson_type, 'status', s.status, 'note', s.note,
    'placesTaken', s.places_taken, 'createdAt', s.created_at))
    -- Added after stripping nulls: a skipped week is stored as null and must stay.
    || case when s.recurrence is null then '{}'::jsonb else jsonb_build_object('recurrence', s.recurrence) end
$$;

create or replace function public.request_json(r public.requests) returns jsonb
language sql stable as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', r.id, 'familyId', r.family_id, 'swimmerId', r.swimmer_id,
    'slotId', r.slot_id, 'instructorId', r.instructor_id, 'path', r.path,
    'bookingType', r.booking_type, 'lengthMinutes', r.length_minutes,
    'lessonType', r.lesson_type, 'preferredTimes', r.preferred_times,
    'pickedUpAt', r.picked_up_at, 'offerId', r.offer_id,
    'status', r.status, 'denialReason', r.denial_reason, 'paidAt', r.paid_at,
    'paymentRef', r.payment_ref, 'amountCents', r.amount_cents,
    'createdAt', r.created_at, 'updatedAt', r.updated_at))
$$;

-- ---- Weekly series ----------------------------------------------------------
-- Every lesson of a slot: one for a one-time slot, one per week for a series
-- (from the first lesson to endDate, with one-date changes applied). Times are
-- Pacific wall-clock (timestamp without time zone), and adding 7 days keeps
-- 4 PM at 4 PM across daylight saving. Same as occurrences() in
-- src/features/scheduling/series.ts.
create or replace function public.occurrences_of(
  p_start timestamp, p_len int, p_type text, p_rec jsonb
) returns table (occ_date text, start_at timestamp, end_at timestamp)
language sql immutable as $$
  with base as (
    select g as t, to_char(g, 'YYYY-MM-DD') as d
    from generate_series(
      p_start,
      case when p_type = 'recurring'
        -- At most 52 weekly lessons (same cap as create_slot and series.ts).
        then least(coalesce((p_rec ->> 'endDate')::date + time '23:59', p_start + interval '25 weeks'),
                   p_start + interval '51 weeks')
        else p_start end,
      interval '7 days') as g
  ), moved as (
    select d, coalesce((p_rec -> 'exceptions' ->> d)::timestamp, t) as t,
           coalesce(p_rec -> 'exceptions', '{}'::jsonb) ? d
             and jsonb_typeof(p_rec -> 'exceptions' -> d) = 'null' as skipped
    from base
  )
  select d, t, t + make_interval(mins => p_len) from moved where not skipped
$$;

-- The first lesson where two slots overlap on any date, or null.
create or replace function public.first_clash(
  a_start timestamp, a_len int, a_type text, a_rec jsonb,
  b_start timestamp, b_len int, b_type text, b_rec jsonb
) returns timestamp
language sql immutable as $$
  select min(a.start_at)
  from public.occurrences_of(a_start, a_len, a_type, a_rec) a
  join public.occurrences_of(b_start, b_len, b_type, b_rec) b
    on a.start_at < b.end_at and b.start_at < a.end_at
$$;

-- First date this instructor is already busy, across every live slot.
create or replace function public.instructor_clash(
  p_instructor_id text, p_start timestamp, p_len int, p_type text, p_rec jsonb, p_ignore_slot text default null
) returns timestamp
language sql stable security definer set search_path = public as $$
  select min(public.first_clash(p_start, p_len, p_type, p_rec, s.start_at, s.length_minutes, s.booking_type, s.recurrence))
  from public.slots s
  where s.instructor_id = p_instructor_id and s.status <> 'cancelled' and s.id is distinct from p_ignore_slot
$$;

-- First date this swimmer already has a lesson, across every live request.
create or replace function public.swimmer_clash(
  p_swimmer_id text, p_start timestamp, p_len int, p_type text, p_rec jsonb, p_ignore_slot text default null
) returns timestamp
language sql stable security definer set search_path = public as $$
  select min(public.first_clash(p_start, p_len, p_type, p_rec, s.start_at, s.length_minutes, s.booking_type, s.recurrence))
  from public.requests q join public.slots s on s.id = q.slot_id
  where q.swimmer_id = p_swimmer_id and q.status in ('pending', 'approved', 'confirmed')
    and s.id is distinct from p_ignore_slot
$$;

create or replace function public.day_text(t timestamp) returns text
language sql immutable as $$ select to_char(t, 'Dy, Mon FMDD') $$;

create or replace function public.slot_capacity(p_lesson_type text) returns int
language sql immutable as $$ select case when p_lesson_type = 'semi-private' then 2 else 1 end $$;

-- A slot is open while it has room, pending while full and waiting for review
-- or payment, confirmed once everyone in it paid. Same rule as refreshSlot()
-- in src/data/backends/memory.ts.
create or replace function public.refresh_slot_status(p_slot_id text) returns void
language plpgsql security definer set search_path = public as $$
declare s public.slots; live int; paid int;
begin
  if p_slot_id is null then return; end if;
  select * into s from public.slots where id = p_slot_id;
  if not found or s.status = 'cancelled' then return; end if;
  select count(*), count(*) filter (where status = 'confirmed') into live, paid
    from public.requests where slot_id = p_slot_id and status in ('pending', 'approved', 'confirmed');
  update public.slots set status = case
      when live < public.slot_capacity(s.lesson_type) then 'open'
      when paid = live then 'confirmed'
      else 'pending' end
    where id = p_slot_id;
end $$;

-- Keep slots.places_taken in step with the live requests on each slot, however they change.
create or replace function public.count_places_taken() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_slot text;
begin
  foreach v_slot in array array[case when tg_op <> 'INSERT' then old.slot_id end, case when tg_op <> 'DELETE' then new.slot_id end] loop
    if v_slot is not null then
      update public.slots s set places_taken = (
        select count(*) from public.requests q where q.slot_id = v_slot and q.status in ('pending', 'approved', 'confirmed'))
      where s.id = v_slot;
    end if;
  end loop;
  return null;
end $$;
revoke all on function public.count_places_taken() from public, anon, authenticated;
create trigger requests_count_places after insert or update of status, slot_id or delete on public.requests
  for each row execute function public.count_places_taken();

-- Slip prices per person, in cents. Keep in step with
-- supabase/functions/_shared/prices.ts.
create or replace function public.lesson_price_cents(p_tier text, p_lesson_type text, p_minutes int) returns int
language sql immutable as $$
  select (case
      when p_tier in ('director', 'coordinator') then case when p_lesson_type = 'semi-private' then 3250 else 5000 end
      else case when p_lesson_type = 'semi-private' then 2500 else 4000 end
    end) * greatest(1, p_minutes / 30)
$$;

-- Instructor (for themselves) or manager (for anyone) opens a slot.
create or replace function public.create_slot(
  p_instructor_id text, p_start timestamp, p_length_minutes int,
  p_booking_type text, p_recurrence jsonb default null, p_note text default null,
  p_lesson_type text default 'private'
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r text := public.require_role('instructor', 'manager'); s public.slots; clash timestamp;
begin
  if r = 'instructor' and p_instructor_id is distinct from public.my_instructor_id() then
    raise exception 'Instructors can only open slots for themselves.' using errcode = '42501';
  end if;
  if p_start is null or p_start <= (now() at time zone 'America/Los_Angeles') then
    raise exception 'Pick a time in the future.' using errcode = '22023';
  end if;
  if length(coalesce(p_note, '')) > 120 then
    raise exception 'Keep the note under 120 characters.' using errcode = '22023';
  end if;
  -- One change to this instructor's times at a time, so two saves at once can't both pass the clash check.
  perform 1 from public.instructors where id = p_instructor_id for update;
  if p_booking_type = 'recurring' then
    if p_recurrence is null or (p_recurrence ->> 'endDate') is null then
      raise exception 'A weekly series needs a start and an end date.' using errcode = '22023';
    end if;
    if (p_recurrence ->> 'endDate')::date < p_start::date then
      raise exception 'The end date is before the first lesson.' using errcode = '22023';
    end if;
    if (p_recurrence ->> 'endDate')::date > p_start::date + 357 then
      raise exception 'A weekly series can be at most 52 weeks long.' using errcode = '22023';
    end if;
  end if;
  -- Every date of a new series is checked, so one taken date blocks it.
  clash := public.instructor_clash(p_instructor_id, p_start, p_length_minutes, p_booking_type, p_recurrence);
  if clash is not null then
    raise exception 'That time overlaps another slot for this instructor on %.', public.day_text(clash)
      using errcode = '23P01';
  end if;
  begin
    insert into public.slots (instructor_id, start_at, length_minutes, booking_type, recurrence, note, lesson_type)
    values (p_instructor_id, p_start, p_length_minutes, p_booking_type, p_recurrence, nullif(trim(p_note), ''),
      coalesce(p_lesson_type, 'private'))
    returning * into s;
  exception when exclusion_violation then
    raise exception 'That time overlaps another slot for this instructor.' using errcode = '23P01';
  end;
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
  -- A cancelled lesson can't be traded any more (team-features.sql makes the table).
  if to_regclass('public.shift_trades') is not null then
    execute 'update public.shift_trades set status = ''withdrawn'' where slot_id = $1 and status in (''open'', ''claimed'')'
      using p_slot_id;
  end if;
  return public.slot_json(s);
end $$;

-- Family requests a slot (or asks for any eligible instructor).
-- Tapping twice returns the same request instead of making a second one.
create or replace function public.create_request(
  p_family_id text, p_swimmer_id text, p_slot_id text, p_instructor_id text,
  p_path text, p_booking_type text, p_length_minutes int,
  p_lesson_type text default 'private', p_preferred_times text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r text := public.require_role('family', 'manager');
  s public.slots;
  existing public.requests;
  q public.requests;
  instructor text := p_instructor_id;
  lesson text := coalesce(p_lesson_type, 'private');
  kind text := p_booking_type;
  minutes int := p_length_minutes;
  clash timestamp;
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

    -- Room left? Private holds 1 swimmer, semi-private 2.
    if s.status <> 'open' or (
      select count(*) from public.requests
      where slot_id = p_slot_id and status in ('pending', 'approved', 'confirmed')
    ) >= public.slot_capacity(s.lesson_type) then
      raise exception 'That slot is no longer open.' using errcode = '23505';
    end if;
    if not exists (select 1 from public.occurrences_of(s.start_at, s.length_minutes, s.booking_type, s.recurrence) o
                   where o.start_at > (now() at time zone 'America/Los_Angeles')) then
      raise exception 'That time has already passed.' using errcode = '22023';
    end if;

    -- A swimmer can't be in two lessons at the same time, on any date of a series. Lock the
    -- swimmer first (after the slot, as everywhere), so two requests at once line up.
    perform 1 from public.swimmers where id = p_swimmer_id for update;
    clash := public.swimmer_clash(p_swimmer_id, s.start_at, s.length_minutes, s.booking_type, s.recurrence, s.id);
    if clash is not null then
      raise exception 'This swimmer already has a lesson then (%).', public.day_text(clash) using errcode = '23P01';
    end if;

    -- The slot decides what is booked, never what the app sent.
    instructor := s.instructor_id;
    lesson := s.lesson_type;
    kind := s.booking_type;
    minutes := s.length_minutes;
  else
    -- "Any instructor" request: block an identical open one from a double tap.
    perform 1 from public.swimmers where id = p_swimmer_id for update;
    select * into existing from public.requests
      where slot_id is null and swimmer_id = p_swimmer_id and status = 'pending'
        and path = p_path and booking_type = p_booking_type
        and length_minutes = p_length_minutes
        and instructor_id is not distinct from p_instructor_id;
    if found then return public.request_json(existing); end if;
  end if;

  insert into public.requests (family_id, swimmer_id, slot_id, instructor_id, path, booking_type,
    length_minutes, lesson_type, preferred_times)
  values (p_family_id, p_swimmer_id, p_slot_id, instructor, p_path, kind, minutes,
    lesson, nullif(trim(coalesce(p_preferred_times, '')), ''))
  returning * into q;
  perform public.refresh_slot_status(q.slot_id);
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
  perform public.refresh_slot_status(q.slot_id);
  return public.request_json(q);
end $$;

-- Family withdraws its own request before it's paid for (a mis-tap, or plans changed),
-- so the time opens up for other families again. Paid lessons go through the club.
create or replace function public.cancel_my_request(p_request_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare q public.requests;
begin
  perform public.require_role('family');
  select * into q from public.requests where id = p_request_id for update;
  if not found or q.family_id is distinct from public.my_family_id() then
    raise exception 'Request % not found', p_request_id using errcode = 'P0002';
  end if;
  if q.status = 'cancelled' then return public.request_json(q); end if; -- duplicate tap
  if q.status not in ('pending', 'approved') then
    raise exception 'Only a request that isn''t paid for yet can be withdrawn. For a booked lesson, contact the club.'
      using errcode = '22023';
  end if;
  update public.requests set status = 'cancelled', updated_at = now() where id = p_request_id returning * into q;
  perform public.refresh_slot_status(q.slot_id);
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
  -- Sample checkout books a lesson with no money. It only works for the
  -- fictional sample families (public.is_sample_family: the family ids in
  -- supabase/sample-data.sql), so a real member who signs up while
  -- payments_mode is still 'sample' can't get free lessons. Don't check the
  -- membership number: sample and real members both use MIBC- numbers.
  -- See docs/before-launch.md.
  if r = 'family' and not public.is_sample_family(q.family_id) then
    raise exception 'Online payment isn''t set up yet. Charge the lesson to your member account, or ask the front desk.'
      using errcode = '42501';
  end if;
  update public.requests
    set status = 'confirmed', paid_at = now(), updated_at = now(),
        payment_ref = case when r = 'manager' then 'manager' else 'sample' end
    where id = p_request_id returning * into q;
  perform public.refresh_slot_status(q.slot_id);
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
  -- Same checks as the app (src/features/setup/checks.ts).
  if p_details ? 'name' and trim(coalesce(p_details ->> 'name', '')) = '' then
    raise exception 'Enter the swimmer''s name.' using errcode = '22023';
  end if;
  if p_details ? 'name' and length(trim(p_details ->> 'name')) > 80 then
    raise exception 'Keep the name under 80 characters.' using errcode = '22023';
  end if;
  if length(coalesce(p_details ->> 'pronouns', '')) > 30 then
    raise exception 'Keep pronouns under 30 characters.' using errcode = '22023';
  end if;
  if p_details ? 'age' and coalesce(p_details ->> 'age', '') !~ '^\d{1,3}$' then
    raise exception 'Enter the swimmer''s age as a number.' using errcode = '22023';
  end if;
  if p_details ? 'age' and coalesce((p_details ->> 'age')::int not between 3 and 17, true) then
    raise exception 'Our instructors teach swimmers aged 3 to 17. For other ages, please ask the front desk.'
      using errcode = '22023';
  end if;
  update public.swimmers set
    name = case when p_details ? 'name' then trim(p_details ->> 'name') else name end,
    pronouns = case when p_details ? 'pronouns' then nullif(p_details ->> 'pronouns', '') else pronouns end,
    age = case when p_details ? 'age' then (p_details ->> 'age')::int else age end,
    experience = case when p_details ? 'experience' then coalesce(p_details ->> 'experience', '') else experience end,
    parent_estimated_level = case when p_details ? 'parentEstimatedLevel'
      then p_details ->> 'parentEstimatedLevel' else parent_estimated_level end,
    goals = case when p_details ? 'goals' then coalesce(p_details ->> 'goals', '') else goals end,
    notes = case when p_details ? 'notes' then coalesce(p_details ->> 'notes', '') else notes end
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
  if found then
    -- An older login with this email (e.g. kept after the tables were reset): the new password wins.
    update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now()
      where id = uid;
    return uid;
  end if;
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
  p_preferred_age_min int default 3, p_preferred_age_max int default 17,
  p_tier text default 'junior'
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
  -- Passwords are stored with bcrypt, which ignores anything past 72 bytes.
  if octet_length(p_password) > 72 then
    raise exception 'The password can be at most 72 characters.' using errcode = '22023';
  end if;
  -- Next free two-digit member ID (06, 07, ...).
  select lpad((coalesce(max(member_id::int), 0) + 1)::text, 2, '0') into member
    from public.profiles where member_id ~ '^\d+$';
  insert into public.instructors (name, gender, years_experience, bio, levels_taught,
    preferred_age_min, preferred_age_max, tier)
  values (trim(p_name), p_gender, p_years_experience, coalesce(p_bio, ''), p_levels_taught,
    p_preferred_age_min, p_preferred_age_max, coalesce(p_tier, 'junior'))
  returning * into ins;
  uid := public.make_login(public.member_email(member), p_password);
  -- They fill in their own profile and weekly availability on first sign-in.
  insert into public.profiles (user_id, member_id, role, instructor_id, display_name, needs_setup)
  values (uid, member, 'instructor', ins.id, ins.name, true);
  return jsonb_build_object('memberId', member, 'instructorId', ins.id);
end $$;

-- Who am I? Called right after sign-in.
create or replace function public.whoami() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'role', role,
    'accountId', coalesce(family_id, instructor_id, 'mgr-' || member_id),
    'displayName', display_name, 'memberId', member_id, 'needsSetup', needs_setup,
    'email', email, 'emailVerified', email_verified_at is not null)
  from public.profiles where user_id = auth.uid()
$$;

-- Makes a new 6-digit email code for a login and returns it, so the
-- send-email-code Edge Function can email it. Server only (service role).
-- One code a minute at most; each lasts 10 minutes and allows 5 tries.
create or replace function public.issue_email_code(p_user_id uuid, p_email text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare code text; clean text := lower(trim(coalesce(p_email, '')));
begin
  if length(clean) > 254 or clean !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'That email doesn''t look right.' using errcode = '22023';
  end if;
  if exists (select 1 from public.email_codes where user_id = p_user_id and sent_at > now() - interval '1 minute') then
    raise exception 'We just sent a code. Wait a minute before asking for another.' using errcode = '22023';
  end if;
  -- From the cryptographic random generator, not random(), which can be predicted.
  code := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % 1000000))::text, 6, '0');
  insert into public.email_codes (user_id, email, code_hash, expires_at)
  values (p_user_id, clean, extensions.crypt(code, extensions.gen_salt('bf')), now() + interval '10 minutes')
  on conflict (user_id) do update set email = excluded.email, code_hash = excluded.code_hash,
    expires_at = excluded.expires_at, tries = 0, sent_at = now();
  return code;
end $$;

-- The signed-in person types the emailed code. On success their email is
-- saved as verified (and on their family record). Returns whoami().
create or replace function public.verify_email_code(p_email text, p_code text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare c public.email_codes; p public.profiles;
begin
  perform public.require_role('family', 'instructor', 'manager');
  select * into c from public.email_codes where user_id = auth.uid() for update;
  if not found or c.email <> lower(trim(coalesce(p_email, ''))) or c.expires_at < now() then
    raise exception 'That code has expired. Send a new one.' using errcode = '22023';
  end if;
  if c.tries >= 5 then
    raise exception 'Too many wrong tries. Send a new code.' using errcode = '22023';
  end if;
  if c.code_hash <> extensions.crypt(trim(coalesce(p_code, '')), c.code_hash) then
    update public.email_codes set tries = tries + 1 where user_id = auth.uid();
    -- Return instead of raising, so the extra try is saved; the app shows the message.
    return jsonb_build_object('error', 'That code isn''t right. Check the email and try again.');
  end if;
  delete from public.email_codes where user_id = auth.uid();
  update public.profiles set email = c.email, email_verified_at = now() where user_id = auth.uid() returning * into p;
  if p.family_id is not null then
    update public.families set email = c.email where id = p.family_id;
  end if;
  return public.whoami();
end $$;

-- Checks weekly availability: [{weekday, from, to}], times "HH:mm", end after
-- start, at least 30 minutes, and no overlaps on the same day.
-- Same rules as checkAvailability() in src/features/availability/availability.ts.
create or replace function public.clean_availability(p jsonb) returns jsonb
language plpgsql immutable as $$
declare w jsonb; prev jsonb; days text[] := array['mon','tue','wed','thu','fri','sat','sun']; sorted jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'array' then return '[]'::jsonb; end if;
  for w in select value from jsonb_array_elements(p) loop
    if not (w ->> 'weekday' = any (days)) or coalesce(w ->> 'from', '') !~ '^\d{2}:\d{2}$'
       or coalesce(w ->> 'to', '') !~ '^\d{2}:\d{2}$' then
      raise exception 'Pick a day, start and end time for each available time.' using errcode = '22023';
    end if;
    if (w ->> 'to')::time < (w ->> 'from')::time + interval '30 minutes' then
      raise exception 'Each available time needs to end at least 30 minutes after it starts.' using errcode = '22023';
    end if;
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object('weekday', value ->> 'weekday', 'from', value ->> 'from', 'to', value ->> 'to')
                            order by array_position(days, value ->> 'weekday'), value ->> 'from'), '[]'::jsonb)
    into sorted from jsonb_array_elements(p);
  for w in select value from jsonb_array_elements(sorted) loop
    if prev is not null and prev ->> 'weekday' = w ->> 'weekday' and (w ->> 'from')::time < (prev ->> 'to')::time then
      raise exception 'Two of your available times on the same day overlap.' using errcode = '22023';
    end if;
    prev := w;
  end loop;
  return sorted;
end $$;

-- First-time setup (also used to edit it later). A family saves the parent's
-- details and each swimmer; an instructor saves their profile and weekly
-- availability; a manager saves their profile, plus availability if they teach.
-- Marks the account as set up and returns whoami().
create or replace function public.complete_setup(p_setup jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  p public.profiles;
  sw jsonb;
  shown text;
  levels text[];
begin
  perform public.require_role('family', 'instructor', 'manager');
  select * into p from public.profiles where user_id = auth.uid();
  if p_setup ->> 'role' is distinct from p.role then
    raise exception 'That setup is for a different kind of account.' using errcode = '22023';
  end if;
  if p.email_verified_at is null or p.email is distinct from lower(trim(coalesce(p_setup ->> 'email', ''))) then
    raise exception 'Verify your email with the code we send you first.' using errcode = '22023';
  end if;

  if p.role = 'family' then
    shown := trim(coalesce(p_setup ->> 'guardianName', ''));
    if shown = '' then raise exception 'Enter the parent or guardian''s name.' using errcode = '22023'; end if;
    if jsonb_array_length(coalesce(p_setup -> 'swimmers', '[]'::jsonb)) = 0 then
      raise exception 'Add at least one swimmer.' using errcode = '22023';
    end if;
    if jsonb_array_length(coalesce(p_setup -> 'preferredTimes', '[]'::jsonb)) = 0 then
      raise exception 'Add at least one day and time that works for lessons.' using errcode = '22023';
    end if;
    update public.families set
      guardian_name = shown,
      email = p.email,
      phone = trim(coalesce(p_setup ->> 'phone', '')),
      -- member_id is NOT taken from the setup form: it is the membership
      -- number the account signed up with, and billing depends on it.
      preferred_times = public.clean_availability(p_setup -> 'preferredTimes')
    where id = p.family_id;
    for sw in select value from jsonb_array_elements(p_setup -> 'swimmers') loop
      if trim(coalesce(sw ->> 'name', '')) = '' then
        raise exception 'Every swimmer needs a name.' using errcode = '22023';
      end if;
      if coalesce((sw ->> 'age')::int not between 3 and 17, true) then
        raise exception 'Our instructors teach swimmers aged 3 to 17, so % needs to be in that range. For other ages, please ask the front desk.',
          trim(sw ->> 'name') using errcode = '22023';
      end if;
      if sw ? 'id' and exists (select 1 from public.swimmers where id = sw ->> 'id' and family_id = p.family_id) then
        update public.swimmers set
          name = trim(sw ->> 'name'), pronouns = nullif(trim(coalesce(sw ->> 'pronouns', '')), ''),
          age = (sw ->> 'age')::int, parent_estimated_level = sw ->> 'parentEstimatedLevel',
          experience = coalesce(sw ->> 'experience', ''), goals = coalesce(sw ->> 'goals', ''),
          notes = coalesce(sw ->> 'notes', '')
        where id = sw ->> 'id';
      else
        -- New swimmers start on the waitlist until a manager matches them with an instructor.
        insert into public.swimmers (family_id, name, pronouns, age, parent_estimated_level,
          experience, goals, notes, on_waitlist)
        values (p.family_id, trim(sw ->> 'name'), nullif(trim(coalesce(sw ->> 'pronouns', '')), ''),
          (sw ->> 'age')::int, sw ->> 'parentEstimatedLevel', coalesce(sw ->> 'experience', ''),
          coalesce(sw ->> 'goals', ''), coalesce(sw ->> 'notes', ''), true);
      end if;
    end loop;

  elsif p.role = 'instructor' then
    shown := trim(coalesce(p_setup ->> 'name', ''));
    if shown = '' then raise exception 'Enter your name.' using errcode = '22023'; end if;
    select coalesce(array_agg(value), '{}') into levels from jsonb_array_elements_text(p_setup -> 'levelsTaught');
    if cardinality(levels) = 0 then raise exception 'Pick at least one level you teach.' using errcode = '22023'; end if;
    update public.instructors set
      name = shown,
      gender = coalesce(p_setup ->> 'gender', gender),
      years_experience = greatest(0, coalesce((p_setup ->> 'yearsExperience')::int, 0)),
      bio = trim(coalesce(p_setup ->> 'bio', '')),
      preferred_age_min = (p_setup -> 'preferredAges' ->> 'min')::int,
      preferred_age_max = (p_setup -> 'preferredAges' ->> 'max')::int,
      levels_taught = levels,
      availability = public.clean_availability(p_setup -> 'availability')
    where id = p.instructor_id;

  else
    shown := trim(coalesce(p_setup ->> 'name', ''));
    if shown = '' then raise exception 'Enter your name.' using errcode = '22023'; end if;
    insert into public.manager_profiles (account_id, name, title, email, phone, teaches, availability)
    values ('mgr-' || p.member_id, shown, trim(coalesce(p_setup ->> 'title', '')),
      p.email, trim(coalesce(p_setup ->> 'phone', '')),
      coalesce((p_setup ->> 'teaches')::boolean, false),
      case when coalesce((p_setup ->> 'teaches')::boolean, false)
           then public.clean_availability(p_setup -> 'availability') else '[]'::jsonb end)
    on conflict (account_id) do update set name = excluded.name, title = excluded.title,
      email = excluded.email, phone = excluded.phone, teaches = excluded.teaches,
      availability = excluded.availability, updated_at = now();
  end if;

  update public.profiles set display_name = shown, needs_setup = false where user_id = auth.uid();
  return public.whoami();
end $$;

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
    'disputedAt', x.disputed_at, 'disputeReason', x.dispute_reason, 'voucherId', x.voucher_id,
    'lessonType', x.lesson_type, 'priceCents', x.price_cents,
    'instructorSignedName', x.instructor_signed_name,
    'instructorSignaturePath', x.instructor_signature_path,
    'instructorSignedAt', x.instructor_signed_at))
$$;

-- Stripe told us the family paid (called by the stripe-webhook Edge Function
-- with the service role key; the app can't call it). Safe to call twice.
-- Returns {request, refundNeeded}. refundNeeded is true when this payment
-- can't book the lesson: it was already paid another way (a second Checkout
-- page, member account, front desk) or it was cancelled or denied meanwhile.
-- The payment is then flagged on the request and managers are told to refund
-- it in Stripe; the webhook logs it too.
create or replace function public.mark_request_paid(
  p_request_id text, p_payment_ref text, p_amount_cents int
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare q public.requests; why text;
begin
  select * into q from public.requests where id = p_request_id for update;
  if not found then raise exception 'Request % not found', p_request_id using errcode = 'P0002'; end if;
  if q.status = 'confirmed' and q.payment_ref is not distinct from p_payment_ref then
    return jsonb_build_object('request', public.request_json(q), 'refundNeeded', false); -- webhook retry
  end if;
  if q.status = 'confirmed' then
    why := 'it was already paid (' || coalesce(q.payment_ref, 'unknown') || ')';
  elsif q.status <> 'approved' then
    why := 'it is ' || q.status;
  end if;
  if why is not null then
    update public.requests set refund_needed_ref = p_payment_ref, refund_needed_at = now(), updated_at = now()
      where id = p_request_id returning * into q;
    if to_regprocedure('public.push_notification(text, text, text, text)') is not null then
      perform public.push_notification('managers', 'Refund needed',
        'A card payment (' || p_payment_ref || ', $' || to_char(coalesce(p_amount_cents, 0) / 100.0, 'FM999990.00')
          || ') came in for request ' || p_request_id || ', but ' || why
          || '. Refund it in the Stripe dashboard.', 'payment');
    end if;
    return jsonb_build_object('request', public.request_json(q), 'refundNeeded', true, 'reason', why);
  end if;
  update public.requests
    set status = 'confirmed', paid_at = now(), updated_at = now(),
        payment_ref = p_payment_ref, amount_cents = p_amount_cents
    where id = p_request_id returning * into q;
  perform public.refresh_slot_status(q.slot_id);
  return jsonb_build_object('request', public.request_json(q), 'refundNeeded', false);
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
  if not found then
    raise exception 'This lesson has no time on the calendar yet.' using errcode = '22023';
  end if;
  -- The date must be a real lesson of this booking (moved and skipped weeks
  -- applied), and one that has started (Pacific wall-clock time; the same rule
  -- as the lesson_records_not_future trigger in team-features.sql).
  if not exists (
    select 1 from public.occurrences_of(s.start_at, s.length_minutes, s.booking_type, s.recurrence) o
    where o.start_at = p_lesson_at
  ) then
    raise exception 'That isn''t one of this lesson''s dates.' using errcode = '22023';
  end if;
  if p_lesson_at > (now() at time zone 'America/Los_Angeles') then
    raise exception 'This lesson hasn''t happened yet. Fill out the slip once it has started.' using errcode = '22023';
  end if;

  select * into x from public.lesson_records where request_id = p_request_id and lesson_at = p_lesson_at for update;
  if found and x.signed_at is not null then
    raise exception 'This record is already signed, so it can''t be changed.' using errcode = '22023';
  end if;

  insert into public.lesson_records (request_id, slot_id, swimmer_id, family_id, instructor_id,
    lesson_at, length_minutes, attendance, level_worked_on, skills, notes, filled_by,
    lesson_type, price_cents)
  values (q.id, q.slot_id, q.swimmer_id, q.family_id, coalesce(q.instructor_id, s.instructor_id),
    p_lesson_at, q.length_minutes, p_attendance, p_level, coalesce(p_skills, '{}'),
    coalesce(trim(p_notes), ''), auth.uid(), q.lesson_type,
    public.lesson_price_cents(
      (select tier from public.instructors where id = coalesce(q.instructor_id, s.instructor_id)),
      q.lesson_type, q.length_minutes))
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

-- The instructor signs their side of the slip (instructor or manager).
create or replace function public.instructor_sign_lesson_record(
  p_record_id text, p_signed_name text, p_signature_path text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r text := public.require_role('instructor', 'manager'); x public.lesson_records;
begin
  select * into x from public.lesson_records where id = p_record_id for update;
  if not found then raise exception 'Lesson record % not found', p_record_id using errcode = 'P0002'; end if;
  if r = 'instructor' and x.instructor_id is distinct from public.my_instructor_id() then
    raise exception 'You can only sign the slips for your own lessons.' using errcode = '42501';
  end if;
  if x.instructor_signed_at is not null then return public.lesson_record_json(x); end if;
  if length(trim(coalesce(p_signed_name, ''))) = 0 then
    raise exception 'Type your name to sign.' using errcode = '22023';
  end if;
  if length(coalesce(p_signature_path, '')) < 10 then
    raise exception 'Please sign in the box first.' using errcode = '22023';
  end if;
  update public.lesson_records set
    instructor_signed_name = trim(p_signed_name), instructor_signature_path = p_signature_path,
    instructor_signed_at = now()
  where id = p_record_id returning * into x;
  return public.lesson_record_json(x);
end $$;

-- ---- 4c. Week 3: weekly series changes, pickups, offers, photos -------------

-- Change one date of a weekly series, or skip it (p_new_start null), without
-- touching the other weeks. p_date is the day it normally falls on.
create or replace function public.move_occurrence(p_slot_id text, p_date text, p_new_start timestamp) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r text := public.require_role('instructor', 'manager');
  s public.slots;
  usual timestamp;
  ex jsonb;
  clash timestamp;
  q public.requests;
begin
  select * into s from public.slots where id = p_slot_id for update;
  if not found then raise exception 'Slot % not found', p_slot_id using errcode = 'P0002'; end if;
  if r = 'instructor' and s.instructor_id is distinct from public.my_instructor_id() then
    raise exception 'Instructors can only change their own lessons.' using errcode = '42501';
  end if;
  if s.booking_type <> 'recurring' then
    raise exception 'Only a weekly series has dates to change.' using errcode = '22023';
  end if;
  select o.start_at into usual
    from public.occurrences_of(s.start_at, s.length_minutes, s.booking_type, s.recurrence - 'exceptions') o
    where o.occ_date = p_date;
  if usual is null then raise exception 'That date isn''t part of this series.' using errcode = '22023'; end if;
  ex := coalesce(s.recurrence -> 'exceptions', '{}'::jsonb);
  -- Same checks as checkMove() in src/features/instructor/slot-form.ts. A week that has already
  -- started keeps its time (it may have a lesson slip); a new time must be ahead and in pool hours.
  if coalesce((ex ->> p_date)::timestamp, usual) <= (now() at time zone 'America/Los_Angeles') then
    raise exception 'This week''s lesson has already started, so it can''t be changed.' using errcode = '22023';
  end if;
  if p_new_start is not null and p_new_start <> usual then
    if p_new_start::time < time '06:00' or p_new_start::time + make_interval(mins => s.length_minutes) > time '21:00'
       or p_new_start::time + make_interval(mins => s.length_minutes) < p_new_start::time then
      raise exception 'Lessons must fit between 6:00 AM and 9:00 PM.' using errcode = '22023';
    end if;
    if p_new_start <= (now() at time zone 'America/Los_Angeles') then
      raise exception 'Pick a time in the future.' using errcode = '22023';
    end if;
  end if;
  perform 1 from public.instructors where id = s.instructor_id for no key update; -- "no key": a booking being saved may still point at them

  if p_new_start is null then
    ex := ex || jsonb_build_object(p_date, null);
  elsif p_new_start = usual then
    ex := ex - p_date;
  else
    clash := public.instructor_clash(s.instructor_id, p_new_start, s.length_minutes, 'one-time', null, s.id);
    if clash is not null then
      raise exception 'That time overlaps another slot for this instructor on %.', public.day_text(clash)
        using errcode = '23P01';
    end if;
    if public.first_clash(p_new_start, s.length_minutes, 'one-time', null, s.start_at, s.length_minutes,
         s.booking_type, jsonb_set(s.recurrence, '{exceptions}', ex || jsonb_build_object(p_date, null))) is not null then
      raise exception 'That time overlaps another week of this series.' using errcode = '23P01';
    end if;
    for q in select * from public.requests where slot_id = s.id and status in ('pending', 'approved', 'confirmed') order by swimmer_id loop
      perform 1 from public.swimmers where id = q.swimmer_id for update; -- a booking for them may be going in right now
      if public.swimmer_clash(q.swimmer_id, p_new_start, s.length_minutes, 'one-time', null, s.id) is not null then
        raise exception 'A swimmer in this lesson already has another lesson then.' using errcode = '23P01';
      end if;
    end loop;
    ex := ex || jsonb_build_object(p_date, to_char(p_new_start, 'YYYY-MM-DD"T"HH24:MI:SS'));
  end if;

  update public.slots set recurrence = jsonb_set(recurrence, '{exceptions}', ex)
    where id = p_slot_id returning * into s;
  return public.slot_json(s);
end $$;

-- An instructor picks up a request a family opened to any eligible
-- instructor, by putting it in one of their own open times. It stays pending
-- for a manager to approve.
create or replace function public.pick_up_request(p_request_id text, p_slot_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me text;
  q public.requests;
  s public.slots;
  ins public.instructors;
  w public.swimmers;
  clash timestamp;
begin
  perform public.require_role('instructor');
  me := public.my_instructor_id();
  select * into q from public.requests where id = p_request_id for update;
  if not found then raise exception 'Request % not found', p_request_id using errcode = 'P0002'; end if;
  if q.status <> 'pending' or q.slot_id is not null or q.instructor_id is not null then
    if q.instructor_id = me and q.slot_id = p_slot_id then return public.request_json(q); end if; -- duplicate tap
    raise exception 'Another instructor already picked up this request.' using errcode = '23505';
  end if;
  select * into s from public.slots where id = p_slot_id for update;
  if not found or s.instructor_id is distinct from me then
    raise exception 'Pick one of your own open times.' using errcode = '42501';
  end if;
  if s.status <> 'open' or (
    select count(*) from public.requests
    where slot_id = s.id and status in ('pending', 'approved', 'confirmed')
  ) >= public.slot_capacity(s.lesson_type) then
    raise exception 'That time is no longer open.' using errcode = '23505';
  end if;
  if s.length_minutes <> q.length_minutes then
    raise exception 'This request is for % minutes.', q.length_minutes using errcode = '22023';
  end if;
  if s.booking_type <> q.booking_type then
    raise exception '%', case when q.booking_type = 'recurring' then 'This family wants a weekly time.'
      else 'This family wants a one-time lesson.' end using errcode = '22023';
  end if;
  if s.lesson_type <> q.lesson_type then
    raise exception '%', case when q.lesson_type = 'semi-private' then 'This family wants a semi-private lesson.'
      else 'This family wants a private lesson.' end using errcode = '22023';
  end if;
  select * into ins from public.instructors where id = me;
  select * into w from public.swimmers where id = q.swimmer_id;
  if not (coalesce(w.assessed_level, w.parent_estimated_level) = any (ins.levels_taught)) then
    raise exception 'This swimmer''s level isn''t one you teach.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.occurrences_of(s.start_at, s.length_minutes, s.booking_type, s.recurrence) o
                 where o.start_at > (now() at time zone 'America/Los_Angeles')) then
    raise exception 'That time has already passed.' using errcode = '22023';
  end if;
  perform 1 from public.swimmers where id = q.swimmer_id for update;
  clash := public.swimmer_clash(q.swimmer_id, s.start_at, s.length_minutes, s.booking_type, s.recurrence, s.id);
  if clash is not null then
    raise exception 'This swimmer already has a lesson then (%).', public.day_text(clash) using errcode = '23P01';
  end if;
  update public.requests set slot_id = s.id, instructor_id = me, lesson_type = s.lesson_type,
      picked_up_at = now(), updated_at = now()
    where id = p_request_id returning * into q;
  perform public.refresh_slot_status(s.id);
  return public.request_json(q);
end $$;

create or replace function public.offer_json(o public.offers) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', o.id, 'kind', o.kind, 'instructorId', o.instructor_id,
    'slotIds', to_jsonb(o.slot_ids), 'fallbackSlotIds', to_jsonb(o.fallback_slot_ids),
    'fallbackReleasedAt', o.fallback_released_at, 'swimmerIds', to_jsonb(o.swimmer_ids),
    'status', o.status, 'note', o.note, 'createdAt', o.created_at,
    'replies', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'swimmerId', x.swimmer_id, 'familyId', x.family_id, 'answer', x.answer,
        'slotId', x.slot_id, 'requestId', x.request_id, 'at', x.at)) order by x.at)
      from public.offer_replies x where x.offer_id = o.id), '[]'::jsonb)))
$$;

-- Manager sends times to families. Sending it is the manager's approval.
create or replace function public.send_offer(
  p_kind text, p_slot_ids text[], p_fallback_slot_ids text[], p_swimmer_ids text[], p_note text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.offers; ins text; n int;
begin
  perform public.require_role('manager');
  if coalesce(cardinality(p_slot_ids), 0) = 0 then
    raise exception 'Pick at least one time to offer.' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_swimmer_ids), 0) = 0 then
    raise exception 'Pick at least one swimmer to send it to.' using errcode = '22023';
  end if;
  if (select count(*) from public.slots where id = any (p_slot_ids || coalesce(p_fallback_slot_ids, '{}')) and status = 'open')
     <> cardinality(p_slot_ids || coalesce(p_fallback_slot_ids, '{}')) then
    raise exception 'One of those times is no longer open.' using errcode = '23505';
  end if;
  select min(instructor_id), count(distinct instructor_id) into ins, n
    from public.slots where id = any (p_slot_ids || coalesce(p_fallback_slot_ids, '{}'));
  if n <> 1 then
    raise exception 'All the times in one offer must be with the same instructor.' using errcode = '22023';
  end if;
  if (select count(*) from public.swimmers where id = any (p_swimmer_ids)) <> cardinality(p_swimmer_ids) then
    raise exception 'Swimmer not found.' using errcode = 'P0002';
  end if;
  insert into public.offers (kind, instructor_id, slot_ids, fallback_slot_ids, swimmer_ids, note, created_by)
  values (p_kind, ins, p_slot_ids, coalesce(p_fallback_slot_ids, '{}'), p_swimmer_ids,
    nullif(trim(coalesce(p_note, '')), ''), auth.uid())
  returning * into o;
  return public.offer_json(o);
end $$;

-- Manager releases the held-back times, when the first ones didn't work.
create or replace function public.release_offer_fallback(p_offer_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.offers;
begin
  perform public.require_role('manager');
  select * into o from public.offers where id = p_offer_id for update;
  if not found then raise exception 'Offer % not found', p_offer_id using errcode = 'P0002'; end if;
  if o.status <> 'open' then raise exception 'This offer is closed.' using errcode = '22023'; end if;
  if cardinality(o.fallback_slot_ids) = 0 then
    raise exception 'This offer has no held-back times.' using errcode = '22023';
  end if;
  update public.offers set fallback_released_at = coalesce(fallback_released_at, now())
    where id = p_offer_id returning * into o;
  return public.offer_json(o);
end $$;

-- Family accepts one time (p_slot_id) or declines (null). Accepting books it
-- as approved; the family then pays. The slot row is locked, so when two
-- families tap the same time, only the first gets it.
create or replace function public.answer_offer(p_offer_id text, p_swimmer_id text, p_slot_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o public.offers;
  w public.swimmers;
  s public.slots;
  q public.requests;
  clash timestamp;
begin
  perform public.require_role('family');
  select * into o from public.offers where id = p_offer_id for update;
  if not found then raise exception 'Offer % not found', p_offer_id using errcode = 'P0002'; end if;
  select * into w from public.swimmers where id = p_swimmer_id;
  if not found or w.family_id is distinct from public.my_family_id() or not (p_swimmer_id = any (o.swimmer_ids)) then
    raise exception 'This offer isn''t for your swimmer.' using errcode = '42501';
  end if;
  if exists (select 1 from public.offer_replies where offer_id = o.id and swimmer_id = p_swimmer_id) then
    return public.offer_json(o); -- duplicate tap
  end if;
  if o.status <> 'open' then raise exception 'This offer is closed.' using errcode = '22023'; end if;

  if p_slot_id is not null then
    if not (p_slot_id = any (o.slot_ids || case when o.fallback_released_at is not null then o.fallback_slot_ids else '{}' end)) then
      raise exception 'That time isn''t part of this offer.' using errcode = '22023';
    end if;
    select * into s from public.slots where id = p_slot_id for update;
    if not found then raise exception 'Someone else just took that time. Pick another one.' using errcode = '23505'; end if;
    -- Already asked for this very time (e.g. a semi-private lesson): use that request instead of a second one.
    select * into q from public.requests
      where slot_id = p_slot_id and swimmer_id = p_swimmer_id and status in ('pending', 'approved', 'confirmed');
    if not found then
    if s.status <> 'open' or (
      select count(*) from public.requests
      where slot_id = s.id and status in ('pending', 'approved', 'confirmed')
    ) >= public.slot_capacity(s.lesson_type) then
      raise exception 'Someone else just took that time. Pick another one.' using errcode = '23505';
    end if;
    if not exists (select 1 from public.occurrences_of(s.start_at, s.length_minutes, s.booking_type, s.recurrence) o
                   where o.start_at > (now() at time zone 'America/Los_Angeles')) then
      raise exception 'That time has already passed.' using errcode = '22023';
    end if;
    perform 1 from public.swimmers where id = p_swimmer_id for update;
    clash := public.swimmer_clash(p_swimmer_id, s.start_at, s.length_minutes, s.booking_type, s.recurrence, s.id);
    if clash is not null then
      raise exception 'This swimmer already has a lesson then (%).', public.day_text(clash) using errcode = '23P01';
    end if;
    insert into public.requests (family_id, swimmer_id, slot_id, instructor_id, path, booking_type,
      length_minutes, lesson_type, offer_id, status, decided_by)
    values (w.family_id, w.id, s.id, s.instructor_id,
      case when o.kind = 'recurring-match' then 'waitlist-recurring' else 'assigned-back-to-back' end,
      s.booking_type, s.length_minutes, s.lesson_type, o.id, 'approved', o.created_by)
    returning * into q;
    perform public.refresh_slot_status(s.id);
    end if;
  end if;

  insert into public.offer_replies (offer_id, swimmer_id, family_id, answer, slot_id, request_id)
  values (o.id, w.id, w.family_id, case when p_slot_id is null then 'declined' else 'accepted' end, p_slot_id, q.id);
  if not exists (
    select 1 from unnest(o.swimmer_ids) sid
    where not exists (select 1 from public.offer_replies x where x.offer_id = o.id and x.swimmer_id = sid)
  ) then
    update public.offers set status = 'closed' where id = o.id;
  end if;
  select * into o from public.offers where id = p_offer_id;
  return public.offer_json(o);
end $$;

create or replace function public.withdraw_offer(p_offer_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.offers;
begin
  perform public.require_role('manager');
  update public.offers set status = 'closed' where id = p_offer_id returning * into o;
  if not found then raise exception 'Offer % not found', p_offer_id using errcode = 'P0002'; end if;
  return public.offer_json(o);
end $$;

-- Set (or clear, with null) the signed-in account's own profile picture.
create or replace function public.set_my_photo(p_photo_url text) returns void
language plpgsql security definer set search_path = public as $$
declare p public.profiles; account text;
begin
  perform public.require_role('family', 'instructor', 'manager');
  select * into p from public.profiles where user_id = auth.uid();
  account := coalesce(p.family_id, p.instructor_id, 'mgr-' || p.member_id);
  if p_photo_url is not null and length(p_photo_url) > 400000 then
    raise exception 'That picture is too big. Try a smaller one.' using errcode = '22023';
  end if;
  if p_photo_url is not null and p_photo_url !~ '^(data:image/(jpeg|png|webp);base64,|https://)' then
    raise exception 'That isn''t a picture.' using errcode = '22023';
  end if;
  if p_photo_url is null then
    delete from public.account_photos where account_id = account;
  else
    insert into public.account_photos (account_id, photo_url) values (account, p_photo_url)
    on conflict (account_id) do update set photo_url = excluded.photo_url, updated_at = now();
  end if;
  if p.instructor_id is not null then
    update public.instructors set photo_url = p_photo_url where id = p.instructor_id;
  end if;
  if p.family_id is not null then
    update public.families set photo_url = p_photo_url where id = p.family_id;
  end if;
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
  -- Two quick taps line up, so the second finds nothing left and doesn't make an empty voucher.
  perform 1 from public.instructors where id = me for update;
  if not exists (
    select 1 from public.lesson_records
    where instructor_id = me and signed_at is not null and instructor_signed_at is not null
      and disputed_at is null and voucher_id is null
  ) then
    raise exception 'There are no lessons signed by both of you to turn in yet.' using errcode = '22023';
  end if;
  insert into public.vouchers (instructor_id) values (me) returning * into v;
  update public.lesson_records set voucher_id = v.id
    where instructor_id = me and signed_at is not null and instructor_signed_at is not null
      and disputed_at is null and voucher_id is null;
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

-- Staff directory for instructors: every family and swimmer, without contact
-- details, membership numbers or swimmer notes. Used for "Families" matching
-- and search. Full records come from the tables (see the policies above).
create or replace function public.instructor_family_directory()
returns table (id text, guardian_name text, photo_url text, preferred_instructor_gender text,
               preferred_times jsonb, swimmer_ids text[])
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_role('instructor', 'manager');
  return query
    select f.id, f.guardian_name, f.photo_url, f.preferred_instructor_gender, f.preferred_times,
           coalesce((select array_agg(w.id order by w.name) from public.swimmers w where w.family_id = f.id), '{}')
    from public.families f order by f.guardian_name;
end $$;

create or replace function public.instructor_swimmer_directory()
returns table (id text, family_id text, name text, pronouns text, photo_url text, age int,
               parent_estimated_level text, assessed_level text, experience text, goals text,
               assigned_instructor_id text, on_waitlist boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_role('instructor', 'manager');
  return query
    select w.id, w.family_id, w.name, w.pronouns, w.photo_url, w.age, w.parent_estimated_level,
           w.assessed_level, w.experience, w.goals, w.assigned_instructor_id, w.on_waitlist
    from public.swimmers w order by w.name;
end $$;

-- Functions are callable only when signed in, and only the ones the app calls
-- (plus the who-am-I helpers the read rules use). Each one checks the role
-- itself. Supabase grants every new function to anon and authenticated by
-- default, so take that away first. team-features.sql repeats this for the
-- whole schema at its end.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.my_role(), public.my_family_id(), public.my_instructor_id(), public.whoami(),
  public.instructor_works_with_family(text),
  public.instructor_family_directory(), public.instructor_swimmer_directory(),
  public.create_slot(text, timestamp, int, text, jsonb, text, text),
  public.cancel_slot(text),
  public.create_request(text, text, text, text, text, text, int, text, text),
  public.approve_request(text), public.deny_request(text, text), public.confirm_request(text),
  public.update_swimmer(text, jsonb),
  public.save_lesson_record(text, timestamp, text, text, text[], text),
  public.sign_lesson_record(text, text, text),
  public.dispute_lesson_record(text, text),
  public.turn_in_voucher(), public.approve_voucher(text),
  public.create_instructor_account(text, text, text, int, text, text[], int, int, text),
  public.instructor_sign_lesson_record(text, text, text),
  public.move_occurrence(text, text, timestamp),
  public.pick_up_request(text, text),
  public.send_offer(text, text[], text[], text[], text),
  public.release_offer_fallback(text), public.answer_offer(text, text, text),
  public.withdraw_offer(text),
  public.set_my_photo(text),
  public.complete_setup(jsonb),
  public.verify_email_code(text, text)
to authenticated;
-- Only the send-email-code Edge Function (service role) makes codes.
grant execute on function public.issue_email_code(uuid, text) to service_role;
-- Only the Stripe webhook (service role) marks a lesson paid.
grant execute on function public.mark_request_paid(text, text, int) to service_role;
-- create-checkout (service role) counts the lessons in a weekly series.
grant execute on function public.occurrences_of(timestamp, int, text, jsonb) to service_role;

-- ---- 5. Realtime ------------------------------------------------------------
-- Phones subscribe to these tables, so a change on one phone shows up on the
-- others within a second. Realtime respects the read rules above.
do $$
declare t text;
begin
  foreach t in array array['instructors', 'families', 'swimmers', 'slots', 'requests', 'lesson_records', 'vouchers',
                           'offers', 'offer_replies', 'account_photos', 'manager_profiles'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
