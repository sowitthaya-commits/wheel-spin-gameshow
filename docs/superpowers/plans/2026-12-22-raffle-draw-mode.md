# Raffle Draw Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a fully Admin-controlled multi-prize Raffle Draw Mode (with Excel import, auto-compressed prize images, 40–50-name wheel rendering, auto-chained elimination rounds with strike-through overlay, large-image winner celebration, reversible cross-prize winner disqualification, and decoupled Admin/Stage dual-mode switching) alongside the existing Wheel Spin Mode.

**Architecture:** The Stage Screen (`/`) switches in-place between Wheel Spin (`WHEEL`) and Raffle Draw (`RAFFLE`) based on `config.activeMode` while keeping `<AudioControls />` mounted continuously; Raffle state lives under an isolated `raffle/` branch in Firebase RTDB and `wheel_raffle_*` keys in `localStorage`. Multi-round elimination auto-chaining uses idempotent atomic transitions keyed by `spinId` (driven by Stage with an Admin `+300ms` backup timer), and `/admin` decouples its local workspace view (`adminViewMode`) from the live projector via explicit "แสดงบนจอใหญ่" publish controls.

**Tech Stack:** Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS, HTML5 Canvas, Web Audio API (`SoundEngine`), Firebase Realtime Database, `canvas-confetti`, `lucide-react`, `xlsx` (SheetJS), Vitest + React Testing Library.

**Spec:** [2026-12-22-raffle-draw-mode-design.md](file:///d:/Wheel%20Spin/docs/superpowers/specs/2026-12-22-raffle-draw-mode-design.md)

## Global Constraints

- Next.js 14 (`'use client'` pages), React 18, TypeScript, Tailwind CSS, Vitest (`npx vitest run`), production build (`npm run build`).
- Windows PowerShell 5.1 shell: use `;` instead of `&&` when chaining commands.
- Dual adapter parity: every Raffle subscription and mutation MUST be implemented identically in both `FirebaseRealtimeAdapter` and `LocalBroadcastChannelAdapter` with `localStorage` caching.
- Backward compatibility: all 40 existing Vitest tests MUST keep passing; missing `config.activeMode` defaults to `'WHEEL'`.
- Storage budget: client-side image compression MUST cap uploaded images to `maxDimension = 800`, quality `0.8` (`image/webp` fallback `image/jpeg`), rejecting files `> 10MB`.
- No mobile `/play` interaction during `RAFFLE` mode; 1 winner per prize; no duplicate names within a single prize.
- All user-facing copy in Thai matching existing Game Show tone.

## Review Focus

1. **Messy Excel input (blank rows, extra internal/outer spaces, duplicate variants `"  คุณสมชาย  "` vs `"คุณสมชาย"`, and Thai/English header rows)** — importer must strip blanks, collapse spaces, auto-detect header row, and deduplicate cleanly (pinned in Task 1).
2. **Remaining active entries drop below `targetRound` after cross-prize disqualification** — `triggerRaffleSpin` from `IDLE` must return `false`, and `RaffleLiveTab` must show an amber warning + 1-click adjust button (pinned in Task 2 & Task 7).
3. **Concurrent `completeRaffleSpin` / `advanceRaffleFromElimination` calls from multiple open screens (Stage + Admin backup timer)** — atomic `spinId` check must execute strictly once without double-eliminating or duplicating history (pinned in Task 2).
4. **Rehearsal cycle: Prize 1 wins → cross-prize disqualify → Reset Prize 1 (or Reset All)** — disqualified participant must be restored to Prizes 2–4 automatically without re-importing Excel (pinned in Task 2).
5. **Mode switch during Wheel `COUNTDOWN` or right after Raffle `WINNER`** — switching `WHEEL` → `RAFFLE` during `COUNTDOWN` auto-pauses countdown (no phantom `AUTO` spin), and leaving `RAFFLE` after `WINNER` settles `raffleState.status` to `'IDLE'` so returning never replays Prize 1's winner modal (pinned in Task 2 & Task 4).

---

## File Map

- **Create:**
  - `src/lib/raffle-math.ts` — name normalization, active entry filtering, equal-angle slice conversion, uniform selection, target angle math.
  - `src/lib/excel-import.ts` — SheetJS `.xlsx`/`.xls`/`.csv` single-column parser, header detection, deduplication.
  - `src/lib/image-utils.ts` — client-side canvas image resize/compression to Base64 (`<= 800px`, `<= 10MB` guard).
  - `src/components/raffle/EliminationOverlay.tsx` — animated red strike-through elimination popup.
  - `src/components/raffle/RaffleWinnerModal.tsx` — grand celebration modal featuring large prize image + 5s cooldown + confetti.
  - `src/components/raffle/RaffleStageView.tsx` — full Raffle Stage experience (header + round badge, 560px wheel, prize preview card, eliminated list, auto-chain orchestration).
  - `src/components/admin/raffle/RaffleSetupTab.tsx` — multi-prize editor, compressed image upload, timing/round inputs, Excel/CSV importer with preview, manual add/search/delete, disqualified badges.
  - `src/components/admin/raffle/RaffleLiveTab.tsx` — local prize selector, explicit "แสดงรางวัลนี้บนจอใหญ่" publish button, Start/Pause/Reset/Reset-All controls, low-entry warning, Winner cross-prize disqualification card.
  - `src/components/admin/raffle/RaffleHistoryTab.tsx` — raffle winner log table + UTF-8 BOM CSV export + reset history.
  - Tests: `tests/raffle-utils.test.ts`, `tests/raffle-adapter.test.ts`, `tests/raffle-stage-view.test.tsx`, `tests/dual-mode-stage-play.test.tsx`, `tests/raffle-admin-setup.test.tsx`, `tests/raffle-admin-live.test.tsx`, `tests/raffle-admin-integration.test.tsx`.
- **Modify:**
  - `package.json` — add `xlsx`.
  - `src/types/game.ts` — add `AppGameMode`, `config.activeMode`, and Raffle types.
  - `src/lib/realtime/adapter.ts`, `local-adapter.ts`, `firebase-adapter.ts` — add isolated `raffle/` subscriptions, getters, mutations, and safe stage-switch helpers.
  - `src/hooks/useGameSync.ts` — expose raffle state, history, and actions.
  - `src/lib/audio/sound-engine.ts`, `src/hooks/useSoundEngine.ts` — add `playEliminationSfx`, `playFinalRoundAlert`.
  - `src/components/wheel/WheelCanvas.tsx` — add `hidePercentages`, `emptyMessage`, dense-slice adaptive typography (40–50 names), 28ms peg-tick throttle.
  - `src/app/globals.css` — add `@keyframes strikethroughSweep` & `.animate-strikethrough`.
  - `src/app/page.tsx` — dual-mode switching with persistent `<AudioControls />` and `WHEEL`-guarded countdown interval.
  - `src/app/play/page.tsx` — waiting screen lock during `RAFFLE` mode.
  - `src/components/admin/LiveControlTab.tsx` — optional off-stage guard banner when projector is on `RAFFLE`.
  - `src/app/admin/page.tsx` — Live Stage Status Banner, decoupled `adminViewMode` switcher, Raffle tabs, `+300ms` backup auto-chain timer.

---

### Task 1: Domain Types, Raffle Math, Excel Importer & Image Compression

**Files:**
- Modify: `package.json` (install `xlsx`)
- Modify: `src/types/game.ts`
- Create: `src/lib/raffle-math.ts`
- Create: `src/lib/excel-import.ts`
- Create: `src/lib/image-utils.ts`
- Test: `tests/raffle-utils.test.ts`

**Interfaces:**
- Consumes: `SliceItem` from `src/types/game.ts`; `calculateTargetAngle` from `src/lib/wheel-math.ts`.
- Produces:
  - Types in `src/types/game.ts`: `AppGameMode`, `RaffleEntry`, `RaffleWinner`, `RaffleDisqualification`, `RafflePrize`, `RaffleStatus`, `RaffleSpinData`, `RaffleState`, `RaffleHistoryLog`, and `GameConfig.activeMode?: AppGameMode`.
  - `src/lib/raffle-math.ts`:
    - `RAFFLE_WHEEL_PALETTE: string[]`
    - `normalizeParticipantName(name: string): string`
    - `getRemainingRaffleEntries(prize: RafflePrize): RaffleEntry[]`
    - `entriesToWheelSlices(entries: RaffleEntry[]): SliceItem[]`
    - `selectRandomRaffleEntry(entries: RaffleEntry[]): RaffleEntry`
    - `calculateRaffleTargetAngle(currentAngle: number, selectedEntryId: string, entries: RaffleEntry[], minRotations?: number): number`
  - `src/lib/excel-import.ts`:
    - `detectHeaderRow(firstCell: string): boolean`
    - `parseUniqueNames(rawRows: string[], skipFirstRow: boolean): { names: string[]; duplicateCount: number }`
    - `parseExcelBuffer(buffer: ArrayBuffer): { rawRows: string[]; detectedHeader: boolean }`
  - `src/lib/image-utils.ts`:
    - `MAX_IMAGE_FILE_BYTES: number` (`10 * 1024 * 1024`)
    - `compressImageToBase64(file: File, options?: { maxDimension?: number; quality?: number }): Promise<string>`

- [ ] **Step 1: Install `xlsx` dependency**

Run: `npm install xlsx`
Expected: `xlsx` added to `dependencies` in `package.json`, exits 0.

- [ ] **Step 2: Add Raffle types and `activeMode` to `src/types/game.ts`**

Add `AppGameMode = 'WHEEL' | 'RAFFLE'`, optional `activeMode?: AppGameMode` on `GameConfig`, and `RaffleEntry`, `RaffleWinner`, `RaffleDisqualification`, `RafflePrize`, `RaffleStatus`, `RaffleSpinData`, `RaffleState`, `RaffleHistoryLog` matching Spec Section 5.1 verbatim.

- [ ] **Step 3: Write failing tests in `tests/raffle-utils.test.ts`**

```ts
import { describe, it, expect, vi } from 'vitest';
import * as XLSX from 'xlsx';
import {
  normalizeParticipantName,
  getRemainingRaffleEntries,
  entriesToWheelSlices,
  selectRandomRaffleEntry,
  calculateRaffleTargetAngle,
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
      id: 'p1', name: 'Prize 1',
      entries: [{ id: 'e1', name: 'A' }, { id: 'e2', name: 'B' }, { id: 'e3', name: 'C' }],
      eliminatedIds: ['e1'],
      disqualifiedEntries: [{ entryId: 'e2', byPrizeId: 'p0', byPrizeName: 'Prize 0' }],
      targetRound: 1, spinDurationSec: 4, finalSpinDurationSec: 6, elimPauseSec: 2.5, winner: null,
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
});
```

- [ ] **Step 4: Run test to verify it fails**

Run: `npx vitest run tests/raffle-utils.test.ts`
Expected: FAIL (modules `raffle-math`, `excel-import`, `image-utils` not found).

- [ ] **Step 5: Implement `src/lib/raffle-math.ts`, `src/lib/excel-import.ts`, and `src/lib/image-utils.ts`**

- `src/lib/raffle-math.ts`: Define 8 high-contrast dark/rich game-show hex colors (`RAFFLE_WHEEL_PALETTE`), implement `normalizeParticipantName`, `getRemainingRaffleEntries`, `entriesToWheelSlices`, `selectRandomRaffleEntry`, and `calculateRaffleTargetAngle` delegating to `calculateTargetAngle` from `./wheel-math`.
- `src/lib/excel-import.ts`: Use `XLSX.read(buffer, { type: 'array' })` with `sheet_to_json(sheet, { header: 1, defval: '' })` extracting Column A trimmed non-empty strings; implement `detectHeaderRow` matching `ชื่อ`, `รายชื่อ`, `ชื่อ-นามสกุล`, `ชื่อ-สกุล`, `ผู้มีสิทธิ์`, `name`, `full name`, `fullname`; implement `parseUniqueNames` normalizing spaces via `normalizeParticipantName`.
- `src/lib/image-utils.ts`: Validate MIME type `file.type.startsWith('image/')` and `file.size <= MAX_IMAGE_FILE_BYTES`; load image via `FileReader` + `HTMLImageElement`, scale proportionally so `Math.max(w, h) <= maxDimension` (default `800`), draw to offscreen canvas, return `canvas.toDataURL('image/webp', quality)` (fallback `'image/jpeg'` if returned string does not start with `'data:image/webp'`).

- [ ] **Step 6: Run tests to verify they pass**

Run: `npx vitest run tests/raffle-utils.test.ts`
Expected: PASS (7/7 tests).

- [ ] **Step 7: Commit**

```powershell
git add package.json package-lock.json src/types/game.ts src/lib/raffle-math.ts src/lib/excel-import.ts src/lib/image-utils.ts tests/raffle-utils.test.ts ; git commit -m "feat: add Raffle Draw types, math, Excel importer, and image compression utilities"
```

---

### Task 2: Realtime Adapter Extensions (Local + Firebase) & `useGameSync` Hook

**Files:**
- Modify: `src/lib/realtime/adapter.ts`
- Modify: `src/lib/realtime/local-adapter.ts`
- Modify: `src/lib/realtime/firebase-adapter.ts`
- Modify: `src/hooks/useGameSync.ts`
- Test: `tests/raffle-adapter.test.ts`

**Interfaces:**
- Consumes: Raffle types from `src/types/game.ts`; helpers from `src/lib/raffle-math.ts`.
- Produces:
  - In `src/lib/realtime/adapter.ts`: `DEFAULT_RAFFLE_PRIZES` (4 starter prizes `raffle_prize_1`..`raffle_prize_4`), `DEFAULT_RAFFLE_STATE`, and `RealtimeAdapter` methods:
    - `subscribeRafflePrizes`, `subscribeRaffleState`, `subscribeRaffleHistory`
    - `getRafflePrizes`, `getRaffleState`, `getRaffleHistory`
    - `updateRafflePrizes(prizes: RafflePrize[]): Promise<void>`
    - `updateRaffleState(updates: Partial<RaffleState>): Promise<void>`
    - `triggerRaffleSpin(prizeId: string): Promise<boolean>`
    - `completeRaffleSpin(spinId: string): Promise<void>`
    - `advanceRaffleFromElimination(expectedSpinId: string): Promise<boolean>`
    - `pauseRaffle(): Promise<void>`
    - `resetRafflePrize(prizeId: string): Promise<void>`
    - `resetAllRafflePrizes(): Promise<void>`
    - `removeWinnerFromOtherPrizes(wonPrizeId: string): Promise<number>`
    - `resetRaffleHistory(): Promise<void>`
    - `switchStageToWheel(): Promise<void>`
    - `switchStageToRafflePrize(prizeId: string): Promise<void>`
  - In `src/hooks/useGameSync.ts`: exposes `rafflePrizes`, `raffleState`, `raffleHistory`, and all mutations above.

- [ ] **Step 1: Write failing tests in `tests/raffle-adapter.test.ts`**

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import { LocalBroadcastChannelAdapter } from '../src/lib/realtime/local-adapter';
import { RafflePrize } from '../src/types/game';

describe('Raffle Realtime Adapter', () => {
  let adapterA: LocalBroadcastChannelAdapter;
  let adapterB: LocalBroadcastChannelAdapter;

  const makePrizes = (): RafflePrize[] => [
    {
      id: 'rp1', name: 'รางวัลที่ 1',
      entries: [{ id: 'a1', name: 'คุณสมชาย' }, { id: 'a2', name: 'คุณสมหญิง' }, { id: 'a3', name: 'คุณอนันต์' }],
      eliminatedIds: [], disqualifiedEntries: [],
      targetRound: 3, spinDurationSec: 4, finalSpinDurationSec: 6, elimPauseSec: 2.5, winner: null,
    },
    {
      id: 'rp2', name: 'รางวัลที่ 2',
      entries: [{ id: 'b1', name: '  คุณสมชาย ' }, { id: 'b2', name: 'คุณสมหญิง' }, { id: 'b3', name: 'คุณอนันต์' }, { id: 'b4', name: 'คุณมานี' }],
      eliminatedIds: [], disqualifiedEntries: [],
      targetRound: 2, spinDurationSec: 4, finalSpinDurationSec: 6, elimPauseSec: 2.5, winner: null,
    },
  ];

  beforeEach(async () => {
    window.localStorage.clear();
    adapterA = new LocalBroadcastChannelAdapter('raffle_test_ch');
    adapterB = new LocalBroadcastChannelAdapter('raffle_test_ch');
    await adapterA.updateRafflePrizes(makePrizes());
  });

  it('rejects triggerRaffleSpin from IDLE when remaining entries < targetRound', async () => {
    const prizes = makePrizes();
    prizes[0].targetRound = 5; // only 3 entries
    await adapterA.updateRafflePrizes(prizes);
    expect(await adapterA.triggerRaffleSpin('rp1')).toBe(false);
  });

  it('runs a full 3-round elimination chain to WINNER and records history idempotently', async () => {
    expect(await adapterA.triggerRaffleSpin('rp1')).toBe(true);
    const s1 = adapterA.getRaffleState();
    expect(s1.status).toBe('SPINNING');
    expect(s1.currentRound).toBe(1);
    expect(s1.spinData?.isFinalRound).toBe(false);
    expect(s1.spinData?.durationMs).toBe(4000);

    // Duplicate complete calls from 2 screens must only eliminate once
    await Promise.all([
      adapterA.completeRaffleSpin(s1.spinData!.spinId),
      adapterB.completeRaffleSpin(s1.spinData!.spinId),
    ]);
    expect(adapterA.getRaffleState().status).toBe('ELIMINATING');
    expect(adapterA.getRafflePrizes()[0].eliminatedIds).toHaveLength(1);

    // Concurrent advance calls must only launch round 2 once
    const [advA, advB] = await Promise.all([
      adapterA.advanceRaffleFromElimination(s1.spinData!.spinId),
      adapterB.advanceRaffleFromElimination(s1.spinData!.spinId),
    ]);
    expect(advA !== advB).toBe(true);
    const s2 = adapterA.getRaffleState();
    expect(s2.currentRound).toBe(2);
    expect(s2.spinData?.isFinalRound).toBe(false);

    await adapterA.completeRaffleSpin(s2.spinData!.spinId);
    expect(adapterA.getRafflePrizes()[0].eliminatedIds).toHaveLength(2);

    await adapterA.advanceRaffleFromElimination(s2.spinData!.spinId);
    const s3 = adapterA.getRaffleState();
    expect(s3.currentRound).toBe(3);
    expect(s3.spinData?.isFinalRound).toBe(true);
    expect(s3.spinData?.durationMs).toBe(6000);

    await adapterA.completeRaffleSpin(s3.spinData!.spinId);
    expect(adapterA.getRaffleState().status).toBe('WINNER');
    expect(adapterA.getRafflePrizes()[0].winner?.name).toBe(s3.spinData!.selectedName);
    expect(adapterA.getRaffleHistory()).toHaveLength(1);
  });

  it('supports pauseRequested during SPINNING and immediate pause during ELIMINATING', async () => {
    await adapterA.triggerRaffleSpin('rp1');
    const spinId = adapterA.getRaffleState().spinData!.spinId;
    await adapterA.pauseRaffle();
    expect(adapterA.getRaffleState().pauseRequested).toBe(true);

    await adapterA.completeRaffleSpin(spinId);
    expect(adapterA.getRaffleState().status).toBe('PAUSED');
    expect(adapterA.getRaffleState().pauseRequested).toBe(false);
    // Advance must abort while PAUSED
    expect(await adapterA.advanceRaffleFromElimination(spinId)).toBe(false);
  });

  it('disqualifies winner non-destructively across unfinished prizes and restores on reset', async () => {
    // Win rp1 with targetRound 1 for deterministic quick win
    const prizes = makePrizes();
    prizes[0].targetRound = 1;
    await adapterA.updateRafflePrizes(prizes);
    await adapterA.triggerRaffleSpin('rp1');
    const spin = adapterA.getRaffleState().spinData!;
    await adapterA.completeRaffleSpin(spin.spinId);

    const updatedCount = await adapterA.removeWinnerFromOtherPrizes('rp1');
    expect(updatedCount).toBe(1);
    const rp2After = adapterA.getRafflePrizes().find(p => p.id === 'rp2')!;
    expect(rp2After.entries).toHaveLength(4); // original entries preserved!
    expect(rp2After.disqualifiedEntries).toHaveLength(1);
    expect(adapterA.getRafflePrizes()[0].winnerRemovedFromOthers).toBe(true);

    // Resetting rp1 restores rp2's disqualified participant (rehearsal safe)
    await adapterA.resetRafflePrize('rp1');
    expect(adapterA.getRafflePrizes()[0].winner).toBeNull();
    expect(adapterA.getRafflePrizes().find(p => p.id === 'rp2')!.disqualifiedEntries).toHaveLength(0);
  });

  it('safely auto-pauses WHEEL countdown when switching to RAFFLE and settles WINNER to IDLE when returning to WHEEL', async () => {
    await adapterA.updateGameState({
      status: 'COUNTDOWN',
      timerEndTimestamp: Date.now() + 25000,
      isPaused: false,
    });
    const slicesBefore = adapterA.getSlices();

    await adapterA.switchStageToRafflePrize('rp2');
    expect(adapterA.getConfig().activeMode).toBe('RAFFLE');
    expect(adapterA.getRaffleState().activePrizeId).toBe('rp2');
    expect(adapterA.getGameState().status).toBe('IDLE');
    expect(adapterA.getGameState().isPaused).toBe(true);
    expect(adapterA.getGameState().remainingSecWhenPaused).toBeGreaterThan(0);

    // Simulate WINNER in raffle, then switch back to WHEEL
    await adapterA.updateRaffleState({ status: 'WINNER' });
    await adapterA.switchStageToWheel();
    expect(adapterA.getConfig().activeMode).toBe('WHEEL');
    expect(adapterA.getRaffleState().status).toBe('IDLE');
    expect(adapterA.getSlices()).toEqual(slicesBefore);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/raffle-adapter.test.ts`
Expected: FAIL (raffle methods not defined on adapter).

- [ ] **Step 3: Extend `adapter.ts`, `local-adapter.ts`, `firebase-adapter.ts`, and `useGameSync.ts`**

- `src/lib/realtime/adapter.ts`: Add `DEFAULT_RAFFLE_PRIZES` (4 prizes `raffle_prize_1`..`4`), `DEFAULT_RAFFLE_STATE`, and the new interface methods.
- `src/lib/realtime/local-adapter.ts`: Extend `MessagePayload` with `'RAFFLE_PRIZES' | 'RAFFLE_STATE' | 'RAFFLE_HISTORY'`; persist under `wheel_raffle_prizes`, `wheel_raffle_state`, `wheel_raffle_history`; re-read storage before atomic CAS in `triggerRaffleSpin`, `completeRaffleSpin`, and `advanceRaffleFromElimination` so concurrent calls from two adapter instances execute strictly once; implement `pauseRaffle`, `resetRafflePrize`, `resetAllRafflePrizes`, `removeWinnerFromOtherPrizes`, `resetRaffleHistory`, `switchStageToWheel`, `switchStageToRafflePrize`.
- `src/lib/realtime/firebase-adapter.ts`: Subscribe to `raffle/prizes`, `raffle/state`, `raffle/history` (normalizing Firebase object/array snapshots and ensuring missing `entries`/`eliminatedIds`/`disqualifiedEntries` default to `[]`), cache in `localStorage` under `wheel_raffle_*`, and implement all raffle mutations using `runTransaction(ref(this.db, 'raffle/state'), ...)` for `triggerRaffleSpin`, `completeRaffleSpin`, and `advanceRaffleFromElimination`.
- `src/hooks/useGameSync.ts`: Subscribe to `rafflePrizes`, `raffleState`, `raffleHistory` and expose memoized callbacks for all new mutations.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/raffle-adapter.test.ts tests/realtime-adapter.test.ts tests/e2e-sync.test.ts`
Expected: PASS (all raffle + existing adapter tests pass).

- [ ] **Step 5: Commit**

```powershell
git add src/lib/realtime/adapter.ts src/lib/realtime/local-adapter.ts src/lib/realtime/firebase-adapter.ts src/hooks/useGameSync.ts tests/raffle-adapter.test.ts ; git commit -m "feat: add isolated raffle realtime sync, atomic auto-chain, and safe mode switching to adapters"
```

---

### Task 3: SoundEngine Raffle SFX & Dense-Slice `WheelCanvas` Adaptation

**Files:**
- Modify: `src/lib/audio/sound-engine.ts`
- Modify: `src/hooks/useSoundEngine.ts`
- Modify: `src/components/wheel/WheelCanvas.tsx`
- Test: `tests/sound-engine.test.ts`, `tests/wheel-canvas.test.tsx`

**Interfaces:**
- Consumes: `SliceItem`, `SpinData` from `src/types/game.ts`.
- Produces:
  - `SoundEngine.playEliminationSfx(): void` and `SoundEngine.playFinalRoundAlert(): void` (also exposed via `useSoundEngine()`).
  - `WheelCanvas` optional props: `hidePercentages?: boolean`, `emptyMessage?: string` (defaults preserve existing Wheel Spin behavior).

- [ ] **Step 1: Add failing tests to `tests/sound-engine.test.ts` and `tests/wheel-canvas.test.tsx`**

In `tests/sound-engine.test.ts`:
- Test `playEliminationSfx()` creates oscillators when unlocked and is a no-op when muted.
- Test `playFinalRoundAlert()` schedules rising chime oscillators when unlocked.

In `tests/wheel-canvas.test.tsx`:
- Test `<WheelCanvas slices={50Slices} spinData={null} hidePercentages={true} emptyMessage="ยังไม่มีรายชื่อผู้มีสิทธิ์" />` renders without error and does not draw `(%` subtext when `hidePercentages` is true.
- Test empty slices renders custom `emptyMessage`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/sound-engine.test.ts tests/wheel-canvas.test.tsx`
Expected: FAIL (`playEliminationSfx` / `playFinalRoundAlert` not defined, `hidePercentages` / `emptyMessage` not handled).

- [ ] **Step 3: Implement SFX in `sound-engine.ts` + `useSoundEngine.ts` and dense-slice rendering in `WheelCanvas.tsx`**

- `src/lib/audio/sound-engine.ts`: Implement `playEliminationSfx()` (0.28s descending dual-tone sawtooth+triangle 320Hz → 110Hz) and `playFinalRoundAlert()` (4-note rising chime A4/C#5/E5/A5). Expose both from `useSoundEngine.ts`.
- `src/components/wheel/WheelCanvas.tsx`:
  - Add `hidePercentages = false` and `emptyMessage = 'ไม่มีรายการรางวัล'`.
  - Adaptive slice styling: for `arcSpan >= 25°` keep existing centered `bold 15px`; for `12° <= arcSpan < 25°` right-align at `wheelRadius - 14`, `bold 12px`, `lineWidth = 1.5`, max 16 chars; for `arcSpan < 12°` right-align at `wheelRadius - 10`, `bold 10px` (`9px` if `< 8°`), `lineWidth = 1`, max 14 chars with `…`.
  - Only draw `(${slice.percentage}%)` when `!hidePercentages && slice.arcSpan >= 28`.
  - Throttle `onPegTick` via `lastPegTickTimeRef` with `28ms` minimum interval.
  - Clean up redundant lines 446–459 after `ctx.restore()` in pointer drawing so canvas state stack stays balanced.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/sound-engine.test.ts tests/wheel-canvas.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/lib/audio/sound-engine.ts src/hooks/useSoundEngine.ts src/components/wheel/WheelCanvas.tsx tests/sound-engine.test.ts tests/wheel-canvas.test.tsx ; git commit -m "feat: add raffle audio SFX and dense 50-slice rendering support to WheelCanvas"
```

---

### Task 4: Raffle Stage UI Components (`EliminationOverlay`, `RaffleWinnerModal`, `RaffleStageView`)

**Files:**
- Modify: `src/app/globals.css`
- Create: `src/components/raffle/EliminationOverlay.tsx`
- Create: `src/components/raffle/RaffleWinnerModal.tsx`
- Create: `src/components/raffle/RaffleStageView.tsx`
- Test: `tests/raffle-stage-view.test.tsx`

**Interfaces:**
- Consumes: `RafflePrize`, `RaffleState` from `src/types/game.ts`; `entriesToWheelSlices`, `getRemainingRaffleEntries` from `src/lib/raffle-math.ts`; `WheelCanvas` from `src/components/wheel/WheelCanvas.tsx`; `useSoundEngine` from `src/hooks/useSoundEngine.ts`.
- Produces:
  - `EliminationOverlay({ isOpen, name, round, targetRound })`
  - `RaffleWinnerModal({ isOpen, winnerName, prizeName, prizeImageUrl, winningRound, onClose })`
  - `RaffleStageView({ gameTitle, logoUrl, prizes, raffleState, onCompleteSpin, onAdvanceFromElimination })`

- [ ] **Step 1: Add strike-through keyframe animation to `src/app/globals.css`**

Add `@keyframes strikethroughSweep { from { transform: scaleX(0); } to { transform: scaleX(1); } }` and utility class `.animate-strikethrough` (`transform-origin: left center; animation: strikethroughSweep 0.4s cubic-bezier(0.22, 1, 0.36, 1) forwards;`).

- [ ] **Step 2: Write failing tests in `tests/raffle-stage-view.test.tsx`**

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render } from '@testing-library/react';
import { EliminationOverlay } from '../src/components/raffle/EliminationOverlay';
import { RaffleWinnerModal } from '../src/components/raffle/RaffleWinnerModal';
import { RaffleStageView } from '../src/components/raffle/RaffleStageView';
import { RafflePrize, RaffleState } from '../src/types/game';

vi.mock('canvas-confetti', () => ({ default: vi.fn() }));
vi.mock('../src/hooks/useSoundEngine', () => ({
  useSoundEngine: () => ({
    playPegTick: vi.fn(),
    playEliminationSfx: vi.fn(),
    playFinalRoundAlert: vi.fn(),
    playFanfare: vi.fn(),
  }),
}));

describe('Raffle Stage Components', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('EliminationOverlay displays round number and eliminated name with strike-through bar', () => {
    const { getByText, getByTestId } = render(
      <EliminationOverlay isOpen={true} name="คุณสมชาย" round={3} targetRound={10} />
    );
    expect(getByText(/รอบที่ 3/)).toBeDefined();
    expect(getByText('คุณสมชาย')).toBeDefined();
    expect(getByTestId('strikethrough-bar')).toBeDefined();
  });

  it('RaffleWinnerModal displays large prize image, winner name, and 5s close cooldown', () => {
    const { getByText, getByAltText, getByRole } = render(
      <RaffleWinnerModal
        isOpen={true}
        winnerName="คุณสมหญิง"
        prizeName="ทองคำ 1 บาท"
        prizeImageUrl="data:image/webp;base64,AAAA"
        winningRound={10}
        onClose={vi.fn()}
      />
    );
    expect(getByText('คุณสมหญิง')).toBeDefined();
    expect(getByText('ทองคำ 1 บาท')).toBeDefined();
    const img = getByAltText('ทองคำ 1 บาท') as HTMLImageElement;
    expect(img.src).toContain('data:image/webp');
    const closeBtn = getByRole('button', { name: /ปิดได้ใน 5 วิ/i }) as HTMLButtonElement;
    expect(closeBtn.disabled).toBe(true);
  });

  it('RaffleStageView shows final round alert badge, eliminated list, and quiet completed banner when returning to won prize in IDLE', () => {
    const prize: RafflePrize = {
      id: 'rp1', name: 'iPhone 16 Pro', imageUrl: 'data:image/webp;base64,BBBB',
      entries: [{ id: 'e1', name: 'คุณเอ' }, { id: 'e2', name: 'คุณบี' }],
      eliminatedIds: ['e1'], disqualifiedEntries: [],
      targetRound: 2, spinDurationSec: 4, finalSpinDurationSec: 6, elimPauseSec: 2.5,
      winner: { entryId: 'e2', name: 'คุณบี', round: 2, wonAt: Date.now() },
    };
    const idleState: RaffleState = {
      activePrizeId: 'rp1', status: 'IDLE', currentRound: 1, spinData: null, lastEliminated: null,
    };

    const { getByText, queryByText } = render(
      <RaffleStageView
        gameTitle="LUCKY SHOW"
        prizes={[prize]}
        raffleState={idleState}
        onCompleteSpin={vi.fn()}
        onAdvanceFromElimination={vi.fn()}
      />
    );
    expect(getByText(/จับรางวัลเสร็จสิ้นแล้ว/i)).toBeDefined();
    expect(getByText('คุณเอ')).toBeDefined();
    // Should NOT replay grand Winner modal when status is IDLE
    expect(queryByText(/ปิดได้ใน/i)).toBeNull();
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run tests/raffle-stage-view.test.tsx`
Expected: FAIL (components do not exist yet).

- [ ] **Step 4: Implement `EliminationOverlay.tsx`, `RaffleWinnerModal.tsx`, and `RaffleStageView.tsx`**

- `EliminationOverlay.tsx`: Centered modal overlay over the wheel with `"รอบที่ {round} / {targetRound} — ถูกคัดออก!"`, large participant name, and `<span data-testid="strikethrough-bar" className="... animate-strikethrough" />`.
- `RaffleWinnerModal.tsx`: Reuses `WinnerModal` 5-second cooldown + `canvas-confetti` fireworks pattern, showcasing a large golden-framed prize image (`max-h-64 w-auto object-contain rounded-2xl`) above/beside Winner Name & Prize Title.
- `RaffleStageView.tsx`:
  - Renders Header (golden `gameTitle` + active prize badge + `"รอบที่ X / N"` pill turning pulsing bright gold `"🔥 รอบตัดสิน! (รอบที่ N / N)"` on final round).
  - Maps `remainingEntries` via `entriesToWheelSlices` and adapts `raffleState.spinData` to `WheelCanvas`'s `SpinData` shape (`hidePercentages={true}`, `emptyMessage="ยังไม่มีรายชื่อผู้มีสิทธิ์"`, `size={560}`).
  - Right info column: Prize Preview Card (thumbnail, name, remaining count, target round, plus quiet completed banner `"รางวัลนี้จับเสร็จสิ้นแล้ว — ผู้โชคดี: ..."` when `status === 'IDLE' && prize.winner`) and Eliminated Names Card (`#1`, `#2`, ... with red strike-through).
  - Schedules `onAdvanceFromElimination(spinData.spinId)` after `Math.max(0, prize.elimPauseSec * 1000 - elapsed)` when `status === 'ELIMINATING'`, plays `playEliminationSfx` once per eliminated `spinId`, plays `playFinalRoundAlert` once on final round start, plays `playFanfare` on `WINNER`, and supports local modal dismissal via `localStorage.getItem('raffle_dismissed_spin_id')`.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run tests/raffle-stage-view.test.tsx`
Expected: PASS (3/3 tests).

- [ ] **Step 6: Commit**

```powershell
git add src/app/globals.css src/components/raffle/EliminationOverlay.tsx src/components/raffle/RaffleWinnerModal.tsx src/components/raffle/RaffleStageView.tsx tests/raffle-stage-view.test.tsx ; git commit -m "feat: implement RaffleStageView, EliminationOverlay, and large-image RaffleWinnerModal"
```

---

### Task 5: Dual-Mode Stage Page (`/`) & Mobile Player Waiting Lock (`/play`)

**Files:**
- Modify: `src/app/page.tsx`
- Modify: `src/app/play/page.tsx`
- Test: `tests/dual-mode-stage-play.test.tsx`

**Interfaces:**
- Consumes: `useGameSync()` (`config.activeMode`, `rafflePrizes`, `raffleState`, `completeRaffleSpin`, `advanceRaffleFromElimination`); `RaffleStageView`.
- Produces: Seamless dual-mode `/` keeping `<AudioControls />` mounted across switches, and `/play` waiting lock during `RAFFLE` mode.

- [ ] **Step 1: Write failing tests in `tests/dual-mode-stage-play.test.tsx`**

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render } from '@testing-library/react';

const mockSyncState = {
  config: { gameTitle: 'SHOW', timerDurationSec: 60, activeMode: 'WHEEL' as 'WHEEL' | 'RAFFLE', bgmTrack: 'arcade_gold' },
  gameState: { status: 'IDLE', activePlayerId: 'p1', isHoldManual: false, timerEndTimestamp: 0, remainingSecWhenPaused: 60, spinData: null },
  slices: [{ id: 's1', label: 'ทอง', color: '#FFD700', percentage: 100, stock: -1, wonCount: 0 }],
  players: [{ id: 'p1', name: 'คุณสมชาย' }],
  rafflePrizes: [{
    id: 'rp1', name: 'รางวัลพิเศษ 1', entries: [{ id: 'e1', name: 'คุณเอ' }],
    eliminatedIds: [], disqualifiedEntries: [], targetRound: 1,
    spinDurationSec: 4, finalSpinDurationSec: 6, elimPauseSec: 2.5, winner: null,
  }],
  raffleState: { activePrizeId: 'rp1', status: 'IDLE', currentRound: 0, spinData: null, lastEliminated: null },
  triggerSpin: vi.fn(),
  completeSpin: vi.fn(),
  updateGameState: vi.fn(),
  completeRaffleSpin: vi.fn(),
  advanceRaffleFromElimination: vi.fn(),
  isReady: true,
};

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../src/hooks/useGameSync', () => ({ useGameSync: () => mockSyncState }));
vi.mock('../src/hooks/useSoundEngine', () => ({
  useSoundEngine: () => ({
    isReady: true, isMuted: false, volume: 0.8, isBgmPlaying: false,
    unlockAudio: vi.fn(), setMuted: vi.fn(), setVolume: vi.fn(), startBGM: vi.fn(), stopBGM: vi.fn(),
    playPegTick: vi.fn(), playCountdownBeep: vi.fn(), playFanfare: vi.fn(),
    playEliminationSfx: vi.fn(), playFinalRoundAlert: vi.fn(),
  }),
}));

import StagePage from '../src/app/page';
import PlayerPage from '../src/app/play/page';

describe('Dual-Mode Stage & Mobile Player Lock', () => {
  beforeEach(() => {
    window.localStorage.setItem('wheel_selected_player_id', 'p1');
    mockSyncState.config.activeMode = 'WHEEL';
  });

  it('switches StagePage between WHEEL and RAFFLE in-place while keeping AudioControls mounted', () => {
    const { rerender, getByText } = render(<StagePage />);
    expect(getByText(/จอมือถือผู้เล่น/i)).toBeDefined();

    mockSyncState.config.activeMode = 'RAFFLE';
    rerender(<StagePage />);
    expect(getByText('รางวัลพิเศษ 1')).toBeDefined();
  });

  it('locks PlayerPage (/play) into waiting screen during RAFFLE mode and hides SPIN button', () => {
    mockSyncState.config.activeMode = 'RAFFLE';
    const { getByText, queryByRole } = render(<PlayerPage />);
    expect(getByText(/กำลังอยู่ในช่วงจับฉลากรางวัลพิเศษ/i)).toBeDefined();
    expect(queryByRole('button', { name: /กดหมุน|SPIN/i })).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/dual-mode-stage-play.test.tsx`
Expected: FAIL (`StagePage` does not switch to `RaffleStageView`, `PlayerPage` still renders `SpinButton`).

- [ ] **Step 3: Update `src/app/page.tsx` and `src/app/play/page.tsx`**

- `src/app/page.tsx`: Read `const activeMode = config.activeMode || 'WHEEL'`; guard the Wheel countdown `useEffect` so it returns early when `activeMode !== 'WHEEL'`; render either the existing Wheel UI or `<RaffleStageView />` inside the shared `<main>` wrapper so background flares, `<AudioControls />`, and footer stay mounted without unmount/remount.
- `src/app/play/page.tsx`: When `config.activeMode === 'RAFFLE'`, render the waiting card (`"กำลังอยู่ในช่วงจับฉลากรางวัลพิเศษ"`, `"รอบนี้ควบคุมโดยทีมงาน — สามารถรับชมการลุ้นรางวัลได้ที่หน้าจอหลัก"`, and `<Link href="/">ดูจอแสดงผลหลัก</Link>`), skipping auto-redirect & `<SpinButton />`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/dual-mode-stage-play.test.tsx tests/player-page-redirect.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/app/page.tsx src/app/play/page.tsx tests/dual-mode-stage-play.test.tsx ; git commit -m "feat: wire dual-mode Stage switching and mobile player waiting lock during Raffle mode"
```

---

### Task 6: Admin Raffle Setup & History Tabs (`RaffleSetupTab`, `RaffleHistoryTab`)

**Files:**
- Create: `src/components/admin/raffle/RaffleSetupTab.tsx`
- Create: `src/components/admin/raffle/RaffleHistoryTab.tsx`
- Test: `tests/raffle-admin-setup.test.tsx`

**Interfaces:**
- Consumes: `RafflePrize`, `RaffleHistoryLog` from `src/types/game.ts`; `parseExcelBuffer`, `parseUniqueNames` from `src/lib/excel-import.ts`; `compressImageToBase64` from `src/lib/image-utils.ts`; `normalizeParticipantName` from `src/lib/raffle-math.ts`.
- Produces:
  - `RaffleSetupTab({ prizes, onUpdatePrizes })`
  - `RaffleHistoryTab({ history, onResetHistory })`

- [ ] **Step 1: Write failing tests in `tests/raffle-admin-setup.test.tsx`**

```tsx
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, fireEvent } from '@testing-library/react';
import { RaffleSetupTab } from '../src/components/admin/raffle/RaffleSetupTab';
import { RaffleHistoryTab } from '../src/components/admin/raffle/RaffleHistoryTab';
import { RafflePrize, RaffleHistoryLog } from '../src/types/game';

describe('Admin Raffle Setup & History Tabs', () => {
  const samplePrizes: RafflePrize[] = [
    {
      id: 'rp1', name: 'รางวัลที่ 1', imageUrl: '',
      entries: [
        { id: 'e1', name: 'คุณสมชาย' },
        { id: 'e2', name: 'คุณสมหญิง' },
      ],
      eliminatedIds: [],
      disqualifiedEntries: [{ entryId: 'e1', byPrizeId: 'rp0', byPrizeName: 'รางวัลพิเศษ' }],
      targetRound: 10, spinDurationSec: 4, finalSpinDurationSec: 6, elimPauseSec: 2.5, winner: null,
    },
  ];

  it('adds a new prize and manually adds deduplicated multi-line names', () => {
    const onUpdatePrizes = vi.fn();
    const { getByRole, getByPlaceholderText, getByText } = render(
      <RaffleSetupTab prizes={samplePrizes} onUpdatePrizes={onUpdatePrizes} />
    );

    // Shows disqualified badge on e1
    expect(getByText(/ตัดสิทธิ์จาก.*รางวัลพิเศษ/i)).toBeDefined();

    // Add new prize
    fireEvent.click(getByRole('button', { name: /เพิ่มรางวัล/i }));
    expect(onUpdatePrizes).toHaveBeenCalled();
    expect(onUpdatePrizes.mock.calls[0][0]).toHaveLength(2);

    // Manual add (with duplicate "คุณสมชาย" ignored)
    const textarea = getByPlaceholderText(/พิมพ์ชื่อหรือวางรายชื่อ/i);
    fireEvent.change(textarea, { target: { value: 'คุณสมชาย\nคุณอนันต์\nคุณมานี' } });
    fireEvent.click(getByRole('button', { name: /เพิ่มรายชื่อ/i }));
    const updatedList = onUpdatePrizes.mock.calls[1][0][0].entries;
    expect(updatedList.map((e: { name: string }) => e.name)).toEqual(['คุณสมชาย', 'คุณสมหญิง', 'คุณอนันต์', 'คุณมานี']);
  });

  it('renders RaffleHistoryTab logs and supports reset', () => {
    const onReset = vi.fn();
    const logs: RaffleHistoryLog[] = [
      { id: 'h1', prizeId: 'rp1', prizeName: 'ทองคำ', winnerName: 'คุณสมหญิง', totalEntries: 50, winningRound: 10, timestamp: Date.now() },
    ];
    const { getByText, getByRole } = render(
      <RaffleHistoryTab history={logs} onResetHistory={onReset} />
    );
    expect(getByText('ทองคำ')).toBeDefined();
    expect(getByText('คุณสมหญิง')).toBeDefined();
    expect(getByRole('button', { name: /Export CSV/i })).toBeDefined();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/raffle-admin-setup.test.tsx`
Expected: FAIL (components not found).

- [ ] **Step 3: Implement `RaffleSetupTab.tsx` and `RaffleHistoryTab.tsx`**

- `RaffleSetupTab.tsx`: Master-detail layout (left/top prize selector list with `+ เพิ่มรางวัลใหม่` + delete prize button; right/main prize editor):
  - Prize name, URL + file upload (`compressImageToBase64`) with preview, compressed KB size indicator, and remove button.
  - Timing/round inputs (`targetRound`, `spinDurationSec`, `finalSpinDurationSec`, `elimPauseSec`).
  - Excel/CSV upload (`accept=".xlsx,.xls,.csv"`) → inline preview panel showing count, duplicate count removed, `"ข้ามแถวแรก (หัวตาราง)"` checkbox, and `แทนที่รายชื่อเดิม (Replace)` / `เพิ่มต่อท้าย (Append)` buttons.
  - Manual multi-line name input (`พิมพ์ชื่อหรือวางรายชื่อ 1 บรรทัดต่อ 1 ชื่อ`) with automatic deduplication against existing entries.
  - Search filter + scrollable participant list displaying `"ตัดสิทธิ์จาก: [byPrizeName]"` badge when disqualified, individual delete button, and `"ล้างรายชื่อทั้งหมด"`.
- `RaffleHistoryTab.tsx`: Responsive table of Raffle winners (`รางวัล`, `ผู้โชคดี`, `รอบที่ชนะ`, `จำนวนผู้มีสิทธิ์`, `เวลา`) with UTF-8 BOM CSV download and Reset History button (with `window.confirm`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/raffle-admin-setup.test.tsx`
Expected: PASS (2/2 tests).

- [ ] **Step 5: Commit**

```powershell
git add src/components/admin/raffle/RaffleSetupTab.tsx src/components/admin/raffle/RaffleHistoryTab.tsx tests/raffle-admin-setup.test.tsx ; git commit -m "feat: add Admin RaffleSetupTab (Excel import, compressed images) and RaffleHistoryTab"
```

---

### Task 7: Admin Raffle Live Control Tab (`RaffleLiveTab`)

**Files:**
- Create: `src/components/admin/raffle/RaffleLiveTab.tsx`
- Test: `tests/raffle-admin-live.test.tsx`

**Interfaces:**
- Consumes: `RafflePrize`, `RaffleState`, `AppGameMode` from `src/types/game.ts`; `getRemainingRaffleEntries`, `normalizeParticipantName` from `src/lib/raffle-math.ts`.
- Produces:
  - `RaffleLiveTab({ prizes, raffleState, liveStageMode, isStageSwitchLocked, onPublishPrizeToStage, onTriggerSpin, onPauseRaffle, onResetPrize, onResetAllPrizes, onRemoveWinnerFromOthers, onAdjustTargetRound })`

- [ ] **Step 1: Write failing tests in `tests/raffle-admin-live.test.tsx`**

```tsx
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, fireEvent } from '@testing-library/react';
import { RaffleLiveTab } from '../src/components/admin/raffle/RaffleLiveTab';
import { RafflePrize, RaffleState } from '../src/types/game';

describe('Admin RaffleLiveTab', () => {
  const makePrizes = (): RafflePrize[] => [
    {
      id: 'rp1', name: 'รางวัลที่ 1', imageUrl: '',
      entries: [{ id: 'e1', name: 'คุณสมชาย' }, { id: 'e2', name: 'คุณสมหญิง' }],
      eliminatedIds: [], disqualifiedEntries: [],
      targetRound: 5, spinDurationSec: 4, finalSpinDurationSec: 6, elimPauseSec: 2.5, winner: null,
    },
    {
      id: 'rp2', name: 'รางวัลที่ 2', imageUrl: '',
      entries: [{ id: 'b1', name: 'คุณสมชาย' }, { id: 'b2', name: 'คุณอนันต์' }],
      eliminatedIds: [], disqualifiedEntries: [],
      targetRound: 2, spinDurationSec: 4, finalSpinDurationSec: 6, elimPauseSec: 2.5, winner: null,
    },
  ];

  const idleState: RaffleState = {
    activePrizeId: 'rp1', status: 'IDLE', currentRound: 0, spinData: null, lastEliminated: null,
  };

  it('disables Start when selected prize is not currently live on stage and publishes on click', () => {
    const onPublish = vi.fn();
    const { getByRole } = render(
      <RaffleLiveTab
        prizes={makePrizes()}
        raffleState={idleState}
        liveStageMode="WHEEL"
        isStageSwitchLocked={false}
        onPublishPrizeToStage={onPublish}
        onTriggerSpin={vi.fn()}
        onPauseRaffle={vi.fn()}
        onResetPrize={vi.fn()}
        onResetAllPrizes={vi.fn()}
        onRemoveWinnerFromOthers={vi.fn()}
        onAdjustTargetRound={vi.fn()}
      />
    );
    const startBtn = getByRole('button', { name: /เริ่มจับรางวัล/i }) as HTMLButtonElement;
    expect(startBtn.disabled).toBe(true);

    const publishBtn = getByRole('button', { name: /แสดงรางวัลนี้บนจอใหญ่/i });
    fireEvent.click(publishBtn);
    expect(onPublish).toHaveBeenCalledWith('rp1');
  });

  it('shows low-entry warning when remaining < targetRound and adjusts targetRound in 1 click', () => {
    const onAdjust = vi.fn();
    const { getByText, getByRole } = render(
      <RaffleLiveTab
        prizes={makePrizes()}
        raffleState={idleState}
        liveStageMode="RAFFLE"
        isStageSwitchLocked={false}
        onPublishPrizeToStage={vi.fn()}
        onTriggerSpin={vi.fn()}
        onPauseRaffle={vi.fn()}
        onResetPrize={vi.fn()}
        onResetAllPrizes={vi.fn()}
        onRemoveWinnerFromOthers={vi.fn()}
        onAdjustTargetRound={onAdjust}
      />
    );
    expect(getByText(/น้อยกว่ารอบตัดสินที่ตั้งไว้/i)).toBeDefined();
    fireEvent.click(getByRole('button', { name: /ปรับรอบตัดสินเป็นรอบที่ 2/i }));
    expect(onAdjust).toHaveBeenCalledWith('rp1', 2);
  });

  it('shows winner disqualification card matching unfinished prizes and invokes callback', () => {
    const prizes = makePrizes();
    prizes[0].targetRound = 2;
    prizes[0].winner = { entryId: 'e1', name: 'คุณสมชาย', round: 2, wonAt: Date.now() };
    const onDisqualify = vi.fn();

    const { getByText, getByRole } = render(
      <RaffleLiveTab
        prizes={prizes}
        raffleState={{ ...idleState, status: 'WINNER', currentRound: 2 }}
        liveStageMode="RAFFLE"
        isStageSwitchLocked={false}
        onPublishPrizeToStage={vi.fn()}
        onTriggerSpin={vi.fn()}
        onPauseRaffle={vi.fn()}
        onResetPrize={vi.fn()}
        onResetAllPrizes={vi.fn()}
        onRemoveWinnerFromOthers={onDisqualify}
        onAdjustTargetRound={vi.fn()}
      />
    );
    expect(getByText(/พบชื่อ.*คุณสมชาย.*ในอีก 1 รางวัล/i)).toBeDefined();
    fireEvent.click(getByRole('button', { name: /ลบชื่อผู้ชนะออกจากรางวัลอื่น/i }));
    expect(onDisqualify).toHaveBeenCalledWith('rp1');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/raffle-admin-live.test.tsx`
Expected: FAIL (component not found).

- [ ] **Step 3: Implement `src/components/admin/raffle/RaffleLiveTab.tsx`**

Implement local `selectedPrizeId` state (initialized to `raffleState.activePrizeId || prizes[0]?.id`) so clicking prize cards lets Admin inspect/manage any prize offline without altering the projector; compute `isSelectedLiveOnStage = liveStageMode === 'RAFFLE' && raffleState.activePrizeId === selectedPrize.id`; render all controls, warnings, pauseRequested indicator, Reset Prize / Reset All Prizes buttons (with `window.confirm`), Winner cross-prize disqualification card scanning all unfinished prizes (`p.id !== selectedPrize.id && !p.winner`), and live eliminated names preview.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/raffle-admin-live.test.tsx`
Expected: PASS (3/3 tests).

- [ ] **Step 5: Commit**

```powershell
git add src/components/admin/raffle/RaffleLiveTab.tsx tests/raffle-admin-live.test.tsx ; git commit -m "feat: implement Admin RaffleLiveTab with stage-publish guard, pause/reset, and cross-prize disqualification"
```

---

### Task 8: Admin Dual-Mode Integration (`/admin`), Backup Auto-Chain Timer & Full Verification

**Files:**
- Modify: `src/components/admin/LiveControlTab.tsx`
- Modify: `src/app/admin/page.tsx`
- Test: `tests/raffle-admin-integration.test.tsx`

**Interfaces:**
- Consumes: `useGameSync()`, `RaffleLiveTab`, `RaffleSetupTab`, `RaffleHistoryTab`, `LiveControlTab`.
- Produces: Complete dual-mode `/admin` console with Live Stage Status Banner, decoupled `adminViewMode`, off-stage guard on `LiveControlTab`, and `+300ms` backup orchestration timers for Raffle `SPINNING`/`ELIMINATING`.

- [ ] **Step 1: Write failing tests in `tests/raffle-admin-integration.test.tsx`**

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, fireEvent } from '@testing-library/react';

const mockSwitchStageToWheel = vi.fn();
const mockSwitchStageToRafflePrize = vi.fn();

const mockSync = {
  config: { gameTitle: 'SHOW', timerDurationSec: 60, activeMode: 'WHEEL' as 'WHEEL' | 'RAFFLE', bgmTrack: 'arcade_gold' },
  gameState: { status: 'IDLE', activePlayerId: 'p1', isHoldManual: false, timerEndTimestamp: 0, remainingSecWhenPaused: 60, spinData: null },
  slices: [{ id: 's1', label: 'A', color: '#111', percentage: 100, stock: -1, wonCount: 0 }],
  players: [{ id: 'p1', name: 'คุณสมชาย' }],
  history: [],
  rafflePrizes: [{
    id: 'rp1', name: 'รางวัลที่ 1', entries: [{ id: 'e1', name: 'คุณเอ' }],
    eliminatedIds: [], disqualifiedEntries: [], targetRound: 1,
    spinDurationSec: 4, finalSpinDurationSec: 6, elimPauseSec: 2.5, winner: null,
  }],
  raffleState: { activePrizeId: 'rp1', status: 'IDLE', currentRound: 0, spinData: null, lastEliminated: null },
  raffleHistory: [],
  isFirebase: false,
  isReady: true,
  updateConfig: vi.fn(),
  updateGameState: vi.fn(),
  updateSlices: vi.fn(),
  updatePlayers: vi.fn(),
  triggerSpin: vi.fn(),
  resetStats: vi.fn(),
  updateRafflePrizes: vi.fn(),
  updateRaffleState: vi.fn(),
  triggerRaffleSpin: vi.fn(),
  completeRaffleSpin: vi.fn(),
  advanceRaffleFromElimination: vi.fn(),
  pauseRaffle: vi.fn(),
  resetRafflePrize: vi.fn(),
  resetAllRafflePrizes: vi.fn(),
  removeWinnerFromOtherPrizes: vi.fn(),
  resetRaffleHistory: vi.fn(),
  switchStageToWheel: mockSwitchStageToWheel,
  switchStageToRafflePrize: mockSwitchStageToRafflePrize,
};

vi.mock('../src/hooks/useGameSync', () => ({ useGameSync: () => mockSync }));

import AdminPage from '../src/app/admin/page';

describe('AdminPage Dual-Mode Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.setItem('wheel_admin_authenticated', 'true');
    mockSync.config.activeMode = 'WHEEL';
    mockSync.gameState.status = 'IDLE';
    mockSync.raffleState.status = 'IDLE';
  });

  it('switches adminViewMode to RAFFLE offline without changing live stage mode', () => {
    const { getByRole, getByText } = render(<AdminPage />);
    expect(getByText(/กำลังแสดงบนจอใหญ่.*โหมดวงล้อเดิม/i)).toBeDefined();

    fireEvent.click(getByRole('button', { name: /จัดการโหมดจับฉลากรางวัล/i }));
    expect(mockSwitchStageToRafflePrize).not.toHaveBeenCalled();
    expect(getByText(/1\. ควบคุมการจับฉลาก/i)).toBeDefined();
  });

  it('locks stage switch buttons while raffle is ELIMINATING or SPINNING', () => {
    mockSync.config.activeMode = 'RAFFLE';
    mockSync.raffleState.status = 'ELIMINATING';
    const { getByRole } = render(<AdminPage />);
    const toWheelBtn = getByRole('button', { name: /นำวงล้อเดิมขึ้นจอใหญ่/i }) as HTMLButtonElement;
    expect(toWheelBtn.disabled).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/raffle-admin-integration.test.tsx`
Expected: FAIL (Live Stage banner and `adminViewMode` switcher not implemented yet).

- [ ] **Step 3: Update `src/components/admin/LiveControlTab.tsx` and `src/app/admin/page.tsx`**

- `src/components/admin/LiveControlTab.tsx`: Add optional props `isStageInWheelMode?: boolean` (default `true`) and `onSwitchStageToWheel?: () => void`; when `!isStageInWheelMode`, show an info banner `"จอใหญ่กำลังแสดงโหมดจับฉลากอยู่"` with a `"สลับจอใหญ่กลับวงล้อเดิม"` button and disable Start Timer / Force Spin buttons.
- `src/app/admin/page.tsx`:
  - Add `adminViewMode: AppGameMode` local state (default `'WHEEL'`) and `raffleTab: 'raffle_live' | 'raffle_setup' | 'raffle_history'`.
  - Compute `isStageSwitchLocked = gameState.status === 'SPINNING' || raffleState.status === 'SPINNING' || raffleState.status === 'ELIMINATING'`.
  - Render **Live Stage Status Banner** right below Navbar showing current live mode/prize + explicit `"📺 นำวงล้อเดิมขึ้นจอใหญ่"` button (when on `RAFFLE`) or quick Raffle prize indicator, disabled when `isStageSwitchLocked`.
  - Render **Admin Workspace Mode Switcher** (`จัดการโหมดวงล้อเดิม` vs `จัดการโหมดจับฉลากรางวัล`) which only updates local `adminViewMode`.
  - Wire up `RaffleLiveTab`, `RaffleSetupTab`, `RaffleHistoryTab`, plus the `+300ms` backup `useEffect` timers for `raffleState.status === 'SPINNING'` (`completeRaffleSpin`) and `raffleState.status === 'ELIMINATING'` (`advanceRaffleFromElimination`).

- [ ] **Step 4: Run full Vitest suite and Next.js production build**

Run: `npx vitest run`
Expected: All existing 40 tests + all new Raffle tests PASS (0 failures).

Run: `npm run build`
Expected: Exit code 0, clean TypeScript & ESLint check, static pages generated.

- [ ] **Step 5: Commit**

```powershell
git add src/components/admin/LiveControlTab.tsx src/app/admin/page.tsx tests/raffle-admin-integration.test.tsx ; git commit -m "feat: integrate decoupled dual-mode Admin Console and Raffle backup orchestration"
```

---

## Self-Review Check (Completed)

1. **Spec Coverage:** Every section of `2026-12-22-raffle-draw-mode-design.md` (5.1 Types, 5.2 Realtime Storage + non-destructive disqualification + reset/reset-all, 5.3 Idempotent auto-chain + safe stage transitions, 5.4 Equal-angle math + 40–50 slice WheelCanvas + peg throttle, 5.5 Compressed image utility + Excel/CSV importer, 5.6 Audio SFX, 5.7 Stage UI + EliminationOverlay + large-image RaffleWinnerModal, 5.8 Decoupled Admin Console + 3 Raffle tabs, 5.9 `/play` waiting lock) maps cleanly to Tasks 1–8.
2. **Type Consistency:** Exact method and property names (`RafflePrize`, `disqualifiedEntries`, `eliminatedIds`, `pauseRequested`, `switchStageToWheel`, `switchStageToRafflePrize`, `removeWinnerFromOtherPrizes`, `resetRafflePrize`, `resetAllRafflePrizes`, `playEliminationSfx`, `playFinalRoundAlert`) verified consistent across all 8 tasks.
3. **Review Focus:** All 5 edge cases are pinned by explicit assertions in Tasks 1, 2, 4, and 7.
