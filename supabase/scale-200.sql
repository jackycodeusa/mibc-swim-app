-- =============================================================================
-- MIBC swim lessons: ready for 200 people at once (Dec 21).
-- Run LAST, after launch.sql, and again whenever schema.sql, team-features.sql
-- or launch.sql was run (they put the slower read rules back). Safe to run at
-- any time; it changes no data.
--
--   1. Read rules that ask "who is this?" once per read, not once per row.
--      Who can read what stays exactly the same.
--   2. Indexes for the lists the app loads most.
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
  select q.family_id from public.requests q left join public.slots s on s.id = q.slot_id
    where (select id from me) is not null
      and (q.instructor_id = (select id from me) or s.instructor_id = (select id from me)
           or (q.status = 'pending' and q.slot_id is null and q.instructor_id is null))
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

commit;
