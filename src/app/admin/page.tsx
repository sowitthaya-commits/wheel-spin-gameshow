'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useGameSync } from '../../hooks/useGameSync';
import { PinGate } from '../../components/admin/PinGate';
import { LiveControlTab } from '../../components/admin/LiveControlTab';
import { PrizeSetupTab } from '../../components/admin/PrizeSetupTab';
import { PlayerRosterTab } from '../../components/admin/PlayerRosterTab';
import { StatsTab } from '../../components/admin/StatsTab';
import { JoinQrModal } from '../../components/admin/JoinQrModal';
import { RaffleLiveTab } from '../../components/admin/raffle/RaffleLiveTab';
import { RaffleSetupTab } from '../../components/admin/raffle/RaffleSetupTab';
import { RaffleHistoryTab } from '../../components/admin/raffle/RaffleHistoryTab';
import { normalizePercentages } from '../../lib/wheel-math';
import { AppGameMode } from '../../types/game';
import {
  ShieldCheck,
  Gamepad2,
  Sliders,
  Users,
  BarChart3,
  QrCode,
  Tv,
  Smartphone,
  LogOut,
  Gift,
  Trophy,
  Radio,
} from 'lucide-react';

type AdminTab = 'live' | 'prizes' | 'players' | 'stats';
type RaffleTab = 'raffle_live' | 'raffle_setup' | 'raffle_history';

export default function AdminPage() {
  const {
    config,
    gameState,
    slices,
    players,
    history,
    rafflePrizes,
    raffleState,
    raffleHistory,
    isFirebase,
    updateConfig,
    updateGameState,
    updateSlices,
    updatePlayers,
    triggerSpin,
    resetStats,
    updateRafflePrizes,
    updateRaffleState,
    triggerRaffleSpin,
    completeRaffleSpin,
    advanceRaffleFromElimination,
    pauseRaffle,
    resetRafflePrize,
    resetAllRafflePrizes,
    removeWinnerFromOtherPrizes,
    resetRaffleHistory,
    switchStageToWheel,
    switchStageToRafflePrize,
    isReady = true,
  } = useGameSync();

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [adminViewMode, setAdminViewMode] = useState<AppGameMode>('WHEEL');
  const [activeTab, setActiveTab] = useState<AdminTab>('live');
  const [raffleTab, setRaffleTab] = useState<RaffleTab>('raffle_live');
  const [showQrModal, setShowQrModal] = useState<boolean>(false);

  const adminPin = process.env.NEXT_PUBLIC_ADMIN_PASSWORD || '1234';

  // Check saved session auth
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const isAuth = window.sessionStorage.getItem('wheel_admin_authenticated') === 'true';
      if (isAuth) {
        setIsAuthenticated(true);
      }
    }
  }, []);

  const handleLogout = () => {
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem('wheel_admin_authenticated');
    }
    setIsAuthenticated(false);
  };

  // Live Game Handlers
  const handleSelectActivePlayer = async (playerId: string) => {
    await updateGameState({
      activePlayerId: playerId,
      status: 'IDLE',
      isPaused: false,
      remainingSecWhenPaused: config.timerDurationSec || 60,
    });
  };

  const handleStartTimer = async (durationSec?: number) => {
    const duration = durationSec || config.timerDurationSec || 60;
    const timerEndTimestamp = Date.now() + duration * 1000;
    await updateGameState({
      status: 'COUNTDOWN',
      isPaused: false,
      timerEndTimestamp,
      remainingSecWhenPaused: duration,
    });
  };

  const handlePauseTimer = async () => {
    if (gameState.status === 'COUNTDOWN') {
      const remaining = Math.max(0, Math.floor((gameState.timerEndTimestamp - Date.now()) / 1000));
      await updateGameState({
        status: 'IDLE',
        isPaused: true,
        remainingSecWhenPaused: remaining,
        timerEndTimestamp: 0,
      });
    }
  };

  const handleResumeTimer = async () => {
    const remaining = gameState.remainingSecWhenPaused > 0
      ? gameState.remainingSecWhenPaused
      : (config.timerDurationSec || 60);
    const timerEndTimestamp = Date.now() + remaining * 1000;
    await updateGameState({
      status: 'COUNTDOWN',
      isPaused: false,
      timerEndTimestamp,
      remainingSecWhenPaused: remaining,
    });
  };

  const handleResetTimer = async () => {
    const duration = config.timerDurationSec || 60;
    await updateGameState({
      status: 'IDLE',
      isPaused: false,
      remainingSecWhenPaused: duration,
      timerEndTimestamp: 0,
    });
  };

  const handleToggleHoldManual = async () => {
    await updateGameState({
      isHoldManual: !gameState.isHoldManual,
    });
  };

  const handleForceSpin = async () => {
    const activePlayer = players.find(p => p.id === gameState.activePlayerId);
    await triggerSpin(
      gameState.activePlayerId,
      activePlayer ? activePlayer.name : 'Admin',
      'MANUAL'
    );
  };

  const handleClearWinner = async () => {
    await updateGameState({
      status: 'IDLE',
      remainingSecWhenPaused: config.timerDurationSec || 60,
    });
  };

  const handleNormalizePercentages = async () => {
    const normalized = normalizePercentages(slices);
    await updateSlices(normalized);
  };

  const handleAdjustRaffleTargetRound = async (prizeId: string, newTargetRound: number) => {
    const updated = rafflePrizes.map(p =>
      p.id === prizeId ? { ...p, targetRound: Math.max(1, newTargetRound) } : p
    );
    await updateRafflePrizes(updated);
  };

  const handleShuffleRafflePrize = async (prizeId: string) => {
    const newSeed = `shuffle_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const updated = rafflePrizes.map(p =>
      p.id === prizeId ? { ...p, shuffleSeed: newSeed } : p
    );
    await updateRafflePrizes(updated);
  };

  // Backup orchestration timers (+300ms behind Stage) so Raffle auto-chain never stalls even if Stage tab isn't open
  useEffect(() => {
    if (raffleState.status !== 'SPINNING' || !raffleState.spinData) return;
    const { spinId, startTimestamp, durationMs } = raffleState.spinData;
    const delay = Math.max(0, startTimestamp + durationMs + 300 - Date.now());
    const timer = setTimeout(() => {
      completeRaffleSpin(spinId);
    }, delay);
    return () => clearTimeout(timer);
  }, [raffleState.status, raffleState.spinData, completeRaffleSpin]);

  useEffect(() => {
    if (raffleState.status !== 'ELIMINATING' || !raffleState.spinData) return;
    const activePrize = rafflePrizes.find(p => p.id === raffleState.activePrizeId);
    const pauseMs = Math.max(500, (activePrize?.elimPauseSec || 2.5) * 1000);
    const shownAt = raffleState.lastEliminated?.shownAt || Date.now();
    const delay = Math.max(0, shownAt + pauseMs + 300 - Date.now());
    const spinId = raffleState.spinData.spinId;
    const timer = setTimeout(() => {
      advanceRaffleFromElimination(spinId);
    }, delay);
    return () => clearTimeout(timer);
  }, [
    raffleState.status,
    raffleState.spinData,
    raffleState.lastEliminated,
    raffleState.activePrizeId,
    rafflePrizes,
    advanceRaffleFromElimination,
  ]);

  const liveStageMode: AppGameMode = config.activeMode || 'WHEEL';
  const liveRafflePrize = rafflePrizes.find(p => p.id === raffleState.activePrizeId);
  const isStageSwitchLocked =
    gameState.status === 'SPINNING' ||
    raffleState.status === 'SPINNING' ||
    raffleState.status === 'ELIMINATING';

  // If not authenticated, render PinGate
  if (!isAuthenticated) {
    return <PinGate correctPin={adminPin} onUnlock={() => setIsAuthenticated(true)} />;
  }

  if (!isReady) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center p-4 bg-stage-dark text-white">
        <div className="flex flex-col items-center gap-4 animate-pulse">
          <div className="h-12 w-12 rounded-full border-4 border-gold border-t-transparent animate-spin" />
          <p className="text-gold font-bold text-sm tracking-wider">กำลังโหลดข้อมูลแอดมิน...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stage-bg text-white pb-16 selection:bg-gold selection:text-black">
      {/* Top Admin Navbar */}
      <nav className="border-b border-white/10 bg-stage-dark/80 backdrop-blur-md sticky top-0 z-30 px-6 py-3.5">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gold/20 text-gold border border-gold/40">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-extrabold tracking-wide text-white">
                แผงควบคุมแอดมิน (Admin Console)
              </h1>
              <div className="flex items-center gap-2 text-[11px] text-white/50">
                <span className="inline-block h-2 w-2 rounded-full bg-green-400" />
                <span>{isFirebase ? 'Firebase Realtime Mode' : 'Local Demo Sync Mode'}</span>
              </div>
            </div>
          </div>

          {/* Quick Nav Tools */}
          <div className="flex items-center gap-3 text-xs">
            <button
              onClick={() => setShowQrModal(true)}
              className="flex items-center gap-1.5 rounded-xl border border-gold/40 bg-gold/10 px-3 py-2 font-bold text-gold hover:bg-gold/20 transition"
            >
              <QrCode className="h-4 w-4" />
              <span>QR Code ผู้เล่น</span>
            </button>

            <Link
              href="/"
              target="_blank"
              className="flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/5 px-3 py-2 font-bold text-white/80 hover:bg-white/15 transition"
            >
              <Tv className="h-4 w-4 text-blue-400" />
              <span>จอหลัก</span>
            </Link>

            <Link
              href="/play"
              target="_blank"
              className="flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/5 px-3 py-2 font-bold text-white/80 hover:bg-white/15 transition"
            >
              <Smartphone className="h-4 w-4 text-green-400" />
              <span>จอมือถือ</span>
            </Link>

            <button
              onClick={handleLogout}
              className="p-2 text-white/50 hover:text-red-400 transition"
              title="ออกจากระบบ"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </nav>

      {/* Main Container */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-5">
        {/* Persistent Live Stage Status Banner (Shows what projector `/` currently displays) */}
        <div className="mb-5 flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-2xl border border-gold/30 bg-gradient-to-r from-stage-card via-stage-dark to-stage-card px-5 py-3.5 shadow-lg">
          <div className="flex items-center gap-2.5 text-sm">
            <Radio className="h-4 w-4 text-red-400 animate-pulse shrink-0" />
            <span className="font-bold text-white/90">
              {liveStageMode === 'RAFFLE'
                ? `กำลังแสดงบนจอใหญ่: โหมดจับฉลากรางวัล — ${liveRafflePrize?.name || 'รางวัลพิเศษ'}`
                : 'กำลังแสดงบนจอใหญ่: โหมดวงล้อเดิม (Wheel Spin)'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {liveStageMode === 'RAFFLE' ? (
              <button
                onClick={switchStageToWheel}
                disabled={isStageSwitchLocked}
                title={isStageSwitchLocked ? 'รอให้วงล้อหยุดหมุนก่อน' : undefined}
                className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-gold-dark via-gold to-gold-light px-4 py-2 text-xs font-black text-stage-dark shadow hover:brightness-110 disabled:opacity-40 transition"
              >
                <Tv className="h-3.5 w-3.5" />
                <span>นำวงล้อเดิมขึ้นจอใหญ่</span>
              </button>
            ) : (
              rafflePrizes.length > 0 && (
                <button
                  onClick={() =>
                    switchStageToRafflePrize(
                      raffleState.activePrizeId || rafflePrizes[0].id
                    )
                  }
                  disabled={isStageSwitchLocked}
                  title={isStageSwitchLocked ? 'รอให้วงล้อหยุดหมุนก่อน' : undefined}
                  className="flex items-center gap-1.5 rounded-xl border border-gold/50 bg-gold/15 px-4 py-2 text-xs font-bold text-gold hover:bg-gold/25 disabled:opacity-40 transition"
                >
                  <Gift className="h-3.5 w-3.5" />
                  <span>
                    สลับจอใหญ่ไปจับฉลาก ({liveRafflePrize?.name || rafflePrizes[0].name})
                  </span>
                </button>
              )
            )}
          </div>
        </div>

        {/* Local Admin Workspace Mode Switcher (Decoupled from live projector!) */}
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <button
            onClick={() => setAdminViewMode('WHEEL')}
            className={`flex items-center gap-2 rounded-2xl px-5 py-2.5 text-sm font-black border transition ${
              adminViewMode === 'WHEEL'
                ? 'border-gold bg-gold/20 text-gold shadow-[0_0_15px_rgba(245,176,65,0.25)]'
                : 'border-white/15 bg-white/5 text-white/65 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Gamepad2 className="h-4 w-4" />
            <span>จัดการโหมดวงล้อเดิม</span>
          </button>

          <button
            onClick={() => setAdminViewMode('RAFFLE')}
            className={`flex items-center gap-2 rounded-2xl px-5 py-2.5 text-sm font-black border transition ${
              adminViewMode === 'RAFFLE'
                ? 'border-gold bg-gold/20 text-gold shadow-[0_0_15px_rgba(245,176,65,0.25)]'
                : 'border-white/15 bg-white/5 text-white/65 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Gift className="h-4 w-4" />
            <span>จัดการโหมดจับฉลากรางวัล ({rafflePrizes.length} รางวัล)</span>
          </button>
        </div>

        {adminViewMode === 'WHEEL' ? (
          <>
            {/* Wheel Spin Navigation Tabs */}
            <div className="flex items-center gap-2 overflow-x-auto pb-4 mb-6 border-b border-white/10 scrollbar-none">
              <button
                onClick={() => setActiveTab('live')}
                className={`flex items-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold transition whitespace-nowrap ${
                  activeTab === 'live'
                    ? 'bg-gradient-to-r from-gold-dark via-gold to-gold-light text-stage-dark shadow-[0_0_20px_rgba(245,176,65,0.4)]'
                    : 'bg-white/5 text-white/70 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Gamepad2 className="h-4 w-4" />
                <span>1. ควบคุมเกมสด (Live Control)</span>
              </button>

              <button
                onClick={() => setActiveTab('prizes')}
                className={`flex items-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold transition whitespace-nowrap ${
                  activeTab === 'prizes'
                    ? 'bg-gradient-to-r from-gold-dark via-gold to-gold-light text-stage-dark shadow-[0_0_20px_rgba(245,176,65,0.4)]'
                    : 'bg-white/5 text-white/70 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Sliders className="h-4 w-4" />
                <span>2. ตั้งค่าวงล้อ & รางวัล (Prizes)</span>
              </button>

              <button
                onClick={() => setActiveTab('players')}
                className={`flex items-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold transition whitespace-nowrap ${
                  activeTab === 'players'
                    ? 'bg-gradient-to-r from-gold-dark via-gold to-gold-light text-stage-dark shadow-[0_0_20px_rgba(245,176,65,0.4)]'
                    : 'bg-white/5 text-white/70 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Users className="h-4 w-4" />
                <span>3. รายชื่อผู้เล่น (Roster)</span>
              </button>

              <button
                onClick={() => setActiveTab('stats')}
                className={`flex items-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold transition whitespace-nowrap ${
                  activeTab === 'stats'
                    ? 'bg-gradient-to-r from-gold-dark via-gold to-gold-light text-stage-dark shadow-[0_0_20px_rgba(245,176,65,0.4)]'
                    : 'bg-white/5 text-white/70 hover:bg-white/10 hover:text-white'
                }`}
              >
                <BarChart3 className="h-4 w-4" />
                <span>4. สถิติ & ประวัติ (Stats & Logs)</span>
              </button>
            </div>

            {/* Wheel Spin Tab Content */}
            {activeTab === 'live' && (
              <LiveControlTab
                gameState={gameState}
                players={players}
                isStageInWheelMode={liveStageMode === 'WHEEL'}
                isStageSwitchLocked={isStageSwitchLocked}
                onSwitchStageToWheel={switchStageToWheel}
                onSelectActivePlayer={handleSelectActivePlayer}
                onStartTimer={handleStartTimer}
                onPauseTimer={handlePauseTimer}
                onResumeTimer={handleResumeTimer}
                onResetTimer={handleResetTimer}
                onToggleHoldManual={handleToggleHoldManual}
                onForceSpin={handleForceSpin}
                onClearWinner={handleClearWinner}
              />
            )}

            {activeTab === 'prizes' && (
              <PrizeSetupTab
                config={config}
                slices={slices}
                onUpdateConfig={updateConfig}
                onUpdateSlices={updateSlices}
                onNormalizePercentages={handleNormalizePercentages}
              />
            )}

            {activeTab === 'players' && (
              <PlayerRosterTab
                players={players}
                activePlayerId={gameState.activePlayerId}
                onUpdatePlayers={updatePlayers}
                onSelectActivePlayer={handleSelectActivePlayer}
              />
            )}

            {activeTab === 'stats' && (
              <StatsTab
                slices={slices}
                history={history}
                onResetStats={resetStats}
              />
            )}
          </>
        ) : (
          <>
            {/* Raffle Draw Navigation Tabs */}
            <div className="flex items-center gap-2 overflow-x-auto pb-4 mb-6 border-b border-white/10 scrollbar-none">
              <button
                onClick={() => setRaffleTab('raffle_live')}
                className={`flex items-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold transition whitespace-nowrap ${
                  raffleTab === 'raffle_live'
                    ? 'bg-gradient-to-r from-gold-dark via-gold to-gold-light text-stage-dark shadow-[0_0_20px_rgba(245,176,65,0.4)]'
                    : 'bg-white/5 text-white/70 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Gift className="h-4 w-4" />
                <span>1. ควบคุมการจับฉลาก (Raffle Live)</span>
              </button>

              <button
                onClick={() => setRaffleTab('raffle_setup')}
                className={`flex items-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold transition whitespace-nowrap ${
                  raffleTab === 'raffle_setup'
                    ? 'bg-gradient-to-r from-gold-dark via-gold to-gold-light text-stage-dark shadow-[0_0_20px_rgba(245,176,65,0.4)]'
                    : 'bg-white/5 text-white/70 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Sliders className="h-4 w-4" />
                <span>2. จัดการรางวัล &amp; รายชื่อ (Raffle Setup)</span>
              </button>

              <button
                onClick={() => setRaffleTab('raffle_history')}
                className={`flex items-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold transition whitespace-nowrap ${
                  raffleTab === 'raffle_history'
                    ? 'bg-gradient-to-r from-gold-dark via-gold to-gold-light text-stage-dark shadow-[0_0_20px_rgba(245,176,65,0.4)]'
                    : 'bg-white/5 text-white/70 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Trophy className="h-4 w-4" />
                <span>3. ประวัติผู้ชนะจับฉลาก (Raffle History)</span>
              </button>
            </div>

            {raffleTab === 'raffle_live' && (
              <RaffleLiveTab
                prizes={rafflePrizes}
                raffleState={raffleState}
                liveStageMode={liveStageMode}
                isStageSwitchLocked={isStageSwitchLocked}
                onPublishPrizeToStage={switchStageToRafflePrize}
                onTriggerSpin={triggerRaffleSpin}
                onPauseRaffle={pauseRaffle}
                onResetPrize={resetRafflePrize}
                onResetAllPrizes={resetAllRafflePrizes}
                onRemoveWinnerFromOthers={removeWinnerFromOtherPrizes}
                onAdjustTargetRound={handleAdjustRaffleTargetRound}
                onShufflePrize={handleShuffleRafflePrize}
              />
            )}

            {raffleTab === 'raffle_setup' && (
              <RaffleSetupTab
                prizes={rafflePrizes}
                activePrizeId={raffleState.activePrizeId}
                isStageSwitchLocked={isStageSwitchLocked}
                onUpdatePrizes={updateRafflePrizes}
                onResetActivePrizeState={() =>
                  updateRaffleState({
                    status: 'IDLE',
                    currentRound: 0,
                    pauseRequested: false,
                    spinData: null,
                    lastEliminated: null,
                  })
                }
              />
            )}

            {raffleTab === 'raffle_history' && (
              <RaffleHistoryTab
                history={raffleHistory}
                prizes={rafflePrizes}
                isStageSwitchLocked={isStageSwitchLocked}
                onRemoveWinnerFromOthers={removeWinnerFromOtherPrizes}
                onResetHistory={resetRaffleHistory}
              />
            )}
          </>
        )}
      </main>

      {/* QR Code Modal */}
      <JoinQrModal isOpen={showQrModal} onClose={() => setShowQrModal(false)} />
    </div>
  );
}
