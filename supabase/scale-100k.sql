-- =============================================================================
-- MIBC swim lessons: ready for a club of 100,000 families (Dec 27).
-- Run LAST, after scale-200.sql, and again whenever schema.sql,
-- team-features.sql, club-programs.sql or launch.sql was run. It changes no
-- saved rows, and it's safe to run again.
--
--   1. Longer ids for new rows, so two can never be the same.
--   2. Indexes for the lists and searches below.
--   3. Reads that answer one page at a time. Before, the staff screens
--      downloaded every family, booking and lesson time to show a few of them.
--
-- The app works without this file too, only slower: it falls back to reading
-- the whole lists (src/data/backends/supabase.ts).
-- =============================================================================

begin;

-- ---- 1. Ids -----------------------------------------------------------------
-- An id was a word and 8 letters: with 600,000 notifications, about 40 pairs
-- would have been the same, and saving the second one failed. 16 letters
-- instead. Only new rows get them; every saved id stays as it is.
do $$
declare c record;
begin
  for c in
    select table_name, column_name, substring(column_default from '''([a-z]+-)''') as prefix
    from information_schema.columns
    where table_schema = 'public' and column_default ~ '''[a-z]+-''.*gen_random_uuid.*, 1, 8\)'
  loop
    execute format('alter table public.%I alter column %I set default %L || substr(replace(gen_random_uuid()::text, ''-'', ''''), 1, 16)',
      c.table_name, c.column_name, c.prefix);
  end loop;
end $$;

-- ---- 2. Indexes -------------------------------------------------------------

create index if not exists slots_ahead_idx on public.slots (start_at, id) where status = 'open' and booking_type = 'one-time';
create index if not exists slots_weekly_idx on public.slots (instructor_id) where booking_type = 'recurring';
create index if not exists slots_cancelled_idx on public.slots (instructor_id) where status = 'cancelled';
create index if not exists requests_waiting_idx on public.requests (status, instructor_id) where status in ('pending', 'approved');
create index if not exists member_charges_month_idx on public.member_charges (billing_month, created_at desc);
create index if not exists member_charges_to_bill_idx on public.member_charges (member_id) where status = 'pending';
create index if not exists lesson_records_unsigned_idx on public.lesson_records (filled_at) where signed_at is null;
create index if not exists lesson_records_disputed_idx on public.lesson_records (disputed_at) where disputed_at is not null;
create index if not exists vouchers_to_approve_idx on public.vouchers (turned_in_at) where status = 'turned-in';
create index if not exists vouchers_newest_idx on public.vouchers (turned_in_at desc, id);
create index if not exists notifications_unread_idx on public.notifications (account_id) where read_at is null;
create index if not exists notes_newest_idx on public.notes (created_at desc, id);
create index if not exists notes_kind_idx on public.notes (kind, created_at desc);
create index if not exists swimmers_waitlist_idx on public.swimmers (id) where on_waitlist;
create index if not exists offers_swimmers_idx on public.offers using gin (swimmer_ids);
create index if not exists program_signups_waiting_idx on public.program_signups (program_id) where status = 'pending';
create index if not exists families_unconfirmed_idx on public.families (id) where not membership_confirmed;

-- What a family search looks in, and how the directory is sorted ("Pat Morgan" is under Morgan;
-- an account that isn't set up yet is "New Family").
create or replace function public.family_search_text(f public.families) returns text
language sql immutable set search_path = public as $$
  select lower(f.guardian_name || ' ' || f.member_id || ' family ' || coalesce(f.email, ''))
$$;
revoke all on function public.family_search_text(public.families) from public, anon, authenticated;
create index if not exists families_directory_idx on public.families
  (membership_confirmed, lower(regexp_replace(trim(guardian_name), '^.*\s(?!family$)', '', 'i')), guardian_name, id);

-- Finding a few letters anywhere in a name, without reading every name.
do $$
declare ext text;
begin
  create schema if not exists extensions;
  create extension if not exists pg_trgm with schema extensions;
  select n.nspname into ext from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'pg_trgm';
  execute format('create index if not exists families_search_idx on public.families using gin
    ((lower(guardian_name || '' '' || member_id || '' family '' || coalesce(email, ''''))) %I.gin_trgm_ops)', ext);
  execute format('create index if not exists swimmers_search_idx on public.swimmers using gin (lower(name) %I.gin_trgm_ops)', ext);
  execute format('create index if not exists club_members_search_idx on public.club_members using gin
    ((lower(member_id || '' '' || last_name || '' '' || coalesce(first_name, '''') || '' '' || coalesce(email, '''') || '' '' || coalesce(membership_type, ''''))) %I.gin_trgm_ops)', ext);
end $$;

-- ---- 3. One page at a time --------------------------------------------------
-- Every function below checks who is asking, and only shows them what the read
-- rules (Row Level Security) would.

-- The words typed in a search box, lower case.
create or replace function public.search_words(p_query text) returns text[]
language sql immutable set search_path = public as $$
  select coalesce(array_agg(w), '{}') from regexp_split_to_table(lower(left(coalesce(p_query, ''), 200)), '\s+') w where w <> ''
$$;
-- "50%" as a LIKE pattern that finds exactly that anywhere in a text.
create or replace function public.like_anywhere(p_word text) returns text
language sql immutable set search_path = public as $$
  select '%' || replace(replace(replace(p_word, '\', '\\'), '%', '\%'), '_', '\_') || '%'
$$;

-- The manager's menu badges: how much waits on each page.
create or replace function public.manager_counts() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_role('manager');
  return jsonb_build_object(
    'pending', (select count(*) from public.requests where status = 'pending'),
    'turnedIn', (select count(*) from public.vouchers where status = 'turned-in'),
    'claimedTrades', (select count(*) from public.shift_trades where status = 'claimed'),
    'toBill', (select count(distinct member_id) from public.member_charges where status = 'pending'),
    'newNotes', (select count(*) from public.notes where kind in ('feedback', 'family-note') and created_at > now() - interval '7 days'),
    'programsToApprove', (select count(*) from public.program_signups where status = 'pending'),
    'familiesToConfirm', (select count(*) from public.families where not membership_confirmed and member_id not like 'deleted-%'),
    'restorable', (select count(*) from public.deleted_accounts d where d.restored_at is null and d.restore_until > now()
                     and public.deleted_account_problem(d) is null));
end $$;

-- A family and its swimmers as the caller may see them. An instructor gets the
-- contact details and the swimmers' notes only of families they work with
-- (the same as instructor_family_directory and instructor_swimmer_directory).
create or replace function public.family_rows(p_ids text[], p_mine text[], p_all boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(
      case when p_all or f.id = any (p_mine) then to_jsonb(f)
        else jsonb_build_object('id', f.id, 'guardian_name', f.guardian_name, 'photo_url', f.photo_url,
          'preferred_instructor_gender', f.preferred_instructor_gender, 'preferred_times', f.preferred_times,
          'member_id', '', 'email', '', 'phone', '') end
      || jsonb_build_object('swimmers', coalesce((select jsonb_agg(jsonb_build_object('id', w.id) order by w.name, w.id)
           from public.swimmers w where w.family_id = f.id), '[]'::jsonb))
      order by x.n), '[]'::jsonb)
  from unnest(p_ids) with ordinality x (id, n) join public.families f on f.id = x.id
$$;
create or replace function public.swimmer_rows(p_ids text[], p_mine text[], p_all boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(
      case when p_all or w.family_id = any (p_mine) then to_jsonb(w) else to_jsonb(w) - 'notes' end
      order by w.name, w.id), '[]'::jsonb)
  from public.swimmers w where w.id = any (p_ids)
$$;

-- Instructor: these families and swimmers (the names on their lessons).
create or replace function public.instructor_people(p_family_ids text[] default '{}', p_swimmer_ids text[] default '{}') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare mine text[];
begin
  perform public.require_role('instructor');
  if cardinality(p_family_ids) + cardinality(p_swimmer_ids) > 2000 then
    raise exception 'Ask for at most 2,000 at a time.' using errcode = '22023';
  end if;
  mine := array(select public.my_instructor_family_ids());
  return jsonb_build_object('families', public.family_rows(p_family_ids, mine, false),
    'swimmers', public.swimmer_rows(p_swimmer_ids, mine, false));
end $$;

-- Staff: the family directory, one page. Every word typed must be in the
-- family's name, number, email or one of the swimmers' names.
create or replace function public.search_families(p_query text default '', p_day text default null, p_limit int default 60) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  r text := public.require_role('instructor', 'manager'); words text[] := public.search_words(p_query);
  mine text[] := '{}'; found_ids text[]; total int; page text[];
begin
  if r = 'instructor' then mine := array(select public.my_instructor_family_ids()); end if;
  if cardinality(words) > 0 then
    -- The longest word first: it leaves the fewest to look at. Every family is a "family".
    select array_agg(w order by position(w in 'family') > 0, length(w) desc) into words from unnest(words) w;
    found_ids := array(
      select f.id from public.families f
        where lower(f.guardian_name || ' ' || f.member_id || ' family ' || coalesce(f.email, '')) like public.like_anywhere(words[1])
      union
      select k.family_id from public.swimmers k where lower(k.name) like public.like_anywhere(words[1]));
    found_ids := array(
      select f.id from public.families f where f.id = any (found_ids) and not exists (
        select 1 from unnest(words) w
        where position(w in case when r = 'manager' or f.id = any (mine) then public.family_search_text(f)
                                 else lower(f.guardian_name || ' family') end) = 0
          and not exists (select 1 from public.swimmers k where k.family_id = f.id and position(w in lower(k.name)) > 0)));
  end if;
  select count(*) into total from public.families f
    where f.member_id not like 'deleted-%' and (found_ids is null or f.id = any (found_ids))
      and (p_day is null or f.preferred_times @> jsonb_build_array(jsonb_build_object('weekday', p_day)))
      and (r = 'manager' or (f.guardian_name <> 'New Family' and exists (select 1 from public.swimmers k where k.family_id = f.id)));
  if r = 'manager' then
    -- New sign-ups waiting for a confirmed membership come first.
    page := array(select f.id from public.families f
      where f.member_id not like 'deleted-%' and (found_ids is null or f.id = any (found_ids))
        and (p_day is null or f.preferred_times @> jsonb_build_array(jsonb_build_object('weekday', p_day)))
      order by f.membership_confirmed, lower(regexp_replace(trim(f.guardian_name), '^.*\s(?!family$)', '', 'i')), f.guardian_name, f.id
      limit least(greatest(p_limit, 1), 2000));
  else
    page := array(select f.id from public.families f
      where f.member_id not like 'deleted-%' and (found_ids is null or f.id = any (found_ids))
        and (p_day is null or f.preferred_times @> jsonb_build_array(jsonb_build_object('weekday', p_day)))
        and f.guardian_name <> 'New Family' and exists (select 1 from public.swimmers k where k.family_id = f.id)
      order by lower(regexp_replace(trim(f.guardian_name), '^.*\s(?!family$)', '', 'i')), f.guardian_name, f.id
      limit least(greatest(p_limit, 1), 2000));
  end if;
  return jsonb_build_object('total', total,
    'families', public.family_rows(page, mine, r = 'manager'),
    'swimmers', public.swimmer_rows(array(select k.id from public.swimmers k where k.family_id = any (page)), mine, r = 'manager'));
end $$;

-- Instructor: how many families are free each weekday, and one page of those
-- free on one day, the ones that fit the instructor's own times best first.
create or replace function public.families_free(p_day text, p_limit int default 60) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me text; mine text[]; counts jsonb; page text[];
begin
  perform public.require_role('instructor');
  me := public.my_instructor_id();
  mine := array(select public.my_instructor_family_ids());
  with able as materialized (
    select f.id, f.guardian_name, f.preferred_times,
      jsonb_path_query_array(f.preferred_times, '$[*] ? (@.weekday == $day)', jsonb_build_object('day', p_day)) as today
    from public.families f
    where f.member_id not like 'deleted-%' and f.preferred_times <> '[]'::jsonb
      and f.id in (select k.family_id from public.swimmers k)
  ), own as materialized (
    select split_part(x ->> 'from', ':', 1)::int * 60 + split_part(x ->> 'from', ':', 2)::int as a,
      split_part(x ->> 'to', ':', 1)::int * 60 + split_part(x ->> 'to', ':', 2)::int as b
    from public.instructors i, jsonb_array_elements(i.availability) x where i.id = me and x ->> 'weekday' = p_day
  ), fits as materialized (
    -- Many families are free at the same times: count the half hours that fit once for each.
    select t.today, count(distinct s) filter (where exists (select 1 from own o where o.a <= s and s + 30 <= o.b)) as n
    from (select distinct a.today from able a where a.today <> '[]'::jsonb) t, jsonb_array_elements(t.today) x,
      generate_series(split_part(x ->> 'from', ':', 1)::int * 60 + split_part(x ->> 'from', ':', 2)::int,
        split_part(x ->> 'to', ':', 1)::int * 60 + split_part(x ->> 'to', ':', 2)::int - 30, 30) s
    group by t.today
  )
  select (select jsonb_build_object(
      'sun', count(*) filter (where a.preferred_times @> '[{"weekday": "sun"}]'), 'mon', count(*) filter (where a.preferred_times @> '[{"weekday": "mon"}]'),
      'tue', count(*) filter (where a.preferred_times @> '[{"weekday": "tue"}]'), 'wed', count(*) filter (where a.preferred_times @> '[{"weekday": "wed"}]'),
      'thu', count(*) filter (where a.preferred_times @> '[{"weekday": "thu"}]'), 'fri', count(*) filter (where a.preferred_times @> '[{"weekday": "fri"}]'),
      'sat', count(*) filter (where a.preferred_times @> '[{"weekday": "sat"}]')) from able a),
    array(select a.id from able a join fits x on x.today = a.today
      order by x.n desc, a.guardian_name, a.id limit least(greatest(p_limit, 1), 2000))
  into counts, page;
  return jsonb_build_object('counts', coalesce(counts, '{}'::jsonb),
    'families', public.family_rows(page, mine, false),
    'swimmers', public.swimmer_rows(array(select k.id from public.swimmers k where k.family_id = any (page)), mine, false));
end $$;

-- Manager: decided requests, what's still ahead (soonest first) and what's over
-- (newest first), one page of each. The same rules as splitRequests() in
-- src/features/scheduling/request-timing.ts.
create or replace function public.decided_requests(p_query text default '', p_ahead int default 60, p_over int default 60) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  words text[] := public.search_words(p_query); now_ timestamp := date_trunc('second', now() at time zone 'America/Los_Angeles');
  ahead_total int; over_total int; ids text[];
begin
  perform public.require_role('manager');
  with asked as materialized (
    select q.id, q.status, q.created_at, s.start_at, s.booking_type, s.length_minutes, s.recurrence
    from public.requests q
    left join public.slots s on s.id = q.slot_id
    left join public.swimmers w on w.id = q.swimmer_id
    left join public.instructors i on i.id = q.instructor_id
    where q.status <> 'pending' and (cardinality(words) = 0 or not exists (
      select 1 from unnest(words) x where position(x in lower(coalesce(w.name, 'Any instructor') || ' ' || coalesce(i.name, 'Any instructor'))) = 0))
  ), timed as materialized (
    select a.id, a.status, a.created_at,
      case when a.booking_type = 'recurring' then coalesce(o.next, o.last, a.start_at) else a.start_at end as at,
      case when a.booking_type = 'recurring' then o.last is not null and o.next is null else coalesce(a.start_at < now_, false) end
        or a.status = 'cancelled' as over
    from asked a left join lateral (
      select min(x.start_at) filter (where x.start_at >= now_) as next, max(x.start_at) as last
      from public.occurrences_of(a.start_at, a.length_minutes, a.booking_type, a.recurrence) x) o on a.booking_type = 'recurring'
  )
  select (select count(*) from timed where not over), (select count(*) from timed where over),
    array(select t.id from timed t where not t.over order by t.at nulls last, t.created_at desc, t.id limit least(greatest(p_ahead, 0), 2000))
    || array(select t.id from timed t where t.over order by t.at desc nulls last, t.created_at desc, t.id limit least(greatest(p_over, 0), 2000))
  into ahead_total, over_total, ids;
  return jsonb_build_object('any', exists (select 1 from public.requests where status <> 'pending'),
    'aheadTotal', ahead_total, 'overTotal', over_total,
    'requests', coalesce((select jsonb_agg(to_jsonb(q) order by q.created_at desc, q.id) from public.requests q where q.id = any (ids)), '[]'::jsonb),
    'slots', coalesce((select jsonb_agg(to_jsonb(s)) from public.slots s where s.id in (select q.slot_id from public.requests q where q.id = any (ids))), '[]'::jsonb),
    'swimmers', public.swimmer_rows(array(select q.swimmer_id from public.requests q where q.id = any (ids)), '{}', true));
end $$;

-- Manager: the club's member list, one page, with the totals above it.
create or replace function public.search_club_members(p_query text default '', p_limit int default 200) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare words text[] := public.search_words(p_query); first_word text;
begin
  perform public.require_role('manager');
  select w into first_word from unnest(words) w order by length(w) desc limit 1;
  return (
    with hits as materialized (
      select m.member_id from public.club_members m
      where (first_word is null or lower(m.member_id || ' ' || m.last_name || ' ' || coalesce(m.first_name, '') || ' ' || coalesce(m.email, '') || ' '
              || coalesce(m.membership_type, '')) like public.like_anywhere(first_word))
        and not exists (select 1 from unnest(words) w where position(w in lower(m.member_id || ' ' || m.last_name || ' '
              || coalesce(m.first_name, '') || ' ' || coalesce(m.email, '') || ' ' || coalesce(m.membership_type, ''))) = 0)
    )
    select jsonb_build_object(
      'total', (select count(*) from public.club_members),
      'active', (select count(*) from public.club_members where status = 'active'),
      'registered', (select count(*) from public.club_members m where m.member_id in (
        select upper(p.member_id) from public.profiles p union select upper(f.member_id) from public.families f)),
      'matching', (select count(*) from hits),
      'members', coalesce((select jsonb_agg(public.club_member_json(m) order by m.member_id) from public.club_members m
        where m.member_id in (select h.member_id from hits h order by h.member_id limit least(greatest(p_limit, 1), 2000))), '[]'::jsonb)));
end $$;

-- Manager: the member list rows with these numbers (the waitlist checks them).
create or replace function public.club_members_by_id(p_ids text[]) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_role('manager');
  return coalesce((select jsonb_agg(public.club_member_json(m) order by m.member_id) from public.club_members m
    where m.member_id = any (select upper(trim(x)) from unnest(p_ids) x)), '[]'::jsonb);
end $$;

-- Manager: the months that have charges, and how many notes there are of each kind.
create or replace function public.billing_months() returns text[]
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_role('manager');
  return array(select distinct billing_month from public.member_charges order by 1 desc);
end $$;
create or replace function public.note_counts() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_role('manager');
  return coalesce((select jsonb_object_agg(k.kind, k.n) from (select kind, count(*) as n from public.notes group by kind) k), '{}'::jsonb);
end $$;

-- Family: how many lesson times each instructor has open that haven't started.
create or replace function public.open_times() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare now_ timestamp := now() at time zone 'America/Los_Angeles'; fam text;
begin
  perform public.require_role('family', 'instructor', 'manager');
  fam := public.my_family_id();
  return coalesce((select jsonb_object_agg(x.instructor_id, x.n) from (
    select s.instructor_id, count(*) as n from public.slots s
    where s.status = 'open'
      and (s.booking_type = 'recurring' or s.start_at > now_)
      and (s.booking_type = 'one-time' or exists (
        select 1 from public.occurrences_of(s.start_at, s.length_minutes, s.booking_type, s.recurrence) o where o.start_at > now_))
      -- A place left beside the family's own swimmer is their lesson, not an open time.
      and (fam is null or s.places_taken = 0 or not exists (select 1 from public.requests q where q.slot_id = s.id and q.family_id = fam
        and q.status in ('pending', 'approved', 'confirmed')))
    group by s.instructor_id) x), '{}'::jsonb);
end $$;

-- The calendar between two dates, for a family (open times ahead and their own
-- lessons) or a manager (every lesson time). For each day it gives how many
-- lessons there are of each kind, and the first few of each: a month shows
-- three to a day, so it never needs all 40,000. The kinds are the same as
-- kindOf() in src/features/calendar/events.ts.
create or replace function public.lesson_calendar(p_from date, p_to date, p_instructor_id text default null, p_each int default 4) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  r text := public.require_role('family', 'manager'); fam text := public.my_family_id();
  now_ timestamp := date_trunc('second', now() at time zone 'America/Los_Angeles');
  own text[] := '{}'; counts jsonb; events jsonb; ids text[]; first_day date; coaches jsonb; kinds jsonb;
begin
  if p_to - p_from > 62 then raise exception 'Ask for at most two months.' using errcode = '22023'; end if;
  if r = 'family' then
    own := array(select distinct q.slot_id from public.requests q
      where q.family_id = fam and q.slot_id is not null and q.status in ('pending', 'approved', 'confirmed'));
  end if;
  with times as materialized (
    select s.id, s.id as event_id, s.start_at as at, s.start_at as first_at, s.status, s.places_taken
    from public.slots s
    where s.booking_type = 'one-time' and s.start_at >= p_from and s.start_at < p_to + 1
      and (p_instructor_id is null or s.instructor_id = p_instructor_id)
      and (r = 'manager' or (s.status = 'open' and s.start_at > now_) or s.id = any (own))
    union all
    select s.id, s.id || '@' || o.occ_date, o.start_at, s.start_at, s.status, s.places_taken
    from public.slots s, public.occurrences_of(s.start_at, s.length_minutes, s.booking_type, s.recurrence) o
    where s.booking_type = 'recurring' and s.start_at < p_to + 8
      and coalesce((s.recurrence ->> 'endDate')::date, s.start_at::date + 175) >= p_from - 7
      and (p_instructor_id is null or s.instructor_id = p_instructor_id)
      and o.start_at >= p_from and o.start_at < p_to + 1
      and (r = 'manager' or (s.status = 'open' and o.start_at > now_) or s.id = any (own))
  ), kinds_of as materialized (
    select t.id, t.event_id, t.at, t.first_at, case
        when t.status = 'cancelled' then 'cancelled'
        when r = 'family' and t.status = 'open' and not t.id = any (own) then 'open'
        when t.status = 'confirmed' then 'booked'
        when t.status = 'open' and t.places_taken = 0 then 'open'
        else coalesce((select case q.status when 'confirmed' then 'booked' else q.status end from public.requests q
          where q.slot_id = t.id and q.status in ('pending', 'approved', 'confirmed') and (r = 'manager' or q.family_id = fam)
          order by q.created_at desc, q.id limit 1), t.status) end as kind
    from times t
  ), ranked as (
    select k.*, row_number() over (partition by k.at::date, k.kind order by k.at, k.first_at, k.id) as n from kinds_of k
  ), shown as materialized (
    select * from ranked where n <= least(greatest(p_each, 1), 2000)
  )
  select
    (select jsonb_object_agg(d.day, d.kinds) from (
      select c.day, jsonb_object_agg(c.kind, c.n) as kinds
      from (select to_char(k.at, 'YYYY-MM-DD') as day, k.kind, count(*) as n from kinds_of k group by 1, 2) c group by c.day) d),
    (select jsonb_agg(s.event_id order by s.at, s.first_at, s.id) from shown s),
    array(select distinct s.id from shown s)
  into counts, events, ids;

  -- The day the calendar opens on: the first one from today with something on it.
  select min(d.day) into first_day from (
    (select s.start_at::date as day from public.slots s
      where s.booking_type = 'one-time' and s.start_at >= now_::date and (p_instructor_id is null or s.instructor_id = p_instructor_id)
        and (r = 'manager' or s.id = any (own) or (s.status = 'open' and s.start_at > now_))
      order by s.start_at limit 1)
    union all
    select min(o.start_at)::date from public.slots s, public.occurrences_of(s.start_at, s.length_minutes, s.booking_type, s.recurrence) o
      where s.booking_type = 'recurring' and o.start_at >= now_::date and (p_instructor_id is null or s.instructor_id = p_instructor_id)
        and (r = 'manager' or s.id = any (own) or (s.status = 'open' and o.start_at > now_))) d;

  -- The instructors to pick from: those with something on this calendar.
  select coalesce(jsonb_agg(i.id), '[]'::jsonb) into coaches from public.instructors i where
    case when r = 'manager' then exists (select 1 from public.slots s where s.instructor_id = i.id)
      else exists (select 1 from public.slots s where s.instructor_id = i.id and s.booking_type = 'one-time' and s.status = 'open' and s.start_at > now_)
        or exists (select 1 from public.slots s where s.id = any (own) and s.instructor_id = i.id)
        or exists (select 1 from public.slots s, public.occurrences_of(s.start_at, s.length_minutes, s.booking_type, s.recurrence) o
             where s.instructor_id = i.id and s.booking_type = 'recurring' and s.status = 'open' and o.start_at > now_) end;

  -- Which kinds there are at all, for the manager's legend (a family's always lists the same ones).
  if r = 'manager' then
    kinds := to_jsonb(array_remove(array[
      case when exists (select 1 from public.slots s where s.status = 'open' and s.places_taken = 0 and (p_instructor_id is null or s.instructor_id = p_instructor_id)) then 'open' end,
      case when exists (select 1 from public.requests q join public.slots s on s.id = q.slot_id where q.status = 'pending' and s.status <> 'cancelled' and (p_instructor_id is null or s.instructor_id = p_instructor_id)) then 'pending' end,
      case when exists (select 1 from public.requests q join public.slots s on s.id = q.slot_id where q.status = 'approved' and s.status <> 'cancelled' and (p_instructor_id is null or s.instructor_id = p_instructor_id)) then 'approved' end,
      case when exists (select 1 from public.slots s where s.status = 'confirmed' and (p_instructor_id is null or s.instructor_id = p_instructor_id)) then 'booked' end,
      case when exists (select 1 from public.slots s where s.status = 'cancelled' and (p_instructor_id is null or s.instructor_id = p_instructor_id)) then 'cancelled' end], null));
  end if;

  return jsonb_build_object('counts', coalesce(counts, '{}'::jsonb), 'events', coalesce(events, '[]'::jsonb),
    'firstUpcoming', first_day, 'coaches', coaches, 'kinds', kinds,
    'slots', coalesce((select jsonb_agg(to_jsonb(s) order by s.start_at, s.id) from public.slots s where s.id = any (ids)), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(to_jsonb(q) order by q.created_at desc, q.id) from public.requests q
      where q.slot_id = any (ids) and q.status in ('pending', 'approved', 'confirmed') and (r = 'manager' or q.family_id = fam)), '[]'::jsonb),
    'families', public.family_rows(array(select distinct q.family_id from public.requests q
      where q.slot_id = any (ids) and q.status in ('pending', 'approved', 'confirmed') and (r = 'manager' or q.family_id = fam)), '{}', true),
    'swimmers', public.swimmer_rows(array(select q.swimmer_id from public.requests q
      where q.slot_id = any (ids) and q.status in ('pending', 'approved', 'confirmed') and (r = 'manager' or q.family_id = fam)), '{}', true));
end $$;

-- ---- Two security rules that say the same thing in less work ----------------
-- Who sees what doesn't change. Notifications: the old rule also looked through
-- every manager notice before leaving them out for a family. Offers: it looked
-- the family's swimmers up again for every offer, now once.
alter policy "notifications: mine" on public.notifications using (
  account_id = any ((select array[public.my_account_id(), case when public.my_role() = 'manager' then 'managers' end])::text[]));
alter policy "offers by role" on public.offers using (
  (select public.my_role()) = 'manager'
  or instructor_id = (select public.my_instructor_id())
  or swimmer_ids && (select array(select w.id from public.swimmers w where w.family_id = (select public.my_family_id()))));

-- ---- 4. Who may call them ---------------------------------------------------

revoke all on function public.search_words(text), public.like_anywhere(text),
  public.family_rows(text[], text[], boolean), public.swimmer_rows(text[], text[], boolean),
  public.manager_counts(), public.instructor_people(text[], text[]), public.search_families(text, text, int),
  public.families_free(text, int), public.decided_requests(text, int, int), public.search_club_members(text, int),
  public.club_members_by_id(text[]), public.billing_months(), public.note_counts(), public.open_times(),
  public.lesson_calendar(date, date, text, int)
  from public, anon, authenticated;
grant execute on function public.manager_counts(), public.instructor_people(text[], text[]), public.search_families(text, text, int),
  public.families_free(text, int), public.decided_requests(text, int, int), public.search_club_members(text, int),
  public.club_members_by_id(text[]), public.billing_months(), public.note_counts(), public.open_times(),
  public.lesson_calendar(date, date, text, int)
  to authenticated;

commit;

-- Tell the API about the new functions right away, and refresh what the
-- database knows about the tables.
notify pgrst, 'reload schema';
analyze;
