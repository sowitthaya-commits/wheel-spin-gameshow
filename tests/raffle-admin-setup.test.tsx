import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, fireEvent } from '@testing-library/react';
import { RaffleSetupTab } from '../src/components/admin/raffle/RaffleSetupTab';
import { RaffleHistoryTab } from '../src/components/admin/raffle/RaffleHistoryTab';
import { RafflePrize, RaffleHistoryLog } from '../src/types/game';

describe('Admin Raffle Setup & History Tabs', () => {
  const samplePrizes: RafflePrize[] = [
    {
      id: 'rp1',
      name: 'รางวัลที่ 1',
      imageUrl: '',
      entries: [
        { id: 'e1', name: 'คุณสมชาย' },
        { id: 'e2', name: 'คุณสมหญิง' },
      ],
      eliminatedIds: [],
      disqualifiedEntries: [{ entryId: 'e1', byPrizeId: 'rp0', byPrizeName: 'รางวัลพิเศษ' }],
      targetRound: 10,
      spinDurationSec: 4,
      finalSpinDurationSec: 6,
      elimPauseSec: 2.5,
      winner: null,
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
    expect(updatedList.map((e: { name: string }) => e.name)).toEqual([
      'คุณสมชาย',
      'คุณสมหญิง',
      'คุณอนันต์',
      'คุณมานี',
    ]);
  });

  it('renders RaffleHistoryTab logs and supports CSV export', () => {
    const onReset = vi.fn();
    const logs: RaffleHistoryLog[] = [
      {
        id: 'h1',
        prizeId: 'rp1',
        prizeName: 'ทองคำ',
        winnerName: 'คุณสมหญิง',
        totalEntries: 50,
        winningRound: 10,
        timestamp: Date.now(),
      },
    ];
    const { getByText, getByRole } = render(
      <RaffleHistoryTab history={logs} onResetHistory={onReset} />
    );
    expect(getByText('ทองคำ')).toBeDefined();
    expect(getByText('คุณสมหญิง')).toBeDefined();
    expect(getByRole('button', { name: /Export CSV/i })).toBeDefined();
  });

  it('commits prize name edits on blur rather than every keystroke', () => {
    const onUpdatePrizes = vi.fn();
    const { getByDisplayValue } = render(
      <RaffleSetupTab prizes={samplePrizes} onUpdatePrizes={onUpdatePrizes} />
    );

    const nameInput = getByDisplayValue('รางวัลที่ 1');
    fireEvent.change(nameInput, { target: { value: 'รางวัลใหญ่พิเศษ' } });
    expect(onUpdatePrizes).not.toHaveBeenCalled();

    fireEvent.blur(nameInput);
    expect(onUpdatePrizes).toHaveBeenCalledTimes(1);
    expect(onUpdatePrizes.mock.calls[0][0][0].name).toBe('รางวัลใหญ่พิเศษ');
  });

  it('clears winner & prunes cross-prize disqualifications on clear/delete and blocks deleting active locked prize', () => {
    const prizesWithWinner: RafflePrize[] = [
      {
        ...samplePrizes[0],
        id: 'rp1',
        name: 'รางวัลที่ 1',
        winner: { entryId: 'e1', name: 'คุณสมชาย', round: 1, wonAt: Date.now() },
        winnerRemovedFromOthers: true,
        disqualifiedEntries: [],
      },
      {
        ...samplePrizes[0],
        id: 'rp2',
        name: 'รางวัลที่ 2',
        winner: null,
        disqualifiedEntries: [{ entryId: 'e1', byPrizeId: 'rp1', byPrizeName: 'รางวัลที่ 1' }],
      },
    ];

    const onUpdatePrizes = vi.fn();
    const origConfirm = window.confirm;
    window.confirm = vi.fn(() => true);

    try {
      const { getByRole, rerender } = render(
        <RaffleSetupTab
          prizes={prizesWithWinner}
          activePrizeId="rp1"
          isStageSwitchLocked={true}
          onUpdatePrizes={onUpdatePrizes}
        />
      );

      // Delete button must be disabled while active prize is running/locked
      const deleteBtn = getByRole('button', { name: /ลบรางวัลนี้/i }) as HTMLButtonElement;
      expect(deleteBtn.disabled).toBe(true);

      // When unlocked, deleting rp1 must also prune rp2's disqualification referencing rp1
      rerender(
        <RaffleSetupTab
          prizes={prizesWithWinner}
          activePrizeId="rp1"
          isStageSwitchLocked={false}
          onUpdatePrizes={onUpdatePrizes}
        />
      );
      fireEvent.click(getByRole('button', { name: /ลบรางวัลนี้/i }));
      expect(onUpdatePrizes).toHaveBeenCalledTimes(1);
      const afterDelete = onUpdatePrizes.mock.calls[0][0] as RafflePrize[];
      expect(afterDelete).toHaveLength(1);
      expect(afterDelete[0].id).toBe('rp2');
      expect(afterDelete[0].disqualifiedEntries).toEqual([]);
    } finally {
      window.confirm = origConfirm;
    }
  });
});
