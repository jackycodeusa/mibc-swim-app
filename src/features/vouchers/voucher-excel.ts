import type { Voucher } from '@/types/booking';

import {
  dateText,
  pacificDate,
  pacificDayKey,
  timeText,
  type RecordSources,
  type RecordTable,
} from '../../../supabase/functions/_shared/records';
import { loadRecordSources } from '../records/export';
import { saveFile } from '../records/save-file';
import { buildXlsx } from '../records/xlsx';

/** One voucher as a table: every lesson on it and how it was signed. */
export function voucherTable(v: Voucher, src: RecordSources): RecordTable {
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
  const src = await loadRecordSources();
  const coach = src.instructors.find((i) => i.id === v.instructorId)?.name ?? 'coach';
  const name = `voucher-${coach.replace(/^Coach\s+/i, '').replace(/\s+/g, '-')}-${pacificDayKey(v.turnedInAt)}.xlsx`;
  await saveFile(name, buildXlsx([voucherTable(v, src)]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  return name;
}
