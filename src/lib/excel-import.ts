import * as XLSX from 'xlsx';
import { normalizeParticipantName } from './raffle-math';

const COMMON_HEADER_KEYS = new Set([
  'ชื่อ',
  'รายชื่อ',
  'ชื่อ-นามสกุล',
  'ชื่อ-สกุล',
  'ชื่อ นามสกุล',
  'ผู้มีสิทธิ์',
  'รายชื่อผู้มีสิทธิ์',
  'name',
  'full name',
  'fullname',
  'participant',
  'participant name',
]);

/**
 * Detects whether the first non-empty cell looks like a column header row.
 */
export function detectHeaderRow(firstCell: string): boolean {
  const normalized = normalizeParticipantName(firstCell || '');
  return COMMON_HEADER_KEYS.has(normalized);
}

/**
 * Deduplicates and cleans raw name rows while preserving first-seen display casing and order.
 */
export function parseUniqueNames(
  rawRows: string[],
  skipFirstRow: boolean
): { names: string[]; duplicateCount: number } {
  const startIdx = skipFirstRow && rawRows.length > 0 ? 1 : 0;
  const seen = new Set<string>();
  const names: string[] = [];
  let duplicateCount = 0;

  for (let i = startIdx; i < rawRows.length; i++) {
    const cleaned = String(rawRows[i] ?? '')
      .trim()
      .replace(/\s+/g, ' ');
    if (!cleaned) continue;

    const key = normalizeParticipantName(cleaned);
    if (seen.has(key)) {
      duplicateCount++;
      continue;
    }
    seen.add(key);
    names.push(cleaned);
  }

  return { names, duplicateCount };
}

/**
 * Parses an `.xlsx`, `.xls`, or `.csv` ArrayBuffer and extracts trimmed non-empty Column A rows.
 */
export function parseExcelBuffer(buffer: ArrayBuffer): {
  rawRows: string[];
  detectedHeader: boolean;
} {
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return { rawRows: [], detectedHeader: false };
  }

  const sheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  const rawRows: string[] = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length === 0) continue;
    const cell = String(row[0] ?? '')
      .trim()
      .replace(/\s+/g, ' ');
    if (cell) {
      rawRows.push(cell);
    }
  }

  const detectedHeader = rawRows.length > 0 && detectHeaderRow(rawRows[0]);
  return { rawRows, detectedHeader };
}
