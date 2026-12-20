-- =============================================================================
-- MIBC swim lessons: security update (Dec 20). Safe to run again.
--
-- On a database set up before Dec 20: run team-features.sql, club-programs.sql
-- and launch.sql again, in that order (they have the other half of this
-- update: stricter sign-up and member-list checks), then this file. A new
-- database gets all of it from the usual files.
--
-- Email verification codes now come from the cryptographic random generator.
-- The old version used random(), which isn't meant for secrets and can be
-- predicted. Very long email addresses are refused too. And a manager can't
-- set an instructor password longer than bcrypt can store (72 bytes).
-- =============================================================================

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

revoke all on function public.issue_email_code(uuid, text) from public, anon, authenticated;
grant execute on function public.issue_email_code(uuid, text) to service_role;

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
