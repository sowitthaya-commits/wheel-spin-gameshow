import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, fireEvent } from '@testing-library/react';

const mockSwitchStageToWheel = vi.fn();
const mockSwitchStageToRafflePrize = vi.fn();

const mockSync = {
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
  slices: [{ id: 's1', label: 'A', color: '#111', percentage: 100, stock: -1, wonCount: 0 }],
  players: [{ id: 'p1', name: 'คุณสมชาย' }],
  history: [],
  rafflePrizes: [
    {
      id: 'rp1',
      name: 'รางวัลที่ 1',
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
