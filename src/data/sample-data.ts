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
];
