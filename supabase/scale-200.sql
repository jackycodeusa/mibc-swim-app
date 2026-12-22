-- =============================================================================
-- MIBC swim lessons: ready for 200 people at once (Dec 21).
-- Run LAST, after launch.sql, and again whenever schema.sql, team-features.sql
-- or launch.sql was run (they put the slower read rules back). It changes no
-- bookings, and it's safe to run again.
--
--   1. Read rules that ask "who is this?" once per read, not once per row.
--      Who can read what stays exactly the same.
--   2. Indexes for the lists the app loads most.
--   3. One change per booking instead of two or three.
--   4. When each time slot last changed, so an app that missed a live message
--      asks only for what's new.
--   5. Fixes for two people doing something at the very same moment.
-- =============================================================================

begin;

-- ---- 1. Read rules ----------------------------------------------------------
-- my_role() looks up the signed-in account. Written plainly in a rule, Postgres
-- runs it again for every row; inside (select ...) it runs once per read.

-- The families the signed-in instructor works with, as one list. The same rule
-- as instructor_works_with_family(), which checks one family at a time.
create or replace function public.my_instructor_family_ids() returns setof text
language sql stable security definer set search_path = public as $$
  with me as materialized (select public.my_instructor_id() as id)
  select q.family_id from public.requests q where q.instructor_id = (select id from me)
  union
  select q.family_id from public.slots s join public.requests q on q.slot_id = s.id where s.instructor_id = (select id from me)
  union
  select q.family_id from public.requests q where (select id from me) is not null
    and q.status = 'pending' and q.slot_id is null and q.instructor_id is null
  union
  select x.family_id from public.lesson_records x where x.instructor_id = (select id from me)
  union
  select w.family_id from public.swimmers w where w.assigned_instructor_id = (select id from me)
  union
  select w.family_id from public.offers o join public.swimmers w on w.id = any (o.swimmer_ids)
    where o.instructor_id = (select id from me)
$$;
revoke all on function public.my_instructor_family_ids() from public, anon, authenticated;
grant execute on function public.my_instructor_family_ids() to authenticated;

alter policy "signed in can read slots" on public.slots
  using ((select public.my_role()) is not null);
alter policy "signed in can read instructors" on public.instructors
  using ((select public.my_role()) is not null);
alter policy "signed in can read settings" on public.app_settings
  using ((select public.my_role()) is not null);
alter policy "staff read manager profiles" on public.manager_profiles
  using ((select public.my_role()) in ('instructor', 'manager'));

alter policy "family or staff reads families" on public.families
  using (id = (select public.my_family_id()) or (select public.my_role()) = 'manager'
         or id in (select public.my_instructor_family_ids()));
alter policy "family or staff reads swimmers" on public.swimmers
  using (family_id = (select public.my_family_id()) or (select public.my_role()) = 'manager'
         or family_id in (select public.my_instructor_family_ids()));

alter policy "requests by role" on public.requests
  using (
    family_id = (select public.my_family_id())
    or instructor_id = (select public.my_instructor_id())
    or (select public.my_role()) = 'manager'
    or ((select public.my_role()) = 'instructor' and status = 'pending' and slot_id is null and instructor_id is null)
  );
alter policy "lesson records by role" on public.lesson_records
  using (family_id = (select public.my_family_id())
         or instructor_id = (select public.my_instructor_id())
         or (select public.my_role()) = 'manager');
alter policy "vouchers by role" on public.vouchers
  using (instructor_id = (select public.my_instructor_id()) or (select public.my_role()) = 'manager');
alter policy "own profile or manager" on public.profiles
  using (user_id = (select auth.uid()) or (select public.my_role()) = 'manager');

alter policy "offers by role" on public.offers
  using (
    (select public.my_role()) = 'manager'
    or instructor_id = (select public.my_instructor_id())
    or exists (select 1 from public.swimmers w
               where w.id = any (offers.swimmer_ids) and w.family_id = (select public.my_family_id()))
  );
alter policy "offer replies by role" on public.offer_replies
  using (
    (select public.my_role()) = 'manager'
    or family_id = (select public.my_family_id())
    or exists (select 1 from public.offers o
               where o.id = offer_id and o.instructor_id = (select public.my_instructor_id()))
  );

alter policy "charges: own family or manager" on public.member_charges
  using (family_id = (select public.my_family_id()) or (select public.my_role()) = 'manager');
alter policy "trades: staff" on public.shift_trades
  using ((select public.my_role()) in ('instructor', 'manager'));
alter policy "notifications: mine" on public.notifications
  using (account_id = (select public.my_account_id())
         or ((select public.my_role()) = 'manager' and account_id = 'managers'));
alter policy "notes by role" on public.notes
  using (
    (select public.my_role()) = 'manager'
    or author_id = (select public.my_account_id())
    or ((select public.my_role()) = 'instructor' and (
          kind = 'swimmer-note'
          or (kind in ('praise', 'feedback') and instructor_id = (select public.my_instructor_id()))))
  );
alter policy "photos by role" on public.account_photos
  using (
    (select public.my_role()) in ('instructor', 'manager')
    or account_id = (select public.my_account_id())
    or account_id like 'ins-%' or account_id like 'mgr-%'
  );

-- ---- 2. Indexes -------------------------------------------------------------

create index if not exists slots_start_idx on public.slots (start_at, id);
create index if not exists requests_slot_idx on public.requests (slot_id);
create index if not exists requests_swimmer_idx on public.requests (swimmer_id);
create index if not exists requests_created_idx on public.requests (created_at desc, id);
create index if not exists swimmers_family_idx on public.swimmers (family_id);
create index if not exists swimmers_instructor_idx on public.swimmers (assigned_instructor_id);
create index if not exists lesson_records_voucher_idx on public.lesson_records (voucher_id);
create index if not exists offers_instructor_idx on public.offers (instructor_id);
create index if not exists profiles_member_upper_idx on public.profiles (upper(member_id));
create index if not exists families_member_upper_idx on public.families (upper(member_id));

-- ---- 3. One change per booking -----------------------------------------------------
-- Every change to a time slot is sent to every open app. A booking used to
-- change its slot twice (places taken, then status), and an approval once more
-- without anything being different. Now both are set together, and only when
-- they really change. The rules are the same as in schema.sql.

create or replace function public.count_places_taken() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_slot text;
begin
  foreach v_slot in array array[case when tg_op <> 'INSERT' then old.slot_id end, case when tg_op <> 'DELETE' then new.slot_id end] loop
    if v_slot is not null then
      -- One at a time per slot: two swimmers of a semi-private lesson paying together must both be counted.
      perform 1 from public.slots where id = v_slot for no key update;
      update public.slots s set places_taken = n.live, status = n.status
      from (
        select c.live, case
            when t.status = 'cancelled' then t.status
            when c.live < public.slot_capacity(t.lesson_type) then 'open'
            when c.paid = c.live then 'confirmed'
            else 'pending' end as status
        from public.slots t, lateral (
          select count(*)::int as live, (count(*) filter (where q.status = 'confirmed'))::int as paid
          from public.requests q where q.slot_id = v_slot and q.status in ('pending', 'approved', 'confirmed')) c
        where t.id = v_slot
      ) n
      where s.id = v_slot and (s.places_taken, s.status) is distinct from (n.live, n.status);
    end if;
  end loop;
  return null;
end $$;
revoke all on function public.count_places_taken() from public, anon, authenticated;

create or replace function public.refresh_slot_status(p_slot_id text) returns void
language plpgsql security definer set search_path = public as $$
declare s public.slots; live int; paid int; v_status text;
begin
  if p_slot_id is null then return; end if;
  select * into s from public.slots where id = p_slot_id;
  if not found or s.status = 'cancelled' then return; end if;
  select count(*), count(*) filter (where status = 'confirmed') into live, paid
    from public.requests where slot_id = p_slot_id and status in ('pending', 'approved', 'confirmed');
  v_status := case
      when live < public.slot_capacity(s.lesson_type) then 'open'
      when paid = live then 'confirmed'
      else 'pending' end;
  update public.slots set status = v_status where id = p_slot_id and status is distinct from v_status;
end $$;
revoke all on function public.refresh_slot_status(text) from public, anon, authenticated;

-- ---- 4. When it last changed --------------------------------------------------------
-- Old rows get an old date, so the first check doesn't download them all.

alter table public.slots add column if not exists updated_at timestamptz not null default '2026-01-01';
alter table public.slots alter column updated_at set default clock_timestamp();

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;
revoke all on function public.touch_updated_at() from public, anon, authenticated;
-- "zz": triggers run in alphabetical order, and this one is last.
drop trigger if exists zz_touch on public.slots;
create trigger zz_touch before insert or update on public.slots for each row execute function public.touch_updated_at();
drop trigger if exists zz_touch on public.requests;
create trigger zz_touch before insert or update on public.requests for each row execute function public.touch_updated_at();
-- One upcoming slot gets today's date, so the apps know where "new" starts.
update public.slots set updated_at = default
  where id = (select id from public.slots where status <> 'cancelled' order by start_at desc, id limit 1)
    and not exists (select 1 from public.slots where updated_at > '2026-01-01');
create index if not exists slots_updated_idx on public.slots (updated_at);
create index if not exists requests_updated_idx on public.requests (updated_at);

-- ---- 5. Two things at the same moment --------------------------------------------------
-- Small fixes inside functions from schema.sql (which can't be run again on
-- a database with real bookings). Skipped when they're already in.

do $$
declare fix record; def text;
begin
  -- Moving a week must not wait for a booking that waits for it.
  def := replace(pg_get_functiondef('public.move_occurrence(text, text, timestamp without time zone)'::regprocedure),
    'from public.instructors where id = s.instructor_id for update;',
    'from public.instructors where id = s.instructor_id for no key update;');
  execute def;
  for fix in select * from (values
    -- A double tap on "any instructor" made two requests.
    ('public.create_request(text, text, text, text, text, text, integer, text, text)',
     '    select * into existing from public.requests
      where slot_id is null and swimmer_id',
     '    perform 1 from public.swimmers where id = p_swimmer_id for update;
'),
    -- Moving one week of a series while the same swimmer books something else at that time.
    ('public.move_occurrence(text, text, timestamp without time zone)',
     '      if public.swimmer_clash(q.swimmer_id',
     '      perform 1 from public.swimmers where id = q.swimmer_id for update; -- a booking for them may be going in right now
')) as f(fn, before, extra) loop
    def := replace(pg_get_functiondef(fix.fn::regprocedure), E'\r', '');
    if position(fix.extra || fix.before in def) > 0 then continue; end if;
    if position(fix.before in def) = 0 then
      raise notice '% looks different from what this file expects, so it was left as it is.', fix.fn;
      continue;
    end if;
    execute replace(def, fix.before, fix.extra || fix.before);
  end loop;
end $$;

commit;
