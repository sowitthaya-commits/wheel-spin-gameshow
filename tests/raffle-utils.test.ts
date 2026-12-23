import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import {
  normalizeParticipantName,
  getRemainingRaffleEntries,
  entriesToWheelSlices,
  selectRandomRaffleEntry,
  calculateRaffleTargetAngle,
  shuffleRaffleEntries,
} from '../src/lib/raffle-math';
import { detectHeaderRow, parseUniqueNames, parseExcelBuffer } from '../src/lib/excel-import';
import { compressImageToBase64, MAX_IMAGE_FILE_BYTES } from '../src/lib/image-utils';
import { RafflePrize } from '../src/types/game';

describe('Raffle Math & Utilities', () => {
  it('normalizes whitespace and case for Thai and English names', () => {
    expect(normalizeParticipantName('  คุณ   สมชาย  ')).toBe('คุณ สมชาย');
    expect(normalizeParticipantName('  Alice  Smith ')).toBe('alice smith');
  });

  it('excludes both eliminatedIds and disqualifiedEntries from remaining entries', () => {
    const prize: RafflePrize = {
      id: 'p1',
      name: 'Prize 1',
      entries: [
        { id: 'e1', name: 'A' },
        { id: 'e2', name: 'B' },
        { id: 'e3', name: 'C' },
      ],
      eliminatedIds: ['e1'],
      disqualifiedEntries: [{ entryId: 'e2', byPrizeId: 'p0', byPrizeName: 'Prize 0' }],
      targetRound: 1,
      spinDurationSec: 4,
      finalSpinDurationSec: 6,
      elimPauseSec: 2.5,
      winner: null,
    };
    const rem = getRemainingRaffleEntries(prize);
    expect(rem.map(e => e.id)).toEqual(['e3']);
  });

  it('converts 50 entries into equal-percentage slices with alternating palette colors', () => {
    const entries = Array.from({ length: 50 }, (_, i) => ({ id: `e${i}`, name: `คน ${i + 1}` }));
    const slices = entriesToWheelSlices(entries);
    expect(slices).toHaveLength(50);
    expect(slices[0].percentage).toBeCloseTo(2, 5);
    expect(slices[0].color).not.toBe(slices[1].color);
    expect(slices[0].stock).toBe(-1);
  });

  it('lands selected entry under the 270 deg top pointer', () => {
    const entries = Array.from({ length: 40 }, (_, i) => ({ id: `e${i}`, name: `P${i}` }));
    const selected = selectRandomRaffleEntry(entries);
    const target = calculateRaffleTargetAngle(0, selected.id, entries, 6);
    expect(target).toBeGreaterThanOrEqual(6 * 360);
    const pointerAngle = (270 - (target % 360) + 360) % 360;
    const idx = entries.findIndex(e => e.id === selected.id);
    const span = 360 / 40;
    expect(pointerAngle).toBeGreaterThanOrEqual(idx * span);
    expect(pointerAngle).toBeLessThanOrEqual((idx + 1) * span);
  });

  it('detects Thai and English headers and deduplicates messy rows cleanly', () => {
    expect(detectHeaderRow('ชื่อ-นามสกุล')).toBe(true);
    expect(detectHeaderRow('Full Name')).toBe(true);
    expect(detectHeaderRow('คุณสมชาย')).toBe(false);

    const parsed = parseUniqueNames(
      ['ชื่อ-นามสกุล', '  คุณสมชาย  ', '', '   ', 'คุณสมชาย', 'คุณ  สมหญิง', 'คุณ สมหญิง'],
      true
    );
    expect(parsed.names).toEqual(['คุณสมชาย', 'คุณ สมหญิง']);
    expect(parsed.duplicateCount).toBe(2);
  });

  it('parses an Excel workbook ArrayBuffer from Column A', () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([['ชื่อ'], ['คุณเอ'], [''], ['คุณบี']]);
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
    const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const { rawRows, detectedHeader } = parseExcelBuffer(out);
    expect(detectedHeader).toBe(true);
    expect(rawRows).toEqual(['ชื่อ', 'คุณเอ', 'คุณบี']);
  });

  it('rejects non-image files or files exceeding 10MB in compressImageToBase64', async () => {
    const badType = new File(['abc'], 'doc.txt', { type: 'text/plain' });
    await expect(compressImageToBase64(badType)).rejects.toThrow();

    const oversized = new File([new Uint8Array(1)], 'huge.png', { type: 'image/png' });
    Object.defineProperty(oversized, 'size', { value: MAX_IMAGE_FILE_BYTES + 1 });
    await expect(compressImageToBase64(oversized)).rejects.toThrow();
  });

  it('decodes UTF-8 Thai CSV files without BOM cleanly without mojibake', () => {
    const csvText = 'ชื่อ-นามสกุล\nคุณสมชาย\nคุณสมหญิง\n';
    const bytes = new TextEncoder().encode(csvText);
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);

    const { rawRows, detectedHeader } = parseExcelBuffer(buffer, 'participants.csv');
    expect(detectedHeader).toBe(true);
    expect(rawRows).toEqual(['ชื่อ-นามสกุล', 'คุณสมชาย', 'คุณสมหญิง']);
  });

  it('rejects compressImageToBase64 instead of silently returning raw uncompressed Base64 when canvas fails', async () => {
    const origImage = globalThis.Image;
    const origGetContext = HTMLCanvasElement.prototype.getContext;
    // @ts-expect-error mock Image load in jsdom
    globalThis.Image = class {
      naturalWidth = 1000;
      naturalHeight = 1000;
      onload: (() => void) | null = null;
      set src(_v: string) {
        setTimeout(() => this.onload && this.onload(), 0);
      }
    };
    // @ts-expect-error force null 2d context
    HTMLCanvasElement.prototype.getContext = () => null;

    try {
      const file = new File([new Uint8Array([1, 2, 3])], 'photo.png', { type: 'image/png' });
      await expect(compressImageToBase64(file)).rejects.toThrow(/บีบอัดรูป/);
    } finally {
      globalThis.Image = origImage;
      HTMLCanvasElement.prototype.getContext = origGetContext;
    }
  });

  it('deterministically shuffles wheel entries away from alphabetical order and keeps relative order after elimination', () => {
    const sortedEntries = Array.from({ length: 40 }, (_, i) => ({
      id: `e_${i}`,
      name: `คน_${String(i + 1).padStart(2, '0')}`,
    }));

    const shuffledA = shuffleRaffleEntries(sortedEntries, 'seed_1');
    const shuffledA2 = shuffleRaffleEntries(sortedEntries, 'seed_1');
    const shuffledB = shuffleRaffleEntries(sortedEntries, 'seed_2');

    expect(shuffledA).toHaveLength(40);
    // Deterministic for same seed (all screens render identical wheel!)
    expect(shuffledA.map(e => e.id)).toEqual(shuffledA2.map(e => e.id));
    // Not in original sorted order
    expect(shuffledA.map(e => e.id)).not.toEqual(sortedEntries.map(e => e.id));
    // Different seed yields different permutation
    expect(shuffledA.map(e => e.id)).not.toEqual(shuffledB.map(e => e.id));

    const prize: RafflePrize = {
      id: 'rp_shuffle',
      name: 'Prize',
      entries: sortedEntries,
      eliminatedIds: [],
      disqualifiedEntries: [],
      targetRound: 10,
      spinDurationSec: 4,
      finalSpinDurationSec: 6,
      elimPauseSec: 2.5,
      winner: null,
      shuffleSeed: 'seed_1',
    };

    const beforeElim = getRemainingRaffleEntries(prize);
    expect(beforeElim.map(e => e.id)).toEqual(shuffledA.map(e => e.id));

    // Eliminating 1 entry keeps all remaining entries in exact same relative shuffled order
    const eliminatedId = beforeElim[5].id;
    const afterElim = getRemainingRaffleEntries({ ...prize, eliminatedIds: [eliminatedId] });
    expect(afterElim.map(e => e.id)).toEqual(beforeElim.filter(e => e.id !== eliminatedId).map(e => e.id));
  });
});
