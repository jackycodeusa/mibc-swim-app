/**
 * Fictional sample data for the starter app. No real people or members.
 * Dates are in January 2027 so they sit ahead of the demo.
 */
import type { Family, Instructor, Request, Slot, Swimmer } from '@/types/booking';

export const sampleInstructors: Instructor[] = [
  {
    id: 'ins-1',
    name: 'Coach Rowan Tide',
    gender: 'female',
    age: 24,
    yearsExperience: 5,
    bio: 'Loves teaching first-time swimmers to float and kick with confidence.',
    preferredAges: { min: 4, max: 9 },
    levelsTaught: ['beginner', 'intermediate'],
    active: true,
  },
  {
    id: 'ins-2',
    name: 'Coach Milo Reef',
    gender: 'male',
    age: 31,
    yearsExperience: 9,
    bio: 'Former club racer. Focuses on stroke technique and swim-team readiness.',
    preferredAges: { min: 8, max: 17 },
    levelsTaught: ['intermediate', 'advanced', 'swim-team'],
    active: true,
  },
  {
    id: 'ins-3',
    name: 'Coach Sky Harbor',
    gender: 'nonbinary',
    age: 19,
    yearsExperience: 2,
    bio: 'Patient with nervous swimmers. Currently not taking new students.',
    preferredAges: { min: 5, max: 12 },
    levelsTaught: ['beginner'],
    active: false,
  },
];

export const sampleFamilies: Family[] = [
  {
    id: 'fam-1',
    memberId: 'TEST-1001',
    guardianName: 'Pat Example',
    email: 'pat@example.com',
    phone: '555-0101',
    swimmerIds: ['sw-1'],
  },
  {
    id: 'fam-2',
    memberId: 'TEST-1002',
    guardianName: 'Jordan Sample',
    email: 'jordan@example.com',
    phone: '555-0102',
    swimmerIds: ['sw-2'],
    preferredInstructorGender: 'male',
  },
];

export const sampleSwimmers: Swimmer[] = [
  {
    id: 'sw-1',
    familyId: 'fam-1',
    name: 'Ellie Example',
    age: 6,
    parentEstimatedLevel: 'beginner',
    experience: 'Two summers of group lessons.',
    goals: 'Swim one width without a noodle.',
    assignedInstructorId: 'ins-1',
    onWaitlist: false,
  },
  {
    id: 'sw-2',
    familyId: 'fam-2',
    name: 'Max Sample',
    age: 11,
    parentEstimatedLevel: 'intermediate',
    assessedLevel: 'advanced',
    experience: 'Swims freestyle and backstroke.',
    goals: 'Get ready for swim team tryouts.',
    onWaitlist: true,
  },
];

export const sampleSlots: Slot[] = [
  {
    id: 'slot-1',
    instructorId: 'ins-1',
    start: '2027-01-12T16:00:00',
    lengthMinutes: 30,
    bookingType: 'one-time',
    status: 'open',
    note: 'Back-to-back with 16:30',
    createdAt: '2026-12-08T12:00:00',
  },
  {
    id: 'slot-2',
    instructorId: 'ins-1',
    start: '2027-01-12T16:30:00',
    lengthMinutes: 30,
    bookingType: 'one-time',
    status: 'open',
    createdAt: '2026-12-08T12:00:00',
  },
  {
    id: 'slot-3',
    instructorId: 'ins-2',
    start: '2027-01-14T17:00:00',
    lengthMinutes: 60,
    bookingType: 'recurring',
    recurrence: { weekday: 'thu', startTime: '17:00', startDate: '2027-01-14', endDate: '2027-03-11' },
    status: 'pending',
    createdAt: '2026-12-08T12:00:00',
  },

  // ---- Sample instructor schedule (week of Jan 11, 2027) --------------------
  // Maintained by the instructor teammate. Covers every slot status so the
  // instructor, family and manager views all have something to show.
  {
    id: 'slot-4',
    instructorId: 'ins-1',
    start: '2027-01-11T15:30:00',
    lengthMinutes: 30,
    bookingType: 'one-time',
    status: 'confirmed',
    note: 'Ellie Example, assigned swimmer',
    createdAt: '2026-12-08T12:00:00',
  },
  {
    id: 'slot-5',
    instructorId: 'ins-1',
    start: '2027-01-13T16:00:00',
    lengthMinutes: 30,
    bookingType: 'recurring',
    recurrence: { weekday: 'wed', startTime: '16:00', startDate: '2027-01-13', endDate: '2027-03-10' },
    status: 'open',
    note: 'Weekly Wednesday spot',
    createdAt: '2026-12-08T12:00:00',
  },
  {
    id: 'slot-6',
    instructorId: 'ins-1',
    start: '2027-01-15T17:00:00',
    lengthMinutes: 60,
    bookingType: 'one-time',
    status: 'open',
    note: 'Good for beginners',
    createdAt: '2026-12-08T12:00:00',
  },
  {
    id: 'slot-7',
    instructorId: 'ins-1',
    start: '2027-01-16T09:00:00',
    lengthMinutes: 60,
    bookingType: 'one-time',
    status: 'open',
    note: 'Saturday morning drop-in',
    createdAt: '2026-12-08T12:00:00',
  },
  {
    id: 'slot-8',
    instructorId: 'ins-1',
    start: '2027-01-19T16:00:00',
    lengthMinutes: 30,
    bookingType: 'one-time',
    status: 'cancelled',
    note: 'Pool closed for a meet',
    createdAt: '2026-12-08T12:00:00',
  },
  {
    id: 'slot-9',
    instructorId: 'ins-2',
    start: '2027-01-16T11:00:00',
    lengthMinutes: 60,
    bookingType: 'one-time',
    status: 'open',
    note: 'Stroke technique',
    createdAt: '2026-12-08T12:00:00',
  },
];

export const sampleRequests: Request[] = [
  {
    id: 'req-1',
    familyId: 'fam-2',
    swimmerId: 'sw-2',
    slotId: 'slot-3',
    instructorId: 'ins-2',
    path: 'waitlist-recurring',
    bookingType: 'recurring',
    lengthMinutes: 60,
    status: 'pending',
    createdAt: '2026-12-08T13:00:00',
    updatedAt: '2026-12-08T13:00:00',
  },
  {
    id: 'req-2',
    familyId: 'fam-1',
    swimmerId: 'sw-1',
    slotId: 'slot-4',
    instructorId: 'ins-1',
    path: 'assigned-back-to-back',
    bookingType: 'one-time',
    lengthMinutes: 30,
    status: 'confirmed',
    createdAt: '2026-12-08T13:30:00',
    updatedAt: '2026-12-08T14:00:00',
  },
];
