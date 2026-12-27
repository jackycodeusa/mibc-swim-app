-- =============================================================================
-- MIBC swim lessons: team features (Dec 14). Run AFTER supabase/schema.sql.
--
-- SAFE ON THE SHARED DATABASE: this file only ADDS tables, columns and
-- functions. It never deletes bookings, families or anything else, and you can
-- run it again at any time. In Supabase, open SQL Editor, paste this whole
-- file, and click Run.
--
-- Order for a brand-new database: schema.sql, then this file, then
-- sample-data.sql. (schema.sql wipes the core tables, so after running it
-- again, run this file again too.)
--
-- What it adds:
--   1. Charge to member account: lessons go on the family's club member
--      account and are billed with the monthly club statement.
--   2. Club member list: membership numbers a family can sign up with.
--   3. Instructor trading board, with manager approval.
--   4. Notifications (request approved or denied, trades, new praise).
--   5. Praise and feedback for instructors, manager-only notes about
--      families, staff-only notes about swimmers.
--   6. A secret link for the live Excel file (live-excel Edge Function).
--   7. Who can read what, and which functions the app may call (at the end,
--      for BOTH files: always run this file after schema.sql).
-- =============================================================================

-- ---- 0. Who-am-I: the signed-in account's id (fam-1, ins-1, mgr-03) --------------

create or replace function public.my_account_id() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(family_id, instructor_id, 'mgr-' || member_id) from public.profiles where user_id = auth.uid()
$$;

-- Notifications shown under the bell.
-- account_id: fam-1, ins-1, mgr-03, or 'managers' for every manager.
create table if not exists public.notifications (
  id text primary key default 'ntf-' || substr(gen_random_uuid()::text, 1, 8),
  account_id text not null,
  title text not null,
  body text not null default '',
  kind text not null check (kind in ('request', 'trade', 'note', 'payment')),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_account_idx on public.notifications (account_id, created_at desc);

-- ---- 1. Charge to member account ------------------------------------------------

-- How a booked lesson was paid: member-account (on the club statement), card
-- (Stripe), desk (a manager marked it paid at the front desk) or sample.
alter table public.requests add column if not exists payment_method text;
do $$ begin
  alter table public.requests add constraint requests_payment_method_check
    check (payment_method is null or payment_method in ('member-account', 'card', 'desk', 'sample'));
exception when duplicate_object then null; end $$;

-- Families can charge lessons to their member account (on by default).
alter table public.app_settings add column if not exists member_billing boolean not null default true;

-- Server-only secrets (one row). Nobody can read this table from the app:
-- Row Level Security is on with no policies, and anon/authenticated have no
-- grants. Only security-definer functions and the service role read it.
--   records_link_token: the secret in the live Excel link. To turn every old
--   link off (do this once now if your project ran an older version of this
--   file, where the token was readable by every signed-in account):
--     update public.app_secrets set records_link_token =
--       replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
create table if not exists public.app_secrets (
  id boolean primary key default true check (id),
  records_link_token text not null
    default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
);
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from public, anon, authenticated;
-- Move the token out of app_settings (older versions kept it there, where
-- every signed-in account could read it), keeping the same value so links
-- already in Excel keep working until the club rotates it.
do $$ begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'app_settings' and column_name = 'records_link_token') then
    execute $q$
      insert into public.app_secrets (id, records_link_token)
      select true, records_link_token from public.app_settings where records_link_token is not null limit 1
      on conflict (id) do nothing $q$;
    alter table public.app_settings drop column records_link_token;
  end if;
end $$;
insert into public.app_secrets default values on conflict (id) do nothing;

-- One row per lesson charged to a member account (a weekly series has one row
-- per lesson date, on the statement for the month it happens). The club's
-- office adds the month's pending charges to each member's statement, then a
-- manager marks the month as billed.
create table if not exists public.member_charges (
  id text primary key default 'chg-' || substr(gen_random_uuid()::text, 1, 8),
  family_id text not null,
  member_id text not null,
  request_id text not null,
  lesson_at timestamp, -- Pacific wall-clock time of the lesson
  amount_cents int not null check (amount_cents >= 0),
  description text not null default '',
  billing_month text not null check (billing_month ~ '^\d{4}-\d{2}$'),
  status text not null default 'pending' check (status in ('pending', 'billed')),
  created_at timestamptz not null default now(),
  billed_at timestamptz,
  unique (request_id, lesson_at)
);
create index if not exists member_charges_family_idx on public.member_charges (family_id);
create index if not exists member_charges_month_idx on public.member_charges (billing_month);

-- Same shape as the app's Request type, now with paymentMethod.
create or replace function public.request_json(r public.requests) returns jsonb
language sql stable as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', r.id, 'familyId', r.family_id, 'swimmerId', r.swimmer_id,
    'slotId', r.slot_id, 'instructorId', r.instructor_id, 'path', r.path,
    'bookingType', r.booking_type, 'lengthMinutes', r.length_minutes,
    'lessonType', r.lesson_type, 'preferredTimes', r.preferred_times,
    'pickedUpAt', r.picked_up_at, 'offerId', r.offer_id,
    'status', r.status, 'denialReason', r.denial_reason, 'paidAt', r.paid_at,
    'paymentRef', r.payment_ref, 'paymentMethod', r.payment_method, 'amountCents', r.amount_cents,
    'createdAt', r.created_at, 'updatedAt', r.updated_at))
$$;

create or replace function public.charge_json(c public.member_charges) returns jsonb
language sql stable as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', c.id, 'familyId', c.family_id, 'memberId', c.member_id, 'requestId', c.request_id,
    'lessonAt', to_char(c.lesson_at, 'YYYY-MM-DD"T"HH24:MI:SS'),
    'amountCents', c.amount_cents, 'description', c.description, 'billingMonth', c.billing_month,
    'status', c.status, 'createdAt', c.created_at, 'billedAt', c.billed_at))
$$;

-- Family books an approved lesson by charging it to their member account.
-- Same rules as chargeToMemberAccount() in src/data/backends/memory.ts.
create or replace function public.charge_to_member_account(p_request_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  q public.requests; f public.families; s public.slots; ins public.instructors; sw public.swimmers;
  amount int; kind text; what text;
begin
  perform public.require_role('family');
  select * into q from public.requests where id = p_request_id for update;
  if not found or q.family_id is distinct from public.my_family_id() then
    raise exception 'You can only book your own requests.' using errcode = '42501';
  end if;
  if q.status = 'confirmed' then
    if q.payment_method = 'member-account' then return public.request_json(q); end if; -- duplicate tap
    raise exception 'This lesson is already paid and booked.' using errcode = '22023';
  end if;
  if q.status <> 'approved' then
    raise exception 'Booking opens after a manager approves the request (this one is %).', q.status using errcode = '22023';
  end if;
  -- A card payment page is open for this lesson: don't let it be paid twice.
  if q.checkout_session_id is not null and q.checkout_session_expires_at > now() then
    raise exception 'A card payment for this lesson is still open. Finish it, or try again in about 30 minutes.'
      using errcode = '22023';
  end if;
  if not coalesce((select member_billing from public.app_settings), true) then
    raise exception 'Charging lessons to member accounts is turned off. Please pay by card.' using errcode = '22023';
  end if;
  select * into f from public.families where id = q.family_id;
  if exists (select 1 from public.club_members m where m.member_id = upper(f.member_id) and m.status <> 'active') then
    raise exception 'Your club membership isn''t active, so lessons can''t go on it. Please check with the front desk.'
      using errcode = '22023';
  end if;
  select * into s from public.slots where id = q.slot_id;
  select * into ins from public.instructors where id = coalesce(q.instructor_id, s.instructor_id);
  select * into sw from public.swimmers where id = q.swimmer_id;
  amount := public.lesson_price_cents(ins.tier, q.lesson_type, q.length_minutes);
  kind := case when q.lesson_type = 'semi-private' then 'semi-private' else 'private' end;
  what := concat_ws(', ', sw.name, q.length_minutes || '-minute ' || kind || ' lesson' || coalesce(' with ' || ins.name, ''));
  if s.id is null then
    insert into public.member_charges (family_id, member_id, request_id, amount_cents, description, billing_month)
    values (q.family_id, f.member_id, q.id, amount, what, to_char(now() at time zone 'America/Los_Angeles', 'YYYY-MM'))
    on conflict do nothing;
  else
    -- One charge per lesson date, on the statement for the month it happens.
    insert into public.member_charges (family_id, member_id, request_id, lesson_at, amount_cents, description, billing_month)
    select q.family_id, f.member_id, q.id, o.start_at, amount, what || ', ' || to_char(o.start_at, 'Dy Mon FMDD'),
           to_char(o.start_at, 'YYYY-MM')
    from public.occurrences_of(s.start_at, s.length_minutes, s.booking_type, s.recurrence) o
    on conflict do nothing;
  end if;
  update public.requests
    set status = 'confirmed', paid_at = now(), updated_at = now(),
        payment_ref = 'member-account', payment_method = 'member-account', amount_cents = amount
    where id = q.id returning * into q;
  perform public.refresh_slot_status(q.slot_id);
  return public.request_json(q);
end $$;

-- Manager: these charges (the ones on screen for the month) went out with
-- the club statement. Takes the charge ids, so a charge added after the
-- manager downloaded the month is never marked billed by mistake.
drop function if exists public.mark_charges_billed(text);
create or replace function public.mark_charges_billed(p_month text, p_charge_ids text[]) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform public.require_role('manager');
  update public.member_charges set status = 'billed', billed_at = now()
    where billing_month = p_month and status = 'pending' and id = any (coalesce(p_charge_ids, '{}'));
  get diagnostics n = row_count;
  return n;
end $$;

-- Payment method for the other ways a lesson gets booked.
create or replace function public.set_payment_method() returns trigger
language plpgsql as $$
begin
  if new.status = 'confirmed' and new.payment_method is null then
    new.payment_method := case
      when new.payment_ref = 'member-account' then 'member-account'
      when new.payment_ref = 'manager' then 'desk'
      when new.payment_ref = 'sample' then 'sample'
      when new.payment_ref like 'cs_%' then 'card'
      else null end;
  end if;
  return new;
end $$;
drop trigger if exists requests_payment_method on public.requests;
create trigger requests_payment_method before update on public.requests
  for each row execute function public.set_payment_method();

-- ---- 2. Club member list -----------------------------------------------------------

-- The club's membership numbers. A family can sign up only with an active
-- number, and their last name has to match. Managers keep it up to date
-- (paste the list from the club's member system, or add one at a time).
create table if not exists public.club_members (
  member_id text primary key check (member_id = upper(trim(member_id)) and length(member_id) > 0),
  last_name text not null check (length(trim(last_name)) > 0),
  first_name text,
  email text,
  status text not null default 'active' check (status in ('active', 'inactive')),
  added_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Membership type (club-programs.sql uses it for waitlist rules). Here too, so running this
-- file again keeps the same save_club_members() and never drops anyone's type.
alter table public.club_members add column if not exists membership_type text;

-- Failed sign-up tries, so nobody can guess last names forever.
create table if not exists public.sign_up_attempts (
  member_id text not null,
  at timestamptz not null default now()
);
create index if not exists sign_up_attempts_idx on public.sign_up_attempts (member_id, at);

create or replace function public.club_member_json(m public.club_members) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'memberId', m.member_id, 'lastName', m.last_name, 'firstName', m.first_name, 'email', m.email,
    'status', m.status, 'membershipType', m.membership_type, 'addedAt', m.added_at,
    'registered', exists (select 1 from public.profiles p where upper(p.member_id) = m.member_id)
                  or exists (select 1 from public.families f where upper(f.member_id) = m.member_id)))
$$;

-- Manager: every member, with whether they've signed up yet.
create or replace function public.get_club_members() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_role('manager');
  return coalesce((select jsonb_agg(public.club_member_json(m) order by m.member_id) from public.club_members m), '[]'::jsonb);
end $$;

-- Manager adds or updates members: [{memberId, lastName, firstName?, email?, status?}].
-- With p_replace, members missing from the list are marked inactive (never deleted).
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

create or replace function public.set_club_member_status(p_member_id text, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_role('manager');
  update public.club_members set status = p_status, updated_at = now() where member_id = upper(trim(p_member_id));
  if not found then raise exception 'That member isn''t on the list.' using errcode = 'P0002'; end if;
end $$;

-- A family signs up (before they're signed in) with the membership number on
-- their club statement and their last name. Makes their login; they sign in
-- with that membership number and go through first-time setup.
create or replace function public.register_family(p_member_id text, p_last_name text, p_password text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare m public.club_members; v_id text := upper(trim(coalesce(p_member_id, ''))); fam public.families; uid uuid;
begin
  -- Plain letters, digits and dashes only, and not too long. Look-alike
  -- Unicode letters (a Cyrillic "А" for "A") can't make a second account that
  -- reads the same, and very long values can't fill the attempts table.
  if v_id !~ '^[A-Z0-9-]{1,40}$' or length(coalesce(p_last_name, '')) > 100 then
    return jsonb_build_object('error',
      'We couldn''t find that membership number with that last name. Check your club statement, or ask the front desk.');
  end if;
  delete from public.sign_up_attempts where at < now() - interval '1 day'; -- old tries don't count, so don't keep them
  if (select count(*) from public.sign_up_attempts where member_id = v_id and at > now() - interval '15 minutes') >= 5 then
    raise exception 'Too many tries. Wait 15 minutes, or ask the front desk.' using errcode = '22023';
  end if;
  select * into m from public.club_members where member_id = v_id;
  if not found or lower(trim(m.last_name)) <> lower(trim(coalesce(p_last_name, ''))) then
    -- Only real membership numbers can be guessed at, so only those are counted.
    if found then insert into public.sign_up_attempts (member_id) values (v_id); end if;
    return jsonb_build_object('error',
      'We couldn''t find that membership number with that last name. Check your club statement, or ask the front desk.');
  end if;
  if m.status <> 'active' then
    raise exception 'That membership isn''t active. Please check with the front desk.' using errcode = '22023';
  end if;
  if exists (select 1 from public.profiles where upper(member_id) = v_id) then
    raise exception 'An account already uses that membership number. Sign in with it instead.' using errcode = '23505';
  end if;
  if length(coalesce(p_password, '')) < 8 then
    raise exception 'The password needs at least 8 characters.' using errcode = '22023';
  end if;
  -- Passwords are stored with bcrypt, which ignores anything past 72 bytes.
  if octet_length(p_password) > 72 then
    raise exception 'The password can be at most 72 characters.' using errcode = '22023';
  end if;
  -- Attach to an existing family record only if no login uses it yet.
  select * into fam from public.families f where upper(f.member_id) = v_id;
  if found and exists (select 1 from public.profiles p where p.family_id = fam.id) then
    raise exception 'An account already uses that membership number. Sign in with it instead.' using errcode = '23505';
  end if;
  if not found then
    insert into public.families (member_id, guardian_name, email)
    values (m.member_id, concat_ws(' ', m.first_name, m.last_name), coalesce(m.email, ''))
    returning * into fam;
  end if;
  uid := public.make_login(public.member_email(m.member_id), p_password);
  insert into public.profiles (user_id, member_id, role, family_id, display_name, needs_setup)
  values (uid, m.member_id, 'family', fam.id, fam.guardian_name, true);
  return jsonb_build_object('memberId', m.member_id, 'familyId', fam.id);
end $$;

-- ---- 3. Instructor trading board -------------------------------------------------------

create table if not exists public.shift_trades (
  id text primary key default 'trd-' || substr(gen_random_uuid()::text, 1, 8),
  slot_id text not null,
  from_instructor_id text not null,
  kind text not null check (kind in ('giveaway', 'swap')),
  note text,
  status text not null default 'open' check (status in ('open', 'claimed', 'approved', 'denied', 'withdrawn')),
  taken_by_instructor_id text,
  swap_slot_id text,
  claimed_at timestamptz,
  decided_at timestamptz,
  denial_reason text,
  created_at timestamptz not null default now()
);
-- When someone last sent an SOS to every instructor about this lesson (added later; safe to rerun).
alter table public.shift_trades add column if not exists sos_at timestamptz;
create unique index if not exists shift_trades_one_live_per_slot
  on public.shift_trades (slot_id) where status in ('open', 'claimed');

create or replace function public.trade_json(t public.shift_trades) returns jsonb
language sql stable as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', t.id, 'slotId', t.slot_id, 'fromInstructorId', t.from_instructor_id, 'kind', t.kind,
    'note', t.note, 'status', t.status, 'takenByInstructorId', t.taken_by_instructor_id,
    'swapSlotId', t.swap_slot_id, 'claimedAt', t.claimed_at, 'decidedAt', t.decided_at,
    'denialReason', t.denial_reason, 'sosAt', t.sos_at, 'createdAt', t.created_at))
$$;

-- First date the instructor already teaches during this slot, ignoring the slots being traded.
create or replace function public.trade_clash(p_instructor_id text, p_slot_id text, p_ignore text[]) returns timestamp
language sql stable security definer set search_path = public as $$
  select min(public.first_clash(a.start_at, a.length_minutes, a.booking_type, a.recurrence,
                                s.start_at, s.length_minutes, s.booking_type, s.recurrence))
  from public.slots a join public.slots s
    on s.instructor_id = p_instructor_id and s.status <> 'cancelled' and s.id <> a.id and not (s.id = any (p_ignore))
  where a.id = p_slot_id
$$;

create or replace function public.push_notification(p_account text, p_title text, p_body text, p_kind text) returns void
language sql security definer set search_path = public as $$
  insert into public.notifications (account_id, title, body, kind) values (p_account, p_title, left(p_body, 400), p_kind)
$$;

create or replace function public.post_trade(p_slot_id text, p_kind text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.slots; t public.shift_trades;
begin
  perform public.require_role('instructor');
  select * into s from public.slots where id = p_slot_id;
  if not found or s.instructor_id is distinct from public.my_instructor_id() then
    raise exception 'You can only trade your own lessons.' using errcode = '42501';
  end if;
  if s.status = 'cancelled' then raise exception 'That lesson was cancelled.' using errcode = '22023'; end if;
  select * into t from public.shift_trades where slot_id = p_slot_id and status in ('open', 'claimed');
  if found then return public.trade_json(t); end if; -- duplicate tap
  insert into public.shift_trades (slot_id, from_instructor_id, kind, note)
  values (p_slot_id, s.instructor_id, p_kind, nullif(trim(coalesce(p_note, '')), ''))
  returning * into t;
  return public.trade_json(t);
end $$;

-- Can this instructor teach every swimmer booked into the slot? Same level
-- rule as pick_up_request() and the app's isEligible(): an active instructor
-- who teaches the swimmer's level (the coach's assessment, else the parent's estimate).
create or replace function public.can_teach_slot(p_instructor_id text, p_slot_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select i.active and not exists (
      select 1 from public.requests q join public.swimmers w on w.id = q.swimmer_id
      where q.slot_id = p_slot_id and q.status in ('pending', 'approved', 'confirmed')
        and not (coalesce(w.assessed_level, w.parent_estimated_level) = any (i.levels_taught)))
    from public.instructors i where i.id = p_instructor_id), false)
$$;

create or replace function public.claim_trade(p_trade_id text, p_swap_slot_id text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t public.shift_trades; me text := public.my_instructor_id(); s public.slots; mine public.slots; clash timestamp;
begin
  perform public.require_role('instructor');
  select * into t from public.shift_trades where id = p_trade_id for update;
  if not found then raise exception 'That trade was not found.' using errcode = 'P0002'; end if;
  if t.status = 'claimed' and t.taken_by_instructor_id = me then return public.trade_json(t); end if;
  if t.status <> 'open' then raise exception 'Someone already took this one.' using errcode = '22023'; end if;
  if t.from_instructor_id = me then raise exception 'This is your own lesson.' using errcode = '22023'; end if;
  select * into s from public.slots where id = t.slot_id;
  if not found or s.status = 'cancelled' then
    raise exception 'That lesson was cancelled.' using errcode = '22023';
  end if;
  if t.kind = 'swap' then
    select * into mine from public.slots where id = p_swap_slot_id;
    if not found or mine.instructor_id <> me or mine.status = 'cancelled' then
      raise exception 'Pick one of your own times to swap.' using errcode = '22023';
    end if;
    clash := public.trade_clash(t.from_instructor_id, mine.id, array[s.id]);
    if clash is not null then
      raise exception 'The other instructor already teaches then (%).', public.day_text(clash) using errcode = '23P01';
    end if;
  end if;
  -- Only a swap frees up one of my own times; a giveaway must fit around everything I teach.
  clash := public.trade_clash(me, s.id, case when t.kind = 'swap' then array[p_swap_slot_id] else '{}'::text[] end);
  if clash is not null then
    raise exception 'You already teach then (%).', public.day_text(clash) using errcode = '23P01';
  end if;
  if not public.can_teach_slot(me, s.id) then
    raise exception 'This swimmer''s level isn''t one you teach.' using errcode = '22023';
  end if;
  if t.kind = 'swap' and not public.can_teach_slot(t.from_instructor_id, mine.id) then
    raise exception '% doesn''t teach the level of the swimmer in that time.',
      coalesce((select name from public.instructors where id = t.from_instructor_id), 'The other instructor')
      using errcode = '22023';
  end if;
  update public.shift_trades set status = 'claimed', taken_by_instructor_id = me,
    swap_slot_id = case when t.kind = 'swap' then p_swap_slot_id end, claimed_at = now()
    where id = t.id returning * into t;
  perform public.push_notification('managers', 'Trade waiting for approval',
    (select name from public.instructors where id = me) || ' wants to take '
      || (select name from public.instructors where id = t.from_instructor_id) || '''s lesson on '
      || public.day_text(s.start_at) || '.', 'trade');
  perform public.push_notification(t.from_instructor_id, 'Someone took your trade',
    (select name from public.instructors where id = me) || ' took your lesson on ' || public.day_text(s.start_at)
      || '. A manager will approve it.', 'trade');
  return public.trade_json(t);
end $$;

-- The booked swimmers' levels on each live trade, for the trading board: an
-- instructor can't read another instructor's bookings, but needs to know
-- whether they can teach a lesson before taking it. Levels only, no names.
create or replace function public.trade_swimmer_levels()
returns table (trade_id text, levels text[])
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_role('instructor', 'manager');
  return query
    select t.id,
           coalesce(array_agg(coalesce(w.assessed_level, w.parent_estimated_level)) filter (where w.id is not null), '{}')
    from public.shift_trades t
    left join public.requests q on q.slot_id = t.slot_id and q.status in ('pending', 'approved', 'confirmed')
    left join public.swimmers w on w.id = q.swimmer_id
    where t.status in ('open', 'claimed')
    group by t.id;
end $$;

-- Manager approves (the lesson moves to the new instructor, and for a swap the
-- other time moves back) or denies (it goes back on the board).
create or replace function public.decide_trade(p_trade_id text, p_approve boolean, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t public.shift_trades; s public.slots; clash timestamp; taker text;
begin
  perform public.require_role('manager');
  select * into t from public.shift_trades where id = p_trade_id for update;
  if not found then raise exception 'That trade was not found.' using errcode = 'P0002'; end if;
  if t.status = 'approved' and p_approve then return public.trade_json(t); end if;
  if t.status <> 'claimed' then
    raise exception 'Only trades someone took can be approved or denied.' using errcode = '22023';
  end if;
  select * into s from public.slots where id = t.slot_id;
  taker := t.taken_by_instructor_id;
  if p_approve and s.status = 'cancelled' then
    raise exception 'That lesson was cancelled, so it can''t be traded. Deny this one.' using errcode = '22023';
  end if;
  if p_approve then
    perform 1 from public.instructors where id = taker for update;
    clash := public.trade_clash(taker, s.id, array[coalesce(t.swap_slot_id, '')]);
    if clash is null and t.swap_slot_id is not null then
      clash := public.trade_clash(t.from_instructor_id, t.swap_slot_id, array[s.id]);
    end if;
    if clash is not null then
      raise exception 'That would double-book someone on %. Deny it instead.', public.day_text(clash) using errcode = '23P01';
    end if;
    begin
      update public.slots set instructor_id = taker where id = s.id;
      update public.requests set instructor_id = taker, updated_at = now() where slot_id = s.id;
      if t.swap_slot_id is not null then
        update public.slots set instructor_id = t.from_instructor_id where id = t.swap_slot_id;
        update public.requests set instructor_id = t.from_instructor_id, updated_at = now() where slot_id = t.swap_slot_id;
      end if;
    exception when exclusion_violation then
      raise exception 'Those two times overlap, so they can''t be swapped. Deny it instead.' using errcode = '23P01';
    end;
    update public.shift_trades set status = 'approved', decided_at = now() where id = t.id returning * into t;
    perform public.push_notification(x, 'Trade approved',
      'The lesson on ' || public.day_text(s.start_at) || ' now belongs to '
        || (select name from public.instructors where id = taker) || '.', 'trade')
      from unnest(array[taker, t.from_instructor_id]) x;
    -- Tell the families whose lesson moved (for a swap, both lessons), once per family.
    perform public.push_notification(m.family_id, 'New instructor for your lesson',
      m.names || '''s ' || case when m.booking_type = 'recurring'
        then 'weekly lesson (from ' || public.day_text(m.start_at) || ')'
        else 'lesson on ' || public.day_text(m.start_at) end
        || ' is now with ' || coalesce((select name from public.instructors where id = m.to_id), 'a new instructor')
        || '. Same time and place.', 'request')
    from (
      select q.family_id, ms.booking_type, ms.start_at, ms.to_id,
             string_agg(split_part(w.name, ' ', 1), ' and ' order by w.name) as names
      from (select s.id, s.booking_type, s.start_at, taker as to_id
            union all
            select x.id, x.booking_type, x.start_at, t.from_instructor_id
            from public.slots x where x.id = t.swap_slot_id) ms
      join public.requests q on q.slot_id = ms.id and q.status in ('pending', 'approved', 'confirmed')
      join public.swimmers w on w.id = q.swimmer_id
      group by q.family_id, ms.id, ms.booking_type, ms.start_at, ms.to_id
    ) m;
  else
    if length(trim(coalesce(p_reason, ''))) = 0 then
      raise exception 'A denial reason is required.' using errcode = '22023';
    end if;
    update public.shift_trades set status = 'open', taken_by_instructor_id = null, swap_slot_id = null,
      claimed_at = null, denial_reason = trim(p_reason), decided_at = now()
      where id = t.id returning * into t;
    perform public.push_notification(taker, 'Trade not approved',
      'The lesson on ' || public.day_text(s.start_at) || ' stays with '
        || (select name from public.instructors where id = t.from_instructor_id) || '. Reason: ' || trim(p_reason), 'trade');
    perform public.push_notification(t.from_instructor_id, 'Trade not approved',
      'A manager didn''t approve ' || coalesce((select name from public.instructors where id = taker), 'the other instructor')
        || ' taking your lesson on ' || public.day_text(s.start_at) || '. It''s back on the trading board. Reason: '
        || trim(p_reason), 'trade');
  end if;
  return public.trade_json(t);
end $$;

create or replace function public.withdraw_trade(p_trade_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r text := public.require_role('instructor', 'manager'); t public.shift_trades;
begin
  select * into t from public.shift_trades where id = p_trade_id for update;
  if not found then raise exception 'That trade was not found.' using errcode = 'P0002'; end if;
  if r = 'instructor' and t.from_instructor_id is distinct from public.my_instructor_id() then
    raise exception 'Only the instructor who posted it can take it down.' using errcode = '42501';
  end if;
  if t.status = 'approved' then raise exception 'This trade is already approved.' using errcode = '22023'; end if;
  update public.shift_trades set status = 'withdrawn' where id = t.id returning * into t;
  return public.trade_json(t);
end $$;

-- SOS: a posted lesson nobody has taken yet. Tells every other active instructor.
-- The instructor who posted it or a manager can send it, at most once an hour.
create or replace function public.sos_trade(p_trade_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r text := public.require_role('instructor', 'manager');
  t public.shift_trades;
  s public.slots;
  who text;
  n int := 0;
  i record;
begin
  select * into t from public.shift_trades where id = p_trade_id for update;
  if not found then raise exception 'That trade was not found.' using errcode = 'P0002'; end if;
  if r = 'instructor' and t.from_instructor_id is distinct from public.my_instructor_id() then
    raise exception 'Only the instructor who posted it, or a manager, can send an SOS.' using errcode = '42501';
  end if;
  if t.status <> 'open' then raise exception 'Someone already took this lesson.' using errcode = '22023'; end if;
  if t.sos_at is not null and t.sos_at > now() - interval '1 hour' then
    raise exception 'An SOS already went out in the last hour.' using errcode = '22023';
  end if;
  select * into s from public.slots where id = t.slot_id;
  select name into who from public.instructors where id = t.from_instructor_id;
  for i in select id from public.instructors where active and id <> t.from_instructor_id loop
    perform public.push_notification(i.id, 'SOS: a lesson needs an instructor',
      coalesce(who, 'An instructor') || ' can''t teach ' || coalesce(to_char(s.start_at, 'Dy, Mon FMDD at FMHH12:MI AM'), 'a lesson')
        || '. Open the trading board to take it.', 'trade');
    n := n + 1;
  end loop;
  update public.shift_trades set sos_at = now() where id = t.id returning * into t;
  return jsonb_build_object('trade', public.trade_json(t), 'notified', n);
end $$;

-- ---- 4. Notifications --------------------------------------------------------------



create or replace function public.mark_notifications_read() returns void
language sql security definer set search_path = public as $$
  update public.notifications set read_at = now()
  where read_at is null
    and (account_id = (select public.my_account_id()) or ((select public.my_role()) = 'manager' and account_id = 'managers'))
$$;

-- When a manager approves or denies a request, tell the family.
create or replace function public.notify_request_decision() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text; s public.slots; when_text text := '';
begin
  if new.status is not distinct from old.status or new.status not in ('approved', 'denied') then return new; end if;
  select name into who from public.swimmers where id = new.swimmer_id;
  select * into s from public.slots where id = new.slot_id;
  if found then when_text := ' on ' || public.day_text(s.start_at); end if;
  perform public.push_notification(new.family_id,
    case when new.status = 'approved' then 'Approved: ' else 'Not approved: ' end
      || coalesce(who, 'your swimmer') || '''s lesson' || when_text,
    case when new.status = 'approved'
      then 'A manager approved it. Book it from My requests to charge it to your member account.'
      else 'Reason: ' || coalesce(new.denial_reason, '') end,
    'request');
  return new;
end $$;
drop trigger if exists requests_notify_decision on public.requests;
create trigger requests_notify_decision after update of status on public.requests
  for each row execute function public.notify_request_decision();

-- When a manager sends an offer, tell each family once (siblings share one notice).
create or replace function public.notify_offer_sent() returns trigger
language plpgsql security definer set search_path = public as $$
declare f record;
begin
  for f in
    select w.family_id, string_agg(split_part(w.name, ' ', 1), ' and ' order by w.name) as names
    from public.swimmers w where w.id = any (new.swimmer_ids) group by w.family_id
  loop
    perform public.push_notification(f.family_id, 'New lesson time offered',
      'The club offered ' || f.names || ' '
        || case when cardinality(new.slot_ids) = 1 then 'a time' else cardinality(new.slot_ids) || ' times' end
        || coalesce(' with ' || (select name from public.instructors where id = new.instructor_id), '')
        || '. Answer it under “Offers for you” in My requests.', 'request');
  end loop;
  return new;
end $$;
drop trigger if exists offers_notify_sent on public.offers;
create trigger offers_notify_sent after insert on public.offers
  for each row execute function public.notify_offer_sent();

-- ---- 5. Praise, feedback and notes ----------------------------------------------------

-- Who reads what:
--   praise / feedback: from a family about an instructor. The instructor and managers.
--   family-note: staff about a family. Managers only (and whoever wrote it).
--   swimmer-note: staff about a swimmer. Instructors and managers, never the family.
create table if not exists public.notes (
  id text primary key default 'note-' || substr(gen_random_uuid()::text, 1, 8),
  kind text not null check (kind in ('praise', 'feedback', 'family-note', 'swimmer-note')),
  author_id text not null,
  author_name text not null,
  instructor_id text,
  family_id text,
  swimmer_id text,
  body text not null check (length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists notes_instructor_idx on public.notes (instructor_id);
create index if not exists notes_family_idx on public.notes (family_id);

create or replace function public.note_json(n public.notes) returns jsonb
language sql stable as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', n.id, 'kind', n.kind, 'authorId', n.author_id, 'authorName', n.author_name,
    'instructorId', n.instructor_id, 'familyId', n.family_id, 'swimmerId', n.swimmer_id,
    'body', n.body, 'createdAt', n.created_at))
$$;

create or replace function public.add_note(
  p_kind text, p_body text, p_instructor_id text default null, p_family_id text default null, p_swimmer_id text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r text := public.require_role('family', 'instructor', 'manager'); n public.notes; who text; sw public.swimmers;
begin
  if length(trim(coalesce(p_body, ''))) = 0 then raise exception 'Write something first.' using errcode = '22023'; end if;
  if length(p_body) > 2000 then raise exception 'Keep it under 2,000 characters.' using errcode = '22023'; end if;
  select display_name into who from public.profiles where user_id = auth.uid();
  if p_kind in ('praise', 'feedback') then
    if r <> 'family' then raise exception 'Praise and feedback come from families.' using errcode = '42501'; end if;
    if not exists (select 1 from public.instructors where id = p_instructor_id) then
      raise exception 'Pick an instructor.' using errcode = '22023';
    end if;
    insert into public.notes (kind, author_id, author_name, instructor_id, family_id, body)
    values (p_kind, public.my_account_id(), who, p_instructor_id, public.my_family_id(), trim(p_body)) returning * into n;
    perform public.push_notification(p_instructor_id,
      case when p_kind = 'praise' then 'New praise from a family' else 'New feedback from a family' end, trim(p_body), 'note');
    perform public.push_notification('managers',
      'New ' || p_kind || ' for ' || (select name from public.instructors where id = p_instructor_id), trim(p_body), 'note');
  elsif p_kind = 'family-note' then
    if r = 'family' then raise exception 'Only staff can write notes about families.' using errcode = '42501'; end if;
    if not exists (select 1 from public.families where id = p_family_id) then
      raise exception 'Pick a family.' using errcode = '22023';
    end if;
    insert into public.notes (kind, author_id, author_name, family_id, body)
    values (p_kind, public.my_account_id(), who, p_family_id, trim(p_body)) returning * into n;
  elsif p_kind = 'swimmer-note' then
    if r = 'family' then raise exception 'Only staff can write swimmer notes.' using errcode = '42501'; end if;
    select * into sw from public.swimmers where id = p_swimmer_id;
    if not found then raise exception 'Pick a swimmer.' using errcode = '22023'; end if;
    insert into public.notes (kind, author_id, author_name, swimmer_id, family_id, body)
    values (p_kind, public.my_account_id(), who, sw.id, sw.family_id, trim(p_body)) returning * into n;
  else
    raise exception 'Unknown kind of note.' using errcode = '22023';
  end if;
  return public.note_json(n);
end $$;

-- ---- 6. Live Excel link --------------------------------------------------------------

-- Manager: the secret that makes the live Excel link work.
create or replace function public.get_records_link_token() returns text
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_role('manager');
  return (select records_link_token from public.app_secrets);
end $$;

-- ---- 7. Who can read what (Row Level Security) ---------------------------------------------

alter table public.member_charges enable row level security;
alter table public.club_members enable row level security;   -- read through get_club_members()
alter table public.sign_up_attempts enable row level security; -- server only
alter table public.shift_trades enable row level security;
alter table public.notifications enable row level security;
alter table public.notes enable row level security;

revoke all on public.member_charges, public.club_members, public.sign_up_attempts,
  public.shift_trades, public.notifications, public.notes from anon, authenticated;
grant select on public.member_charges, public.shift_trades, public.notifications, public.notes to authenticated;

drop policy if exists "charges: own family or manager" on public.member_charges;
create policy "charges: own family or manager" on public.member_charges
  for select to authenticated using (family_id = public.my_family_id() or public.my_role() = 'manager');

drop policy if exists "trades: staff" on public.shift_trades;
create policy "trades: staff" on public.shift_trades
  for select to authenticated using (public.my_role() in ('instructor', 'manager'));

drop policy if exists "notifications: mine" on public.notifications;
create policy "notifications: mine" on public.notifications
  for select to authenticated
  using (account_id = public.my_account_id() or (public.my_role() = 'manager' and account_id = 'managers'));

drop policy if exists "notes by role" on public.notes;
create policy "notes by role" on public.notes
  for select to authenticated
  using (
    public.my_role() = 'manager'
    or author_id = public.my_account_id()
    or (public.my_role() = 'instructor' and (
          kind = 'swimmer-note'
          or (kind in ('praise', 'feedback') and instructor_id = public.my_instructor_id())))
  );

-- ---- Function permissions (for schema.sql AND this file) ----------------------
-- Supabase lets anon and authenticated run every new function by default.
-- Take that away for the whole schema, then allow only the functions the app
-- calls with supabase.rpc() (src/data/backends/supabase.ts) and the who-am-I
-- helpers the read rules above use. Internal helpers (push_notification,
-- instructor_clash, swimmer_clash, occurrences_of, first_clash, make_login,
-- club_member_json, ...) and server-only functions (issue_email_code,
-- mark_request_paid: service role only) are NOT granted. Each granted
-- function still checks the caller's role itself.
-- When you add a function the app calls, add it here too.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  -- helpers used by Row Level Security policies
  public.my_role(), public.my_family_id(), public.my_instructor_id(), public.my_account_id(),
  public.instructor_works_with_family(text),
  -- called by the app (schema.sql)
  public.whoami(),
  public.create_slot(text, timestamp, int, text, jsonb, text, text),
  public.cancel_slot(text),
  public.create_request(text, text, text, text, text, text, int, text, text),
  public.approve_request(text), public.deny_request(text, text), public.confirm_request(text),
  public.cancel_my_request(text),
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
  public.verify_email_code(text, text),
  public.instructor_family_directory(), public.instructor_swimmer_directory(),
  -- called by the app (this file)
  public.charge_to_member_account(text), public.mark_charges_billed(text, text[]),
  public.get_club_members(), public.save_club_members(jsonb, boolean), public.set_club_member_status(text, text),
  public.post_trade(text, text, text), public.claim_trade(text, text),
  public.decide_trade(text, boolean, text), public.withdraw_trade(text), public.sos_trade(text),
  public.trade_swimmer_levels(),
  public.mark_notifications_read(),
  public.add_note(text, text, text, text, text), public.get_records_link_token()
to authenticated;
-- Sign-up happens before signing in.
grant execute on function public.register_family(text, text, text) to anon, authenticated;
-- Server only (Edge Functions with the service role key).
grant execute on function public.issue_email_code(uuid, text), public.mark_request_paid(text, text, int),
  public.occurrences_of(timestamp, int, text, jsonb) to service_role;
-- Reset sample data (supabase/sample-data.sql), when it has been loaded.
-- It checks inside that the caller is a manager.
do $$ begin
  if to_regprocedure('public.reset_sample_data()') is not null then
    grant execute on function public.reset_sample_data() to authenticated;
  end if;
end $$;
-- Functions from the files that run after this one (club-programs.sql, launch.sql). Running
-- this file again on its own must not take them away from the app.
do $$
declare f text;
begin
  foreach f in array array[
    'public.get_membership_rules()', 'public.save_membership_rules(jsonb)', 'public.get_waitlist()',
    'public.import_waitlist(jsonb)', 'public.set_waitlist_status(text, text)', 'public.get_programs()',
    'public.save_program(jsonb)', 'public.get_program_signups(text, text)', 'public.sign_up_for_program(text, text)',
    'public.cancel_program_signup(text)', 'public.approve_program_signup(text)',
    'public.decline_program_signup(text, text)', 'public.get_point_entries(text)',
    'public.add_point_entry(text, numeric, text, date)', 'public.delete_my_account(text)',
    'public.remove_family(text, text)', 'public.get_deleted_accounts()', 'public.restore_deleted_account(text)',
    'public.erase_deleted_account(text)', 'public.confirm_family_membership(text)',
    'public.cancel_booking(text)', 'public.change_my_password(text, text)', 'public.reset_account_password(text, text)',
    'public.create_manager_account(text, text)', 'public.get_managers()',
    'public.finish_password_reset(text, text, text)',
    'public.my_instructor_family_ids()', -- scale-200.sql: the read rules use it
    'public.manager_counts()', 'public.instructor_people(text[], text[])', 'public.search_families(text, text, int)', -- scale-100k.sql
    'public.families_free(text, int)', 'public.decided_requests(text, int, int)', 'public.search_club_members(text, int)',
    'public.club_members_by_id(text[])', 'public.billing_months()', 'public.note_counts()', 'public.open_times()',
    'public.lesson_calendar(date, date, text, int)'
  ] loop
    if to_regprocedure(f) is not null then
      execute format('grant execute on function %s to authenticated', f);
    end if;
  end loop;
  -- "Forgot password?" is used before signing in; the email code is made by the server only.
  if to_regprocedure('public.finish_password_reset(text, text, text)') is not null then
    grant execute on function public.finish_password_reset(text, text, text) to anon;
  end if;
  if to_regprocedure('public.issue_password_reset(text)') is not null then
    grant execute on function public.issue_password_reset(text) to service_role;
  end if;
end $$;

-- ---- 8. Realtime --------------------------------------------------------------------

do $$
declare t text;
begin
  foreach t in array array['member_charges', 'shift_trades', 'notifications', 'notes'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ---- 9. Sample member list ------------------------------------------------------------
-- Moved to supabase/sample-data.sql, so a real database (which never runs
-- that file) can't get the fictional member list. Nothing is added here.

-- ---- 10. Booking and slip guards ---------------------------------------------------------
-- Same rules as src/data/backends/memory.ts. Triggers, so the functions above
-- stay as they are.

-- A request needs a lesson time (an instructor picked it up, or it came from
-- an offer) before it can be approved or booked.
create or replace function public.require_lesson_time() returns trigger
language plpgsql as $$
begin
  if new.status in ('approved', 'confirmed') and new.status is distinct from old.status and new.slot_id is null then
    raise exception 'This request has no instructor and time yet, so it can''t be approved or booked. An instructor picks it up first, or a manager sends the family an offer.'
      using errcode = '22023';
  end if;
  return new;
end $$;
drop trigger if exists requests_require_time on public.requests;
create trigger requests_require_time before update of status on public.requests
  for each row execute function public.require_lesson_time();

-- No slip for a lesson that hasn't started yet (lesson times are Pacific wall-clock).
create or replace function public.lesson_record_not_future() returns trigger
language plpgsql as $$
begin
  if new.lesson_at > (now() at time zone 'America/Los_Angeles') then
    raise exception 'This lesson hasn''t happened yet. Fill out the slip once it has started.' using errcode = '22023';
  end if;
  return new;
end $$;
drop trigger if exists lesson_records_not_future on public.lesson_records;
create trigger lesson_records_not_future before insert on public.lesson_records
  for each row execute function public.lesson_record_not_future();

-- Tell the family when a new slip is waiting for their signature.
create or replace function public.notify_slip_to_sign() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text; coach text;
begin
  select name into who from public.swimmers where id = new.swimmer_id;
  select name into coach from public.instructors where id = new.instructor_id;
  perform public.push_notification(new.family_id,
    'Lesson slip to sign: ' || coalesce(who, 'your swimmer'),
    coalesce(coach, 'Your instructor') || ' filled out the slip for the lesson on ' || public.day_text(new.lesson_at)
      || '. Check it and sign under Lessons to sign, unless you already signed at the pool.',
    'request');
  return new;
end $$;
drop trigger if exists lesson_records_notify_family on public.lesson_records;
create trigger lesson_records_notify_family after insert on public.lesson_records
  for each row execute function public.notify_slip_to_sign();

-- These trigger functions are created after the grants in section 7, so they
-- still have Postgres's default EXECUTE grant. Nobody needs to call them
-- (a trigger fires without that privilege), so take it away.
revoke execute on function public.require_lesson_time(), public.lesson_record_not_future(),
  public.notify_slip_to_sign() from public, anon, authenticated;
