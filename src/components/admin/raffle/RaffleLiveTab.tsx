'use client';

import React, { useState, useMemo } from 'react';
import { AppGameMode, RafflePrize, RaffleState } from '../../../types/game';
import { getRemainingRaffleEntries, normalizeParticipantName } from '../../../lib/raffle-math';
import {
  Gift,
  Play,
  Pause,
  RotateCcw,
  Tv,
  AlertTriangle,
  Trophy,
  UserMinus,
  CheckCircle2,
  UserX,
  RefreshCw,
  Shuffle,
} from 'lucide-react';

interface RaffleLiveTabProps {
  prizes: RafflePrize[];
  raffleState: RaffleState;
  liveStageMode: AppGameMode;
  isStageSwitchLocked: boolean;
  onPublishPrizeToStage: (prizeId: string) => Promise<void> | void;
  onTriggerSpin: (prizeId: string) => Promise<boolean> | void;
  onPauseRaffle: () => Promise<void> | void;
  onResetPrize: (prizeId: string) => Promise<void> | void;
  onResetAllPrizes: () => Promise<void> | void;
  onRemoveWinnerFromOthers: (wonPrizeId: string) => Promise<number> | void;
  onAdjustTargetRound: (prizeId: string, newTargetRound: number) => Promise<void> | void;
  onShufflePrize?: (prizeId: string) => Promise<void> | void;
}

export const RaffleLiveTab: React.FC<RaffleLiveTabProps> = ({
  prizes,
  raffleState,
  liveStageMode,
  isStageSwitchLocked,
  onPublishPrizeToStage,
  onTriggerSpin,
  onPauseRaffle,
  onResetPrize,
  onResetAllPrizes,
  onRemoveWinnerFromOthers,
  onAdjustTargetRound,
  onShufflePrize,
}) => {
  const [selectedPrizeId, setSelectedPrizeId] = useState<string>(
    raffleState.activePrizeId || prizes[0]?.id || ''
  );

  const selectedPrize = useMemo(
    () => prizes.find(p => p.id === selectedPrizeId) || prizes[0] || null,
    [prizes, selectedPrizeId]
  );

  const remainingEntries = useMemo(
    () => (selectedPrize ? getRemainingRaffleEntries(selectedPrize) : []),
    [selectedPrize]
  );

  const isSelectedLiveOnStage = Boolean(
    selectedPrize && liveStageMode === 'RAFFLE' && raffleState.activePrizeId === selectedPrize.id
  );

  const isSelectedSpinning = isSelectedLiveOnStage && raffleState.status === 'SPINNING';
  const isSelectedEliminating = isSelectedLiveOnStage && raffleState.status === 'ELIMINATING';
  const isSelectedPaused = isSelectedLiveOnStage && raffleState.status === 'PAUSED';
  const isSelectedRunning = isSelectedSpinning || isSelectedEliminating;

  const isFreshDraw = !isSelectedPaused && (selectedPrize?.eliminatedIds.length || 0) === 0;
  const isLowEntries = Boolean(
    selectedPrize &&
      !selectedPrize.winner &&
      isFreshDraw &&
      remainingEntries.length > 0 &&
      remainingEntries.length < selectedPrize.targetRound
  );

  const canStartOrResume = Boolean(
    selectedPrize &&
      isSelectedLiveOnStage &&
      !selectedPrize.winner &&
      !isSelectedRunning &&
      remainingEntries.length > 0 &&
      !isLowEntries
  );

  // Always-visible list of ALL won prizes whose winners still appear in any other unfinished prizes
  const pendingWinnerDisqualifications = useMemo(() => {
    return prizes
      .filter(won => Boolean(won.winner))
      .map(won => {
        const winnerKey = normalizeParticipantName(won.winner!.name);
        const targetPrizes = prizes.filter(other => {
          if (other.id === won.id || other.winner !== null) return false;
          const disqIds = new Set((other.disqualifiedEntries || []).map(d => d.entryId));
          return other.entries.some(
            e => !disqIds.has(e.id) && normalizeParticipantName(e.name) === winnerKey
          );
        });
        return { wonPrize: won, targetPrizes };
      })
      .filter(item => item.targetPrizes.length > 0);
  }, [prizes]);

  // Compute matching unfinished other prizes for the winner of selectedPrize
  const matchingOtherPrizes = useMemo(() => {
    if (!selectedPrize?.winner) return [];
    const found = pendingWinnerDisqualifications.find(item => item.wonPrize.id === selectedPrize.id);
    return found ? found.targetPrizes : [];
  }, [pendingWinnerDisqualifications, selectedPrize]);

  const eliminatedList = useMemo(() => {
    if (!selectedPrize) return [];
    const map = new Map(selectedPrize.entries.map(e => [e.id, e]));
    return (selectedPrize.eliminatedIds || [])
      .map((id, idx) => ({ round: idx + 1, entry: map.get(id) }))
      .filter((x): x is { round: number; entry: { id: string; name: string } } => Boolean(x.entry));
  }, [selectedPrize]);

  const handleResetPrizeClick = () => {
    if (!selectedPrize) return;
    if (
      typeof window !== 'undefined' &&
      !window.confirm(
        `ยืนยันรีเซ็ต "${selectedPrize.name}"?\nระบบจะคืนรายชื่อที่ถูกคัดออก ล้างผู้ชนะ และคืนสิทธิ์ที่ตัดออกจากรางวัลอื่นทั้งหมด`
      )
    ) {
      return;
    }
    onResetPrize(selectedPrize.id);
  };

  const handleResetAllClick = () => {
    if (
      typeof window !== 'undefined' &&
      !window.confirm(
        'ยืนยันรีเซ็ตทุกรางวัลเพื่อเริ่มงานจริง?\nระบบจะล้างผลซ้อมและคืนรายชื่อทั้งหมด (รูปรางวัลและรายชื่อที่นำเข้าจะยังอยู่ครบ)'
      )
    ) {
      return;
    }
    onResetAllPrizes();
  };

  return (
    <div className="flex flex-col gap-6">
      {/* 0. Always-Visible Cross-Prize Winner Disqualification Banner (Visible regardless of which prize is selected) */}
      {pendingWinnerDisqualifications.length > 0 && (
        <div className="rounded-3xl border-2 border-rose-500/70 bg-gradient-to-r from-rose-950/80 via-stage-card to-amber-950/50 p-5 backdrop-blur-md shadow-[0_0_30px_rgba(244,63,94,0.25)]">
          <div className="flex items-center gap-2 text-rose-300 font-black text-sm uppercase tracking-wider mb-3">
            <UserMinus className="h-5 w-5 text-rose-400" />
            <span>ตัดสิทธิ์ผู้ชนะรางวัลที่จับไปแล้วออกจากรางวัลที่เหลือ</span>
          </div>

          <div className="flex flex-col gap-2.5">
            {pendingWinnerDisqualifications.map(({ wonPrize, targetPrizes }) => (
              <div
                key={wonPrize.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-white/15 bg-black/40 px-4 py-3"
              >
                <div className="text-sm">
                  <span className="font-bold text-gold">{wonPrize.name}</span>
                  <span className="text-white/60"> — ผู้ชนะ: </span>
                  <strong className="text-white text-base">{wonPrize.winner!.name}</strong>
                  <p className="text-xs text-amber-200/90 mt-0.5">
                    ยังมีชื่ออยู่ใน: {targetPrizes.map(p => p.name).join(', ')}
                  </p>
                </div>

                <button
                  onClick={() => onRemoveWinnerFromOthers(wonPrize.id)}
                  disabled={isStageSwitchLocked}
                  className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 px-4 py-2.5 text-xs font-black text-white shadow-lg hover:brightness-110 active:scale-95 disabled:opacity-40 transition shrink-0"
                >
                  <UserMinus className="h-4 w-4" />
                  <span>ตัดสิทธิ์ {wonPrize.winner!.name} ออกจากรางวัลที่เหลือ</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 1. Local Prize Selector Cards */}
      <div className="rounded-3xl border border-white/10 bg-stage-card/80 p-6 backdrop-blur-md shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2 text-gold font-bold text-sm uppercase tracking-wider">
            <Gift className="h-5 w-5" />
            <span>เลือกรางวัลเพื่อควบคุมหรือเตรียมความพร้อม (ไม่เปลี่ยนจอใหญ่จนกว่าจะกดสั่ง)</span>
          </div>
          <button
            onClick={handleResetAllClick}
            disabled={isStageSwitchLocked}
            className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-white/75 hover:bg-white/15 disabled:opacity-40 transition self-start sm:self-auto"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>รีเซ็ตทุกรางวัลเพื่อเริ่มงานจริง</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {prizes.map((p, idx) => {
            const isSelected = selectedPrize?.id === p.id;
            const isOnStage = liveStageMode === 'RAFFLE' && raffleState.activePrizeId === p.id;
            const activeCount = getRemainingRaffleEntries(p).length;

            return (
              <button
                key={p.id}
                onClick={() => setSelectedPrizeId(p.id)}
                className={`text-left rounded-2xl p-3.5 border transition flex flex-col gap-2 relative ${
                  isSelected
                    ? 'border-gold bg-gold/15 shadow-[0_0_20px_rgba(245,176,65,0.3)]'
                    : 'border-white/10 bg-stage-dark/80 hover:border-white/30'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-black text-gold uppercase">
                    #{idx + 1}
                  </span>
                  <div className="flex items-center gap-1">
                    {isOnStage && (
                      <span className="rounded-full bg-red-500/25 border border-red-400/60 px-2 py-0.5 text-[10px] font-black text-red-200 animate-pulse">
                        กำลังแสดงบนจอใหญ่
                      </span>
                    )}
                    {p.winner && (
                      <span className="flex items-center gap-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        จบแล้ว
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  {p.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={p.imageUrl}
                      alt={p.name}
                      className="h-10 w-10 rounded-lg object-cover bg-black/50 border border-white/10 shrink-0"
                    />
                  ) : (
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gold/10 text-gold shrink-0">
                      <Gift className="h-5 w-5" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-black text-white truncate">{p.name}</p>
                    <p className="text-[11px] text-white/60">
                      เหลือ {activeCount}/{p.entries.length} ชื่อ • รอบที่ {p.targetRound}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Selected Prize Live Controls */}
      {selectedPrize && (
        <div className="rounded-3xl border border-white/10 bg-stage-card/80 p-6 backdrop-blur-md shadow-xl flex flex-col gap-5">
          {/* Header & Publish to Stage CTA */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-white/10">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-black text-white">{selectedPrize.name}</h2>
                {isSelectedLiveOnStage ? (
                  <span className="rounded-full bg-emerald-500/20 border border-emerald-400/50 px-3 py-0.5 text-xs font-black text-emerald-300">
                    กำลังแสดงบนจอใหญ่แล้ว
                  </span>
                ) : (
                  <span className="rounded-full bg-white/10 border border-white/20 px-3 py-0.5 text-xs font-bold text-white/60">
                    ยังไม่ได้แสดงบนจอใหญ่
                  </span>
                )}
              </div>
              <p className="text-xs text-white/60 mt-1">
                รายชื่อคงเหลือ: <strong className="text-white">{remainingEntries.length}</strong> /{' '}
                {selectedPrize.entries.length} คน • รอบตัดสิน:{' '}
                <strong className="text-gold">รอบที่ {selectedPrize.targetRound}</strong> •
                ความเร็วหมุน {selectedPrize.spinDurationSec} วิ (รอบตัดสิน{' '}
                {selectedPrize.finalSpinDurationSec} วิ)
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onShufflePrize && !selectedPrize.winner && remainingEntries.length > 1 && (
                <button
                  onClick={() => onShufflePrize(selectedPrize.id)}
                  disabled={isStageSwitchLocked}
                  title="สุ่มสลับตำแหน่งรายชื่อบนวงล้อใหม่ทันที"
                  className="flex items-center justify-center gap-1.5 rounded-2xl border border-gold/40 bg-gold/10 px-4 py-3 text-xs font-bold text-gold hover:bg-gold/20 active:scale-95 disabled:opacity-40 transition"
                >
                  <Shuffle className="h-4 w-4" />
                  <span>สลับตำแหน่งวงล้อ</span>
                </button>
              )}

              {!isSelectedLiveOnStage && (
                <button
                  onClick={() => onPublishPrizeToStage(selectedPrize.id)}
                  disabled={isStageSwitchLocked}
                  className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-3 text-sm font-black text-white shadow-lg hover:brightness-110 active:scale-95 disabled:opacity-40 transition"
                >
                  <Tv className="h-4 w-4" />
                  <span>แสดงรางวัลนี้บนจอใหญ่</span>
                </button>
              )}
            </div>
          </div>

          {/* Low Entries Warning Banner */}
          {isLowEntries && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-amber-400/50 bg-amber-500/15 p-4 text-amber-200">
              <div className="flex items-start gap-2.5 text-xs">
                <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  รายชื่อที่เหลือ (<strong>{remainingEntries.length} คน</strong>) น้อยกว่ารอบตัดสินที่ตั้งไว้
                  (<strong>รอบที่ {selectedPrize.targetRound}</strong>) กรุณาปรับรอบตัดสินหรือเพิ่มรายชื่อก่อนเริ่ม
                </span>
              </div>
              <button
                onClick={() => onAdjustTargetRound(selectedPrize.id, remainingEntries.length)}
                disabled={isStageSwitchLocked}
                className="shrink-0 rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-stage-dark hover:brightness-110 disabled:opacity-40 transition"
              >
                ปรับรอบตัดสินเป็นรอบที่ {remainingEntries.length}
              </button>
            </div>
          )}

          {/* Empty entries notice */}
          {remainingEntries.length === 0 && !selectedPrize.winner && (
            <div className="flex items-center gap-2 rounded-2xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-200">
              <AlertTriangle className="h-4 w-4 text-red-400 shrink-0" />
              <span>ยังไม่มีรายชื่อผู้มีสิทธิ์ในรางวัลนี้ กรุณานำเข้า Excel หรือเพิ่มรายชื่อในแท็บ &ldquo;จัดการรางวัล &amp; รายชื่อ&rdquo;</span>
            </div>
          )}

          {/* Off-stage start hint */}
          {!isSelectedLiveOnStage && !selectedPrize.winner && (
            <p className="text-xs text-blue-300/90">
              💡 กดปุ่ม <strong>&ldquo;แสดงรางวัลนี้บนจอใหญ่&rdquo;</strong> ด้านบนก่อน จึงจะสามารถกดเริ่มจับรางวัลได้
            </p>
          )}

          {/* Primary Action Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Start / Resume */}
            <button
              onClick={() => onTriggerSpin(selectedPrize.id)}
              disabled={!canStartOrResume}
              className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 py-4 px-5 font-black text-white shadow-lg hover:brightness-110 active:scale-95 disabled:opacity-40 transition"
            >
              <Play className="h-5 w-5 fill-white" />
              <span>
                {isSelectedRunning
                  ? `กำลังหมุนรอบที่ ${raffleState.currentRound} / ${selectedPrize.targetRound}...`
                  : isSelectedPaused || selectedPrize.eliminatedIds.length > 0
                  ? `หมุนต่อ (รอบที่ ${(isSelectedLiveOnStage ? raffleState.currentRound : selectedPrize.eliminatedIds.length) + 1})`
                  : 'เริ่มจับรางวัล (Start)'}
              </span>
            </button>

            {/* Pause */}
            <button
              onClick={onPauseRaffle}
              disabled={!isSelectedRunning || Boolean(raffleState.pauseRequested)}
              className="flex items-center justify-center gap-2 rounded-2xl border border-amber-400/40 bg-amber-500/15 py-4 px-5 font-bold text-amber-200 hover:bg-amber-500/25 active:scale-95 disabled:opacity-40 transition"
            >
              <Pause className="h-5 w-5" />
              <span>
                {raffleState.pauseRequested
                  ? 'กำลังรอหยุดหลังจบรอบนี้...'
                  : 'หยุดชั่วคราว (Pause)'}
              </span>
            </button>

            {/* Reset Prize */}
            <button
              onClick={handleResetPrizeClick}
              disabled={isSelectedRunning || isStageSwitchLocked}
              className="flex items-center justify-center gap-2 rounded-2xl border border-white/20 bg-white/10 py-4 px-5 font-bold text-white hover:bg-white/20 active:scale-95 disabled:opacity-40 transition"
            >
              <RotateCcw className="h-5 w-5" />
              <span>รีเซ็ตรางวัลนี้ (คืนรายชื่อ)</span>
            </button>
          </div>

          {/* Winner & Cross-Prize Disqualification Card */}
          {selectedPrize.winner && (
            <div className="rounded-2xl border-2 border-gold/60 bg-gradient-to-r from-gold/15 via-amber-950/40 to-stage-dark p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gold text-stage-dark shadow-lg shrink-0">
                  <Trophy className="h-8 w-8" />
                </div>
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-gold-light">
                    ผู้โชคดีรางวัลนี้ (รอบตัดสินที่ {selectedPrize.winner.round})
                  </span>
                  <h3 className="text-2xl font-black text-white">{selectedPrize.winner.name}</h3>
                  {matchingOtherPrizes.length > 0 ? (
                    <p className="text-xs font-semibold text-amber-200 mt-1">
                      {`พบชื่อ ${selectedPrize.winner.name} ในอีก ${matchingOtherPrizes.length} รางวัล: ${matchingOtherPrizes.map(p => p.name).join(', ')}`}
                    </p>
                  ) : selectedPrize.winnerRemovedFromOthers ? (
                    <p className="text-xs text-emerald-300 mt-1">
                      ตัดสิทธิ์ออกจากรางวัลอื่นที่เหลือเรียบร้อยแล้ว ✓
                    </p>
                  ) : (
                    <p className="text-xs text-white/55 mt-1">
                      ไม่พบชื่อนี้ในรางวัลอื่นที่เหลือ
                    </p>
                  )}
                </div>
              </div>

              <button
                onClick={() => onRemoveWinnerFromOthers(selectedPrize.id)}
                disabled={matchingOtherPrizes.length === 0 || isStageSwitchLocked}
                className={`flex items-center justify-center gap-2 rounded-2xl px-5 py-3 text-sm font-black transition shrink-0 ${
                  matchingOtherPrizes.length > 0 && !isStageSwitchLocked
                    ? 'bg-gradient-to-r from-rose-600 to-red-600 text-white shadow-lg hover:brightness-110 active:scale-95'
                    : 'bg-white/10 text-white/40 cursor-not-allowed'
                }`}
              >
                <UserMinus className="h-4 w-4" />
                <span>
                  {matchingOtherPrizes.length > 0
                    ? 'ลบชื่อผู้ชนะออกจากรางวัลอื่นที่เหลือ'
                    : selectedPrize.winnerRemovedFromOthers
                    ? 'ตัดสิทธิ์ออกจากรางวัลอื่นแล้ว ✓'
                    : 'ไม่พบชื่อในรางวัลอื่น'}
                </span>
              </button>
            </div>
          )}

          {/* Live Eliminated Names Preview */}
          {eliminatedList.length > 0 && (
            <div className="rounded-2xl border border-white/10 bg-black/30 p-4">
              <div className="flex items-center gap-1.5 text-xs font-bold text-red-300 mb-2">
                <UserX className="h-4 w-4" />
                <span>รายชื่อที่ถูกคัดออกแล้ว ({eliminatedList.length} คน)</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {eliminatedList.map(({ round, entry }) => (
                  <span
                    key={`${round}_${entry.id}`}
                    className="inline-flex items-center gap-1 rounded-lg bg-red-950/50 border border-red-500/30 px-2.5 py-1 text-xs text-red-200"
                  >
                    <span className="font-black text-red-400">#{round}</span>
                    <span className="line-through">{entry.name}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
