-- =============================================================================
-- MIBC swim lessons: launch hardening (Dec 15).
-- Run LAST, after schema.sql, team-features.sql, sample-data.sql and
-- club-programs.sql. Safe to run again at any time; it wipes nothing.
--
--   1. Delete my account, from inside the app (App Store rule 5.1.1(v)).
--   2. Profile pictures: families only see staff pictures and their own.
--   3. Row-to-JSON helpers can't be called from the app.
-- =============================================================================

-- ---- 1. Delete my account ------------------------------------------------------
-- The signed-in person deletes their own login and personal details.
--
-- What is removed: the login, the email code, notifications, the profile
-- picture, and every personal detail (names, phone, email, swimmer notes,
-- goals, photos). A family's waiting requests and program signups are
-- cancelled. What is kept, without names: lesson slips and member-account
-- charges, because the club must keep payment records (see /privacy).
--
-- An instructor's account is switched off (not removed) so past lessons keep
-- their history; a manager can't delete the last manager account.
create or replace function public.delete_my_account(p_confirm text) returns void
language plpgsql security definer set search_path = public as $$
declare p public.profiles; account text;
begin
  perform public.require_role('family', 'instructor', 'manager');
  if upper(trim(coalesce(p_confirm, ''))) <> 'DELETE' then
    raise exception 'Type DELETE to confirm.' using errcode = '22023';
  end if;
  select * into p from public.profiles where user_id = auth.uid();
  account := coalesce(p.family_id, p.instructor_id, 'mgr-' || p.member_id);

  -- Lock the managers first, so two managers deleting at the same moment can't leave none.
  if p.role = 'manager' then
    perform 1 from public.profiles where role = 'manager' for update;
  end if;
  if p.role = 'manager' and (select count(*) from public.profiles where role = 'manager') <= 1 then
    raise exception 'You''re the only manager. Add another manager before deleting this account.' using errcode = '22023';
  end if;

  if p.role = 'family' then
    -- Cancel anything that hasn't happened yet.
    update public.requests set status = 'cancelled', updated_at = now()
      where family_id = p.family_id and status in ('pending', 'approved');
    -- Those times open up again for other families.
    perform public.refresh_slot_status(x.slot_id)
      from (select distinct slot_id from public.requests
            where family_id = p.family_id and slot_id is not null and status = 'cancelled') x;
    if to_regclass('public.program_signups') is not null then
      execute 'update public.program_signups set status = ''cancelled'' where family_id = $1 and status <> ''cancelled'''
        using p.family_id;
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
    update public.lesson_records set signed_name = case when signed_name is null then null else 'Deleted account' end
      where family_id = p.family_id;
  elsif p.role = 'instructor' then
    update public.instructors set active = false, bio = '', photo_url = null, age = null
      where id = p.instructor_id;
    -- Their open times close, including a semi-private time with one swimmer in it, whose
    -- family's request is cancelled too (no one can teach it now).
    update public.requests set status = 'cancelled', updated_at = now()
      where status in ('pending', 'approved', 'confirmed')
        and slot_id in (select id from public.slots where instructor_id = p.instructor_id and status = 'open');
    update public.slots set status = 'cancelled'
      where instructor_id = p.instructor_id and status = 'open';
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
  delete from public.profiles where user_id = auth.uid();
  delete from auth.users where id = auth.uid(); -- email_codes go with it (on delete cascade)
end $$;

revoke all on function public.delete_my_account(text) from public, anon;
grant execute on function public.delete_my_account(text) to authenticated;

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
