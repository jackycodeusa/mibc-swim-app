/**
 * Excel (.xlsx) file from record tables. The XML comes from
 * supabase/functions/_shared/xlsx-parts.ts, shared with the live-excel Edge
 * Function so the downloaded file and the live link look the same.
 */
import { strToU8, zipSync } from 'fflate';

import type { RecordTable } from '../../../supabase/functions/_shared/records';
import { xlsxParts } from '../../../supabase/functions/_shared/xlsx-parts';

export function buildXlsx(tables: RecordTable[]): Uint8Array {
  const parts = xlsxParts(tables);
  return zipSync(Object.fromEntries(Object.entries(parts).map(([path, xml]) => [path, strToU8(xml)])), { level: 6 });
}
