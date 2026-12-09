# Instructor actions

Everything an instructor does in the app, taken from the MIBC app flow and the
Dec 7 to Jan 6 build plan. This is the instructor teammate's checklist for the
instructor view. The date is the day the build plan schedules it.

| Status | Meaning |
| --- | --- |
| Done | Built and merged into `main` |
| In review | Built, waiting in a pull request |
| To do | Not built yet |

## First time

| Action | Plan date | Status |
| --- | --- | --- |
| Sign in with the username and password a manager set up | Dec 17 | To do (sample account `ins-1` for now) |
| Create a profile: name, photo, gender, contact info, age, experience, short bio | Dec 17 | To do |
| Set preferred swimmer ages and the levels they're comfortable teaching, including swim-team skills | Dec 17 | To do |
| Open a one-time slot (date, time, 30 or 60 minutes, note) | Dec 9 to 10 | In review (PR 1) |
| Set recurring weekly availability with start and end dates | Dec 21 | To do |

## Returning

| Action | Plan date | Status |
| --- | --- | --- |
| See their own slots and each slot's status | Dec 8 | Done (instructor home) |
| See requests assigned to them and each request's status | Dec 14 | To do |
| See confirmed lessons on their schedule | Dec 15 | To do |
| Edit availability without breaking existing bookings | Dec 16 | To do |
| Update profile and bio | Dec 17 | To do |
| Record what each swimmer worked on, as a recap the family sees | Dec 18 | To do |
| Leave private feedback about a family that only managers can see | Dec 18 | To do |
| Add swimmer notes for staff | Dec 18 | To do |
| Read praise and feedback families leave about them | Dec 18 | To do |
| See recurring lessons, separate from one-time slots | Dec 22 | To do |
| Pick up open requests that families sent to any eligible instructor (goes to a manager for approval) | Dec 22 | To do |
| Change one date in a recurring series without changing the rest | Dec 23 | To do |

## Who else is involved

- **Manager** approves or denies every request and every pickup, creates
  instructor accounts, and can read private feedback about families.
- **Family** requests the slots an instructor opens and sees the recap
  afterward.

## Sample instructor schedule

`src/data/sample-data.ts` holds a fictional schedule for the week of
Jan 11, 2027. The instructor teammate maintains it.

| Slot | Instructor | When | Length | Type | Status |
| --- | --- | --- | --- | --- | --- |
| slot-4 | Coach Rowan Tide | Mon Jan 11, 3:30 PM | 30 min | one-time | confirmed (Ellie Example) |
| slot-1 | Coach Rowan Tide | Tue Jan 12, 4:00 PM | 30 min | one-time | open |
| slot-2 | Coach Rowan Tide | Tue Jan 12, 4:30 PM | 30 min | one-time | open |
| slot-5 | Coach Rowan Tide | Wednesdays from Jan 13 to Mar 10, 4:00 PM | 30 min | recurring | open |
| slot-3 | Coach Milo Reef | Thursdays from Jan 14 to Mar 11, 5:00 PM | 60 min | recurring | pending (Max Sample) |
| slot-6 | Coach Rowan Tide | Fri Jan 15, 5:00 PM | 60 min | one-time | open |
| slot-7 | Coach Rowan Tide | Sat Jan 16, 9:00 AM | 60 min | one-time | open |
| slot-9 | Coach Milo Reef | Sat Jan 16, 11:00 AM | 60 min | one-time | open |
| slot-8 | Coach Rowan Tide | Tue Jan 19, 4:00 PM | 30 min | one-time | cancelled |

The app keeps data in memory, so reloading it resets this schedule.
