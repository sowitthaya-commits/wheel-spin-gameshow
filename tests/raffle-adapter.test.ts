import { describe, it, expect, beforeEach } from 'vitest';
import { LocalBroadcastChannelAdapter } from '../src/lib/realtime/local-adapter';
import { RafflePrize } from '../src/types/game';

describe('Raffle Realtime Adapter', () => {
  let adapterA: LocalBroadcastChannelAdapter;
  let adapterB: LocalBroadcastChannelAdapter;

  const makePrizes = (): RafflePrize[] => [
    {
      id: 'rp1',
      name: 'รางวัลที่ 1',
      entries: [
        { id: 'a1', name: 'คุณสมชาย' },
        { id: 'a2', name: 'คุณสมหญิง' },
        { id: 'a3', name: 'คุณอนันต์' },
        { id: 'a4', name: 'คุณวิชัย' },
      ],
      eliminatedIds: [],
      disqualifiedEntries: [],
      targetRound: 3,
      spinDurationSec: 4,
      finalSpinDurationSec: 6,
      elimPauseSec: 2.5,
      winner: null,
    },
    {
      id: 'rp2',
      name: 'รางวัลที่ 2',
      entries: [
        { id: 'b1', name: '  คุณสมชาย ' },
        { id: 'b2', name: 'คุณสมหญิง' },
        { id: 'b3', name: 'คุณอนันต์' },
        { id: 'b4', name: 'คุณมานี' },
      ],
      eliminatedIds: [],
      disqualifiedEntries: [],
      targetRound: 2,
      spinDurationSec: 4,
      finalSpinDurationSec: 6,
      elimPauseSec: 2.5,
      winner: null,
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

  it('immediately crowns the sole remaining survivor after penultimate elimination without spinning a 1-person wheel', async () => {
    // 3 entries with targetRound = 3 (last survivor wins)
    const prizes = makePrizes();
    prizes[0].entries = [
      { id: 'x1', name: 'คุณหนึ่ง' },
      { id: 'x2', name: 'คุณสอง' },
      { id: 'x3', name: 'คุณสาม' },
    ];
    prizes[0].targetRound = 3;
    await adapterA.updateRafflePrizes(prizes);

    // Round 1 (3 -> 2 left)
    await adapterA.triggerRaffleSpin('rp1');
    const s1 = adapterA.getRaffleState();
    await adapterA.completeRaffleSpin(s1.spinData!.spinId);
    expect(adapterA.getRaffleState().status).toBe('ELIMINATING');

    // Round 2 (2 -> 1 survivor left!)
    await adapterA.advanceRaffleFromElimination(s1.spinData!.spinId);
    const s2 = adapterA.getRaffleState();
    expect(s2.currentRound).toBe(2);
    await adapterA.completeRaffleSpin(s2.spinData!.spinId);
    expect(adapterA.getRaffleState().status).toBe('ELIMINATING');

    const eliminatedIds = adapterA.getRafflePrizes()[0].eliminatedIds;
    expect(eliminatedIds).toHaveLength(2);
    const expectedSurvivor = prizes[0].entries.find(e => !eliminatedIds.includes(e.id))!;

    // Advancing after penultimate elimination animation must immediately announce survivor as WINNER (no 1-slice SPINNING!)
    const didAdvance = await adapterA.advanceRaffleFromElimination(s2.spinData!.spinId);
    expect(didAdvance).toBe(true);
    const finalState = adapterA.getRaffleState();
    expect(finalState.status).toBe('WINNER');
    expect(finalState.currentRound).toBe(3);
    expect(adapterA.getRafflePrizes()[0].winner?.entryId).toBe(expectedSurvivor.id);
    expect(adapterA.getRafflePrizes()[0].winner?.name).toBe(expectedSurvivor.name);
    expect(adapterA.getRaffleHistory()).toHaveLength(1);
    expect(adapterA.getRaffleHistory()[0].winnerName).toBe(expectedSurvivor.name);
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
