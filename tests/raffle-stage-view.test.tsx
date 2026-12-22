import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render } from '@testing-library/react';
import { EliminationOverlay } from '../src/components/raffle/EliminationOverlay';
import { RaffleWinnerModal } from '../src/components/raffle/RaffleWinnerModal';
import { RaffleStageView } from '../src/components/raffle/RaffleStageView';
import { RafflePrize, RaffleState } from '../src/types/game';

const mockPlayFanfare = vi.fn();

vi.mock('canvas-confetti', () => ({ default: vi.fn() }));
vi.mock('../src/hooks/useSoundEngine', () => ({
  useSoundEngine: () => ({
    playPegTick: vi.fn(),
    playEliminationSfx: vi.fn(),
    playFinalRoundAlert: vi.fn(),
    playFanfare: mockPlayFanfare,
  }),
}));

describe('Raffle Stage Components', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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

  it('RaffleStageView shows final round badge, eliminated list, and quiet completed banner when returning to won prize in IDLE', () => {
    const prize: RafflePrize = {
      id: 'rp1',
      name: 'iPhone 16 Pro',
      imageUrl: 'data:image/webp;base64,BBBB',
      entries: [
        { id: 'e1', name: 'คุณเอ' },
        { id: 'e2', name: 'คุณบี' },
      ],
      eliminatedIds: ['e1'],
      disqualifiedEntries: [],
      targetRound: 2,
      spinDurationSec: 4,
      finalSpinDurationSec: 6,
      elimPauseSec: 2.5,
      winner: { entryId: 'e2', name: 'คุณบี', round: 2, wonAt: Date.now() },
    };
    const idleState: RaffleState = {
      activePrizeId: 'rp1',
      status: 'IDLE',
      currentRound: 1,
      spinData: null,
      lastEliminated: null,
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

  it('does not replay winner fanfare on reload if spinId was already dismissed locally', () => {
    window.localStorage.setItem('raffle_dismissed_spin_id', 'spin_done_1');
    const prize: RafflePrize = {
      id: 'rp1',
      name: 'iPhone 16 Pro',
      entries: [{ id: 'e1', name: 'คุณเอ' }],
      eliminatedIds: [],
      disqualifiedEntries: [],
      targetRound: 1,
      spinDurationSec: 4,
      finalSpinDurationSec: 6,
      elimPauseSec: 2.5,
      winner: { entryId: 'e1', name: 'คุณเอ', round: 1, wonAt: Date.now() },
    };
    const winnerState: RaffleState = {
      activePrizeId: 'rp1',
      status: 'WINNER',
      currentRound: 1,
      spinData: {
        spinId: 'spin_done_1',
        prizeId: 'rp1',
        round: 1,
        targetRound: 1,
        isFinalRound: true,
        startAngle: 0,
        targetAngle: 2880,
        durationMs: 6000,
        startTimestamp: Date.now() - 7000,
        selectedEntryId: 'e1',
        selectedName: 'คุณเอ',
      },
      lastEliminated: null,
    };

    render(
      <RaffleStageView
        gameTitle="LUCKY SHOW"
        prizes={[prize]}
        raffleState={winnerState}
        onCompleteSpin={vi.fn()}
        onAdvanceFromElimination={vi.fn()}
      />
    );
    expect(mockPlayFanfare).not.toHaveBeenCalled();
  });

  it('does NOT call onAdvanceFromElimination in readOnlyViewer mode during ELIMINATING', async () => {
    vi.useFakeTimers();
    try {
      const onAdvance = vi.fn();
      const prize: RafflePrize = {
        id: 'rp1',
        name: 'iPhone 16 Pro',
        entries: [
          { id: 'e1', name: 'คุณเอ' },
          { id: 'e2', name: 'คุณบี' },
        ],
        eliminatedIds: ['e1'],
        disqualifiedEntries: [],
        targetRound: 2,
        spinDurationSec: 4,
        finalSpinDurationSec: 6,
        elimPauseSec: 0.5,
        winner: null,
      };
      const elimState: RaffleState = {
        activePrizeId: 'rp1',
        status: 'ELIMINATING',
        currentRound: 1,
        spinData: {
          spinId: 'spin_elim_1',
          prizeId: 'rp1',
          round: 1,
          targetRound: 2,
          isFinalRound: false,
          startAngle: 0,
          targetAngle: 2160,
          durationMs: 4000,
          startTimestamp: Date.now() - 4100,
          selectedEntryId: 'e1',
          selectedName: 'คุณเอ',
        },
        lastEliminated: {
          entryId: 'e1',
          name: 'คุณเอ',
          round: 1,
          shownAt: Date.now(),
        },
      };

      render(
        <RaffleStageView
          gameTitle="LUCKY SHOW"
          prizes={[prize]}
          raffleState={elimState}
          readOnlyViewer={true}
          onCompleteSpin={vi.fn()}
          onAdvanceFromElimination={onAdvance}
        />
      );

      vi.advanceTimersByTime(3000);
      expect(onAdvance).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
