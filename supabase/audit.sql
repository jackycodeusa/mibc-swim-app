-- =============================================================================
-- MIBC swim lessons: read-only check for rows the Dec 22 launch fixes can't
-- repair by themselves (they were made before the fix). Changes nothing.
-- Run it in the SQL Editor before and after running launch.sql; each list
-- should be empty. Fix anything listed by hand (see docs/before-launch.md).
-- =============================================================================

-- 1. Member charges for a date that's no longer a lesson of the booking (a week
--    skipped or moved before the fix). A pending one: delete it. A billed one:
--    refund that date.
select 'charge for a date with no lesson' as what, c.id, c.request_id, c.lesson_at, c.status
from public.member_charges c
join public.requests q on q.id = c.request_id
join public.slots s on s.id = q.slot_id
where c.lesson_at is not null and q.status = 'confirmed'
  and not exists (select 1 from public.occurrences_of(s.start_at, s.length_minutes, s.booking_type, s.recurrence) o
                  where o.start_at = c.lesson_at);

-- 2. Pending charges still on cancelled bookings (an instructor deleted their
--    account, or a family was removed, before the fix). Delete them.
select 'charge on a cancelled booking' as what, c.id, c.request_id, c.lesson_at, c.status
from public.member_charges c
join public.requests q on q.id = c.request_id
where q.status = 'cancelled' and c.status = 'pending'
  and (c.lesson_at is null or c.lesson_at > now() at time zone 'America/Los_Angeles');

-- 3. Lesson times the app can't make any more: outside pool hours (6:00 AM to
--    9:00 PM), a one-time lesson with a weekly pattern, or a changed week that
--    isn't a date and time.
select 'odd lesson time' as what, s.id, s.start_at, s.recurrence
from public.slots s
where s.status <> 'cancelled' and (
  (s.booking_type = 'one-time' and s.recurrence is not null)
  or s.start_at::time < time '06:00'
  or s.start_at::time + make_interval(mins => s.length_minutes) > time '21:00'
  or s.start_at::time + make_interval(mins => s.length_minutes) < s.start_at::time
  or exists (select 1 from jsonb_each_text(coalesce(s.recurrence -> 'exceptions', '{}'::jsonb)) e
             where e.value is not null and e.value !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$'));

-- 4. Text longer than the new length limits. Must be empty BEFORE running
--    launch.sql: a later change to such a row would be refused. Shorten it first.
select 'too long' as what, 'swimmers' as tbl, id from public.swimmers
  where length(experience) > 2000 or length(goals) > 2000 or length(notes) > 2000 or length(name) > 100
     or length(coalesce(pronouns, '')) > 40
union all select 'too long', 'families', id from public.families
  where length(guardian_name) > 100 or length(phone) > 40 or length(email) > 254
union all select 'too long', 'requests', id from public.requests
  where length(coalesce(preferred_times, '')) > 500 or length(coalesce(denial_reason, '')) > 1000
union all select 'too long', 'lesson_records', id from public.lesson_records
  where length(notes) > 4000 or cardinality(skills) > 60 or length(array_to_string(skills, ',')) > 4000
     or length(coalesce(signed_name, '')) > 100 or length(coalesce(instructor_signed_name, '')) > 100
     or length(coalesce(signature_path, '')) > 200000 or length(coalesce(instructor_signature_path, '')) > 200000
     or length(coalesce(dispute_reason, '')) > 1000
union all select 'too long', 'shift_trades', id from public.shift_trades
  where length(coalesce(note, '')) > 500 or length(coalesce(denial_reason, '')) > 1000
union all select 'too long', 'offers', id from public.offers
  where length(coalesce(note, '')) > 1000;
