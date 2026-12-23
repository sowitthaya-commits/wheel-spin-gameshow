'use client';

import React from 'react';
import { RaffleHistoryLog, RafflePrize } from '../../../types/game';
import { normalizeParticipantName } from '../../../lib/raffle-math';
import { Trophy, Download, Trash2, UserMinus, CheckCircle2 } from 'lucide-react';

interface RaffleHistoryTabProps {
  history: RaffleHistoryLog[];
  prizes?: RafflePrize[];
  isStageSwitchLocked?: boolean;
  onRemoveWinnerFromOthers?: (wonPrizeId: string) => Promise<number> | void;
  onResetHistory: () => Promise<void> | void;
}

export const RaffleHistoryTab: React.FC<RaffleHistoryTabProps> = ({
  history,
  prizes = [],
  isStageSwitchLocked = false,
  onRemoveWinnerFromOthers,
  onResetHistory,
}) => {
  const getPendingOtherPrizesCount = (prizeId: string, winnerName: string): number => {
    const key = normalizeParticipantName(winnerName);
    return prizes.filter(other => {
      if (other.id === prizeId || other.winner !== null) return false;
      const disqIds = new Set((other.disqualifiedEntries || []).map(d => d.entryId));
      return other.entries.some(e => !disqIds.has(e.id) && normalizeParticipantName(e.name) === key);
    }).length;
  };
  const handleExportCsv = () => {
    if (history.length === 0) return;

    const header = ['รางวัล', 'ผู้โชคดี', 'รอบตัดสิน', 'ผู้มีสิทธิ์ทั้งหมด', 'วันเวลา'];
    const rows = history.map(log => [
      `"${log.prizeName.replace(/"/g, '""')}"`,
      `"${log.winnerName.replace(/"/g, '""')}"`,
      log.winningRound,
      log.totalEntries,
      `"${new Date(log.timestamp).toLocaleString('th-TH')}"`,
    ]);

    const csvContent = '\uFEFF' + [header.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `raffle-winners-${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleResetClick = () => {
    if (
      typeof window !== 'undefined' &&
      !window.confirm('ยืนยันล้างประวัติผู้ชนะจับฉลากทั้งหมด?')
    ) {
      return;
    }
    onResetHistory();
  };

  return (
    <div className="rounded-3xl border border-white/10 bg-stage-card/80 p-6 backdrop-blur-md shadow-xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-2 text-gold font-bold text-sm uppercase tracking-wider">
          <Trophy className="h-5 w-5" />
          <span>ประวัติผู้ชนะการจับฉลาก ({history.length} รายการ)</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleExportCsv}
            disabled={history.length === 0}
            className="flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2 text-xs font-bold text-white shadow hover:brightness-110 disabled:opacity-40 transition"
          >
            <Download className="h-4 w-4" />
            <span>Export CSV</span>
          </button>
          <button
            onClick={handleResetClick}
            disabled={history.length === 0}
            className="flex items-center gap-1.5 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs font-bold text-red-400 hover:bg-red-500/20 disabled:opacity-40 transition"
          >
            <Trash2 className="h-4 w-4" />
            <span>ล้างประวัติ</span>
          </button>
        </div>
      </div>

      {history.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-black/20 p-10 text-center text-sm text-white/45">
          ยังไม่มีประวัติผู้ชนะในโหมดจับฉลากรางวัล
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-xs uppercase text-white/50">
                <th className="py-3 px-4">รางวัล</th>
                <th className="py-3 px-4">ผู้โชคดี</th>
                <th className="py-3 px-4 text-center">รอบที่ชนะ</th>
                <th className="py-3 px-4 text-center">ผู้มีสิทธิ์</th>
                <th className="py-3 px-4 text-right">เวลา</th>
                {onRemoveWinnerFromOthers && (
                  <th className="py-3 px-4 text-right">ตัดสิทธิ์รางวัลอื่น</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {history.map(log => {
                const pendingCount = getPendingOtherPrizesCount(log.prizeId, log.winnerName);
                const linkedPrize = prizes.find(p => p.id === log.prizeId);
                return (
                  <tr key={log.id} className="hover:bg-white/5 transition">
                    <td className="py-3 px-4 font-bold text-gold">{log.prizeName}</td>
                    <td className="py-3 px-4 font-extrabold text-white">{log.winnerName}</td>
                    <td className="py-3 px-4 text-center text-white/80">รอบที่ {log.winningRound}</td>
                    <td className="py-3 px-4 text-center text-white/70">{log.totalEntries} คน</td>
                    <td className="py-3 px-4 text-right text-xs text-white/50">
                      {new Date(log.timestamp).toLocaleString('th-TH')}
                    </td>
                    {onRemoveWinnerFromOthers && (
                      <td className="py-3 px-4 text-right">
                        {pendingCount > 0 && linkedPrize?.winner ? (
                          <button
                            onClick={() => onRemoveWinnerFromOthers(log.prizeId)}
                            disabled={isStageSwitchLocked}
                            className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 px-3 py-1.5 text-xs font-black text-white shadow hover:brightness-110 disabled:opacity-40 transition"
                          >
                            <UserMinus className="h-3.5 w-3.5" />
                            <span>ตัดสิทธิ์ ({pendingCount} รางวัล)</span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>เรียบร้อย</span>
                          </span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
