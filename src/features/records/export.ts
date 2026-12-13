import {
  getFamilies,
  getInstructors,
  getLessonRecords,
  getRequests,
  getSlots,
  getSwimmers,
} from '@/data/api';

import { buildRecordTables, type RecordSources } from '../../../supabase/functions/_shared/records';
import { saveFile } from './save-file';
import { buildXlsx } from './xlsx';

/** Everything the records tables need, read through the data layer. */
export async function loadRecordSources(): Promise<RecordSources> {
  const [instructors, families, swimmers, slots, requests, lessonRecords] = await Promise.all([
    getInstructors(),
    getFamilies(),
    getSwimmers(),
    getSlots(),
    getRequests(),
    getLessonRecords(),
  ]);
  return { instructors, families, swimmers, slots, requests, lessonRecords };
}

/**
 * Build an up-to-date Excel workbook of every lesson, lesson record, family,
 * swimmer and instructor, and download or share it. It's made fresh from the
 * live data each time, so it always includes the newest people.
 */
export async function downloadRecordsWorkbook(): Promise<string> {
  const tables = buildRecordTables(await loadRecordSources());
  const today = new Date().toISOString().slice(0, 10);
  const name = `MIBC-swim-records-${today}.xlsx`;
  await saveFile(name, buildXlsx(tables), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  return name;
}
