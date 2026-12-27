-- =============================================================================
-- A free daily backup, kept inside the database for 7 days.
--
-- Every day at 9:40 UTC (before the daily erase of deleted accounts) it copies
-- every table and the sign-ins into the private "backups" schema, which the
-- app can't reach. It changes nothing in the app's own tables, and this file
-- is safe to run again.
--
-- It helps when someone deletes or changes the wrong thing. It does NOT help
-- if the whole Supabase project is lost: for that the club needs Supabase Pro
-- (daily backups kept outside the database). Profile pictures are only in the
-- newest copy, to save space. An erased account is gone from here 7 days later.
--
-- See what's there:   select day, table_name, row_count from backups.snapshots order by 1 desc, 2;
-- Take one now:       select backups.take();
-- Bring back missing rows (rows still there are left as they are):
--   select backups.put_back('2027-01-15', 'public.families');
-- Rows that others point at go first: auth.users, auth.identities, families,
-- instructors, swimmers, profiles, slots, requests, then the rest.
-- =============================================================================

create schema if not exists backups;
revoke all on schema backups from public, anon, authenticated;

create table if not exists backups.snapshots (
  day date not null,
  table_name text not null,
  taken_at timestamptz not null default now(),
  row_count int not null,
  rows jsonb not null,
  primary key (day, table_name)
);
alter table backups.snapshots enable row level security;
revoke all on backups.snapshots from public, anon, authenticated;

create or replace function backups.take() returns int
language plpgsql security definer set search_path = pg_catalog as $$
declare t text; today date := (now() at time zone 'America/Los_Angeles')::date; saved int := 0;
begin
  for t in
    select 'public.' || quote_ident(c.relname) from pg_class c
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
        -- One-time codes and counters of wrong tries: no use the next day.
        and c.relname not in ('email_codes', 'password_resets', 'password_tries', 'sign_up_attempts')
    union all select 'auth.users'
    union all select 'auth.identities'
  loop
    execute format('insert into backups.snapshots (day, table_name, row_count, rows)
      select $1, $2, count(*), coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from %s x
      on conflict (day, table_name) do update set taken_at = now(), row_count = excluded.row_count, rows = excluded.rows', t)
      using today, t;
    saved := saved + 1;
  end loop;
  delete from backups.snapshots where day <= today - 7 or (table_name = 'public.account_photos' and day < today);
  return saved;
end $$;
revoke all on function backups.take() from public, anon, authenticated;

-- Adds the rows of one day's copy that are missing now. Says how many it added.
create or replace function backups.put_back(p_day date, p_table text) returns int
language plpgsql security definer set search_path = pg_catalog as $$
declare cols text; n int;
begin
  if not exists (select 1 from backups.snapshots where day = p_day and table_name = p_table) then
    raise exception 'There is no copy of % from %.', p_table, p_day;
  end if;
  -- Columns the database works out itself can't be filled in.
  select string_agg(quote_ident(attname), ', ' order by attnum) into cols from pg_attribute
    where attrelid = p_table::regclass and attnum > 0 and not attisdropped and attgenerated = '' and attidentity <> 'a';
  execute format('insert into %s (%s) select %s from backups.snapshots b, jsonb_populate_recordset(null::%s, b.rows) r
    where b.day = $1 and b.table_name = $2 on conflict do nothing', p_table::regclass, cols, cols, p_table::regclass) using p_day, p_table;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function backups.put_back(date, text) from public, anon, authenticated;

-- Every day, and one right away.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('daily-backup', '40 9 * * *', 'select backups.take()');
  else
    raise notice 'pg_cron is off, so backups are not automatic. Run launch.sql first.';
  end if;
end $$;
select backups.take();
