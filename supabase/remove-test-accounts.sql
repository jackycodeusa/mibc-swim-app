-- =============================================================================
-- Launch step: take the test sign-ins and the made-up sample people out of the
-- database the club will use for real. Run ONCE in the Supabase SQL Editor,
-- after the other setup files, and only when you're ready for real families.
--
-- What it does, all in one go (if anything fails, nothing changes):
--   1. Makes YOUR manager sign-in (fill in the three values just below). You
--      sign in with that membership number and password, and finish your
--      details on first sign-in. Skip it by leaving the values as they are if
--      you already have a manager sign-in that isn't 01 to 11.
--   2. Deletes the test sign-ins 01 to 11 (their password is in the code).
--   3. Deletes the fictional families, swimmers and coaches, their bookings,
--      slips, notes, charges and notifications, the fictional member list,
--      waitlist, programs and points, and turns off free "sample checkout".
--
-- Kept: every real family and everything of theirs, instructors a manager
-- added, and the instructor records of Stephanie Segovia (ins-6) and Annie
-- Moore (ins-7), who are real staff (their test sign-ins 07 and 08 go; their
-- sample lesson times go too).
--
-- Back up first: Database -> Backups.
-- =============================================================================

do $$
declare
  -- ---- 1. Fill these in (or leave them to skip making a manager) ----------
  v_member   text := 'CHANGE-ME';  -- your membership number, e.g. 1234
  v_name     text := 'CHANGE-ME';  -- your name, e.g. Jordan Smith
  v_password text := 'CHANGE-ME';  -- at least 12 characters, not used anywhere else
  -- --------------------------------------------------------------------------
  v_test_ids text[] := array['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11'];
  v_fams text[] := array['fam-1', 'fam-2', 'fam-3', 'fam-4'];
  v_swims text[] := array['sw-1', 'sw-2', 'sw-3', 'sw-4'];
  v_fake_ins text[] := array['ins-1', 'ins-2', 'ins-3', 'ins-4', 'ins-5', 'ins-8'];
  v_slots text[];
  v_reqs text[] := array['req-1', 'req-2', 'req-3', 'req-past'];
  uid uuid;
begin
  v_slots := array(select 'slot-' || g from generate_series(1, 28) g) || array['slot-past'];

  -- 1. Your manager sign-in.
  if v_member <> 'CHANGE-ME' or v_name <> 'CHANGE-ME' or v_password <> 'CHANGE-ME' then
    v_member := upper(trim(v_member));
    if v_member = 'CHANGE-ME' or trim(v_name) in ('', 'CHANGE-ME') or v_password = 'CHANGE-ME' then
      raise exception 'Fill in all three: membership number, name and password (or leave all three as CHANGE-ME).';
    end if;
    if v_member !~ '^[A-Z0-9-]{1,40}$' then
      raise exception 'The membership number can only use letters, digits and dashes.';
    end if;
    if lower(v_member) = any (v_test_ids) then
      raise exception 'Use your own membership number, not a test one (01 to 11).';
    end if;
    if length(v_password) < 12 then
      raise exception 'Use a password of at least 12 characters.';
    end if;
    if exists (select 1 from public.profiles where upper(member_id) = v_member) then
      raise exception 'Membership number % already has a sign-in.', v_member;
    end if;
    uid := public.make_login(public.member_email(v_member), v_password);
    insert into public.profiles (user_id, member_id, role, display_name, needs_setup)
    values (uid, v_member, 'manager', trim(v_name), true);
  end if;

  -- Never lock the club out: there must be a manager who isn't a test sign-in.
  if not exists (select 1 from public.profiles where role = 'manager' and not (member_id = any (v_test_ids))) then
    raise exception 'Stopped: there is no manager sign-in besides the test ones. Fill in step 1 at the top of this file, then run it again. Nothing was changed.';
  end if;

  -- 2 and 3. Fictional people and what belongs to them. Same lists as
  -- reset_sample_data() in sample-data.sql, minus the real staff records.
  if to_regclass('public.shift_trades') is not null then
    delete from public.shift_trades
      where slot_id = any (v_slots) or from_instructor_id = any (v_fake_ins) or taken_by_instructor_id = any (v_fake_ins)
         or slot_id in (select id from public.slots where instructor_id = any (v_fake_ins));
    delete from public.notifications
      where account_id = any (v_fams || v_fake_ins) or account_id in ('mgr-03', 'mgr-11');
    delete from public.notes
      where family_id = any (v_fams) or swimmer_id = any (v_swims) or instructor_id = any (v_fake_ins);
    delete from public.member_charges
      where family_id = any (v_fams) or request_id = any (v_reqs)
         or request_id in (select q.id from public.requests q join public.slots s on s.id = q.slot_id
                           where s.instructor_id = any (v_fake_ins) or s.id = any (v_slots));
  end if;
  if to_regclass('public.program_signups') is not null then
    delete from public.program_signups where family_id = any (v_fams) or swimmer_id = any (v_swims)
      or program_id in ('prg-1', 'prg-2', 'prg-3');
    delete from public.group_programs where id in ('prg-1', 'prg-2', 'prg-3');
    delete from public.waitlist_entries where id in ('wl-1', 'wl-2', 'wl-3', 'wl-4', 'wl-5');
    delete from public.instructor_points where id in ('pt-1', 'pt-2', 'pt-3', 'pt-4') or instructor_id = any (v_fake_ins);
  end if;
  delete from public.offers where instructor_id = any (v_fake_ins) or swimmer_ids && v_swims;
  delete from public.requests
    where id = any (v_reqs) or family_id = any (v_fams) or swimmer_id = any (v_swims)
       or slot_id in (select id from public.slots where id = any (v_slots) or instructor_id = any (v_fake_ins));
  delete from public.vouchers where instructor_id = any (v_fake_ins);
  delete from public.slots where id = any (v_slots) or instructor_id = any (v_fake_ins);
  delete from public.swimmers where id = any (v_swims) or family_id = any (v_fams);
  delete from public.families where id = any (v_fams);
  delete from public.instructors where id = any (v_fake_ins);
  if to_regclass('public.club_members') is not null then
    delete from public.club_members
      where member_id in ('MIBC-1001', 'MIBC-1002', 'MIBC-1003', 'MIBC-1004', 'MIBC-2001', 'MIBC-2002', 'MIBC-2003', 'MIBC-2004')
        and not exists (select 1 from public.families f where upper(f.member_id) = club_members.member_id);
  end if;
  delete from public.account_photos where account_id = any (v_fams || v_fake_ins) or account_id in ('mgr-03', 'mgr-11');
  delete from public.manager_profiles where account_id in ('mgr-03', 'mgr-11');

  -- The test sign-ins. Deleting the login removes its profile too.
  delete from auth.users where id in (select user_id from public.profiles where member_id = any (v_test_ids));
  delete from auth.users where email in (select public.member_email(t) from unnest(v_test_ids) t);
end $$;

-- No more free "sample checkout" for anyone, and no "Reset sample data".
create or replace function public.is_sample_family(p_family_id text) returns boolean
language sql immutable set search_path = public as $$ select false $$;
revoke execute on function public.is_sample_family(text) from public, anon, authenticated;
drop function if exists public.reset_sample_data();

-- What's left: should show no test sign-ins and no sample families.
select
  (select count(*) from public.profiles where member_id in ('01','02','03','04','05','06','07','08','09','10','11')) as test_sign_ins_left,
  (select count(*) from public.families where id in ('fam-1','fam-2','fam-3','fam-4')) as sample_families_left,
  (select string_agg(member_id || ' (' || display_name || ')', ', ') from public.profiles where role = 'manager') as managers;
