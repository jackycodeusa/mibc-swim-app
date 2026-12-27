import { getFamilies, getInstructors, getLessonRecords, getSwimmers } from '@/data/api';
import type { Voucher } from '@/types/booking';

import {
  dateText,
  pacificDate,
  pacificDayKey,
  timeText,
  type RecordSources,
  type RecordTable,
} from '../../../supabase/functions/_shared/records';
import { saveFile } from '../records/save-file';
import { buildXlsx } from '../records/xlsx';

/** One voucher as a table: every lesson on it and how it was signed. */
export function voucherTable(v: Voucher, src: Pick<RecordSources, 'instructors' | 'lessonRecords' | 'swimmers' | 'families'>): RecordTable {
  const coach = src.instructors.find((i) => i.id === v.instructorId)?.name ?? v.instructorId;
  const rows = src.lessonRecords
    .filter((x) => v.recordIds.includes(x.id))
    .sort((a, b) => a.lessonAt.localeCompare(b.lessonAt))
    .map((x) => {
      const sw = src.swimmers.find((s) => s.id === x.swimmerId);
      const fam = src.families.find((f) => f.id === sw?.familyId);
      return [
        dateText(x.lessonAt),
        timeText(x.lessonAt),
        x.lengthMinutes,
        coach,
        sw?.name ?? '',
        fam?.guardianName ?? '',
        x.attendance === 'no-show' ? 'No-show' : 'Attended',
        x.signedName ?? '',
        pacificDate(x.signedAt),
        x.signedVia === 'family-app' ? "Parent's own phone" : "Coach's phone",
        x.id,
      ];
    });
  return {
    name: 'Voucher',
    header: ['Lesson date', 'Time', 'Minutes', 'Instructor', 'Swimmer', 'Parent', 'Attendance', 'Signed by', 'Signed on', 'Signed on whose phone', 'Record ID'],
    rows,
    widths: [13, 9, 8, 20, 18, 20, 11, 22, 13, 20, 13],
  };
}

/** Download one voucher as an Excel file to send to billing. */
export async function downloadVoucher(v: Voucher): Promise<string> {
  // Only this voucher's lessons and people, not the whole club.
  const [instructors, lessonRecords] = await Promise.all([getInstructors(), getLessonRecords({ voucherId: v.id })]);
  const swimmers = await getSwimmers({ ids: [...new Set(lessonRecords.map((x) => x.swimmerId))] });
  const families = await getFamilies({ ids: [...new Set(swimmers.map((s) => s.familyId))] });
  const src = { instructors, lessonRecords, swimmers, families };
  const coach = src.instructors.find((i) => i.id === v.instructorId)?.name ?? 'coach';
  const name = `voucher-${coach.replace(/^Coach\s+/i, '').replace(/\s+/g, '-')}-${pacificDayKey(v.turnedInAt)}.xlsx`;
  await saveFile(name, buildXlsx([voucherTable(v, src)]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  return name;
}
