'use client';

import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { RafflePrize, RaffleState, SpinData } from '../../types/game';
import { entriesToWheelSlices, getRemainingRaffleEntries } from '../../lib/raffle-math';
import { WheelCanvas } from '../wheel/WheelCanvas';
import { EliminationOverlay } from './EliminationOverlay';
import { RaffleWinnerModal } from './RaffleWinnerModal';
import { useSoundEngine } from '../../hooks/useSoundEngine';
import { Gift, Trophy, Users, Flame, Pause, UserX, CheckCircle2 } from 'lucide-react';

interface RaffleStageViewProps {
  gameTitle: string;
  logoUrl?: string;
  prizes: RafflePrize[];
  raffleState: RaffleState;
  readOnlyViewer?: boolean;
  onCompleteSpin: (spinId: string) => Promise<void> | void;
  onAdvanceFromElimination: (expectedSpinId: string) => Promise<boolean> | void;
}

export const RaffleStageView: React.FC<RaffleStageViewProps> = ({
  gameTitle,
  logoUrl,
  prizes,
  raffleState,
  readOnlyViewer = false,
  onCompleteSpin,
  onAdvanceFromElimination,
}) => {
  const { playPegTick, playEliminationSfx, playFinalRoundAlert, playFanfare } = useSoundEngine();

  const [isDismissedLocally, setIsDismissedLocally] = useState(false);
  const lastElimSoundSpinIdRef = useRef<string | null>(null);
  const lastFinalAlertSpinIdRef = useRef<string | null>(null);
  const lastWinnerFanfareSpinIdRef = useRef<string | null>(null);

  const activePrize = useMemo(
    () => prizes.find(p => p.id === raffleState.activePrizeId) || prizes[0] || null,
    [prizes, raffleState.activePrizeId]
  );

  // During SPINNING/ELIMINATING, keep slices consistent with the round that just spun
  // until elimination finishes and next spin starts
  const remainingEntries = useMemo(() => {
    if (!activePrize) return [];
    return getRemainingRaffleEntries(activePrize);
  }, [activePrize]);

  const wheelSlices = useMemo(() => entriesToWheelSlices(remainingEntries), [remainingEntries]);

  // Adapt RaffleSpinData to WheelCanvas SpinData
  const wheelSpinData: SpinData | null = useMemo(() => {
    const s = raffleState.spinData;
    if (!s) return null;
    return {
      spinId: s.spinId,
      targetAngle: s.targetAngle,
      startAngle: s.startAngle,
      durationMs: s.durationMs,
      startTimestamp: s.startTimestamp,
      winningSliceId: s.selectedEntryId,
      winningLabel: s.selectedName,
      playerName: activePrize?.name || 'จับฉลาก',
      triggeredBy: 'AUTO',
    };
  }, [raffleState.spinData, activePrize?.name]);

  // Eliminated names in chronological round order
  const eliminatedEntries = useMemo(() => {
    if (!activePrize) return [];
    const entryMap = new Map(activePrize.entries.map(e => [e.id, e]));
    return (activePrize.eliminatedIds || [])
      .map((id, idx) => ({
        round: idx + 1,
        entry: entryMap.get(id),
      }))
      .filter((item): item is { round: number; entry: { id: string; name: string } } => Boolean(item.entry));
  }, [activePrize]);

  // Audio cue: Final round start chime
  useEffect(() => {
    if (
      raffleState.status === 'SPINNING' &&
      raffleState.spinData?.isFinalRound &&
      lastFinalAlertSpinIdRef.current !== raffleState.spinData.spinId
    ) {
      lastFinalAlertSpinIdRef.current = raffleState.spinData.spinId;
      playFinalRoundAlert();
    }
  }, [raffleState.status, raffleState.spinData, playFinalRoundAlert]);

  // Audio cue: Elimination SFX + Auto-advance timer after elimPauseSec
  useEffect(() => {
    if (raffleState.status !== 'ELIMINATING' || !raffleState.spinData || !activePrize) {
      return;
    }

    const spinId = raffleState.spinData.spinId;
    if (lastElimSoundSpinIdRef.current !== spinId) {
      lastElimSoundSpinIdRef.current = spinId;
      playEliminationSfx();
    }

    // Read-only mobile viewers only watch visuals & audio; they never fire Firebase advance transactions
    if (readOnlyViewer) {
      return;
    }

    const pauseMs = Math.max(500, (activePrize.elimPauseSec || 2.5) * 1000);
    const shownAt = raffleState.lastEliminated?.shownAt || Date.now();
    const remainingDelay = Math.max(0, shownAt + pauseMs - Date.now());

    const timer = setTimeout(() => {
      onAdvanceFromElimination(spinId);
    }, remainingDelay);

    return () => clearTimeout(timer);
  }, [
    readOnlyViewer,
    raffleState.status,
    raffleState.spinData,
    raffleState.lastEliminated,
    activePrize,
    playEliminationSfx,
    onAdvanceFromElimination,
  ]);

  // Audio cue: Winner fanfare + reset local dismissal when leaving WINNER
  useEffect(() => {
    if (raffleState.status !== 'WINNER') {
      setIsDismissedLocally(false);
      return;
    }

    const spinId = raffleState.spinData?.spinId || 'winner';
    const dismissedOnReload =
      typeof window !== 'undefined' &&
      Boolean(raffleState.spinData?.spinId) &&
      window.localStorage.getItem('raffle_dismissed_spin_id') === raffleState.spinData?.spinId;

    if (!dismissedOnReload && lastWinnerFanfareSpinIdRef.current !== spinId) {
      lastWinnerFanfareSpinIdRef.current = spinId;
      playFanfare();
    }
  }, [raffleState.status, raffleState.spinData, playFanfare]);

  const handleWheelSpinComplete = useCallback(async () => {
    if (readOnlyViewer) return;
    if (raffleState.spinData?.spinId) {
      await onCompleteSpin(raffleState.spinData.spinId);
    }
  }, [readOnlyViewer, raffleState.spinData, onCompleteSpin]);

  const handleCloseWinnerModal = () => {
    setIsDismissedLocally(true);
    if (typeof window !== 'undefined' && raffleState.spinData?.spinId) {
      window.localStorage.setItem('raffle_dismissed_spin_id', raffleState.spinData.spinId);
    }
  };

  const isAlreadyDismissed = Boolean(
    isDismissedLocally ||
      (typeof window !== 'undefined' &&
        raffleState.spinData?.spinId &&
        window.localStorage.getItem('raffle_dismissed_spin_id') === raffleState.spinData.spinId)
  );

  const targetRound = activePrize?.targetRound || 10;
  const displayRound = raffleState.currentRound || 0;
  const isFinalRoundActive =
    Boolean(raffleState.spinData?.isFinalRound) &&
    (raffleState.status === 'SPINNING' || raffleState.status === 'WINNER');

  const isQuietCompleted = raffleState.status === 'IDLE' && Boolean(activePrize?.winner);

  return (
    <div className="w-full max-w-7xl mx-auto flex flex-col flex-1 justify-between z-10 px-2 sm:px-4">
      {/* Header Row */}
      <header className="w-full flex flex-col sm:flex-row items-center justify-between gap-3 py-2 border-b border-gold/20">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl sm:text-3xl font-black tracking-wider uppercase text-gold-gradient drop-shadow-[0_2px_10px_rgba(245,176,65,0.4)]">
            {gameTitle || 'LUCKY SPIN SHOW'}
          </h1>
          <span className="rounded-full bg-gold/15 border border-gold/40 px-3 py-0.5 text-xs font-extrabold text-gold-light uppercase tracking-wider">
            จับฉลากรางวัลพิเศษ
          </span>
        </div>

        {/* Active Prize & Round Indicator Pill */}
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          {activePrize && (
            <div className="flex items-center gap-2 rounded-2xl border border-gold/40 bg-stage-card/90 px-4 py-2 shadow-lg">
              <Gift className="h-4 w-4 text-gold shrink-0" />
              <span className="text-sm sm:text-base font-black text-white">{activePrize.name}</span>
            </div>
          )}

          {raffleState.status === 'PAUSED' ? (
            <div className="flex items-center gap-1.5 rounded-2xl border-2 border-amber-400/70 bg-amber-500/20 px-4 py-2 text-amber-300 font-black text-sm animate-pulse">
              <Pause className="h-4 w-4" />
              <span>หยุดชั่วคราว (รอบที่ {displayRound} / {targetRound})</span>
            </div>
          ) : isFinalRoundActive ? (
            <div className="flex items-center gap-1.5 rounded-2xl border-2 border-amber-300 bg-gradient-to-r from-amber-500 via-gold to-yellow-400 px-4 py-2 text-stage-dark font-black text-sm sm:text-base shadow-[0_0_25px_rgba(251,191,36,0.85)] animate-pulse">
              <Flame className="h-4 w-4" />
              <span>รอบตัดสิน! (รอบที่ {displayRound} / {targetRound})</span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 rounded-2xl border border-gold/50 bg-gold/15 px-4 py-2 text-gold-light font-black text-sm sm:text-base">
              <span>รอบที่ {displayRound} / {targetRound}</span>
            </div>
          )}
        </div>
      </header>

      {/* Quiet Completed Banner when returning to an already-won prize in IDLE */}
      {isQuietCompleted && activePrize?.winner && (
        <div className="mt-3 mx-auto w-full max-w-2xl flex items-center justify-center gap-3 rounded-2xl border border-emerald-400/50 bg-emerald-500/15 px-5 py-3 text-emerald-200 shadow-lg">
          <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
          <span className="text-sm sm:text-base font-bold">
            รางวัลนี้จับรางวัลเสร็จสิ้นแล้ว — ผู้โชคดี:{' '}
            <strong className="text-gold text-base sm:text-lg">{activePrize.winner.name}</strong>
          </span>
        </div>
      )}

      {/* Main Content: 560px Wheel + Side Prize & Eliminated Panel */}
      <div className="my-auto py-3 grid grid-cols-1 lg:grid-cols-[1fr_300px] items-center gap-6">
        {/* Center Wheel */}
        <div className="flex items-center justify-center">
          <WheelCanvas
            slices={wheelSlices}
            spinData={wheelSpinData}
            status={raffleState.status === 'SPINNING' ? 'SPINNING' : 'IDLE'}
            logoUrl={logoUrl}
            gameTitle={activePrize?.name || gameTitle}
            hidePercentages={true}
            emptyMessage="ยังไม่มีรายชื่อผู้มีสิทธิ์"
            onPegTick={playPegTick}
            onSpinComplete={handleWheelSpinComplete}
            size={560}
          />
        </div>

        {/* Right Side Info Column */}
        <aside className="flex flex-col gap-4 w-full max-w-md mx-auto lg:max-w-none">
          {/* Prize Preview Card */}
          <div className="rounded-3xl border border-gold/30 bg-stage-card/85 p-4 backdrop-blur-md shadow-xl">
            {activePrize?.imageUrl ? (
              <div className="mb-3 flex justify-center rounded-2xl bg-black/50 p-2 border border-white/10">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={activePrize.imageUrl}
                  alt={activePrize.name}
                  className="max-h-36 w-auto object-contain rounded-xl"
                />
              </div>
            ) : (
              <div className="mb-3 flex h-20 items-center justify-center rounded-2xl bg-gold/10 border border-gold/20 text-gold">
                <Trophy className="h-10 w-10" />
              </div>
            )}

            <h2 className="text-lg font-black text-gold truncate text-center">
              {activePrize?.name || 'ยังไม่ได้เลือกรางวัล'}
            </h2>

            <div className="mt-3 grid grid-cols-2 gap-2 text-center">
              <div className="rounded-xl bg-black/40 border border-white/10 p-2.5">
                <div className="flex items-center justify-center gap-1 text-[11px] text-white/60">
                  <Users className="h-3.5 w-3.5 text-gold" />
                  <span>รายชื่อคงเหลือ</span>
                </div>
                <p className="mt-0.5 text-lg font-black text-white">
                  {remainingEntries.length}
                  <span className="text-xs font-normal text-white/50">
                    {' '}/ {activePrize?.entries.length || 0}
                  </span>
                </p>
              </div>

              <div className="rounded-xl bg-black/40 border border-white/10 p-2.5">
                <div className="text-[11px] text-white/60">รอบตัดสิน</div>
                <p className="mt-0.5 text-lg font-black text-gold">
                  รอบที่ {targetRound}
                </p>
              </div>
            </div>
          </div>

          {/* Eliminated Names List Card */}
          <div className="rounded-3xl border border-white/15 bg-stage-card/80 p-4 backdrop-blur-md shadow-xl flex flex-col max-h-64">
            <div className="flex items-center justify-between mb-2.5">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-red-300">
                <UserX className="h-4 w-4 text-red-400" />
                <span>รายชื่อที่ถูกคัดออกแล้ว</span>
              </div>
              <span className="rounded-full bg-red-500/20 px-2 py-0.5 text-[11px] font-bold text-red-300">
                {eliminatedEntries.length} คน
              </span>
            </div>

            {eliminatedEntries.length === 0 ? (
              <p className="text-xs text-white/45 text-center py-4">
                ยังไม่มีรายชื่อที่ถูกคัดออก
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5 overflow-y-auto pr-1">
                {eliminatedEntries.map(({ round, entry }) => (
                  <span
                    key={`${round}_${entry.id}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-950/50 px-2.5 py-1 text-xs text-red-200/85"
                  >
                    <span className="text-[10px] font-black text-red-400">#{round}</span>
                    <span className="line-through decoration-red-400">{entry.name}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Brief Strike-Through Elimination Overlay */}
      <EliminationOverlay
        isOpen={raffleState.status === 'ELIMINATING' && Boolean(raffleState.lastEliminated)}
        name={raffleState.lastEliminated?.name || ''}
        round={raffleState.lastEliminated?.round || displayRound}
        targetRound={targetRound}
        isLastSurvivorNext={remainingEntries.length === 1}
      />

      {/* Grand Winner Celebration Modal with Large Prize Image */}
      <RaffleWinnerModal
        isOpen={
          raffleState.status === 'WINNER' &&
          !isAlreadyDismissed &&
          Boolean(activePrize?.winner || raffleState.spinData)
        }
        winnerName={activePrize?.winner?.name || raffleState.spinData?.selectedName || ''}
        prizeName={activePrize?.name || 'รางวัลพิเศษ'}
        prizeImageUrl={activePrize?.imageUrl}
        winningRound={activePrize?.winner?.round || raffleState.spinData?.round || targetRound}
        onClose={handleCloseWinnerModal}
      />
    </div>
  );
};
