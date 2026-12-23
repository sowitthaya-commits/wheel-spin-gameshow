import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, fireEvent } from '@testing-library/react';
import { RaffleLiveTab } from '../src/components/admin/raffle/RaffleLiveTab';
import { RafflePrize, RaffleState } from '../src/types/game';

describe('Admin RaffleLiveTab', () => {
  const makePrizes = (): RafflePrize[] => [
    {
      id: 'rp1',
      name: 'รางวัลที่ 1',
      imageUrl: '',
      entries: [
        { id: 'e1', name: 'คุณสมชาย' },
        { id: 'e2', name: 'คุณสมหญิง' },
      ],
      eliminatedIds: [],
      disqualifiedEntries: [],
      targetRound: 5,
      spinDurationSec: 4,
      finalSpinDurationSec: 6,
      elimPauseSec: 2.5,
      winner: null,
    },
    {
      id: 'rp2',
      name: 'รางวัลที่ 2',
      imageUrl: '',
      entries: [
        { id: 'b1', name: 'คุณสมชาย' },
        { id: 'b2', name: 'คุณอนันต์' },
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

  const idleState: RaffleState = {
    activePrizeId: 'rp1',
    status: 'IDLE',
    currentRound: 0,
    spinData: null,
    lastEliminated: null,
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

  it('locks Reset Prize, Adjust Target Round, and Remove Winner while isStageSwitchLocked is true', () => {
    const prizes = makePrizes();
    prizes[0].winner = { entryId: 'e1', name: 'คุณสมชาย', round: 2, wonAt: Date.now() };
    const { getByRole } = render(
      <RaffleLiveTab
        prizes={prizes}
        raffleState={{ ...idleState, activePrizeId: 'rp2', status: 'SPINNING' }}
        liveStageMode="RAFFLE"
        isStageSwitchLocked={true}
        onPublishPrizeToStage={vi.fn()}
        onTriggerSpin={vi.fn()}
        onPauseRaffle={vi.fn()}
        onResetPrize={vi.fn()}
        onResetAllPrizes={vi.fn()}
        onRemoveWinnerFromOthers={vi.fn()}
        onAdjustTargetRound={vi.fn()}
      />
    );
    // Select rp1 (not the spinning prize) — mutations must STILL be locked while another prize spins
    fireEvent.click(getByRole('button', { name: /รางวัลที่ 1/i }));
    expect((getByRole('button', { name: /รีเซ็ตรางวัลนี้/i }) as HTMLButtonElement).disabled).toBe(true);
    expect((getByRole('button', { name: /ลบชื่อผู้ชนะออกจากรางวัลอื่น/i }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows Resume label when returning to a partially drawn prize in IDLE', () => {
    const prizes = makePrizes();
    prizes[0].entries = [
      { id: 'e1', name: 'A' },
      { id: 'e2', name: 'B' },
      { id: 'e3', name: 'C' },
      { id: 'e4', name: 'D' },
      { id: 'e5', name: 'E' },
    ];
    prizes[0].eliminatedIds = ['e1', 'e2'];
    prizes[0].targetRound = 5;

    const { getByRole } = render(
      <RaffleLiveTab
        prizes={prizes}
        raffleState={{ ...idleState, activePrizeId: 'rp1', status: 'IDLE', currentRound: 2 }}
        liveStageMode="RAFFLE"
        isStageSwitchLocked={false}
        onPublishPrizeToStage={vi.fn()}
        onTriggerSpin={vi.fn()}
        onPauseRaffle={vi.fn()}
        onResetPrize={vi.fn()}
        onResetAllPrizes={vi.fn()}
        onRemoveWinnerFromOthers={vi.fn()}
        onAdjustTargetRound={vi.fn()}
      />
    );
    expect(getByRole('button', { name: /หมุนต่อ \(รอบที่ 3\)/i })).toBeDefined();
  });

  it('shows always-visible winner disqualification banner even when viewing another prize (e.g. Prize 2 after Prize 1 won) and supports Shuffle button', () => {
    const prizes = makePrizes();
    prizes[0].winner = { entryId: 'e1', name: 'คุณสมชาย', round: 2, wonAt: Date.now() };
    const onDisqualify = vi.fn();
    const onShuffle = vi.fn();

    const { getByRole } = render(
      <RaffleLiveTab
        prizes={prizes}
        raffleState={{ ...idleState, activePrizeId: 'rp2', status: 'IDLE', currentRound: 0 }}
        liveStageMode="RAFFLE"
        isStageSwitchLocked={false}
        onPublishPrizeToStage={vi.fn()}
        onTriggerSpin={vi.fn()}
        onPauseRaffle={vi.fn()}
        onResetPrize={vi.fn()}
        onResetAllPrizes={vi.fn()}
        onRemoveWinnerFromOthers={onDisqualify}
        onAdjustTargetRound={vi.fn()}
        onShufflePrize={onShuffle}
      />
    );

    // Even though rp2 is currently selected (not rp1!), Admin immediately sees the disqualify button for rp1's winner!
    const quickDisqBtn = getByRole('button', { name: /ตัดสิทธิ์.*คุณสมชาย/i });
    fireEvent.click(quickDisqBtn);
    expect(onDisqualify).toHaveBeenCalledWith('rp1');

    // Shuffle button re-shuffles the selected prize wheel
    const shuffleBtn = getByRole('button', { name: /สลับตำแหน่งวงล้อ/i });
    fireEvent.click(shuffleBtn);
    expect(onShuffle).toHaveBeenCalledWith('rp2');
  });
});
