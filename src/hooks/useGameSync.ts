'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  GameConfig,
  GameState,
  SliceItem,
  PlayerItem,
  SpinHistoryLog,
  RafflePrize,
  RaffleState,
  RaffleHistoryLog,
} from '../types/game';
import {
  DEFAULT_CONFIG,
  DEFAULT_GAME_STATE,
  DEFAULT_SLICES,
  DEFAULT_PLAYERS,
  DEFAULT_RAFFLE_PRIZES,
  DEFAULT_RAFFLE_STATE,
} from '../lib/realtime/adapter';
import { getRealtimeAdapter, isFirebaseConfigured } from '../lib/realtime';

export function useGameSync() {
  const adapter = useMemo(() => getRealtimeAdapter(), []);

  const [config, setConfig] = useState<GameConfig>(() => adapter.getConfig() || DEFAULT_CONFIG);
  const [gameState, setGameState] = useState<GameState>(() => adapter.getGameState() || DEFAULT_GAME_STATE);
  const [slices, setSlices] = useState<SliceItem[]>(() => adapter.getSlices() || DEFAULT_SLICES);
  const [players, setPlayers] = useState<PlayerItem[]>(() => adapter.getPlayers() || DEFAULT_PLAYERS);
  const [history, setHistory] = useState<SpinHistoryLog[]>(() => adapter.getHistory() || []);
  const [rafflePrizes, setRafflePrizes] = useState<RafflePrize[]>(
    () => adapter.getRafflePrizes() || DEFAULT_RAFFLE_PRIZES
  );
  const [raffleState, setRaffleState] = useState<RaffleState>(
    () => adapter.getRaffleState() || DEFAULT_RAFFLE_STATE
  );
  const [raffleHistory, setRaffleHistory] = useState<RaffleHistoryLog[]>(
    () => adapter.getRaffleHistory() || []
  );
  const [isFirebase] = useState<boolean>(() => isFirebaseConfigured());
  const [isReady, setIsReady] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    if (!isFirebaseConfigured()) return true;
    return Boolean(
      window.localStorage.getItem('wheel_config') &&
      window.localStorage.getItem('wheel_players')
    );
  });

  useEffect(() => {
    let hasConfig = false;
    let hasPlayers = false;

    const checkReady = () => {
      if (hasConfig && hasPlayers) {
        setIsReady(true);
      }
    };

    const unsubConfig = adapter.subscribeConfig(cfg => {
      hasConfig = true;
      setConfig(cfg);
      checkReady();
    });

    const unsubState = adapter.subscribeGameState(setGameState);
    const unsubSlices = adapter.subscribeSlices(setSlices);

    const unsubPlayers = adapter.subscribePlayers(pls => {
      hasPlayers = true;
      setPlayers(pls);
      checkReady();
    });

    const unsubHistory = adapter.subscribeHistory(setHistory);
    const unsubRafflePrizes = adapter.subscribeRafflePrizes(setRafflePrizes);
    const unsubRaffleState = adapter.subscribeRaffleState(setRaffleState);
    const unsubRaffleHistory = adapter.subscribeRaffleHistory(setRaffleHistory);

    return () => {
      unsubConfig();
      unsubState();
      unsubSlices();
      unsubPlayers();
      unsubHistory();
      unsubRafflePrizes();
      unsubRaffleState();
      unsubRaffleHistory();
    };
  }, [adapter]);

  const updateConfig = useCallback(
    (updates: Partial<GameConfig>) => adapter.updateConfig(updates),
    [adapter]
  );

  const updateGameState = useCallback(
    (updates: Partial<GameState>) => adapter.updateGameState(updates),
    [adapter]
  );

  const updateSlices = useCallback(
    (newSlices: SliceItem[]) => adapter.updateSlices(newSlices),
    [adapter]
  );

  const updatePlayers = useCallback(
    (newPlayers: PlayerItem[]) => adapter.updatePlayers(newPlayers),
    [adapter]
  );

  const triggerSpin = useCallback(
    (activePlayerId: string, playerName: string, triggeredBy: 'MANUAL' | 'AUTO') =>
      adapter.triggerSpin(activePlayerId, playerName, triggeredBy),
    [adapter]
  );

  const completeSpin = useCallback(
    (winnerSliceId: string, playerName: string, triggeredBy: 'MANUAL' | 'AUTO') =>
      adapter.completeSpin(winnerSliceId, playerName, triggeredBy),
    [adapter]
  );

  const resetStats = useCallback(() => adapter.resetStats(), [adapter]);

  // Raffle Draw Mode actions
  const updateRafflePrizes = useCallback(
    (prizes: RafflePrize[]) => adapter.updateRafflePrizes(prizes),
    [adapter]
  );

  const updateRaffleState = useCallback(
    (updates: Partial<RaffleState>) => adapter.updateRaffleState(updates),
    [adapter]
  );

  const triggerRaffleSpin = useCallback(
    (prizeId: string) => adapter.triggerRaffleSpin(prizeId),
    [adapter]
  );

  const completeRaffleSpin = useCallback(
    (spinId: string) => adapter.completeRaffleSpin(spinId),
    [adapter]
  );

  const advanceRaffleFromElimination = useCallback(
    (expectedSpinId: string) => adapter.advanceRaffleFromElimination(expectedSpinId),
    [adapter]
  );

  const pauseRaffle = useCallback(() => adapter.pauseRaffle(), [adapter]);

  const resetRafflePrize = useCallback(
    (prizeId: string) => adapter.resetRafflePrize(prizeId),
    [adapter]
  );

  const resetAllRafflePrizes = useCallback(
    () => adapter.resetAllRafflePrizes(),
    [adapter]
  );

  const removeWinnerFromOtherPrizes = useCallback(
    (wonPrizeId: string) => adapter.removeWinnerFromOtherPrizes(wonPrizeId),
    [adapter]
  );

  const resetRaffleHistory = useCallback(
    () => adapter.resetRaffleHistory(),
    [adapter]
  );

  const switchStageToWheel = useCallback(
    () => adapter.switchStageToWheel(),
    [adapter]
  );

  const switchStageToRafflePrize = useCallback(
    (prizeId: string) => adapter.switchStageToRafflePrize(prizeId),
    [adapter]
  );

  return {
    config,
    gameState,
    slices,
    players,
    history,
    rafflePrizes,
    raffleState,
    raffleHistory,
    isFirebase,
    isReady,
    updateConfig,
    updateGameState,
    updateSlices,
    updatePlayers,
    triggerSpin,
    completeSpin,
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
  };
}
