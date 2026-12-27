-- =============================================================================
-- MIBC swim lessons: launch hardening (Dec 15).
-- Run LAST, after schema.sql, team-features.sql, sample-data.sql and
-- club-programs.sql. Safe to run again at any time; it wipes nothing.
--
--   1. Delete my account, from inside the app (App Store rule 5.1.1(v)), and
--      a manager can restore a deleted account for 30 days.
--   2. Profile pictures: families only see staff pictures and their own.
--   3. Row-to-JSON helpers can't be called from the app.
--   4. Booking and billing fixes (Dec 21 stress test).
--   5. Launch fixes (Dec 22 stress test).
--   6. New family sign-ups wait for a manager to confirm the membership.
--   7. Cancelling a booked lesson, passwords, group program billing, adding a
--      manager, and erasing deleted accounts on time.
-- =============================================================================

-- ---- 1. Delete my account, and restoring it ----------------------------------------
-- The signed-in person deletes their own account from Settings.
--
-- Right away: they're signed out everywhere and can't sign in, and their
-- personal details (names, phone, email, swimmer notes, goals, photos) are
-- removed from every screen. A family's waiting requests and program signups
-- are cancelled; an instructor's open time slots are cancelled. Lesson slips
-- and member-account charges are kept without names, because the club must
-- keep payment records (see /privacy).
--
-- For 30 days a copy is kept where only these functions can read it, so a
-- manager can restore the account if the person asks (Account deleted by
-- mistake). After 30 days, or as soon as a manager chooses "Erase now", the
-- copy and the login are erased for good. The privacy policy says the same.
--
-- An instructor's record is switched off (not removed) so past lessons keep
-- their history; a manager can't delete the last manager account.

create table if not exists public.deleted_accounts (
  id text primary key default 'del-' || substr(gen_random_uuid()::text, 1, 8),
  user_id uuid not null,       -- the login: switched off (renamed and banned) until restored or erased
  member_id text not null,
  role text not null check (role in ('family', 'instructor', 'manager')),
  account_id text not null,    -- fam-1, ins-1, mgr-03
  display_name text not null,
  login_email text not null,
  deleted_at timestamptz not null default now(),
  restore_until timestamptz not null default now() + interval '30 days',
  restored_at timestamptz,
  restored_by text,
  restored_member_id text,     -- set when a staff member got a new number because theirs was taken
  -- Everything removed, so it can be put back. Emptied once restored.
  snapshot jsonb not null default '{}'::jsonb
);
create index if not exists deleted_accounts_when_idx on public.deleted_accounts (deleted_at desc);
-- Nobody reads this table from the app: Row Level Security with no policies,
-- and no grants. Only the functions below use it.
alter table public.deleted_accounts enable row level security;
revoke all on public.deleted_accounts from public, anon, authenticated;

-- Erase copies whose 30 days are over (and their logins). Called by the
-- functions below, and every day by the job in section 7. Server only.
create or replace function public.purge_deleted_accounts() returns int
language plpgsql security definer set search_path = public as $$
declare d public.deleted_accounts; n int := 0;
begin
  for d in select * from public.deleted_accounts where restore_until < now() for update skip locked loop
    if d.restored_at is null then
      delete from auth.users where id = d.user_id and email like 'deleted-%';
    end if;
    delete from public.deleted_accounts where id = d.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.purge_deleted_accounts() from public, anon, authenticated;

-- Deletes the account of one login (p_user), as described above. Server
-- only: called by delete_my_account (yourself) and remove_family (a manager
-- removing a family who left the club).
create or replace function public.delete_account_of(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p public.profiles; account text; snap jsonb := '{}'::jsonb; login text; ids jsonb;
  q public.requests; sl public.slots;
begin
  select * into p from public.profiles where user_id = p_user for update;
  if not found then
    raise exception 'That account is already gone.' using errcode = 'P0002';
  end if;
  account := coalesce(p.family_id, p.instructor_id, 'mgr-' || p.member_id);

  -- Lock the managers first, so two managers deleting at the same moment can't leave none.
  if p.role = 'manager' then
    perform 1 from public.profiles where role = 'manager' for update;
  end if;
  if p.role = 'manager' and (select count(*) from public.profiles where role = 'manager') <= 1 then
    raise exception 'You''re the only manager. Add another manager before deleting this account.' using errcode = '22023';
  end if;
  perform public.purge_deleted_accounts();

  -- 1. Keep a copy of what's about to go, for 30 days.
  snap := jsonb_build_object(
    'profile', to_jsonb(p),
    'photo', (select to_jsonb(a) from public.account_photos a where a.account_id = account),
    'notifications', coalesce((select jsonb_agg(to_jsonb(n)) from public.notifications n where n.account_id = account), '[]'::jsonb),
    'notes', coalesce((select jsonb_agg(to_jsonb(n)) from public.notes n
      where (n.author_id = account and n.kind in ('praise', 'feedback'))
         or (p.role = 'family' and n.kind in ('family-note', 'swimmer-note') and n.family_id = p.family_id)), '[]'::jsonb));

  if p.role = 'family' then
    snap := snap || jsonb_build_object(
      'family', (select to_jsonb(f) from public.families f where f.id = p.family_id),
      'swimmers', coalesce((select jsonb_agg(to_jsonb(s)) from public.swimmers s where s.family_id = p.family_id), '[]'::jsonb),
      'requests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'status', r.status)) from public.requests r
        where r.family_id = p.family_id and r.status in ('pending', 'approved')), '[]'::jsonb),
      'signedSlips', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'signedName', x.signed_name))
        from public.lesson_records x where x.family_id = p.family_id and x.signed_name is not null), '[]'::jsonb));
    if to_regclass('public.program_signups') is not null then
      execute 'select coalesce(jsonb_agg(jsonb_build_object(''id'', id, ''status'', status)), ''[]''::jsonb)
        from public.program_signups where family_id = $1 and status not in (''cancelled'', ''declined'')' into ids using p.family_id;
      snap := snap || jsonb_build_object('programSignups', ids);
    end if;
  elsif p.role = 'instructor' then
    snap := snap || jsonb_build_object(
      'instructor', (select to_jsonb(i) from public.instructors i where i.id = p.instructor_id),
      'slots', coalesce((select jsonb_agg(s.id) from public.slots s
        where s.instructor_id = p.instructor_id and s.status = 'open'), '[]'::jsonb),
      'requests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'status', r.status)) from public.requests r
        join public.slots s on s.id = r.slot_id
        where s.instructor_id = p.instructor_id and s.status = 'open'
          and r.status in ('pending', 'approved')), '[]'::jsonb));
  else
    snap := snap || jsonb_build_object(
      'managerProfile', (select to_jsonb(m) from public.manager_profiles m where m.account_id = account));
  end if;

  select email into login from auth.users where id = p_user;
  insert into public.deleted_accounts (user_id, member_id, role, account_id, display_name, login_email, snapshot)
  values (p_user, p.member_id, p.role, account, p.display_name, coalesce(login, public.member_email(p.member_id)), snap);

  -- 2. Remove it from the app.
  if p.role = 'family' then
    -- Cancel anything that hasn't happened yet. Slots first, like cancel_slot.
    perform 1 from public.slots where id in (select slot_id from public.requests
      where family_id = p.family_id and status in ('pending', 'approved', 'confirmed')) order by id for update;
    -- A booked lesson with dates still ahead is cancelled the same way as cancel_slot:
    -- those dates come off the member account, and managers get "Refund needed" for
    -- money already in. Lessons that already happened stay as records (see /privacy).
    -- A restore doesn't bring these back (their charges are gone).
    for q in
      update public.requests r set status = 'cancelled', updated_at = now()
        from public.slots s
        where s.id = r.slot_id and r.family_id = p.family_id and r.status = 'confirmed'
          and public.lesson_dates_left(s.start_at, s.length_minutes, s.booking_type, s.recurrence) > 0
        returning r.*
    loop
      select * into sl from public.slots where id = q.slot_id;
      perform public.after_booking_cancelled(q, sl, false);
    end loop;
    update public.requests set status = 'cancelled', updated_at = now()
      where family_id = p.family_id and status in ('pending', 'approved');
    -- Those times open up again for other families.
    perform public.refresh_slot_status(x.slot_id)
      from (select distinct slot_id from public.requests
            where family_id = p.family_id and slot_id is not null and status = 'cancelled') x;
    if to_regclass('public.program_signups') is not null then
      execute 'update public.program_signups set status = ''cancelled'' where family_id = $1 and status not in (''cancelled'', ''declined'')'
        using p.family_id;
      -- Their spots open up: the next swimmer on each waitlist moves up for approval.
      if to_regprocedure('public.move_program_waitlist_up(text)') is not null then
        execute 'select public.move_program_waitlist_up(g.id) from public.group_programs g
          where exists (select 1 from public.program_signups x where x.program_id = g.id and x.family_id = $1)' using p.family_id;
      end if;
    end if;
    update public.swimmers set
      name = 'Deleted swimmer', pronouns = null, photo_url = null, experience = '', goals = '', notes = '',
      assigned_instructor_id = null, on_waitlist = false
      where family_id = p.family_id;
    -- A new member id lets the member sign up again later with their number.
    update public.families set
      member_id = 'deleted-' || id, guardian_name = 'Deleted account', email = '', phone = '',
      photo_url = null, preferred_times = '[]'::jsonb, preferred_instructor_gender = null
      where id = p.family_id;
    delete from public.notes where kind in ('family-note', 'swimmer-note') and family_id = p.family_id;
    update public.lesson_records set signed_name = 'Deleted account'
      where family_id = p.family_id and signed_name is not null;
  elsif p.role = 'instructor' then
    update public.instructors set active = false, bio = '', photo_url = null, age = null
      where id = p.instructor_id;
    -- Their open times close, including a semi-private time with one swimmer in it, whose
    -- family's request is cancelled too (no one can teach it now). Same as cancel_slot:
    -- future member charges come off, families are told, managers get "Refund needed"
    -- for money already in. (A paid request isn't brought back by a restore: the
    -- family was told it's cancelled.)
    perform public.cancel_slot_now(s.id) from public.slots s
      where s.instructor_id = p.instructor_id and s.status = 'open' order by s.id;
    -- Nothing of theirs stays on the trading board, and trades they took go back on it.
    update public.shift_trades set status = 'withdrawn'
      where from_instructor_id = p.instructor_id and status in ('open', 'claimed');
    update public.shift_trades set status = 'open', taken_by_instructor_id = null, swap_slot_id = null, claimed_at = null
      where taken_by_instructor_id = p.instructor_id and status = 'claimed';
    -- Lessons already booked with them need a new instructor: tell the managers.
    if exists (select 1 from public.slots where instructor_id = p.instructor_id and status in ('pending', 'confirmed')) then
      perform public.push_notification('managers', 'Instructor account deleted',
        (select name from public.instructors where id = p.instructor_id)
          || ' deleted their account. Their booked lessons need a new instructor (Instructor trades or All lessons).',
        'trade');
    end if;
  else
    delete from public.manager_profiles where account_id = account;
  end if;

  delete from public.notes where author_id = account and kind in ('praise', 'feedback');
  delete from public.notifications where account_id = account;
  delete from public.account_photos where account_id = account;
  delete from public.email_codes where user_id = p_user;
  delete from public.profiles where user_id = p_user;

  -- 3. Switch the login off: signed out on every device, and the member
  -- number's sign-in email is free (a family can sign up again with it).
  update auth.users set
    email = 'deleted-' || id || '@deleted.invalid', banned_until = '2999-12-31', updated_at = now()
    where id = p_user;
  update auth.identities set identity_data = identity_data || jsonb_build_object('email', 'deleted-' || user_id || '@deleted.invalid')
    where user_id = p_user and provider = 'email';
  delete from auth.sessions where user_id = p_user; -- refresh tokens go with their session
end $$;

revoke all on function public.delete_account_of(uuid) from public, anon, authenticated;

create or replace function public.delete_my_account(p_confirm text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_role('family', 'instructor', 'manager');
  if upper(trim(coalesce(p_confirm, ''))) <> 'DELETE' then
    raise exception 'Type DELETE to confirm.' using errcode = '22023';
  end if;
  perform public.delete_account_of(auth.uid());
end $$;

-- Manager: remove a family who left the club. Same as the family deleting
-- their own account (the privacy policy promises it): their details go right
-- away, and for 30 days a manager can restore it from Deleted accounts.
create or replace function public.remove_family(p_family_id text, p_confirm text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  perform public.require_role('manager');
  if upper(trim(coalesce(p_confirm, ''))) <> 'REMOVE' then
    raise exception 'Confirm the removal first.' using errcode = '22023';
  end if;
  select user_id into uid from public.profiles where role = 'family' and family_id = p_family_id;
  if uid is null then
    raise exception 'That family has no account to remove (it may be removed already).' using errcode = 'P0002';
  end if;
  perform public.delete_account_of(uid);
end $$;
revoke all on function public.remove_family(text, text) from public, anon;
grant execute on function public.remove_family(text, text) to authenticated;

revoke all on function public.delete_my_account(text) from public, anon;
grant execute on function public.delete_my_account(text) to authenticated;

-- What's blocking a restore, or null if it can go ahead.
create or replace function public.deleted_account_problem(d public.deleted_accounts) returns text
language plpgsql stable security definer set search_path = public as $$
declare club text;
begin
  if d.restored_at is not null then return 'Already restored.'; end if;
  if d.restore_until < now() then return 'More than 30 days ago: erased for good.'; end if;
  if not exists (select 1 from auth.users where id = d.user_id) then
    return 'The sign-in for this account is gone, so it can''t be restored.';
  end if;
  -- A family's sign-in number and club number: if either is in use again,
  -- they signed up afresh (or the number went to someone else).
  club := coalesce(d.snapshot #>> '{family,member_id}', d.member_id);
  if d.role = 'family' and (
       exists (select 1 from public.profiles where upper(member_id) in (upper(d.member_id), upper(club)))
    or exists (select 1 from public.families where upper(member_id) in (upper(d.member_id), upper(club)) and id <> d.account_id)) then
    return 'Membership number ' || club || ' signed up again as a new account. Restore isn''t possible while that account exists.';
  end if;
  if d.role = 'family' and not exists (select 1 from public.families where id = d.account_id) then
    return 'The family''s records were removed when the test data was reset, so there''s nothing to restore.';
  end if;
  if d.role = 'instructor' and not exists (select 1 from public.instructors where id = d.account_id) then
    return 'The instructor''s record was removed, so there''s nothing to restore.';
  end if;
  return null;
end $$;
revoke all on function public.deleted_account_problem(public.deleted_accounts) from public, anon, authenticated;

-- Manager: accounts deleted in the last 30 days, newest first.
create or replace function public.get_deleted_accounts() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_role('manager');
  perform public.purge_deleted_accounts();
  return coalesce((
    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id', d.id, 'role', d.role, 'memberId', d.member_id, 'accountId', d.account_id,
      'displayName', d.display_name, 'deletedAt', d.deleted_at, 'restoreUntil', d.restore_until,
      'restoredAt', d.restored_at, 'restoredBy', d.restored_by, 'restoredMemberId', d.restored_member_id,
      'email', nullif(coalesce(d.snapshot #>> '{family,email}', d.snapshot #>> '{managerProfile,email}', d.snapshot #>> '{profile,email}'), ''),
      'swimmers', (select jsonb_agg(s ->> 'name') from jsonb_array_elements(coalesce(d.snapshot -> 'swimmers', '[]'::jsonb)) s),
      'cancelledRequests', jsonb_array_length(coalesce(d.snapshot -> 'requests', '[]'::jsonb)),
      'cancelledSlots', jsonb_array_length(coalesce(d.snapshot -> 'slots', '[]'::jsonb)),
      'problem', case when d.restored_at is null then public.deleted_account_problem(d) end))
      order by d.deleted_at desc)
    from public.deleted_accounts d), '[]'::jsonb);
end $$;

-- Manager: put a deleted account back. The person signs in again with their
-- member number and their old password. Bookings that were cancelled come
-- back when their time is still free and hasn't passed. Returns what happened.
create or replace function public.restore_deleted_account(p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  d public.deleted_accounts; s jsonb; prof public.profiles; problem text; member text; x jsonb;
  req public.requests; sl public.slots; prg public.group_programs; me text;
  back_requests int := 0; lost_requests int := 0; back_slots int := 0; lost_slots int := 0;
  back_signups int := 0; lost_signups int := 0; today date := (now() at time zone 'America/Los_Angeles')::date;
  live int; account text;
begin
  perform public.require_role('manager');
  perform public.purge_deleted_accounts();
  select * into d from public.deleted_accounts where id = p_id for update;
  if not found then raise exception 'That deleted account isn''t on the list any more.' using errcode = 'P0002'; end if;
  problem := public.deleted_account_problem(d);
  if problem is not null then raise exception '%', problem using errcode = '22023'; end if;
  s := d.snapshot;
  prof := jsonb_populate_record(null::public.profiles, s -> 'profile');
  account := d.account_id;
  member := prof.member_id;

  -- Staff numbers are only for signing in: if someone got theirs meanwhile,
  -- give the next free one. (A family's number is their club number; see above.)
  if d.role <> 'family' and (
       exists (select 1 from public.profiles where upper(member_id) = upper(member))
    or exists (select 1 from auth.users where email = public.member_email(member) and id <> d.user_id)) then
    member := public.next_staff_member_id();
  end if;
  if exists (select 1 from auth.users where email = public.member_email(member) and id <> d.user_id) then
    raise exception 'Another sign-in already uses member number %. Ask for help in the Supabase dashboard.', member
      using errcode = '23505';
  end if;
  -- A manager's account id comes from the number.
  if d.role = 'manager' then account := 'mgr-' || member; end if;

  -- The login: back on, same password.
  update auth.users set email = public.member_email(member), banned_until = null, updated_at = now()
    where id = d.user_id;
  update auth.identities set identity_data = identity_data || jsonb_build_object('email', public.member_email(member))
    where user_id = d.user_id and provider = 'email';
  prof.member_id := member;
  insert into public.profiles select prof.*;
  -- Their old notifications come back below, so the requests put back don't
  -- send a second "Approved" (notify_request_decision checks this).
  perform set_config('app.restoring', account, true);

  if d.role = 'family' then
    update public.families f set
      member_id = r.member_id, guardian_name = r.guardian_name, email = r.email, phone = r.phone,
      preferred_instructor_gender = r.preferred_instructor_gender, photo_url = r.photo_url,
      preferred_times = r.preferred_times
      from jsonb_populate_record(null::public.families, s -> 'family') r
      where f.id = d.account_id;
    for x in select value from jsonb_array_elements(coalesce(s -> 'swimmers', '[]'::jsonb)) loop
      update public.swimmers w set
        name = r.name, pronouns = r.pronouns, photo_url = r.photo_url, age = r.age,
        parent_estimated_level = r.parent_estimated_level, assessed_level = r.assessed_level,
        experience = r.experience, goals = r.goals, notes = r.notes, on_waitlist = r.on_waitlist,
        assigned_instructor_id = case when exists (select 1 from public.instructors i where i.id = r.assigned_instructor_id)
          then r.assigned_instructor_id end
        from jsonb_populate_record(null::public.swimmers, x) r
        where w.id = r.id and w.family_id = d.account_id;
    end loop;
    if to_regclass('public.program_signups') is not null then
      for x in select value from jsonb_array_elements(coalesce(s -> 'programSignups', '[]'::jsonb)) loop
        execute 'select * from public.group_programs where id = (select program_id from public.program_signups
          where id = $1 and status = ''cancelled'') for update' into prg using x ->> 'id';
        if prg.id is null or prg.status <> 'open' or prg.ends_on < today then
          lost_signups := lost_signups + 1; continue;
        end if;
        execute 'select count(*) from public.program_signups where program_id = $1 and status <> ''cancelled''
          and swimmer_id = (select swimmer_id from public.program_signups where id = $2)' into live using prg.id, x ->> 'id';
        if live > 0 then lost_signups := lost_signups + 1; continue; end if;
        -- Back in the same place if a spot is still free (a waiting signup waits for approval
        -- again); otherwise the waitlist.
        execute 'select count(*) from public.program_signups where program_id = $1 and status in (''enrolled'', ''pending'')'
          into live using prg.id;
        execute 'update public.program_signups set status = $2 where id = $1'
          using x ->> 'id', case when live >= prg.capacity then 'waitlisted'
                                 when x ->> 'status' = 'enrolled' then 'enrolled' else 'pending' end;
        back_signups := back_signups + 1;
      end loop;
    end if;
    update public.lesson_records l set signed_name = j.value ->> 'signedName'
      from jsonb_array_elements(coalesce(s -> 'signedSlips', '[]'::jsonb)) j
      where l.id = j.value ->> 'id' and l.signed_name = 'Deleted account';
  elsif d.role = 'instructor' then
    update public.instructors i set active = r.active, bio = r.bio, photo_url = r.photo_url, age = r.age
      from jsonb_populate_record(null::public.instructors, s -> 'instructor') r
      where i.id = d.account_id;
    -- Open time slots: back if the time hasn't passed and doesn't clash with a newer one.
    for x in select value from jsonb_array_elements(coalesce(s -> 'slots', '[]'::jsonb)) loop
      select * into sl from public.slots where id = x #>> '{}' and status = 'cancelled' for update;
      if not found
         or (sl.booking_type = 'one-time' and sl.start_at::date < today)
         or (sl.booking_type = 'recurring' and (sl.recurrence ->> 'endDate')::date < today)
         or public.instructor_clash(sl.instructor_id, sl.start_at, sl.length_minutes, sl.booking_type, sl.recurrence, sl.id) is not null then
        lost_slots := lost_slots + 1; continue;
      end if;
      begin
        update public.slots set status = 'open' where id = sl.id;
        perform public.refresh_slot_status(sl.id);
        back_slots := back_slots + 1;
      exception when exclusion_violation then
        lost_slots := lost_slots + 1;
      end;
    end loop;
  elsif s ? 'managerProfile' and s -> 'managerProfile' <> 'null'::jsonb then
    insert into public.manager_profiles
      select (jsonb_populate_record(null::public.manager_profiles,
        (s -> 'managerProfile') || jsonb_build_object('account_id', account))).*
      on conflict (account_id) do nothing;
  end if;

  -- Requests the delete cancelled (a family's own, or another family's in an instructor's
  -- half-booked open time): back if still free and not in the past.
  for x in select value from jsonb_array_elements(coalesce(s -> 'requests', '[]'::jsonb)) loop
    select * into req from public.requests where id = x ->> 'id' and status = 'cancelled' for update;
    -- Only waiting requests come back. A paid one (in a copy made before Dec 22) had its
    -- charges removed and the family was told it's cancelled.
    if not found or x ->> 'status' not in ('pending', 'approved') then
      lost_requests := lost_requests + 1; continue;
    end if;
    if req.slot_id is not null then
      select * into sl from public.slots where id = req.slot_id for update;
      if not found or sl.status = 'cancelled'
         or (sl.booking_type = 'one-time' and sl.start_at::date < today)
         or (sl.booking_type = 'recurring' and (sl.recurrence ->> 'endDate')::date < today) then
        lost_requests := lost_requests + 1; continue;
      end if;
      select count(*) into live from public.requests
        where slot_id = sl.id and status in ('pending', 'approved', 'confirmed');
      if live >= public.slot_capacity(sl.lesson_type)
         or exists (select 1 from public.requests where slot_id = sl.id and swimmer_id = req.swimmer_id
                    and status in ('pending', 'approved', 'confirmed'))
         or public.swimmer_clash(req.swimmer_id, sl.start_at, sl.length_minutes, sl.booking_type, sl.recurrence, sl.id) is not null then
        lost_requests := lost_requests + 1; continue;
      end if;
    end if;
    update public.requests set status = x ->> 'status', updated_at = now() where id = req.id;
    perform public.refresh_slot_status(req.slot_id);
    back_requests := back_requests + 1;
  end loop;

  if s ? 'photo' and s -> 'photo' <> 'null'::jsonb then
    insert into public.account_photos
      select (jsonb_populate_record(null::public.account_photos, (s -> 'photo') || jsonb_build_object('account_id', account))).*
      on conflict (account_id) do nothing;
  end if;
  insert into public.notes
    select (jsonb_populate_record(null::public.notes, n)).*
    from jsonb_array_elements(coalesce(s -> 'notes', '[]'::jsonb)) n
    on conflict (id) do nothing;
  insert into public.notifications
    select (jsonb_populate_record(null::public.notifications, n || jsonb_build_object('account_id', account))).*
    from jsonb_array_elements(coalesce(s -> 'notifications', '[]'::jsonb)) n
    on conflict (id) do nothing;
  perform public.push_notification(account, 'Welcome back',
    'A manager restored your account. Sign in with your member number and your old password.', 'note');

  select coalesce(m.name, p.display_name) into me
    from public.profiles p left join public.manager_profiles m on m.account_id = 'mgr-' || p.member_id
    where p.user_id = auth.uid();
  update public.deleted_accounts set restored_at = now(), restored_by = me,
    restored_member_id = case when member <> d.member_id then member end, snapshot = '{}'::jsonb
    where id = d.id;

  return jsonb_strip_nulls(jsonb_build_object(
    'memberId', member, 'newMemberId', member <> d.member_id, 'displayName', d.display_name, 'role', d.role,
    'requestsBack', back_requests, 'requestsLost', lost_requests,
    'slotsBack', back_slots, 'slotsLost', lost_slots,
    'signupsBack', back_signups, 'signupsLost', lost_signups));
end $$;

-- Manager: erase a deleted account now instead of after 30 days (when the
-- person asks for that). Can't be undone.
create or replace function public.erase_deleted_account(p_id text) returns void
language plpgsql security definer set search_path = public as $$
declare d public.deleted_accounts;
begin
  perform public.require_role('manager');
  select * into d from public.deleted_accounts where id = p_id for update;
  if not found then raise exception 'That deleted account isn''t on the list any more.' using errcode = 'P0002'; end if;
  if d.restored_at is not null then raise exception 'That account was restored, so it can''t be erased here.' using errcode = '22023'; end if;
  delete from auth.users where id = d.user_id and email like 'deleted-%';
  delete from public.deleted_accounts where id = d.id;
end $$;

revoke all on function public.get_deleted_accounts() from public, anon;
revoke all on function public.restore_deleted_account(text) from public, anon;
revoke all on function public.erase_deleted_account(text) from public, anon;
grant execute on function public.get_deleted_accounts() to authenticated;
grant execute on function public.restore_deleted_account(text) to authenticated;
grant execute on function public.erase_deleted_account(text) to authenticated;

-- ---- 2. Profile pictures ---------------------------------------------------------
-- Before: every signed-in account saw every picture, including other
-- families'. Now: staff see all; a family sees staff pictures and its own.
drop policy if exists "signed in can read photos" on public.account_photos;
drop policy if exists "photos by role" on public.account_photos;
create policy "photos by role" on public.account_photos
  for select to authenticated
  using (
    public.my_role() in ('instructor', 'manager')
    or account_id = public.my_account_id()
    or account_id like 'ins-%' or account_id like 'mgr-%'
  );

-- ---- 3. Internal helpers ---------------------------------------------------------
-- These turn a table row into JSON for other functions. Nobody calls them from
-- the app, so take away the default EXECUTE grant.
do $$
declare f text;
begin
  foreach f in array array[
    'public.club_member_json(public.club_members)', 'public.waitlist_json(public.waitlist_entries)',
    'public.program_json(public.group_programs)', 'public.signup_json(public.program_signups)',
    'public.point_json(public.instructor_points)', 'public.note_json(public.notes)'
  ] loop
    if to_regprocedure(f) is not null then
      execute format('revoke execute on function %s from public, anon, authenticated', f);
    end if;
  end loop;
end $$;

-- ---- 4. Booking and billing fixes (Dec 21 stress test) ----------------------------
-- a. Booking a weekly series partway through charged every date of the series,
--    including the weeks that had already gone by. Now only dates still ahead
--    are charged (member account here, card in _shared/lesson-charge.ts).
-- b. A request approved after its time had passed could still be approved and
--    paid for. Now approving or paying for it is refused.
-- c. Cancelling a booked time slot left its member-account charges on the bill
--    and told nobody. Now the charges for dates still ahead are removed, the
--    family is told, and the managers get "Refund needed" when money already
--    came in by card or a charge was already billed.

-- How many lesson dates of a slot start after p_since (the Pacific clock of
-- that moment). The card checkout counts with this too, so both ways to pay
-- agree.
create or replace function public.lesson_dates_left(
  p_start timestamp, p_len int, p_type text, p_rec jsonb, p_since timestamptz default now()
) returns int
language sql stable set search_path = public as $$
  select count(*)::int from public.occurrences_of(p_start, p_len, p_type, p_rec) o
  where o.start_at > (p_since at time zone 'America/Los_Angeles')
$$;
revoke all on function public.lesson_dates_left(timestamp, int, text, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.lesson_dates_left(timestamp, int, text, jsonb, timestamptz) to service_role;

-- Every function that changes a request locks its slot first, then the request
-- (cancel_slot's order), so two people acting on one lesson at once wait for
-- each other instead of deadlocking. Server only.
create or replace function public.lock_request_slot(p_request_id text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from public.slots where id = (select slot_id from public.requests where id = p_request_id) for update;
end $$;
revoke all on function public.lock_request_slot(text) from public, anon, authenticated;

-- What cancelling one booked request does: dates still ahead come off the member
-- account, the family is told (unless they're the one leaving), and managers get
-- "Refund needed" when money already came in. q is the request row already set to
-- 'cancelled', s its slot. Used by cancel_slot, an instructor deleting their
-- account and a family being removed. Server only.
create or replace function public.after_booking_cancelled(q public.requests, s public.slots, p_tell_family boolean default true)
returns void
language plpgsql security definer set search_path = public as $$
declare who text; today timestamp := now() at time zone 'America/Los_Angeles'; removed int; billed int;
begin
  select name into who from public.swimmers where id = q.swimmer_id;
  delete from public.member_charges
    where request_id = q.id and status = 'pending' and (lesson_at is null or lesson_at > today);
  get diagnostics removed = row_count;
  select count(*) into billed from public.member_charges
    where request_id = q.id and status = 'billed' and (lesson_at is null or lesson_at > today);
  if p_tell_family then
    perform public.push_notification(q.family_id,
      'Cancelled: ' || coalesce(who, 'your swimmer') || '''s lesson on ' || public.day_text(s.start_at),
      case when q.paid_at is null then 'This time is no longer available. You can request another one.'
           else 'The club cancelled this lesson. '
             || case when removed > 0 then 'Dates that hadn''t happened yet were taken off your member account. ' else '' end
             || 'Contact the club with any questions.' end,
      'request');
  end if;
  if q.paid_at is not null and (billed > 0 or q.payment_method in ('card', 'desk')) then
    perform public.push_notification('managers', 'Refund needed',
      'A booked lesson for ' || coalesce(who, 'a swimmer') || ' (request ' || q.id || ') was cancelled after it was '
        || case when billed > 0 then 'billed to the member account' when q.payment_method = 'card' then 'paid by card (' || coalesce(q.payment_ref, '') || ')'
           else 'paid at the front desk' end
        || '. Refund the dates that won''t happen.', 'payment');
  end if;
end $$;
revoke all on function public.after_booking_cancelled(public.requests, public.slots, boolean) from public, anon, authenticated;

-- Cancel a slot and everything booked in it. No role check: server only
-- (cancel_slot checks who's asking; delete_account_of cancels an instructor's times).
create or replace function public.cancel_slot_now(p_slot_id text) returns public.slots
language plpgsql security definer set search_path = public as $$
declare s public.slots; q public.requests;
begin
  select * into s from public.slots where id = p_slot_id for update;
  if not found then return null; end if;
  for q in
    update public.requests set status = 'cancelled', updated_at = now()
      where slot_id = p_slot_id and status in ('pending', 'approved', 'confirmed')
      returning *
  loop
    perform public.after_booking_cancelled(q, s);
  end loop;
  update public.slots set status = 'cancelled' where id = p_slot_id returning * into s;
  -- A cancelled lesson can't be traded any more, and can't be the time offered in a swap
  -- (that trade goes back on the board).
  update public.shift_trades set status = 'withdrawn' where slot_id = p_slot_id and status in ('open', 'claimed');
  update public.shift_trades set status = 'open', taken_by_instructor_id = null, swap_slot_id = null, claimed_at = null
    where swap_slot_id = p_slot_id and status = 'claimed';
  return s;
end $$;
revoke all on function public.cancel_slot_now(text) from public, anon, authenticated;

create or replace function public.approve_request(p_request_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare q public.requests; s public.slots;
begin
  perform public.require_role('manager');
  perform public.lock_request_slot(p_request_id);
  select * into q from public.requests where id = p_request_id for update;
  if not found then raise exception 'Request % not found', p_request_id using errcode = 'P0002'; end if;
  if q.status = 'approved' then return public.request_json(q); end if; -- duplicate tap
  if q.status <> 'pending' then
    raise exception 'Only pending requests can be approved (this one is %).', q.status using errcode = '22023';
  end if;
  select * into s from public.slots where id = q.slot_id;
  if found and public.lesson_dates_left(s.start_at, s.length_minutes, s.booking_type, s.recurrence) = 0 then
    raise exception 'That lesson time has already passed. Decline the request instead.' using errcode = '22023';
  end if;
  update public.requests
    set status = 'approved', denial_reason = null, decided_by = auth.uid(), updated_at = now()
    where id = p_request_id returning * into q;
  return public.request_json(q);
end $$;

create or replace function public.confirm_request(p_request_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r text := public.require_role('family', 'manager'); q public.requests; s public.slots;
begin
  perform public.lock_request_slot(p_request_id);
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
  -- Sample checkout only works for the fictional sample families; see docs/before-launch.md.
  if r = 'family' and not public.is_sample_family(q.family_id) then
    raise exception 'Online payment isn''t set up yet. Charge the lesson to your member account, or ask the front desk.'
      using errcode = '42501';
  end if;
  -- The family has a card payment page open: marking it paid here too could charge them twice.
  if q.checkout_session_id is not null and q.checkout_session_expires_at > now() then
    raise exception 'The family has a card payment page open for this lesson. Wait for it to finish, or try again in about 30 minutes.'
      using errcode = '22023';
  end if;
  select * into s from public.slots where id = q.slot_id;
  if r = 'family' and found
     and public.lesson_dates_left(s.start_at, s.length_minutes, s.booking_type, s.recurrence) = 0 then
    raise exception 'That lesson time has already passed, so it can''t be booked.' using errcode = '22023';
  end if;
  update public.requests
    set status = 'confirmed', paid_at = now(), updated_at = now(),
        payment_ref = case when r = 'manager' then 'manager' else 'sample' end
    where id = p_request_id returning * into q;
  perform public.refresh_slot_status(q.slot_id);
  return public.request_json(q);
end $$;

create or replace function public.charge_to_member_account(p_request_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  q public.requests; f public.families; s public.slots; ins public.instructors; sw public.swimmers;
  amount int; kind text; what text; today timestamp := now() at time zone 'America/Los_Angeles';
begin
  perform public.require_role('family');
  perform public.lock_request_slot(p_request_id);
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
  if s.id is not null and public.lesson_dates_left(s.start_at, s.length_minutes, s.booking_type, s.recurrence) = 0 then
    raise exception 'That lesson time has already passed, so it can''t be booked.' using errcode = '22023';
  end if;
  select * into ins from public.instructors where id = coalesce(q.instructor_id, s.instructor_id);
  select * into sw from public.swimmers where id = q.swimmer_id;
  amount := public.lesson_price_cents(ins.tier, q.lesson_type, q.length_minutes);
  kind := case when q.lesson_type = 'semi-private' then 'semi-private' else 'private' end;
  what := concat_ws(', ', sw.name, q.length_minutes || '-minute ' || kind || ' lesson' || coalesce(' with ' || ins.name, ''));
  if s.id is null then
    insert into public.member_charges (family_id, member_id, request_id, amount_cents, description, billing_month)
    values (q.family_id, f.member_id, q.id, amount, what, to_char(today, 'YYYY-MM'))
    on conflict do nothing;
  else
    -- One charge per lesson date still ahead, on the statement for the month it happens.
    insert into public.member_charges (family_id, member_id, request_id, lesson_at, amount_cents, description, billing_month)
    select q.family_id, f.member_id, q.id, o.start_at, amount, what || ', ' || to_char(o.start_at, 'Dy Mon FMDD'),
           to_char(o.start_at, 'YYYY-MM')
    from public.occurrences_of(s.start_at, s.length_minutes, s.booking_type, s.recurrence) o
    where o.start_at > today
    on conflict do nothing;
  end if;
  update public.requests
    set status = 'confirmed', paid_at = now(), updated_at = now(),
        payment_ref = 'member-account', payment_method = 'member-account', amount_cents = amount
    where id = q.id returning * into q;
  perform public.refresh_slot_status(q.slot_id);
  return public.request_json(q);
end $$;

create or replace function public.cancel_slot(p_slot_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r text := public.require_role('instructor', 'manager'); s public.slots;
begin
  select * into s from public.slots where id = p_slot_id for update;
  if not found then raise exception 'Slot % not found', p_slot_id using errcode = 'P0002'; end if;
  if r = 'instructor' and s.instructor_id is distinct from public.my_instructor_id() then
    raise exception 'Instructors can only cancel their own slots.' using errcode = '42501';
  end if;
  return public.slot_json(public.cancel_slot_now(p_slot_id));
end $$;

revoke all on function public.approve_request(text), public.confirm_request(text),
  public.charge_to_member_account(text), public.cancel_slot(text) from public, anon;
grant execute on function public.approve_request(text), public.confirm_request(text),
  public.charge_to_member_account(text), public.cancel_slot(text) to authenticated;

-- ---- 5. Launch fixes (Dec 22 stress test) ----------------------------------------
-- Re-runnable, and changes no rows: only CREATE OR REPLACE FUNCTION and
-- CHECK ... NOT VALID constraints. Touches no read rule (scale-200.sql, run
-- after, owns those). Fixes in sections 1 and 4 above are made in place.
--   a. Accepting a time in an offer always failed ("record o has no field
--      start_at"), and a family got other families' replies back.
--   b. Skipping, moving or bringing back one week of a booked series now moves
--      the member charge with it, tells the family, and tells managers when a
--      refund is needed (or a date was added to a card or desk payment).
--   c. Trades: approval re-checks who owns both times; old posts of a lesson that
--      changed hands are withdrawn; lessons that already happened can't be traded.
--   d. Lesson slips only for weeks the booking covers, credited to the instructor
--      who had the lesson that week (before or after a trade).
--   e. create_slot builds the weekly pattern itself and keeps to pool hours
--      (6:00 AM to 9:00 PM, as POOL_OPEN/POOL_CLOSE in the app).
--   f. Slot before request everywhere (no deadlocks), deny only pending requests,
--      "any instructor" double-tap check matches the lesson type and times too,
--      no second "Approved" after a restore, friendlier sign-up race message.
--   g. Length caps on text people type.
-- An instructor deleting their account, and a manager removing a family, now
-- cancel booked lessons like cancel_slot (section 1, after_booking_cancelled).
-- supabase/audit.sql is a read-only check to run before and after this file.

-- a. answer_offer: the subquery alias "o" collided with the variable "o".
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
    select * into q from public.requests
      where slot_id = p_slot_id and swimmer_id = p_swimmer_id and status in ('pending', 'approved', 'confirmed');
    if not found then
      if s.status <> 'open' or (
        select count(*) from public.requests
        where slot_id = s.id and status in ('pending', 'approved', 'confirmed')
      ) >= public.slot_capacity(s.lesson_type) then
        raise exception 'Someone else just took that time. Pick another one.' using errcode = '23505';
      end if;
      if public.lesson_dates_left(s.start_at, s.length_minutes, s.booking_type, s.recurrence) = 0 then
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

-- a. A family only gets its own replies back (same rows RLS lets it read).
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
      from public.offer_replies x where x.offer_id = o.id
        and (coalesce(public.my_role(), '') <> 'family' or x.family_id = public.my_family_id())), '[]'::jsonb)))
$$;

-- b. move_occurrence: the member charges, and the family, follow the change.
create or replace function public.move_occurrence(p_slot_id text, p_date text, p_new_start timestamp) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r text := public.require_role('instructor', 'manager');
  s public.slots;
  usual timestamp;
  ex jsonb;
  clash timestamp;
  q public.requests;
  was_skipped boolean;
  old_at timestamp;
  who text;
  billed int;
  removed int;
  amount int;
  f public.families;
  today timestamp := now() at time zone 'America/Los_Angeles';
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
  was_skipped := ex ? p_date and jsonb_typeof(ex -> p_date) = 'null';
  old_at := coalesce((ex ->> p_date)::timestamp, usual);
  if old_at <= today then
    raise exception 'This week''s lesson has already started, so it can''t be changed.' using errcode = '22023';
  end if;
  if p_new_start is not null and p_new_start <> usual then
    if p_new_start::time < time '06:00' or p_new_start::time + make_interval(mins => s.length_minutes) > time '21:00'
       or p_new_start::time + make_interval(mins => s.length_minutes) < p_new_start::time then
      raise exception 'Lessons must fit between 6:00 AM and 9:00 PM.' using errcode = '22023';
    end if;
    if p_new_start <= today then
      raise exception 'Pick a time in the future.' using errcode = '22023';
    end if;
  end if;
  perform 1 from public.instructors where id = s.instructor_id for no key update; -- not "for update": that would block bookings, which reference the instructor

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
    for q in select * from public.requests where slot_id = s.id and status in ('pending', 'approved', 'confirmed') loop
      if public.swimmer_clash(q.swimmer_id, p_new_start, s.length_minutes, 'one-time', null, s.id) is not null then
        raise exception 'A swimmer in this lesson already has another lesson then.' using errcode = '23P01';
      end if;
    end loop;
    ex := ex || jsonb_build_object(p_date, to_char(p_new_start, 'YYYY-MM-DD"T"HH24:MI:SS'));
  end if;

  update public.slots set recurrence = jsonb_set(recurrence, '{exceptions}', ex)
    where id = p_slot_id returning * into s;

  -- Nothing changed for the families (skipping a skipped week, or moving a week to where it is).
  if (was_skipped and p_new_start is null) or (not was_skipped and p_new_start = old_at) then
    return public.slot_json(s);
  end if;

  for q in select * from public.requests where slot_id = s.id and status in ('pending', 'approved', 'confirmed') loop
    select name into who from public.swimmers where id = q.swimmer_id;
    removed := 0; billed := 0;
    if q.status = 'confirmed' then
      if p_new_start is null then
        -- Skipped: the date comes off the member account; billed or card/desk money needs a refund.
        delete from public.member_charges where request_id = q.id and lesson_at = old_at and status = 'pending';
        get diagnostics removed = row_count;
        select count(*) into billed from public.member_charges where request_id = q.id and lesson_at = old_at and status = 'billed';
        if billed > 0 or q.payment_method in ('card', 'desk') then
          perform public.push_notification('managers', 'Refund needed',
            'The lesson on ' || public.day_text(old_at) || ' for ' || coalesce(who, 'a swimmer') || ' (request ' || q.id
              || ') was skipped after it was '
              || case when billed > 0 then 'billed to the member account' when q.payment_method = 'card' then 'paid by card (' || coalesce(q.payment_ref, '') || ')'
                 else 'paid at the front desk' end || '. Refund that date.', 'payment');
        end if;
      elsif was_skipped then
        -- A skipped week is back: it goes on the member account like the other weeks.
        if q.payment_method = 'member-account' then
          select * into f from public.families where id = q.family_id;
          amount := coalesce((select max(amount_cents) from public.member_charges where request_id = q.id), q.amount_cents);
          insert into public.member_charges (family_id, member_id, request_id, lesson_at, amount_cents, description, billing_month)
          select q.family_id, f.member_id, q.id, p_new_start, amount,
                 coalesce(regexp_replace((select description from public.member_charges where request_id = q.id order by lesson_at limit 1),
                   ', [A-Z][a-z]{2} [A-Z][a-z]{2} [0-9]{1,2}$', ''), 'Lesson') || ', ' || to_char(p_new_start, 'Dy Mon FMDD'),
                 to_char(p_new_start, 'YYYY-MM')
          where amount is not null
          on conflict do nothing;
        elsif q.payment_method in ('card', 'desk') then
          perform public.push_notification('managers', 'Lesson date added',
            'The skipped week of ' || public.day_text(old_at) || ' for ' || coalesce(who, 'a swimmer') || ' (request ' || q.id
              || ') is back on ' || public.day_text(p_new_start) || '. It was paid '
              || case when q.payment_method = 'card' then 'by card' else 'at the front desk' end
              || ' without this date.', 'payment');
        end if;
      else
        -- Moved: the charge moves with it (a billed one keeps its statement month).
        if exists (select 1 from public.member_charges where request_id = q.id and lesson_at = p_new_start) then
          delete from public.member_charges where request_id = q.id and lesson_at = old_at and status = 'pending';
        else
          update public.member_charges set
            lesson_at = p_new_start,
            billing_month = case when status = 'pending' then to_char(p_new_start, 'YYYY-MM') else billing_month end,
            description = regexp_replace(description, ', [A-Z][a-z]{2} [A-Z][a-z]{2} [0-9]{1,2}$', '')
                          || ', ' || to_char(p_new_start, 'Dy Mon FMDD')
            where request_id = q.id and lesson_at = old_at;
        end if;
      end if;
    end if;
    perform public.push_notification(q.family_id,
      'Changed: ' || coalesce(who, 'your swimmer') || '''s lesson on ' || public.day_text(old_at),
      case when p_new_start is null then 'There''s no lesson that week. The other weeks stay the same.'
             || case when removed > 0 then ' It was taken off your member account.' else '' end
           else 'That week''s lesson is now ' || to_char(p_new_start, 'Dy, Mon FMDD "at" FMHH12:MI AM')
             || '. The other weeks stay the same.' end,
      'request');
  end loop;
  return public.slot_json(s);
end $$;

-- c. decide_trade: lock the slots before the trade (same order as cancel_slot), and
-- re-check at approval what claim_trade checked: the lesson still belongs to the
-- poster, the swap time still belongs to the taker and isn't cancelled, both can teach.
create or replace function public.decide_trade(p_trade_id text, p_approve boolean, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t public.shift_trades; s public.slots; sw public.slots; clash timestamp; taker text;
begin
  perform public.require_role('manager');
  select * into t from public.shift_trades where id = p_trade_id;
  if not found then raise exception 'That trade was not found.' using errcode = 'P0002'; end if;
  -- Slots first, in id order, then the trade: cancel_slot locks slot -> trade too.
  perform 1 from public.slots where id in (t.slot_id, t.swap_slot_id) order by id for update;
  select * into t from public.shift_trades where id = p_trade_id for update;
  if t.status = 'approved' and p_approve then return public.trade_json(t); end if;
  if t.status <> 'claimed' then
    raise exception 'Only trades someone took can be approved or denied.' using errcode = '22023';
  end if;
  select * into s from public.slots where id = t.slot_id;
  taker := t.taken_by_instructor_id;
  if p_approve and s.status = 'cancelled' then
    raise exception 'That lesson was cancelled, so it can''t be traded. Deny this one.' using errcode = '22023';
  end if;
  if p_approve and public.lesson_dates_left(s.start_at, s.length_minutes, s.booking_type, s.recurrence) = 0 then
    raise exception 'That lesson has already happened, so it can''t be traded. Deny this one.' using errcode = '22023';
  end if;
  if p_approve then
    if s.instructor_id is distinct from t.from_instructor_id then
      raise exception 'That lesson has moved to another instructor since it was posted. Deny this one.' using errcode = '22023';
    end if;
    if t.swap_slot_id is not null then
      select * into sw from public.slots where id = t.swap_slot_id for update;
      if not found or sw.status = 'cancelled' or sw.instructor_id is distinct from taker then
        raise exception 'The time offered in exchange is no longer %''s to give. Deny this one.',
          coalesce((select name from public.instructors where id = taker), 'the other instructor') using errcode = '22023';
      end if;
    end if;
    if not public.can_teach_slot(taker, s.id)
       or (t.swap_slot_id is not null and not public.can_teach_slot(t.from_instructor_id, t.swap_slot_id)) then
      raise exception 'One of the instructors no longer teaches the swimmer''s level, or isn''t active. Deny this one.' using errcode = '22023';
    end if;
    perform 1 from public.instructors where id = taker for no key update; -- not "for update": that would block bookings, which reference the instructor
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
    -- Other posts of these lessons are out of date now: the lesson changed hands.
    update public.shift_trades set status = 'withdrawn'
      where id <> t.id and status in ('open', 'claimed') and slot_id in (s.id, t.swap_slot_id);
    update public.shift_trades set status = 'open', taken_by_instructor_id = null, swap_slot_id = null, claimed_at = null
      where id <> t.id and status = 'claimed' and swap_slot_id in (s.id, t.swap_slot_id);
    perform public.push_notification(x, 'Trade approved',
      'The lesson on ' || public.day_text(s.start_at) || ' now belongs to '
        || (select name from public.instructors where id = taker) || '.', 'trade')
      from unnest(array[taker, t.from_instructor_id]) x;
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

-- d. Who taught a slot on a given date: the instructor it belonged to then (an
-- approved trade moves the whole slot, but not the weeks before it).
create or replace function public.lesson_instructor_at(p_slot_id text, p_at timestamp) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when t.slot_id = p_slot_id then t.from_instructor_id else t.taken_by_instructor_id end
    from public.shift_trades t
    where t.status = 'approved' and (t.slot_id = p_slot_id or t.swap_slot_id = p_slot_id)
      and (t.decided_at at time zone 'America/Los_Angeles') > p_at
    order by t.decided_at limit 1),
    (select instructor_id from public.slots where id = p_slot_id))
$$;
revoke all on function public.lesson_instructor_at(text, timestamp) from public, anon, authenticated;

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
  owner text;
  booked_from timestamp;
begin
  select * into q from public.requests where id = p_request_id;
  if not found then raise exception 'Request % not found', p_request_id using errcode = 'P0002'; end if;
  -- A booking cancelled partway still gets slips for the weeks already taught (section 7).
  if q.status <> 'confirmed'
     and not (q.status = 'cancelled' and q.cancelled_at is not null
              and p_lesson_at < q.cancelled_at at time zone 'America/Los_Angeles') then
    raise exception 'Only booked lessons get a lesson record (this one is %).', q.status using errcode = '22023';
  end if;
  select * into s from public.slots where id = q.slot_id;
  if not found then
    raise exception 'This lesson has no time on the calendar yet.' using errcode = '22023';
  end if;
  owner := coalesce(public.lesson_instructor_at(s.id, p_lesson_at), q.instructor_id, s.instructor_id);
  if r = 'instructor' and owner is distinct from public.my_instructor_id() then
    raise exception 'You can only fill in records for your own lessons.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.occurrences_of(s.start_at, s.length_minutes, s.booking_type, s.recurrence) o
    where o.start_at = p_lesson_at
  ) then
    raise exception 'That isn''t one of this lesson''s dates.' using errcode = '22023';
  end if;
  if p_lesson_at > (now() at time zone 'America/Los_Angeles') then
    raise exception 'This lesson hasn''t happened yet. Fill out the slip once it has started.' using errcode = '22023';
  end if;
  -- Only dates the booking covers: weeks before the family asked (or, on the member
  -- account, before it was charged) were never booked.
  booked_from := (case when q.payment_method = 'member-account' then coalesce(q.paid_at, q.created_at) else q.created_at end)
                 at time zone 'America/Los_Angeles';
  if p_lesson_at < booked_from then
    raise exception 'That week was before this lesson was booked.' using errcode = '22023';
  end if;

  select * into x from public.lesson_records where request_id = p_request_id and lesson_at = p_lesson_at for update;
  if found and x.signed_at is not null then
    raise exception 'This record is already signed, so it can''t be changed.' using errcode = '22023';
  end if;

  insert into public.lesson_records (request_id, slot_id, swimmer_id, family_id, instructor_id,
    lesson_at, length_minutes, attendance, level_worked_on, skills, notes, filled_by,
    lesson_type, price_cents)
  values (q.id, q.slot_id, q.swimmer_id, q.family_id, owner,
    p_lesson_at, q.length_minutes, p_attendance, p_level, coalesce(p_skills, '{}'),
    coalesce(trim(p_notes), ''), auth.uid(), q.lesson_type,
    public.lesson_price_cents((select tier from public.instructors where id = owner), q.lesson_type, q.length_minutes))
  on conflict (request_id, lesson_at) do update set
    attendance = excluded.attendance, level_worked_on = excluded.level_worked_on,
    skills = excluded.skills, notes = excluded.notes, filled_at = now(), filled_by = auth.uid()
  returning * into x;
  return public.lesson_record_json(x);
end $$;

-- c. Trades: only lessons still ahead, and only from the instructor who has them now.
create or replace function public.post_trade(p_slot_id text, p_kind text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.slots; t public.shift_trades;
begin
  perform public.require_role('instructor');
  select * into s from public.slots where id = p_slot_id for update;
  if not found or s.instructor_id is distinct from public.my_instructor_id() then
    raise exception 'You can only trade your own lessons.' using errcode = '42501';
  end if;
  if s.status = 'cancelled' then raise exception 'That lesson was cancelled.' using errcode = '22023'; end if;
  select * into t from public.shift_trades where slot_id = p_slot_id and status in ('open', 'claimed');
  if found then return public.trade_json(t); end if; -- duplicate tap
  if public.lesson_dates_left(s.start_at, s.length_minutes, s.booking_type, s.recurrence) = 0 then
    raise exception 'This lesson has already happened.' using errcode = '22023';
  end if;
  if length(coalesce(p_note, '')) > 300 then
    raise exception 'Keep the note under 300 characters.' using errcode = '22023';
  end if;
  insert into public.shift_trades (slot_id, from_instructor_id, kind, note)
  values (p_slot_id, s.instructor_id, p_kind, nullif(trim(coalesce(p_note, '')), ''))
  returning * into t;
  return public.trade_json(t);
end $$;

-- e. create_slot: the server builds the weekly pattern from the start time; pool hours.
create or replace function public.create_slot(
  p_instructor_id text, p_start timestamp, p_length_minutes int,
  p_booking_type text, p_recurrence jsonb default null, p_note text default null,
  p_lesson_type text default 'private'
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r text := public.require_role('instructor', 'manager'); s public.slots; clash timestamp; rec jsonb; last_day date;
begin
  if r = 'instructor' and p_instructor_id is distinct from public.my_instructor_id() then
    raise exception 'Instructors can only open slots for themselves.' using errcode = '42501';
  end if;
  if p_start is null or p_start <= (now() at time zone 'America/Los_Angeles') then
    raise exception 'Pick a time in the future.' using errcode = '22023';
  end if;
  if p_start::time < time '06:00' or p_start::time + make_interval(mins => p_length_minutes) > time '21:00'
     or p_start::time + make_interval(mins => p_length_minutes) < p_start::time then
    raise exception 'Lessons must fit between 6:00 AM and 9:00 PM.' using errcode = '22023';
  end if;
  if length(coalesce(p_note, '')) > 120 then
    raise exception 'Keep the note under 120 characters.' using errcode = '22023';
  end if;
  perform 1 from public.instructors where id = p_instructor_id for no key update; -- not "for update": that would block bookings, which reference the instructor
  if p_booking_type = 'recurring' then
    begin
      last_day := (p_recurrence ->> 'endDate')::date;
    exception when others then
      raise exception 'The end date isn''t a date.' using errcode = '22023';
    end;
    if last_day is null then
      raise exception 'A weekly series needs a start and an end date.' using errcode = '22023';
    end if;
    if last_day < p_start::date then
      raise exception 'The end date is before the first lesson.' using errcode = '22023';
    end if;
    if last_day > p_start::date + 357 then
      raise exception 'A weekly series can be at most 52 weeks long.' using errcode = '22023';
    end if;
    -- Same shape the app sends; changed weeks only come through move_occurrence.
    rec := jsonb_build_object('weekday', lower(to_char(p_start, 'dy')), 'startTime', to_char(p_start, 'HH24:MI'),
      'startDate', to_char(p_start, 'YYYY-MM-DD'), 'endDate', to_char(last_day, 'YYYY-MM-DD'));
  end if;
  clash := public.instructor_clash(p_instructor_id, p_start, p_length_minutes, p_booking_type, rec);
  if clash is not null then
    raise exception 'That time overlaps another slot for this instructor on %.', public.day_text(clash)
      using errcode = '23P01';
  end if;
  begin
    insert into public.slots (instructor_id, start_at, length_minutes, booking_type, recurrence, note, lesson_type)
    values (p_instructor_id, p_start, p_length_minutes, p_booking_type, rec, nullif(trim(p_note), ''),
      coalesce(p_lesson_type, 'private'))
    returning * into s;
  exception when exclusion_violation then
    raise exception 'That time overlaps another slot for this instructor.' using errcode = '23P01';
  end;
  return public.slot_json(s);
end $$;

-- f. Withdrawing: slot before request; a declined request gets its own message.
create or replace function public.cancel_my_request(p_request_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare q public.requests;
begin
  perform public.require_role('family');
  perform public.lock_request_slot(p_request_id);
  select * into q from public.requests where id = p_request_id for update;
  if not found or q.family_id is distinct from public.my_family_id() then
    raise exception 'Request % not found', p_request_id using errcode = 'P0002';
  end if;
  if q.status = 'cancelled' then return public.request_json(q); end if;
  if q.status = 'denied' then
    raise exception 'This request was already declined.' using errcode = '22023';
  end if;
  if q.status not in ('pending', 'approved') then
    raise exception 'Only a request that isn''t paid for yet can be withdrawn. To give up a booked lesson, cancel it from its details on the calendar.'
      using errcode = '22023';
  end if;
  update public.requests set status = 'cancelled', updated_at = now() where id = p_request_id returning * into q;
  perform public.refresh_slot_status(q.slot_id);
  return public.request_json(q);
end $$;
create or replace function public.deny_request(p_request_id text, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare q public.requests;
begin
  perform public.require_role('manager');
  perform public.lock_request_slot(p_request_id); -- slot before request, like cancel_slot
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'A denial reason is required.' using errcode = '22023';
  end if;
  select * into q from public.requests where id = p_request_id for update;
  if not found then raise exception 'Request % not found', p_request_id using errcode = 'P0002'; end if;
  if q.status = 'denied' then return public.request_json(q); end if; -- duplicate tap
  -- Deny is only offered on waiting requests; a stale screen mustn't undo an approval.
  if q.status = 'approved' then
    raise exception 'This request was already approved. Refresh to see it.' using errcode = '22023';
  end if;
  if q.status <> 'pending' then
    raise exception 'Only pending requests can be denied (this one is %).', q.status using errcode = '22023';
  end if;
  update public.requests
    set status = 'denied', denial_reason = trim(p_reason), decided_by = auth.uid(), updated_at = now()
    where id = p_request_id returning * into q;
  perform public.refresh_slot_status(q.slot_id);
  return public.request_json(q);
end $$;

create or replace function public.mark_request_paid(
  p_request_id text, p_payment_ref text, p_amount_cents int
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare q public.requests; why text;
begin
  perform public.lock_request_slot(p_request_id); -- slot before request, like cancel_slot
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
-- Taking a trade: only a lesson (and a swap time) that still has dates ahead.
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
  if public.lesson_dates_left(s.start_at, s.length_minutes, s.booking_type, s.recurrence) = 0 then
    raise exception 'That lesson has already happened.' using errcode = '22023';
  end if;
  if t.kind = 'swap' then
    select * into mine from public.slots where id = p_swap_slot_id;
    if not found or mine.instructor_id <> me or mine.status = 'cancelled'
       or public.lesson_dates_left(mine.start_at, mine.length_minutes, mine.booking_type, mine.recurrence) = 0 then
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

-- "Any instructor": a double tap sends the same lesson type and times; a different
-- request (another lesson type, other times) isn't a double tap.
create or replace function public.create_request(
  p_family_id text, p_swimmer_id text, p_slot_id text, p_instructor_id text, p_path text,
  p_booking_type text, p_length_minutes int, p_lesson_type text default 'private', p_preferred_times text default null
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
    -- Lock the swimmer first, so taps at the same moment line up one after the other.
    perform 1 from public.swimmers where id = p_swimmer_id for update;
    select * into existing from public.requests
      where slot_id is null and swimmer_id = p_swimmer_id and status = 'pending'
        and path = p_path and booking_type = p_booking_type
        and length_minutes = p_length_minutes
        and instructor_id is not distinct from p_instructor_id
        and lesson_type = lesson
        and preferred_times is not distinct from nullif(trim(coalesce(p_preferred_times, '')), '');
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

-- No second "Approved" when a manager restores a deleted family.
create or replace function public.notify_request_decision() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text; s public.slots; when_text text := '';
begin
  if new.status is not distinct from old.status or new.status not in ('approved', 'denied') then return new; end if;
  -- Restoring a deleted family puts its old notifications back already.
  if new.family_id = current_setting('app.restoring', true) then return new; end if;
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
  -- Two sign-ups for one number at the same moment: the second gets the same
  -- message as above, not a raw database error.
  begin
    if not found then
      insert into public.families (member_id, guardian_name, email)
      values (m.member_id, concat_ws(' ', m.first_name, m.last_name), coalesce(m.email, ''))
      returning * into fam;
    end if;
    uid := public.make_login(public.member_email(m.member_id), p_password);
    insert into public.profiles (user_id, member_id, role, family_id, display_name, needs_setup)
    values (uid, m.member_id, 'family', fam.id, fam.guardian_name, true);
  exception when unique_violation then
    raise exception 'An account already uses that membership number. Sign in with it instead.' using errcode = '23505';
  end;
  return jsonb_build_object('memberId', m.member_id, 'familyId', fam.id);
end $$;

-- g. Length caps on text people type (generous: the app's boxes stop well before).
-- NOT VALID: existing rows aren't checked or changed; new and updated rows are.
do $$
declare c record;
begin
  for c in select * from (values
    ('swimmers', 'swimmers_text_len', 'length(experience) <= 2000 and length(goals) <= 2000 and length(notes) <= 2000 and length(name) <= 100 and length(coalesce(pronouns, '''')) <= 40'),
    ('families', 'families_text_len', 'length(guardian_name) <= 100 and length(phone) <= 40 and length(email) <= 254'),
    ('requests', 'requests_text_len', 'length(coalesce(preferred_times, '''')) <= 500 and length(coalesce(denial_reason, '''')) <= 1000'),
    ('lesson_records', 'lesson_records_text_len', 'length(notes) <= 4000 and cardinality(skills) <= 60 and length(array_to_string(skills, '','')) <= 4000 and length(coalesce(signed_name, '''')) <= 100 and length(coalesce(instructor_signed_name, '''')) <= 100 and length(coalesce(signature_path, '''')) <= 200000 and length(coalesce(instructor_signature_path, '''')) <= 200000 and length(coalesce(dispute_reason, '''')) <= 1000'),
    ('shift_trades', 'shift_trades_text_len', 'length(coalesce(note, '''')) <= 500 and length(coalesce(denial_reason, '''')) <= 1000'),
    ('offers', 'offers_text_len', 'length(coalesce(note, '''')) <= 1000')
  ) v(tbl, name, expr) loop
    execute format('alter table public.%I drop constraint if exists %I', c.tbl, c.name);
    execute format('alter table public.%I add constraint %I check (%s) not valid', c.tbl, c.name, c.expr);
  end loop;
end $$;

-- ---- 6. New family sign-ups wait for a manager (Dec 22) ---------------------------
-- Re-runnable, and changes no rows: ADD COLUMN IF NOT EXISTS (every family already
-- here counts as confirmed), CREATE OR REPLACE, and grants. Touches no read rule:
-- a family already reads its own row, and managers read every family.
--   a. families.membership_confirmed. A family that signs up in the app starts
--      unconfirmed, and managers are told.
--   b. An unconfirmed family can sign in and finish setup, but can't ask for a
--      lesson, book or pay for one, accept an offer, or sign up for a program.
--      Checked on the rows themselves (triggers), so every way in is covered:
--      create_request, answer_offer, confirm_request, charge_to_member_account,
--      sign_up_for_program. (Card checkout also checks, in create-checkout.)
--      A manager can still book for the family.
--   c. confirm_family_membership(): a manager confirms it, and the family is told.
--   d. set_waitlist_status() takes only the statuses a waitlist entry has, so
--      Undo after Remove puts the entry back as it was.

-- a.
alter table public.families add column if not exists membership_confirmed boolean not null default true;

-- a. Sign-ups start unconfirmed, and managers are told (otherwise as in section 5f).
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
  -- Two sign-ups for one number at the same moment: the second gets the same
  -- message as above, not a raw database error.
  begin
    if not found then
      insert into public.families (member_id, guardian_name, email, membership_confirmed)
      values (m.member_id, concat_ws(' ', m.first_name, m.last_name), coalesce(m.email, ''), false)
      returning * into fam;
    else
      update public.families set membership_confirmed = false where id = fam.id returning * into fam;
    end if;
    uid := public.make_login(public.member_email(m.member_id), p_password);
    insert into public.profiles (user_id, member_id, role, family_id, display_name, needs_setup)
    values (uid, m.member_id, 'family', fam.id, fam.guardian_name, true);
  exception when unique_violation then
    raise exception 'An account already uses that membership number. Sign in with it instead.' using errcode = '23505';
  end;
  perform public.push_notification('managers', 'New family to confirm: ' || fam.guardian_name,
    'Membership ' || m.member_id || ' just signed up. Check it''s a current member, then confirm it under Families.', 'request');
  return jsonb_build_object('memberId', m.member_id, 'familyId', fam.id);
end $$;
revoke all on function public.register_family(text, text, text) from public;
grant execute on function public.register_family(text, text, text) to anon, authenticated;

-- b. The same message everywhere a waiting family tries to book.
create or replace function public.require_confirmed_membership() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() = 'family'
     and exists (select 1 from public.families f where f.id = new.family_id and not f.membership_confirmed) then
    raise exception 'The club is confirming your membership. You can book once a manager approves it.'
      using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.require_confirmed_membership() from public, anon, authenticated;

-- A new request (asking for a time, or accepting an offer), and booking one.
create or replace trigger requests_need_confirmed_membership
  before insert on public.requests
  for each row execute function public.require_confirmed_membership();
create or replace trigger requests_booking_needs_confirmed_membership
  before update of status on public.requests
  for each row when (new.status = 'confirmed' and old.status is distinct from 'confirmed')
  execute function public.require_confirmed_membership();
create or replace trigger program_signups_need_confirmed_membership
  before insert on public.program_signups
  for each row execute function public.require_confirmed_membership();

-- c. Manager confirms a family's membership.
create or replace function public.confirm_family_membership(p_family_id text) returns void
language plpgsql security definer set search_path = public as $$
declare f public.families;
begin
  perform public.require_role('manager');
  select * into f from public.families where id = p_family_id for update;
  if not found or f.member_id like 'deleted-%' then
    raise exception 'That family is gone.' using errcode = 'P0002';
  end if;
  if f.membership_confirmed then return; end if; -- duplicate tap
  update public.families set membership_confirmed = true where id = f.id;
  perform public.push_notification(f.id, 'Membership confirmed',
    'The club confirmed your membership. You can book lessons now.', 'request');
end $$;
revoke all on function public.confirm_family_membership(text) from public, anon;
grant execute on function public.confirm_family_membership(text) to authenticated;

-- d. Only real statuses (the table's check would refuse others with a raw error).
create or replace function public.set_waitlist_status(p_id text, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_role('manager');
  if p_status is null or p_status not in ('waiting', 'offered', 'placed', 'removed') then
    raise exception 'That isn''t a waitlist status.' using errcode = '22023';
  end if;
  update public.waitlist_entries set status = p_status, updated_at = now() where id = p_id;
  if not found then raise exception 'That waitlist entry is gone.' using errcode = 'P0002'; end if;
end $$;
revoke all on function public.set_waitlist_status(text, text) from public, anon;
grant execute on function public.set_waitlist_status(text, text) to authenticated;

-- ---- 7. Cancelling a booking, passwords, program billing, managers (Dec 22) ----------
-- Re-runnable. The club's rules this follows are in src/constants/club.ts and /terms.
--   a. A family cancels a lesson it has booked. More than 24 hours ahead the charge
--      comes off; closer than that it stays. The time opens up for other families.
--      A manager can do the same for a family, and then no charge stays.
--   b. Weeks already taught still get their lesson slips after a booking is cancelled.
--   c. Change my password, a manager resetting someone's password, and
--      "Forgot password?" with an emailed code.
--   d. An approved group program signup goes on the family's member account.
--   e. A manager adds another manager.
--   f. Deleted accounts are erased every day once their 30 days are over.

-- a and b. When a booked lesson was cancelled. Only bookings get this, not requests
-- that were never booked. Set by a trigger, so every way of cancelling is covered.
alter table public.requests add column if not exists cancelled_at timestamptz;

create or replace function public.stamp_cancelled_booking() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status = 'cancelled' and old.status = 'confirmed' then
    new.cancelled_at := now();
  elsif new.status <> 'cancelled' then
    new.cancelled_at := null; -- put back (a restored account)
  end if;
  return new;
end $$;
revoke all on function public.stamp_cancelled_booking() from public, anon, authenticated;
create or replace trigger requests_stamp_cancelled
  before update of status on public.requests
  for each row execute function public.stamp_cancelled_booking();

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
    'cancelledAt', r.cancelled_at, 'createdAt', r.created_at, 'updatedAt', r.updated_at))
$$;

-- Cancel one family's booking (every date still ahead) and open the time again.
-- cancel_slot is different: that is the club cancelling the time itself.
-- Same rules as cancelBooking() in src/data/backends/memory.ts.
create or replace function public.cancel_booking(p_request_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r text := public.require_role('family', 'manager');
  q public.requests; s public.slots; who text; lesson text;
  today timestamp := now() at time zone 'America/Los_Angeles';
  cutoff timestamp; -- dates after this are free to cancel
  free_dates int; kept int; billed int; refund text;
begin
  -- 24 hours: CANCEL_HOURS in src/constants/club.ts. A manager cancelling never leaves a charge.
  cutoff := case when r = 'family' then (now() + interval '24 hours') at time zone 'America/Los_Angeles' else today end;
  perform public.lock_request_slot(p_request_id);
  select * into q from public.requests where id = p_request_id for update;
  if not found or (r = 'family' and q.family_id is distinct from public.my_family_id()) then
    raise exception 'That lesson isn''t on the list any more.' using errcode = 'P0002';
  end if;
  if q.status = 'cancelled' then return public.request_json(q); end if; -- duplicate tap
  if q.status <> 'confirmed' then
    raise exception 'This lesson isn''t booked yet. Withdraw the request instead.' using errcode = '22023';
  end if;
  select * into s from public.slots where id = q.slot_id;
  if s.id is not null and public.lesson_dates_left(s.start_at, s.length_minutes, s.booking_type, s.recurrence) = 0 then
    raise exception 'This lesson has already happened, so it can''t be cancelled.' using errcode = '22023';
  end if;

  update public.requests set status = 'cancelled', updated_at = now() where id = q.id returning * into q;
  delete from public.member_charges
    where request_id = q.id and status = 'pending' and (lesson_at is null or lesson_at > cutoff);
  select count(*) into billed from public.member_charges
    where request_id = q.id and status = 'billed' and (lesson_at is null or lesson_at > cutoff);
  -- Dates they get back (a booking with no set time has none to count, so it counts as one).
  free_dates := case when s.id is null then 1 else (
    select count(*) from public.occurrences_of(s.start_at, s.length_minutes, s.booking_type, s.recurrence) o
      where o.start_at > cutoff) end;
  kept := case when s.id is null then 0 else
    public.lesson_dates_left(s.start_at, s.length_minutes, s.booking_type, s.recurrence) - free_dates end;
  perform public.refresh_slot_status(q.slot_id);

  select name into who from public.swimmers where id = q.swimmer_id;
  who := coalesce(who, 'A swimmer');
  lesson := case when s.id is null then 'a lesson'
                 when q.booking_type = 'recurring' then 'the weekly lesson that started ' || public.day_text(s.start_at)
                 else 'the lesson on ' || public.day_text(s.start_at) end;
  refund := case
    when free_dates = 0 then null
    when billed > 0 then 'It was already billed to the member account.'
    when q.payment_method = 'card' then 'It was paid by card (' || coalesce(q.payment_ref, '') || ').'
    when q.payment_method = 'desk' then 'It was paid at the front desk.' end;

  if r = 'family' then
    perform public.push_notification(q.family_id, 'You cancelled ' || who || '''s lesson',
      'You cancelled ' || lesson || '.'
        || case when kept > 0 then ' One date was less than 24 hours away, so its charge stays.' else '' end
        || case when refund is not null then ' The club will sort out your refund.' else '' end, 'request');
  else
    perform public.push_notification(q.family_id, 'Cancelled: ' || who || '''s lesson',
      'The club cancelled ' || lesson || '. You won''t be charged for dates that hadn''t happened yet.', 'request');
  end if;
  if s.instructor_id is not null then
    perform public.push_notification(s.instructor_id, 'Lesson cancelled',
      who || ' won''t be coming to ' || lesson || '. The time is open for other families again.', 'request');
  end if;
  if refund is not null then
    perform public.push_notification('managers', 'Refund needed',
      who || ' (request ' || q.id || '): ' || lesson || ' was cancelled. ' || refund
        || ' Refund the dates that won''t happen.', 'payment');
  elsif r = 'family' then
    perform public.push_notification('managers', 'Lesson cancelled by the family',
      who || ': ' || lesson || '. The time is open again.', 'request');
  end if;
  return public.request_json(q);
end $$;
revoke all on function public.cancel_booking(text) from public, anon;
grant execute on function public.cancel_booking(text) to authenticated;

-- A family that cancelled late and then books the same time again pays for that date once.
create or replace function public.no_double_lesson_charge() returns trigger
language plpgsql security definer set search_path = public as $$
declare old_id text; old_status text;
begin
  if new.lesson_at is null then return new; end if;
  select c.id, c.status into old_id, old_status
    from public.member_charges c
    join public.requests a on a.id = c.request_id
    join public.requests b on b.id = new.request_id
    where c.family_id = new.family_id and c.lesson_at = new.lesson_at and c.request_id <> new.request_id
      and a.status = 'cancelled' and a.slot_id = b.slot_id and a.swimmer_id = b.swimmer_id
    order by c.status limit 1; -- 'billed' sorts before 'pending'
  if old_status = 'billed' then return null; end if; -- already on a statement
  if old_id is not null then delete from public.member_charges where id = old_id; end if;
  return new;
end $$;
revoke all on function public.no_double_lesson_charge() from public, anon, authenticated;
create or replace trigger member_charges_once_per_date
  before insert on public.member_charges
  for each row execute function public.no_double_lesson_charge();

-- c. Passwords. Login emails are made up (member_email), so Supabase's own reset
-- emails can't reach anyone. These use the email the person verified instead.
create table if not exists public.password_tries (
  user_id uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now()
);
create index if not exists password_tries_idx on public.password_tries (user_id, at);
-- Emailed reset codes, one per login. Only a hash of the code is kept.
create table if not exists public.password_resets (
  user_id uuid primary key references auth.users (id) on delete cascade,
  code_hash text not null,
  expires_at timestamptz not null,
  tries int not null default 0,
  sent_at timestamptz not null default now(),
  day date not null default current_date,
  sent_that_day int not null default 1
);
alter table public.password_tries enable row level security;  -- no policies: server only
alter table public.password_resets enable row level security; -- no policies: server only
revoke all on public.password_tries, public.password_resets from public, anon, authenticated;

create or replace function public.check_new_password(p_password text) returns void
language plpgsql immutable set search_path = public as $$
begin
  if length(coalesce(p_password, '')) < 8 then
    raise exception 'The password needs at least 8 characters.' using errcode = '22023';
  end if;
  -- Passwords are stored with bcrypt, which ignores anything past 72 bytes.
  if octet_length(p_password) > 72 then
    raise exception 'The password can be at most 72 characters.' using errcode = '22023';
  end if;
end $$;
revoke all on function public.check_new_password(text) from public, anon, authenticated;

-- Save a new password and sign the person out everywhere, except on the session in
-- p_keep. No checks: server only.
create or replace function public.set_password_of(p_user uuid, p_password text, p_keep text default null) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now()
    where id = p_user;
  delete from auth.sessions where user_id = p_user and id::text is distinct from p_keep;
  delete from public.password_resets where user_id = p_user;
  delete from public.password_tries where user_id = p_user;
end $$;
revoke all on function public.set_password_of(uuid, text, text) from public, anon, authenticated;

-- Settings: change my own password. A wrong current password is returned, not
-- raised, so the try is counted (5 every 15 minutes).
create or replace function public.change_my_password(p_current text, p_new text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare me uuid := auth.uid(); hash text;
begin
  perform public.require_role('family', 'instructor', 'manager');
  perform public.check_new_password(p_new);
  select encrypted_password into hash from auth.users where id = me for update; -- one try at a time
  delete from public.password_tries where at < now() - interval '1 day';
  if (select count(*) from public.password_tries where user_id = me and at > now() - interval '15 minutes') >= 5 then
    raise exception 'Too many tries. Wait 15 minutes and try again.' using errcode = '22023';
  end if;
  if hash is null or hash <> extensions.crypt(coalesce(p_current, ''), hash) then
    insert into public.password_tries (user_id) values (me);
    return jsonb_build_object('error', 'Your current password isn''t right.');
  end if;
  if p_current = p_new then
    raise exception 'Pick a password that''s different from the one you have now.' using errcode = '22023';
  end if;
  perform public.set_password_of(me, p_new, auth.jwt() ->> 'session_id');
  return '{}'::jsonb;
end $$;

-- Manager: give a family, instructor or another manager a new password (they forgot
-- theirs). They're signed out and told. Returns the member ID they sign in with.
create or replace function public.reset_account_password(p_account_id text, p_password text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.profiles;
begin
  perform public.require_role('manager');
  perform public.check_new_password(p_password);
  select * into p from public.profiles
    where coalesce(family_id, instructor_id, 'mgr-' || member_id) = p_account_id for update;
  if not found then raise exception 'That person doesn''t have a sign-in yet.' using errcode = 'P0002'; end if;
  if p.user_id = auth.uid() then
    raise exception 'Change your own password in Settings.' using errcode = '22023';
  end if;
  perform public.set_password_of(p.user_id, p_password);
  perform public.push_notification(p_account_id, 'A manager reset your password',
    'Change it to one only you know, in Settings.', 'note');
  return jsonb_build_object('memberId', p.member_id);
end $$;

-- "Forgot password?": makes a code for the reset-password Edge Function to email.
-- Null when nothing should be sent: no such member, no verified email, a code went
-- out less than a minute ago, or 5 already went out today. The function answers the
-- same either way, so nobody can learn which member IDs exist. Server only.
create or replace function public.issue_password_reset(p_member_id text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare p public.profiles; x public.password_resets; code text;
begin
  select * into p from public.profiles
    where upper(member_id) = upper(trim(coalesce(p_member_id, ''))) and email is not null and email_verified_at is not null
    for update;
  if not found then return null; end if;
  select * into x from public.password_resets where user_id = p.user_id;
  if found and (x.sent_at > now() - interval '1 minute' or (x.day = current_date and x.sent_that_day >= 5)) then
    return null;
  end if;
  code := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % 1000000))::text, 6, '0');
  insert into public.password_resets (user_id, code_hash, expires_at)
  values (p.user_id, extensions.crypt(code, extensions.gen_salt('bf')), now() + interval '10 minutes')
  on conflict (user_id) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at,
    tries = 0, sent_at = now(), day = current_date,
    sent_that_day = case when password_resets.day = current_date then password_resets.sent_that_day + 1 else 1 end;
  return jsonb_build_object('email', p.email, 'name', p.display_name, 'code', code);
end $$;
revoke all on function public.issue_password_reset(text) from public, anon, authenticated;
grant execute on function public.issue_password_reset(text) to service_role;

-- Type the emailed code and a new password (not signed in). Every refusal reads the
-- same, and is returned so the try is counted: 5 tries for each code.
create or replace function public.finish_password_reset(p_member_id text, p_code text, p_password text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare x public.password_resets; right_code boolean;
begin
  perform public.check_new_password(p_password);
  select r.* into x from public.password_resets r join public.profiles p on p.user_id = r.user_id
    where upper(p.member_id) = upper(trim(coalesce(p_member_id, ''))) for update of r;
  -- Hash something even when there's no code, so it takes as long either way.
  right_code := coalesce(x.code_hash, '') = extensions.crypt(trim(coalesce(p_code, '')), coalesce(x.code_hash, extensions.gen_salt('bf')));
  if x.user_id is null or x.expires_at < now() or x.tries >= 5 or not right_code then
    update public.password_resets set tries = tries + 1 where user_id = x.user_id;
    return jsonb_build_object('error', 'That code isn''t right, or it has expired. Check the email, or send a new code.');
  end if;
  perform public.set_password_of(x.user_id, p_password);
  return '{}'::jsonb;
end $$;
revoke all on function public.change_my_password(text, text), public.reset_account_password(text, text),
  public.finish_password_reset(text, text, text) from public, anon;
grant execute on function public.change_my_password(text, text), public.reset_account_password(text, text) to authenticated;
grant execute on function public.finish_password_reset(text, text, text) to anon, authenticated;

-- d. Group programs on the member account: one charge when a manager approves the
-- signup, on the statement for the month the program starts (this month if it has
-- started). Leaving before the first day takes it off; after that it stays. A program
-- with no price, or member billing turned off, adds nothing. The charge's request_id
-- is the signup's id. Same rules as billProgramSignup() in src/data/backends/memory.ts.
create or replace function public.bill_program_signup() returns trigger
language plpgsql security definer set search_path = public as $$
declare p public.group_programs; who text; today date := (now() at time zone 'America/Los_Angeles')::date;
begin
  if new.status is not distinct from old.status then return new; end if;
  select * into p from public.group_programs where id = new.program_id;
  select name into who from public.swimmers where id = new.swimmer_id;
  if new.status = 'enrolled' then
    if coalesce(p.price_cents, 0) > 0 and coalesce((select member_billing from public.app_settings), true)
       and not exists (select 1 from public.member_charges where request_id = new.id) then
      insert into public.member_charges (family_id, member_id, request_id, amount_cents, description, billing_month)
      select f.id, f.member_id, new.id, p.price_cents, concat_ws(', ', who, p.name),
             to_char(greatest(p.starts_on, today), 'YYYY-MM')
        from public.families f where f.id = new.family_id;
    end if;
  elsif old.status = 'enrolled' and p.starts_on > today then
    delete from public.member_charges where request_id = new.id and status = 'pending';
    if exists (select 1 from public.member_charges where request_id = new.id) then
      perform public.push_notification('managers', 'Refund needed',
        coalesce(who, 'A swimmer') || ' left ' || p.name || ' before it started (signup ' || new.id
          || '), but it was already billed to the member account.', 'payment');
    end if;
  end if;
  return new;
end $$;
revoke all on function public.bill_program_signup() from public, anon, authenticated;
create or replace trigger program_signups_bill
  after update of status on public.program_signups
  for each row execute function public.bill_program_signup();

-- e. Managers.
create or replace function public.create_manager_account(p_name text, p_password text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare member text; uid uuid;
begin
  perform public.require_role('manager');
  if length(trim(coalesce(p_name, ''))) not between 1 and 100 then
    raise exception 'Enter the manager''s name.' using errcode = '22023';
  end if;
  perform public.check_new_password(p_password);
  member := public.next_staff_member_id();
  uid := public.make_login(public.member_email(member), p_password);
  -- They fill in their own details on first sign-in.
  insert into public.profiles (user_id, member_id, role, display_name, needs_setup)
  values (uid, member, 'manager', trim(p_name), true);
  return jsonb_build_object('memberId', member);
end $$;

create or replace function public.get_managers() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_role('manager');
  return coalesce((select jsonb_agg(jsonb_build_object(
      'accountId', 'mgr-' || p.member_id, 'memberId', p.member_id, 'name', coalesce(m.name, p.display_name),
      'title', coalesce(m.title, ''), 'email', coalesce(p.email, m.email, ''), 'needsSetup', p.needs_setup) order by p.member_id)
    from public.profiles p left join public.manager_profiles m on m.account_id = 'mgr-' || p.member_id
    where p.role = 'manager'), '[]'::jsonb);
end $$;
revoke all on function public.create_manager_account(text, text), public.get_managers() from public, anon;
grant execute on function public.create_manager_account(text, text), public.get_managers() to authenticated;

-- Staff numbers: the next free number for an instructor or manager to sign in with. Families
-- sign in with their club number, so a staff number is never one the club has
-- on its member list, and never one after the highest club number.
create or replace function public.next_staff_member_id() returns text
language plpgsql security definer set search_path = public as $$
declare n int; member text;
begin
  perform pg_advisory_xact_lock(hashtext('staff member id')); -- two added at once get two numbers
  select coalesce(max(x.member_id::int), 0) into n from (
    select p.member_id from public.profiles p where p.role <> 'family' and p.member_id ~ '^\d{1,6}$'
    -- Deleted staff keep theirs while they can be restored.
    union all select d.member_id from public.deleted_accounts d where d.role <> 'family' and d.member_id ~ '^\d{1,6}$') x;
  loop
    n := n + 1;
    member := case when n < 100 then lpad(n::text, 2, '0') else n::text end;
    exit when not exists (select 1 from public.profiles where upper(member_id) = member)
      and not exists (select 1 from public.families where upper(member_id) = member)
      and not exists (select 1 from public.club_members where member_id = member)
      and not exists (select 1 from public.deleted_accounts where upper(member_id) = member)
      and not exists (select 1 from auth.users where email = public.member_email(member));
  end loop;
  return member;
end $$;
revoke all on function public.next_staff_member_id() from public, anon, authenticated;

-- Same as in schema.sql, with the number from above. The old version stopped
-- working once any club number had more than 9 digits, and took the number
-- after the highest one a family signed up with.
create or replace function public.create_instructor_account(
  p_name text, p_password text, p_gender text default 'unspecified',
  p_years_experience int default 0, p_bio text default '',
  p_levels_taught text[] default '{beginner}',
  p_preferred_age_min int default 3, p_preferred_age_max int default 17,
  p_tier text default 'junior'
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare ins public.instructors; member text; uid uuid;
begin
  perform public.require_role('manager');
  if length(trim(coalesce(p_name, ''))) not between 1 and 100 then
    raise exception 'Enter the instructor''s name.' using errcode = '22023';
  end if;
  if length(coalesce(p_password, '')) < 8 then
    raise exception 'The password needs at least 8 characters.' using errcode = '22023';
  end if;
  -- Passwords are stored with bcrypt, which ignores anything past 72 bytes.
  if octet_length(p_password) > 72 then
    raise exception 'The password can be at most 72 characters.' using errcode = '22023';
  end if;
  member := public.next_staff_member_id();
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
revoke all on function public.create_instructor_account(text, text, text, int, text, text[], int, int, text) from public, anon;
grant execute on function public.create_instructor_account(text, text, text, int, text, text[], int, int, text) to authenticated;

-- f. Erase deleted accounts on time, every day at 10:17 UTC (early morning in Seattle).
-- Before, it only happened when a manager opened the Deleted accounts page. Needs the
-- pg_cron extension, which every Supabase project has. Without it (a plain test
-- database) nothing is scheduled and the page still erases them.
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('erase-deleted-accounts', '17 10 * * *', 'select public.purge_deleted_accounts()');
  else
    raise notice 'pg_cron is not available here: deleted accounts are erased when a manager opens the Deleted accounts page.';
  end if;
end $$;
