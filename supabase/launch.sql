-- =============================================================================
-- MIBC swim lessons: launch hardening (Dec 15).
-- Run LAST, after schema.sql, team-features.sql, sample-data.sql and
-- club-programs.sql. Safe to run again at any time; it wipes nothing.
--
--   1. Delete my account, from inside the app (App Store rule 5.1.1(v)), and
--      a manager can restore a deleted account for 30 days.
--   2. Profile pictures: families only see staff pictures and their own.
--   3. Row-to-JSON helpers can't be called from the app.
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
-- functions below, so nothing needs scheduling. Server only.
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
declare p public.profiles; account text; v_slot text; snap jsonb := '{}'::jsonb; login text; ids jsonb;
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

  -- Trades, then bookings, before anything else: the same order as cancelling and trading, so they can't block each other.
  if p.role = 'instructor' then
    perform 1 from public.shift_trades where status in ('open', 'claimed') and (from_instructor_id = p.instructor_id
      or slot_id in (select id from public.slots where instructor_id = p.instructor_id and status = 'open')) order by id for update;
    perform 1 from public.requests where status in ('pending', 'approved', 'confirmed')
      and slot_id in (select id from public.slots where instructor_id = p.instructor_id and status = 'open') order by id for update;
  elsif p.role = 'family' then
    perform 1 from public.requests where family_id = p.family_id and status in ('pending', 'approved') order by id for update;
  end if;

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
          and r.status in ('pending', 'approved', 'confirmed')), '[]'::jsonb),
      'charges', coalesce((select jsonb_agg(to_jsonb(c)) from public.member_charges c
        join public.requests r on r.id = c.request_id join public.slots s on s.id = r.slot_id
        where s.instructor_id = p.instructor_id and s.status = 'open' and r.status = 'confirmed'
          and c.status = 'pending'), '[]'::jsonb));
  else
    snap := snap || jsonb_build_object(
      'managerProfile', (select to_jsonb(m) from public.manager_profiles m where m.account_id = account));
  end if;

  select email into login from auth.users where id = p_user;
  insert into public.deleted_accounts (user_id, member_id, role, account_id, display_name, login_email, snapshot)
  values (p_user, p.member_id, p.role, account, p.display_name, coalesce(login, public.member_email(p.member_id)), snap);

  -- 2. Remove it from the app.
  if p.role = 'family' then
    -- Cancel anything that hasn't happened yet.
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
    -- Their open times close, including a semi-private time with one swimmer in it: like any
    -- cancelled lesson, its family is told and it comes off their member account.
    for v_slot in select id from public.slots where instructor_id = p.instructor_id and status = 'open' order by id loop
      perform 1 from public.requests where slot_id = v_slot and status in ('pending', 'approved', 'confirmed') order by id for update;
      -- Someone may have booked the last place a moment ago: then it's a booked lesson, for the managers to reassign.
      perform 1 from public.slots where id = v_slot and status = 'open' for update;
      if found then perform public.cancel_slot(v_slot); end if;
    end loop;
    update public.instructors set active = false, bio = '', photo_url = null, age = null
      where id = p.instructor_id;
    -- Nothing of theirs stays on the trading board.
    update public.shift_trades set status = 'withdrawn'
      where from_instructor_id = p.instructor_id and status in ('open', 'claimed');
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
    select lpad((coalesce(max(n), 0) + 1)::text, 2, '0') into member from (
      select member_id::int as n from public.profiles where member_id ~ '^\d+$'
      union all select member_id::int from public.deleted_accounts where member_id ~ '^\d+$') m;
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
    if not found then lost_requests := lost_requests + 1; continue; end if;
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
    -- A booked lesson goes back on the member account.
    insert into public.member_charges
      select (jsonb_populate_record(null::public.member_charges, c)).*
      from jsonb_array_elements(coalesce(s -> 'charges', '[]'::jsonb)) c
      where c ->> 'request_id' = req.id
        -- Not for dates that went by while the instructor was gone.
        and coalesce((c ->> 'lesson_at')::timestamp > (now() at time zone 'America/Los_Angeles'), true)
      on conflict do nothing;
    -- The family was told it's cancelled, and the managers may have been asked for a refund.
    if d.role = 'instructor' then
      perform public.push_notification(req.family_id,
        'Back on: ' || coalesce((select name from public.swimmers where id = req.swimmer_id), 'your swimmer')
          || '''s lesson on ' || public.day_text(sl.start_at),
        'The instructor is back, so this lesson isn''t cancelled after all. If you can''t make it any more, contact the club.', 'request');
      if req.paid_at is not null and req.payment_method in ('card', 'desk') then
        perform public.push_notification('managers', 'No refund needed',
          'The lesson for request ' || req.id || ' is back on with its instructor. Don''t refund it, unless you already did.', 'payment');
      end if;
    end if;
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

create or replace function public.approve_request(p_request_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare q public.requests; s public.slots;
begin
  perform public.require_role('manager');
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
declare
  r text := public.require_role('instructor', 'manager'); s public.slots; q public.requests;
  who text; today timestamp := now() at time zone 'America/Los_Angeles'; removed int; billed int;
begin
  -- Trade, bookings, then the time slot: the same order as approving a request or a trade, so they can't block each other.
  if r = 'instructor' and not exists (select 1 from public.slots where id = p_slot_id and instructor_id = public.my_instructor_id()) then
    if not exists (select 1 from public.slots where id = p_slot_id) then
      raise exception 'Slot % not found', p_slot_id using errcode = 'P0002';
    end if;
    raise exception 'Instructors can only cancel their own slots.' using errcode = '42501';
  end if;
  perform 1 from public.shift_trades where slot_id = p_slot_id and status in ('open', 'claimed') for update;
  perform 1 from public.requests where slot_id = p_slot_id and status in ('pending', 'approved', 'confirmed') order by id for update;
  select * into s from public.slots where id = p_slot_id for update;
  if not found then raise exception 'Slot % not found', p_slot_id using errcode = 'P0002'; end if;
  if r = 'instructor' and s.instructor_id is distinct from public.my_instructor_id() then
    raise exception 'Instructors can only cancel their own slots.' using errcode = '42501';
  end if;
  for q in
    update public.requests set status = 'cancelled', updated_at = now()
      where slot_id = p_slot_id and status in ('pending', 'approved', 'confirmed')
      returning *
  loop
    select name into who from public.swimmers where id = q.swimmer_id;
    -- Lessons that won't happen come off the member account.
    delete from public.member_charges
      where request_id = q.id and status = 'pending' and (lesson_at is null or lesson_at > today);
    get diagnostics removed = row_count;
    select count(*) into billed from public.member_charges
      where request_id = q.id and status = 'billed' and (lesson_at is null or lesson_at > today);
    perform public.push_notification(q.family_id,
      'Cancelled: ' || coalesce(who, 'your swimmer') || '''s lesson on ' || public.day_text(s.start_at),
      case when q.paid_at is null then 'This time is no longer available. You can request another one.'
           else 'The club cancelled this lesson. '
             || case when removed > 0 then 'Dates that hadn''t happened yet were taken off your member account. ' else '' end
             || 'Contact the club with any questions.' end,
      'request');
    if q.paid_at is not null and (billed > 0 or q.payment_method in ('card', 'desk')) then
      perform public.push_notification('managers', 'Refund needed',
        'A booked lesson for ' || coalesce(who, 'a swimmer') || ' (request ' || q.id || ') was cancelled after it was '
          || case when billed > 0 then 'billed to the member account' when q.payment_method = 'card' then 'paid by card (' || coalesce(q.payment_ref, '') || ')'
             else 'paid at the front desk' end
          || '. Refund the dates that won''t happen.', 'payment');
    end if;
  end loop;
  update public.slots set status = 'cancelled' where id = p_slot_id returning * into s;
  -- A cancelled lesson can't be traded any more.
  update public.shift_trades set status = 'withdrawn' where slot_id = p_slot_id and status in ('open', 'claimed');
  return public.slot_json(s);
end $$;

revoke all on function public.approve_request(text), public.confirm_request(text),
  public.charge_to_member_account(text), public.cancel_slot(text) from public, anon;
grant execute on function public.approve_request(text), public.confirm_request(text),
  public.charge_to_member_account(text), public.cancel_slot(text) to authenticated;
