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
-- predicted. Very long email addresses are refused too.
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

-- create_instructor_account (at most 72 bytes of password) is in launch.sql. The
-- older copy that used to be here put the old staff numbers back when this file
-- was run after launch.sql.
