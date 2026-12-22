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
 * Detects whether a binary buffer is an Excel container (ZIP for .xlsx or OLE2 for .xls).
 */
function isBinaryExcelBuffer(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  // ZIP magic: PK\x03\x04
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
  // OLE2 magic: D0 CF 11 E0
  const isOle = bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
  return isZip || isOle;
}

/**
 * Parses an `.xlsx`, `.xls`, or `.csv` ArrayBuffer and extracts trimmed non-empty Column A rows.
 * Properly decodes UTF-8 CSV files (including without BOM) so Thai text never becomes mojibake.
 */
export function parseExcelBuffer(
  buffer: ArrayBuffer,
  fileName?: string
): {
  rawRows: string[];
  detectedHeader: boolean;
} {
  const bytes = new Uint8Array(buffer);
  const isCsvFile =
    Boolean(fileName && fileName.toLowerCase().endsWith('.csv')) ||
    !isBinaryExcelBuffer(bytes);

  const workbook = isCsvFile
    ? XLSX.read(new TextDecoder('utf-8').decode(bytes), { type: 'string' })
    : XLSX.read(buffer, { type: 'array' });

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
