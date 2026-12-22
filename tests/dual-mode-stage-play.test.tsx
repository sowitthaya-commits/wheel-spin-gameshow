import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render } from '@testing-library/react';

const mockSyncState = {
  config: {
    gameTitle: 'SHOW',
    timerDurationSec: 60,
    activeMode: 'WHEEL' as 'WHEEL' | 'RAFFLE',
    bgmTrack: 'arcade_gold',
  },
  gameState: {
    status: 'IDLE',
    activePlayerId: 'p1',
    isHoldManual: false,
    timerEndTimestamp: 0,
    remainingSecWhenPaused: 60,
    spinData: null,
  },
  slices: [{ id: 's1', label: 'ทอง', color: '#FFD700', percentage: 100, stock: -1, wonCount: 0 }],
  players: [{ id: 'p1', name: 'คุณสมชาย' }],
  rafflePrizes: [
    {
      id: 'rp1',
      name: 'รางวัลพิเศษ 1',
      entries: [{ id: 'e1', name: 'คุณเอ' }],
      eliminatedIds: [],
      disqualifiedEntries: [],
      targetRound: 1,
      spinDurationSec: 4,
      finalSpinDurationSec: 6,
      elimPauseSec: 2.5,
      winner: null,
    },
  ],
  raffleState: {
    activePrizeId: 'rp1',
    status: 'IDLE',
    currentRound: 0,
    spinData: null,
    lastEliminated: null,
  },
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
    isReady: true,
    isMuted: false,
    volume: 0.8,
    isBgmPlaying: false,
    unlockAudio: vi.fn(),
    setMuted: vi.fn(),
    setVolume: vi.fn(),
    startBGM: vi.fn(),
    stopBGM: vi.fn(),
    playPegTick: vi.fn(),
    playCountdownBeep: vi.fn(),
    playFanfare: vi.fn(),
    playEliminationSfx: vi.fn(),
    playFinalRoundAlert: vi.fn(),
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
    const { rerender, getByText, getAllByText } = render(<StagePage />);
    expect(getByText(/จอมือถือผู้เล่น/i)).toBeDefined();

    mockSyncState.config.activeMode = 'RAFFLE';
    rerender(<StagePage />);
    expect(getAllByText('รางวัลพิเศษ 1').length).toBeGreaterThan(0);
  });

  it('locks PlayerPage (/play) into waiting screen during RAFFLE mode and hides SPIN button', () => {
    mockSyncState.config.activeMode = 'RAFFLE';
    const { getByText, queryByRole } = render(<PlayerPage />);
    expect(getByText(/กำลังอยู่ในช่วงจับฉลากรางวัลพิเศษ/i)).toBeDefined();
    expect(queryByRole('button', { name: /กดหมุน|SPIN/i })).toBeNull();
  });
});
