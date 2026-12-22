import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockSet = vi.fn().mockResolvedValue(undefined);
const mockUpdate = vi.fn().mockResolvedValue(undefined);
const mockRunTransaction = vi.fn();
const mockRef = vi.fn((_db: unknown, path: string) => ({ path }));

vi.mock('firebase/app', () => ({
  getApps: () => [{}],
  getApp: () => ({}),
  initializeApp: vi.fn(() => ({})),
}));

vi.mock('firebase/database', () => ({
  getDatabase: () => ({}),
  ref: (db: unknown, path: string) => mockRef(db, path),
  onValue: vi.fn(() => vi.fn()),
  set: (refObj: unknown, value: unknown) => mockSet(refObj, value),
  update: (refObj: unknown, value: unknown) => mockUpdate(refObj, value),
  runTransaction: (refObj: unknown, updater: (current: unknown) => unknown) =>
    mockRunTransaction(refObj, updater),
}));

import { FirebaseRealtimeAdapter } from '../src/lib/realtime/firebase-adapter';
import { RafflePrize } from '../src/types/game';

describe('FirebaseRealtimeAdapter Raffle Concurrency & Transactions', () => {
  const samplePrizes: RafflePrize[] = [
    {
      id: 'rp1',
      name: 'รางวัลที่ 1',
      entries: [
        { id: 'e1', name: 'คุณสมชาย' },
        { id: 'e2', name: 'คุณสมหญิง' },
      ],
      eliminatedIds: [],
      disqualifiedEntries: [],
      targetRound: 1,
      spinDurationSec: 4,
      finalSpinDurationSec: 6,
      elimPauseSec: 2.5,
      winner: null,
    },
    {
      id: 'rp2',
      name: 'รางวัลที่ 2',
      entries: [{ id: 'b1', name: 'คุณอนันต์' }],
      eliminatedIds: [],
      disqualifiedEntries: [],
      targetRound: 1,
      spinDurationSec: 4,
      finalSpinDurationSec: 6,
      elimPauseSec: 2.5,
      winner: null,
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    window.localStorage.setItem('wheel_raffle_prizes', JSON.stringify(samplePrizes));
  });

  it('does NOT write duplicate history or clobber prizes when runTransaction retries and aborts', async () => {
    const adapter = new FirebaseRealtimeAdapter({ apiKey: 'k', databaseURL: 'https://test', projectId: 'p' });

    // Simulate Firebase optimistic local call (SPINNING) followed by server conflict retry (already WINNER -> abort)
    mockRunTransaction.mockImplementationOnce(async (_ref, updater) => {
      updater({
        activePrizeId: 'rp1',
        status: 'SPINNING',
        currentRound: 1,
        spinData: {
          spinId: 'spin_race_1',
          prizeId: 'rp1',
          round: 1,
          targetRound: 1,
          isFinalRound: true,
          startAngle: 0,
          targetAngle: 2880,
          durationMs: 6000,
          startTimestamp: Date.now() - 6000,
          selectedEntryId: 'e1',
          selectedName: 'คุณสมชาย',
        },
        lastEliminated: null,
      });
      // Second attempt sees server already transitioned -> updater returns undefined (abort)
      const secondResult = updater({
        activePrizeId: 'rp1',
        status: 'WINNER',
        currentRound: 1,
        spinData: { spinId: 'spin_race_1' },
        lastEliminated: null,
      });
      expect(secondResult).toBeUndefined();
      return { committed: false, snapshot: { val: () => null } };
    });

    await adapter.completeRaffleSpin('spin_race_1');

    // Must NOT write history or prizes when transaction aborted!
    expect(mockSet).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('writes targeted prize child path and deterministic spinId history key on committed winner', async () => {
    const adapter = new FirebaseRealtimeAdapter({ apiKey: 'k', databaseURL: 'https://test', projectId: 'p' });

    mockRunTransaction.mockImplementationOnce(async (_ref, updater) => {
      const next = updater({
        activePrizeId: 'rp1',
        status: 'SPINNING',
        currentRound: 1,
        spinData: {
          spinId: 'spin_win_99',
          prizeId: 'rp1',
          round: 1,
          targetRound: 1,
          isFinalRound: true,
          startAngle: 0,
          targetAngle: 2880,
          durationMs: 6000,
          startTimestamp: Date.now() - 6000,
          selectedEntryId: 'e1',
          selectedName: 'คุณสมชาย',
        },
        lastEliminated: null,
      });
      return { committed: Boolean(next), snapshot: { val: () => next } };
    });

    await adapter.completeRaffleSpin('spin_win_99');

    // Should write targeted child path `raffle/prizes/0/winner` rather than replacing whole `raffle/prizes`
    const setPaths = mockSet.mock.calls.map(c => c[0].path);
    expect(setPaths).not.toContain('raffle/prizes');
    expect(setPaths).toContain('raffle/prizes/0/winner');
    expect(setPaths).toContain('raffle/history/spin_win_99');
  });

  it('returns false from triggerRaffleSpin when runTransaction retries and aborts', async () => {
    const adapter = new FirebaseRealtimeAdapter({ apiKey: 'k', databaseURL: 'https://test', projectId: 'p' });

    mockRunTransaction.mockImplementationOnce(async (_ref, updater) => {
      updater({ activePrizeId: 'rp1', status: 'IDLE', currentRound: 0, spinData: null, lastEliminated: null });
      updater({ activePrizeId: 'rp1', status: 'SPINNING', currentRound: 1, spinData: null, lastEliminated: null });
      return { committed: false, snapshot: { val: () => null } };
    });

    const ok = await adapter.triggerRaffleSpin('rp1');
    expect(ok).toBe(false);
  });

  it('uses runTransaction in pauseRaffle so stale local ELIMINATING cannot overwrite server SPINNING to PAUSED', async () => {
    const adapter = new FirebaseRealtimeAdapter({ apiKey: 'k', databaseURL: 'https://test', projectId: 'p' });

    mockRunTransaction.mockImplementationOnce(async (_ref, updater) => {
      // Server already advanced to SPINNING!
      const next = updater({
        activePrizeId: 'rp1',
        status: 'SPINNING',
        currentRound: 2,
        pauseRequested: false,
        spinData: null,
        lastEliminated: null,
      });
      expect(next.status).toBe('SPINNING');
      expect(next.pauseRequested).toBe(true);
      return { committed: true, snapshot: { val: () => next } };
    });

    await adapter.pauseRaffle();
    expect(mockRunTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'raffle/state' }),
      expect.any(Function)
    );
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});
