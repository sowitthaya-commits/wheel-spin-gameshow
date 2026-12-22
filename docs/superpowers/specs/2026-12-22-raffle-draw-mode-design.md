# Design Document: Raffle Draw Mode (โหมดจับฉลากรางวัลคัดออกอัตโนมัติ)

**Date:** 2026-12-22  
**Project:** Real-Time Game Show Wheel Spin (`d:\Wheel Spin`)  
**Status:** Ready for User Approval (Builder Check Completed)

---

## 1. Intent & Why

The existing application provides a real-time **Wheel Spin Mode** where mobile players (`/play`) spin a proportional prize wheel displayed on the main projector screen (`/`), managed via `/admin`.

For live events, the host also needs a second game mode — **Raffle Draw Mode (โหมดจับฉลากรางวัล)** — where multiple special prizes (e.g., 4 prizes) are drawn from dedicated lists of ~40–50 unique participants imported from Excel. Unlike the original mode, Raffle Draw Mode is **100% Admin-controlled** (no `/play` mobile player interaction). To build suspense on stage, each prize is configured with a **target winning round** (e.g., Round 10): Admin clicks Start once, and the wheel automatically spins round-by-round, eliminating one name per round with a brief strike-through animation until reaching the target round, where the final winner is revealed alongside a **large image of the prize**.

During the live show, Admin switches the main projector screen (`/`) back and forth between the original Wheel Spin Mode and Raffle Draw Mode (Prize 1 → Original Wheel → Prize 2 → Original Wheel → ...) without refreshing the stage screen, interrupting BGM/audio, or losing any state in either mode.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **Multiple Raffle Prizes:** Create, edit, delete, and reset multiple prizes (default starter setup supports 4 prizes cleanly, with no hard upper limit).
- **Per-Prize Participant Lists:** Support ~40–50 unique names per prize via manual add/delete and client-side Excel/CSV import (`.xlsx`, `.xls`, `.csv`, single name column).
- **Pre-Uploaded Prize Images with Auto-Compression:** Upload images via file picker or URL (matching existing logo UX), automatically resizing/compressing client-side before saving as Base64 so multiple prize images fit well within Firebase RTDB and browser `localStorage` limits.
- **Same Wheel Form Factor for 40–50 Names:** Render 40–50 equal-width slices on the 560px luxury gold wheel with crisp, readable adaptive typography and high-contrast alternating colors.
- **Automated Multi-Round Elimination Loop:** Admin presses Start once → Round 1..`N-1` each spin for `spinDurationSec`, display a brief strike-through elimination overlay for `elimPauseSec`, remove the eliminated name from the wheel, and automatically launch the next round → Round `N` spins for `finalSpinDurationSec` and opens a Grand Winner Modal featuring the **large prize image**, confetti, and fanfare.
- **Stage Suspense & Visibility:** Show **"รอบที่ X / N"** badge (pulsing gold highlight on the final winning round), a Prize Preview Card (thumbnail, name, remaining count), and a compact **Eliminated Names List** on `/`.
- **Safe Mid-Sequence Controls:** Admin can Pause/Resume or Stop & Reset mid-draw, and can Reset any prize (restoring its full entrant list) for pre-event rehearsals.
- **Cross-Prize Winner Disqualification:** After a prize has a winner, Admin gets a 1-click button to remove that winner's name from all remaining unfinished prizes that contain the same name.
- **Guardrails:** Warn/block starting if remaining entries < target round; lock `/play` into a friendly waiting screen during `RAFFLE` mode; disable mode/prize switching while any wheel is `SPINNING`.
- **Dedicated Audio Feedback:** Reuse peg tick SFX (throttled cleanly for 40–50 slices) + add synthesized elimination SFX for strike-through rounds + final-round alert chime + reuse celebratory winner fanfare.

### Non-Goals
- No mobile player (`/play`) interaction for Raffle Mode.
- No multiple winners per individual prize (strictly 1 winner per prize).
- No multi-column Excel fields (employee ID, department, ticket weights) or duplicate entries within a single prize.
- No external object storage (Firebase Storage / S3) — stays 100% compatible with Firebase Realtime Database + Local Demo Mode.

### Anti-Goals (Failure Conditions)
- Corrupting, resetting, or interfering with original Wheel Spin `slices`, stock, `wonCount`, `players`, or `history` when switching modes.
- Unreadable overlapping labels on the wheel with 40–50 names.
- Multi-screen desynchronization (multiple stage screens showing different eliminated names or running duplicate spin transactions).
- Hitting browser `localStorage` 5MB quota due to uncompressed prize images.
- Allowing a `/play` mobile player to trigger a spin on the original wheel while the stage is displaying a Raffle draw.

---

## 3. Constraints

- **Stack:** Next.js 14 (App Router, `'use client'` views), React 18, TypeScript, Tailwind CSS, HTML5 Canvas, Web Audio API (`SoundEngine`), Vitest + React Testing Library.
- **Dual Adapter Parity:** Every Raffle subscription and mutation must be implemented in both `FirebaseRealtimeAdapter` and `LocalBroadcastChannelAdapter` (`src/lib/realtime/`), with client-side `localStorage` caching matching existing patterns.
- **New Dependency:** Add `xlsx` (SheetJS) for browser-side parsing of `.xlsx`, `.xls`, and `.csv` files.
- **Storage Budget:** Client-side image compression must constrain uploaded images to max `800×800` pixels (aspect-ratio preserved) in `image/webp` (fallback `image/jpeg`) at quality `0.8`, targeting ~30–80KB per image (~320KB total for 4 prizes).
- **Backward Compatibility:** All 40 existing Vitest tests must continue to pass; existing Firebase databases without `config.activeMode` or `raffle/` keys must seamlessly default to `activeMode: 'WHEEL'` and empty/default Raffle state.

---

## 4. Approaches Considered

| Approach | Summary | Trade-offs | Decision |
| :--- | :--- | :--- | :--- |
| **1. Integrated Dual-Mode on `/` + Isolated `raffle/` Branch** | Stage `/` switches between Wheel and Raffle views in-place via `config.activeMode`; `/admin` adds a top Mode Switcher Bar + mode-filtered tabs; Firebase stores Raffle under separate `raffle/` root; idempotent transaction-backed auto-chain. | **Pros:** Zero flicker when switching modes; projector BGM/Web Audio stays unlocked continuously; zero risk to original wheel data; multi-screen sync stays 100% consistent. **Cons:** Adds mode-switching wrapper to `/` and `/admin`. | **Selected** |
| **2. Separate `/raffle` Route + Auto-Redirect** | Dedicated Next.js route `/raffle` with `router.push` redirects when Admin switches modes. | **Pros:** Route-level file separation. **Cons:** Unmounts `AudioControls`/`SoundEngine` on every switch (interrupts BGM and risks autoplay re-lock); causes visible navigation flash on projector. | Rejected |
| **3. Shared `slices`/`GameState` Swapping** | Reuse existing `slices` array to hold participant names during Raffle mode. | **Pros:** Fewer Firebase keys. **Cons:** High risk of wiping original wheel stock/history on network hiccups; mixes weighted percentages with equal-chance raffle names. | Rejected |

---

## 5. System Design

### 5.1 Data Model (`src/types/game.ts`)

Add `activeMode` to `GameConfig`:
```ts
export type AppGameMode = 'WHEEL' | 'RAFFLE';

export interface GameConfig {
  gameTitle: string;
  logoUrl?: string;
  bgmTrack: string;
  timerDurationSec: number;
  activeMode?: AppGameMode; // Defaults to 'WHEEL'
  adminPassword?: string;
  firebaseConfig?: { ... };
}
```

Add Raffle domain types:
```ts
export interface RaffleEntry {
  id: string;
  name: string;
}

export interface RaffleWinner {
  entryId: string;
  name: string;
  round: number;
  wonAt: number;
}

export interface RaffleDisqualification {
  entryId: string;
  byPrizeId: string;
  byPrizeName: string;
}

export interface RafflePrize {
  id: string;
  name: string;
  imageUrl?: string;               // Compressed Base64 data URL or external URL
  entries: RaffleEntry[];          // Full list of unique participants for this prize (never destructively mutated by draws/disqualifications)
  eliminatedIds: string[];         // Ordered IDs eliminated in current draw (Round 1, 2, ...)
  disqualifiedEntries?: RaffleDisqualification[]; // [Engineering Call] Non-destructive cross-prize disqualifications (reversible on reset)
  targetRound: number;             // Target winning round (default: 10, min: 1)
  spinDurationSec: number;         // Duration for elimination rounds (default: 4)
  finalSpinDurationSec: number;    // Duration for final winning round (default: 6)
  elimPauseSec: number;            // Pause duration showing strike-through overlay (default: 2.5)
  winner: RaffleWinner | null;
  winnerRemovedFromOthers?: boolean;
}

export type RaffleStatus = 'IDLE' | 'SPINNING' | 'ELIMINATING' | 'PAUSED' | 'WINNER';

export interface RaffleSpinData {
  spinId: string;
  prizeId: string;
  round: number;                   // 1-based current round
  targetRound: number;             // Total target rounds for this draw
  isFinalRound: boolean;           // true when round >= targetRound or 1 entry remains
  startAngle: number;
  targetAngle: number;
  durationMs: number;
  startTimestamp: number;
  selectedEntryId: string;
  selectedName: string;
}

export interface RaffleState {
  activePrizeId: string;
  status: RaffleStatus;
  currentRound: number;            // 0 before start; 1..targetRound during/after draw
  pauseRequested?: boolean;        // If Admin clicks Pause during SPINNING, halt after spin ends
  spinData: RaffleSpinData | null;
  lastEliminated: {
    entryId: string;
    name: string;
    round: number;
    shownAt: number;
  } | null;
}

export interface RaffleHistoryLog {
  id: string;
  prizeId: string;
  prizeName: string;
  winnerName: string;
  totalEntries: number;
  winningRound: number;
  timestamp: number;
}
```

**Design Rationale:** Keeping `entries` intact and tracking `eliminatedIds` + `disqualifiedEntries` separately means:
1. Active wheel slices are `entries.filter(e => !eliminatedIds.includes(e.id) && !disqualifiedIds.includes(e.id))`.
2. Resetting a prize for rehearsal (`resetRafflePrize`) restores every participant instantaneously (`eliminatedIds: []`, `winner: null`, `winnerRemovedFromOthers: false`) AND reverses any disqualifications across other prizes where `byPrizeId === prizeId`.
3. Elimination order (`#1`, `#2`, ...) is preserved natively by array order.
4. `[Engineering Call]` Cross-prize disqualification is **non-destructive & rehearsal-safe**: Admin can rehearse Prize 1, test the 1-click disqualify button, and then click "Reset Prize" or "Reset All Raffle Prizes" before the real show without permanently losing anyone from Prizes 2–4.

---

### 5.2 Realtime Storage & Sync (`src/lib/realtime/` & `src/hooks/useGameSync.ts`)

**Firebase RTDB Keys (Isolated from existing keys):**
- Existing untouched: `config`, `gameState`, `slices`, `players`, `history`
- New isolated branch:
  - `raffle/prizes` (`RafflePrize[]`)
  - `raffle/state` (`RaffleState`)
  - `raffle/history` (`Record<string, RaffleHistoryLog>`)

**LocalStorage Cache Keys:**
- `wheel_raffle_prizes`, `wheel_raffle_state`, `wheel_raffle_history`

**Default Initial Raffle State (`DEFAULT_RAFFLE_PRIZES`, `DEFAULT_RAFFLE_STATE`):**
- Provide 4 starter prize templates (`รางวัลที่ 1` .. `รางวัลที่ 4`) with `entries: []`, `eliminatedIds: []`, `targetRound: 10`, `spinDurationSec: 4`, `finalSpinDurationSec: 6`, `elimPauseSec: 2.5`, `winner: null`.
- `DEFAULT_RAFFLE_STATE`: `{ activePrizeId: 'raffle_prize_1', status: 'IDLE', currentRound: 0, pauseRequested: false, spinData: null, lastEliminated: null }`.

**Adapter Methods Added to `RealtimeAdapter`:**
- Subscriptions & Getters:
  - `subscribeRafflePrizes`, `getRafflePrizes`
  - `subscribeRaffleState`, `getRaffleState`
  - `subscribeRaffleHistory`, `getRaffleHistory`
- Mutations:
  - `updateRafflePrizes(prizes: RafflePrize[]): Promise<void>`
  - `updateRaffleState(updates: Partial<RaffleState>): Promise<void>`
  - `triggerRaffleSpin(prizeId: string): Promise<boolean>` — Atomic (`runTransaction` in Firebase / storage re-check in Local). Allowed only when `status === 'IDLE' || status === 'PAUSED'`. Validates `remainingEntries.length >= 1` and (when starting from `IDLE`) `remainingEntries.length >= prize.targetRound`. Uniformly selects 1 entry from `remainingEntries`, computes equal-slice `targetAngle` (6+ full rotations for elimination rounds, 8+ full rotations for the final round), sets `status: 'SPINNING'`, `currentRound: nextRound`, `pauseRequested: false`, `lastEliminated: null`, and writes `spinData`.
  - `completeRaffleSpin(spinId: string): Promise<void>` — Idempotent atomic transition (`runTransaction`). Executes ONLY if `current.status === 'SPINNING' && current.spinData?.spinId === spinId`.
    - If `spinData.isFinalRound`: sets `status: 'WINNER'`, writes `winner` onto the prize, appends entry to `raffle/history`.
    - Else: appends `selectedEntryId` to the prize's `eliminatedIds`, sets `lastEliminated = { entryId, name, round, shownAt: Date.now() }`, and sets `status: current.pauseRequested ? 'PAUSED' : 'ELIMINATING'`, clearing `pauseRequested: false`.
  - `advanceRaffleFromElimination(expectedSpinId: string): Promise<boolean>` — Idempotent atomic transition (`runTransaction`). Executes ONLY if `current.status === 'ELIMINATING' && current.spinData?.spinId === expectedSpinId` (if Admin paused or cancelled, it safely aborts). Immediately launches the next round (`currentRound + 1`) using the updated remaining entries.
  - `pauseRaffle(): Promise<void>` — If `ELIMINATING`, sets `status: 'PAUSED'` immediately. If `SPINNING`, sets `pauseRequested: true` so it finishes the current spin and halts cleanly before the next round.
  - `resetRafflePrize(prizeId: string): Promise<void>` — Clears `eliminatedIds: []`, `winner: null`, `winnerRemovedFromOthers: false` on that prize, removes any `disqualifiedEntries` entries on other prizes where `byPrizeId === prizeId`, and if it is the `activePrizeId`, resets `raffleState` to `IDLE`, `currentRound: 0`, `spinData: null`, `lastEliminated: null`, `pauseRequested: false`.
  - `resetAllRafflePrizes(): Promise<void>` — `[Engineering Call]` Rehearsal convenience reset: clears `eliminatedIds`, `disqualifiedEntries`, `winner`, and `winnerRemovedFromOthers` across all prizes and resets `raffleState` to `IDLE` (keeping all uploaded images and imported `entries` intact).
  - `removeWinnerFromOtherPrizes(wonPrizeId: string): Promise<number>` — Normalizes `wonPrize.winner.name` (`trim().replace(/\s+/g, ' ').toLowerCase()`), appends a `RaffleDisqualification` record `{ entryId, byPrizeId: wonPrizeId, byPrizeName: wonPrize.name }` to all other unfinished prizes (`prize.winner === null`) that contain a matching entry (idempotent — won't duplicate if already disqualified), marks `winnerRemovedFromOthers: true` on `wonPrizeId`, and returns the count of prizes updated.
  - `resetRaffleHistory(): Promise<void>` — Clears `raffle/history`.

---

### 5.3 Multi-Round Auto-Chain Orchestration & Multi-Screen Sync

Because Firebase RTDB has no server-side timer, round transitions are driven safely by **idempotent client transitions**:
1. **Spin Completion (`SPINNING` → `ELIMINATING` or `WINNER`):**
   - Stage Screen (`RaffleStageView`) invokes `completeRaffleSpin(spinData.spinId)` when `WheelCanvas` reaches `progress >= 1`.
   - Admin Console (`/admin`) also runs a lightweight backup timeout (`remainingMs + 300ms`) calling `completeRaffleSpin(spinData.spinId)` so the draw never stalls even if Admin tests without a Stage tab open.
   - Because `completeRaffleSpin` checks `status === 'SPINNING' && spinData.spinId === spinId` inside a Firebase `runTransaction`, exactly ONE client commits the transition regardless of how many screens are open.
2. **Elimination Pause (`ELIMINATING` → next `SPINNING`):**
   - While `raffleState.status === 'ELIMINATING'`, both Stage Screen (exact `elimPauseSec * 1000` ms from `lastEliminated.shownAt`) and Admin Console (`+300ms` backup) schedule `advanceRaffleFromElimination(spinData.spinId)`.
   - If Admin clicks **Pause** during the elimination overlay, `status` becomes `'PAUSED'` immediately and the scheduled advance aborts cleanly.
   - If Admin clicks **Stop & Reset**, `status` becomes `'IDLE'` and the draw resets.
3. **Final Round Safeguard & Safe Stage Switching Transitions (`[Engineering Call]`):**
   - Before starting from `IDLE`, if `remainingEntries.length < prize.targetRound`, Admin UI displays an amber warning banner and disables the Start button, alongside a 1-click button `"ปรับรอบตัดสินเป็นรอบที่ ${remainingEntries.length}"`.
   - **Locking Stage Switch while Active:** Switching the live stage mode or live stage prize is disabled whenever `gameState.status === 'SPINNING'` OR `raffleState.status === 'SPINNING'` OR `raffleState.status === 'ELIMINATING'` (if in `ELIMINATING`, Admin clicks Pause first if they wish to switch mid-sequence).
   - **Switching Stage from `WHEEL` (`COUNTDOWN`) → `RAFFLE`:** Automatically pauses the original wheel countdown cleanly (saving `remainingSecWhenPaused`, setting `gameState.status = 'IDLE'`, `isPaused = true`, `timerEndTimestamp = 0`) before switching `config.activeMode = 'RAFFLE'`, ensuring `StagePage` never triggers an off-screen `AUTO` spin while the projector is in Raffle Mode.
   - **Switching Stage from `RAFFLE` → `WHEEL`:** Automatically settles `raffleState.status` from `'WINNER'` → `'IDLE'` (clearing `spinData: null` while preserving `prize.winner` intact) before setting `config.activeMode = 'WHEEL'`, so returning to Raffle later never accidentally replays an old Winner Modal.
   - **Switching Stage directly to Raffle Prize X (`switchStageToRafflePrize(prizeId)`):** Atomically pauses any active Wheel countdown, sets `raffleState = { activePrizeId: prizeId, status: 'IDLE', currentRound: prize.eliminatedIds.length, pauseRequested: false, spinData: null, lastEliminated: null }`, and sets `config.activeMode = 'RAFFLE'`. If that prize already has `winner !== null`, Stage displays a calm completed banner `"รางวัลนี้จับเสร็จสิ้นแล้ว — ผู้โชคดี: [ชื่อผู้ชนะ]"` with the prize image (without re-triggering confetti/modal), while Admin can view, disqualify, or reset it.

---

### 5.4 Wheel Math & Dense-Slice Canvas Rendering

- **Equal-Probability Wheel Math (`src/lib/raffle-math.ts`):**
  - Pure functions for uniform random selection (`selectRandomEntry(entries)`), equal-angle slice conversion (`entriesToSlices(entries)` generating `SliceItem[]` with equal `percentage = 100 / entries.length` and alternating 8-color high-contrast game-show palette), and `calculateRaffleTargetAngle(startAngle, selectedEntryId, entries, fullRotations)`.
- **WheelCanvas Enhancement (`src/components/wheel/WheelCanvas.tsx`):**
  - Extend existing `WheelCanvas` with optional props (preserving 100% backward compatibility with Wheel Spin mode):
    - `hidePercentages?: boolean` (true in Raffle mode)
    - `emptyMessage?: string` (e.g. `'ยังไม่มีรายชื่อผู้มีสิทธิ์'` in Raffle mode)
  - Adaptive label typography based on `slice.arcSpan`:
    - `arcSpan >= 25°` (≤ 14 slices): existing centered 15px bold style.
    - `12° <= arcSpan < 25°` (15–30 slices): right-aligned near outer rim (`wheelRadius - 14`), `bold 12px sans-serif`, max 16 chars, `lineWidth = 1.5`.
    - `arcSpan < 12°` (31–60+ slices, i.e. 40–50 names): right-aligned near outer rim (`wheelRadius - 10`), `bold 10px sans-serif` (or `9px` if `< 8°`), max 14 chars with `…`, `lineWidth = 1` subtle gold border for crisp separation.
  - Peg tick throttle: minimum `28ms` interval between `onPegTick` invocations inside `WheelCanvas` so 50 fast-spinning slices sound crisp and mechanical without audio clipping.

---

### 5.5 Utilities: Image Compression & Excel Import

- **Image Compression (`src/lib/image-utils.ts`):**
  - `compressImageToBase64(file: File, options?: { maxDimension?: number; quality?: number }): Promise<string>`
  - Defaults: `maxDimension = 800`, `quality = 0.8`.
  - Validates file is an image and `<= 10MB`.
  - Draws scaled image onto an offscreen `<canvas>`, tries `canvas.toDataURL('image/webp', quality)` (falls back to `'image/jpeg'` if WebP encoding unsupported), and returns the compressed Base64 data URL.
- **Excel / CSV Importer (`src/lib/excel-import.ts`):**
  - Uses `xlsx` (`XLSX.read(arrayBuffer, { type: 'array' })`).
  - Reads first sheet (`workbook.SheetNames[0]`), extracts Column A values (`header: 1`), converts to trimmed strings, collapses repeated whitespace, ignores empty cells.
  - Helper `detectHeaderRow(firstCell: string): boolean` matches common headers (`ชื่อ`, `รายชื่อ`, `ชื่อ-นามสกุล`, `ชื่อ-สกุล`, `ผู้มีสิทธิ์`, `name`, `full name`, `fullname`).
  - Helper `parseUniqueNames(rawRows: string[], skipFirstRow: boolean): { names: string[]; duplicateCount: number }` deduplicates using normalized lowercase/trimmed keys while preserving original casing and order.
  - Also provides `normalizeParticipantName(name: string): string` shared with the cross-prize winner removal logic.

---

### 5.6 Audio Engine Extensions (`src/lib/audio/sound-engine.ts` & `src/hooks/useSoundEngine.ts`)

- `playEliminationSfx()`: Synthesizes a crisp 0.28s descending dual-tone thud/buzz (sawtooth + triangle 320Hz → 110Hz with quick envelope) played when the strike-through overlay appears.
- `playFinalRoundAlert()`: Synthesizes a short 0.4s dramatic rising chime (A4 → C#5 → E5 → A5) played when entering the final winning round.
- Expose both through `useSoundEngine()`.

---

### 5.7 Stage Screen UI (`/` — `src/app/page.tsx` & `src/components/raffle/`)

- `src/app/page.tsx` checks `const activeMode = config.activeMode || 'WHEEL'`.
  - Shared chrome that NEVER unmounts across mode switches: background radial flares, `<AudioControls />`, and footer links.
  - When `activeMode === 'WHEEL'`: renders existing `<StageHeader />`, `<TimerDisplay />`, `<WheelCanvas />`, `<WinnerModal />` untouched.
  - When `activeMode === 'RAFFLE'`: renders `<RaffleStageView />`:
    - **Top Header:** Game Title (top-left, matching existing gold typography) + Active Prize Title & **Round Indicator Pill**:
      - Normal rounds: `"รอบที่ X / N"` (gold border badge)
      - Final round (`round === targetRound` during `SPINNING` or `WINNER`): pulsing bright gold-amber badge `"🔥 รอบตัดสิน! (รอบที่ N / N)"`
      - Paused state: amber badge `"หยุดชั่วคราว (รอบที่ X / N)"`
    - **Main Stage Layout (Responsive 2-column on desktop/projector `lg:grid-cols-[1fr_auto_300px]` or balanced `flex`):**
      - Center: `<WheelCanvas size={560} hidePercentages={true} ... />` showing remaining participants.
      - Right Side Info Column (width ~280–300px on desktop, below wheel on narrow screens):
        1. **Prize Preview Card:** Prize thumbnail image (if uploaded), Prize Name, Remaining count (`เหลือ 42 / 50 รายชื่อ`), Target Round info (`คัดออกจนถึงรอบที่ 10`), and if already won, winner highlight badge.
        2. **Eliminated Names Card (`รายชื่อที่ถูกคัดออกแล้ว`):** Scrollable compact list showing `#1`, `#2`, ... with struck-through red-tinted names as each round completes.
    - **Strike-Through Elimination Overlay (`EliminationOverlay.tsx`):**
      - Centered over the wheel during `status === 'ELIMINATING'`.
      - Shows `"รอบที่ X — ถูกคัดออก!"`, large bold participant name, and a CSS keyframe animated glowing red diagonal/horizontal strike-through bar sweeping across the text (`0.4s` draw-in) with subtle entrance animation.
    - **Grand Winner Modal (`RaffleWinnerModal.tsx`):**
      - Opens when `status === 'WINNER'` (with the same 5-second cooldown close button and local `localStorage` dismissal keyed by `raffle_dismissed_spin_id`, and automatically closes when Admin resets or switches mode/prize).
      - Features **LARGE Prize Image** (prominent golden-framed display, e.g., `max-h-64 w-auto object-contain rounded-2xl`), `"🎉 ยินดีด้วย! ผู้โชคดีรางวัล [ชื่อรางวัล]"`, large Winner Name, `canvas-confetti` fireworks, and `playFanfare()`.

---

### 5.8 Admin Console UI (`/admin` — `src/app/admin/page.tsx` & `src/components/admin/raffle/`)

- **Decoupled Admin Workspace vs. Live Stage Bar (User Confirmed):**
  - **Live Stage Status Banner (Always visible below Navbar):**
    - Clearly displays what the projector (`/`) is currently showing:
      - e.g. `"🔴 กำลังแสดงบนจอใหญ่: โหมดวงล้อเดิม"` or `"🔴 กำลังแสดงบนจอใหญ่: จับฉลาก — รางวัลที่ 2"`
    - Includes explicit Stage Publish buttons (disabled while either mode is `SPINNING` or Raffle is `ELIMINATING`):
      - `"📺 นำวงล้อเดิมขึ้นจอใหญ่"` (when Stage is currently in `RAFFLE`)
      - Quick-select button(s) to switch Stage directly to the currently selected Raffle prize (`"📺 นำ [ชื่อรางวัล] ขึ้นจอใหญ่"`).
  - **Local Admin Workspace Switcher (`adminViewMode: 'WHEEL' | 'RAFFLE'`):**
    - Switching `adminViewMode` ONLY changes what Admin is viewing/editing in `/admin` — it does **NOT** change the live projector (`/`)!
    - This lets Admin silently import/fix Prize 2's Excel list, upload an image, check Raffle history, or edit Wheel Spin roster/stock while the projector stays undisturbed on the other mode.
- **Admin Tabs when `adminViewMode === 'WHEEL'`:**
  - Existing 4 tabs unchanged (`1. ควบคุมเกมสด`, `2. ตั้งค่าวงล้อ & รางวัล`, `3. รายชื่อผู้เล่น`, `4. สถิติ & ประวัติ`).
  - If Stage is currently on `RAFFLE`, `LiveControlTab` shows a subtle banner `"จอใหญ่กำลังแสดงโหมดจับฉลากอยู่"` with a 1-click `"สลับจอใหญ่กลับวงล้อเดิม"` button and disables live-spin/timer triggers until Stage is back on `WHEEL`.
- **Admin Tabs when `adminViewMode === 'RAFFLE'`:**
  1. **`RaffleLiveTab.tsx` (1. ควบคุมการจับฉลาก):**
     - Local Prize Selector Cards (clicking a card lets Admin inspect/prep that prize without changing the projector yet; shows a pulsing `"กำลังแสดงบนจอใหญ่"` badge on whichever prize is currently live on `/`, and a green ✓ on won prizes).
     - Prominent **"📺 แสดงรางวัลนี้บนจอใหญ่"** button whenever `config.activeMode !== 'RAFFLE' || raffleState.activePrizeId !== selectedPrizeId`.
     - Live Status Bar (`IDLE` / `SPINNING` / `ELIMINATING` / `PAUSED` / `WINNER`, current round `X / N`, remaining active entries).
     - Low-entries safety warning if `remainingEntries.length < prize.targetRound`, with 1-click adjust button.
     - Primary Control Buttons:
       - **เริ่มจับรางวัล (Start)** / **หมุนต่อ (Resume)** (disabled if this prize is not currently live on stage, or if `SPINNING`, or invalid entry count, or already `WINNER` — with clear helper hint `"กดแสดงบนจอใหญ่ก่อนเริ่มจับรางวัล"` when off-stage).
       - **หยุดชั่วคราว (Pause)** (enabled during `SPINNING` or `ELIMINATING`; shows `"กำลังรอหยุดหลังจบรอบนี้..."` if `pauseRequested`).
       - **รีเซ็ตรางวัลนี้ / คืนรายชื่อทั้งหมด (Reset Prize)** (with confirmation dialog; restores eliminated entries and reverses disqualifications caused by this prize).
       - **รีเซ็ตทุกรางวัลเพื่อเริ่มงานจริง (Reset All Prizes)** (secondary rehearsal cleanup button with confirmation dialog).
     - **Winner & Cross-Prize Disqualification Card** (shown when selected prize has a `winner`):
       - Displays winner name, prize image thumbnail, winning round.
       - Automatically scans all other unfinished prizes (`winner === null`) for matching normalized name (not yet disqualified) and displays `"พบชื่อ [ผู้ชนะ] ในอีก X รางวัล: [รายชื่อรางวัล]"`.
       - Prominent button: **"ลบชื่อผู้ชนะออกจากรางวัลอื่นที่เหลือ"** (shows `"ตัดสิทธิ์ออกจากรางวัลอื่นแล้ว ✓"` once applied, or `"ไม่พบชื่อนี้ในรางวัลอื่น"` if 0 matches).
     - Live Eliminated Names preview for the selected prize.
  2. **`RaffleSetupTab.tsx` (2. จัดการรางวัล & รายชื่อ):**
     - Prize list with `+ เพิ่มรางวัลใหม่` button and delete prize button (with confirmation).
     - Per-prize editor card:
       - Prize Name input.
       - Prize Image input (URL field + Upload button using `compressImageToBase64`, showing image preview + size info + remove button).
       - Timing & Round Settings:
         - รอบตัดสินผู้ชนะ (`targetRound`, default 10)
         - เวลาหมุนรอบคัดออก (`spinDurationSec`, default 4 วิ)
         - เวลาหมุนรอบตัดสิน (`finalSpinDurationSec`, default 6 วิ)
         - เวลาโชว์ป้ายขีดฆ่า (`elimPauseSec`, default 2.5 วิ)
       - Participant List Management:
         - **Import Excel / CSV** button (`.xlsx`, `.xls`, `.csv`) → shows inline import preview (detected count, duplicate count removed, `"ข้ามแถวแรก (หัวตาราง)"` toggle, Replace vs Append buttons).
         - Manual quick-add input (supports pasting single name or multiple lines at once!).
         - Search filter + scrollable list of current names (visibly badges any name currently disqualified by another prize, e.g. `"ตัดสิทธิ์จาก: รางวัลที่ 1"`) with individual delete button + `"ล้างรายชื่อทั้งหมด"` button.
  3. **`RaffleHistoryTab.tsx` (3. ประวัติผู้ชนะจับฉลาก):**
     - Table of Raffle winners (Prize Name, Winner Name, Winning Round, Total Entries, Timestamp).
     - Export CSV button (UTF-8 BOM so Thai characters open cleanly in Excel) + Reset History button.

---

### 5.9 Mobile Player View (`/play` — `src/app/play/page.tsx`)

- Check `config.activeMode === 'RAFFLE'`.
- When `RAFFLE`, render a clean waiting card:
  - Icon + `"กำลังอยู่ในช่วงจับฉลากรางวัลพิเศษ"`
  - Subtext: `"รอบนี้ควบคุมโดยทีมงาน — สามารถรับชมการลุ้นรางวัลได้ที่หน้าจอหลัก"`
  - Link button to `/` (`ดูจอแสดงผลหลัก`).
  - Disable/unmount `SpinButton` so no accidental original-wheel spin can be fired.

---

## 6. Decisions Left to the Builder

- Exact Tailwind spacing, icon choices (`lucide-react`), and responsive breakpoints for mobile/tablet Admin layouts.
- Exact CSS keyframe animation curve for the red strike-through sweep in `EliminationOverlay.tsx`.
- Choice of Accordion vs Master-Detail layout inside `RaffleSetupTab.tsx` (whichever stays cleanest for 4+ prizes).
- Exact unit/component test file naming and mock structure (must cover raffle math, Excel import & deduplication, image compression helper, dual-adapter sync & transactions, auto-chain elimination flow, cross-prize winner removal, mode switching, and `/play` waiting lock).
