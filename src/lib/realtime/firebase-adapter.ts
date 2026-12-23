import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getDatabase,
  ref,
  onValue,
  set,
  update,
  runTransaction,
  Database,
  Unsubscribe,
} from 'firebase/database';
import {
  RealtimeAdapter,
  DEFAULT_CONFIG,
  DEFAULT_GAME_STATE,
  DEFAULT_SLICES,
  DEFAULT_PLAYERS,
  DEFAULT_RAFFLE_PRIZES,
  DEFAULT_RAFFLE_STATE,
} from './adapter';
import {
  GameConfig,
  GameState,
  SliceItem,
  PlayerItem,
  SpinHistoryLog,
  RafflePrize,
  RaffleState,
  RaffleHistoryLog,
  RaffleSpinData,
} from '../../types/game';
import { selectWinningSlice, calculateTargetAngle } from '../wheel-math';
import {
  getRemainingRaffleEntries,
  selectRandomRaffleEntry,
  calculateRaffleTargetAngle,
  normalizeParticipantName,
} from '../raffle-math';

function normalizeRafflePrize(raw: Partial<RafflePrize>, idx: number): RafflePrize {
  const toArray = <T,>(v: unknown): T[] => {
    if (!v) return [];
    return Array.isArray(v) ? v.filter(Boolean) : (Object.values(v) as T[]).filter(Boolean);
  };
  return {
    id: raw.id || `raffle_prize_${idx + 1}`,
    name: raw.name || `รางวัลที่ ${idx + 1}`,
    imageUrl: raw.imageUrl || '',
    entries: toArray(raw.entries),
    eliminatedIds: toArray(raw.eliminatedIds),
    disqualifiedEntries: toArray(raw.disqualifiedEntries),
    targetRound: typeof raw.targetRound === 'number' && raw.targetRound >= 1 ? raw.targetRound : 10,
    spinDurationSec: typeof raw.spinDurationSec === 'number' && raw.spinDurationSec >= 1 ? raw.spinDurationSec : 4,
    finalSpinDurationSec:
      typeof raw.finalSpinDurationSec === 'number' && raw.finalSpinDurationSec >= 1
        ? raw.finalSpinDurationSec
        : 6,
    elimPauseSec: typeof raw.elimPauseSec === 'number' && raw.elimPauseSec >= 0.5 ? raw.elimPauseSec : 2.5,
    winner: raw.winner || null,
    winnerRemovedFromOthers: Boolean(raw.winnerRemovedFromOthers),
    shuffleSeed: raw.shuffleSeed || '',
  };
}

export class FirebaseRealtimeAdapter implements RealtimeAdapter {
  private db: Database;
  private config: GameConfig;
  private gameState: GameState;
  private slices: SliceItem[];
  private players: PlayerItem[];
  private history: SpinHistoryLog[] = [];
  private rafflePrizes: RafflePrize[];
  private raffleState: RaffleState;
  private raffleHistory: RaffleHistoryLog[] = [];

  constructor(firebaseConfig: Record<string, string | undefined>) {
    const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
    this.db = getDatabase(app);
    this.config = this.loadFromStorage('config', DEFAULT_CONFIG);
    this.gameState = this.loadFromStorage('gameState', DEFAULT_GAME_STATE);
    this.slices = this.loadFromStorage('slices', DEFAULT_SLICES);
    this.players = this.loadFromStorage('players', DEFAULT_PLAYERS);
    this.history = this.loadFromStorage('history', []);
    this.rafflePrizes = this.loadFromStorage('raffle_prizes', DEFAULT_RAFFLE_PRIZES);
    this.raffleState = this.loadFromStorage('raffle_state', DEFAULT_RAFFLE_STATE);
    this.raffleHistory = this.loadFromStorage('raffle_history', []);
  }

  private loadFromStorage<T>(key: string, defaultValue: T): T {
    if (typeof window === 'undefined') return defaultValue;
    try {
      const data = window.localStorage.getItem(`wheel_${key}`);
      return data ? JSON.parse(data) : defaultValue;
    } catch {
      return defaultValue;
    }
  }

  private saveToStorage(key: string, value: unknown): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(`wheel_${key}`, JSON.stringify(value));
    } catch (e) {
      console.warn('LocalStorage save failed', e);
    }
  }

  getConfig(): GameConfig {
    return this.config;
  }
  getGameState(): GameState {
    return this.gameState;
  }
  getSlices(): SliceItem[] {
    return this.slices;
  }
  getPlayers(): PlayerItem[] {
    return this.players;
  }
  getHistory(): SpinHistoryLog[] {
    return this.history;
  }
  getRafflePrizes(): RafflePrize[] {
    return this.rafflePrizes;
  }
  getRaffleState(): RaffleState {
    return this.raffleState;
  }
  getRaffleHistory(): RaffleHistoryLog[] {
    return this.raffleHistory;
  }

  subscribeConfig(callback: (config: GameConfig) => void): () => void {
    const configRef = ref(this.db, 'config');
    const unsub: Unsubscribe = onValue(configRef, snapshot => {
      const val = snapshot.val();
      if (val) {
        this.config = { ...DEFAULT_CONFIG, ...val };
        this.saveToStorage('config', this.config);
        callback(this.config);
      } else {
        set(configRef, DEFAULT_CONFIG);
        this.saveToStorage('config', DEFAULT_CONFIG);
        callback(DEFAULT_CONFIG);
      }
    });
    return () => unsub();
  }

  subscribeGameState(callback: (state: GameState) => void): () => void {
    const stateRef = ref(this.db, 'gameState');
    const unsub: Unsubscribe = onValue(stateRef, snapshot => {
      const val = snapshot.val();
      if (val) {
        this.gameState = { ...DEFAULT_GAME_STATE, ...val };
        this.saveToStorage('gameState', this.gameState);
        callback(this.gameState);
      } else {
        set(stateRef, DEFAULT_GAME_STATE);
        this.saveToStorage('gameState', DEFAULT_GAME_STATE);
        callback(DEFAULT_GAME_STATE);
      }
    });
    return () => unsub();
  }

  subscribeSlices(callback: (slices: SliceItem[]) => void): () => void {
    const slicesRef = ref(this.db, 'slices');
    const unsub: Unsubscribe = onValue(slicesRef, snapshot => {
      const val = snapshot.val();
      if (val) {
        const sliceArray: SliceItem[] = Array.isArray(val)
          ? val.filter(Boolean)
          : Object.values(val);
        this.slices = sliceArray;
        this.saveToStorage('slices', this.slices);
        callback(this.slices);
      } else {
        set(slicesRef, DEFAULT_SLICES);
        this.saveToStorage('slices', DEFAULT_SLICES);
        callback(DEFAULT_SLICES);
      }
    });
    return () => unsub();
  }

  subscribePlayers(callback: (players: PlayerItem[]) => void): () => void {
    const playersRef = ref(this.db, 'players');
    const unsub: Unsubscribe = onValue(playersRef, snapshot => {
      const val = snapshot.val();
      if (val) {
        const playerArray: PlayerItem[] = Array.isArray(val)
          ? val.filter(Boolean)
          : Object.values(val);
        this.players = playerArray;
        this.saveToStorage('players', this.players);
        callback(this.players);
      } else {
        set(playersRef, DEFAULT_PLAYERS);
        this.saveToStorage('players', DEFAULT_PLAYERS);
        callback(DEFAULT_PLAYERS);
      }
    });
    return () => unsub();
  }

  subscribeHistory(callback: (history: SpinHistoryLog[]) => void): () => void {
    const historyRef = ref(this.db, 'history');
    const unsub: Unsubscribe = onValue(historyRef, snapshot => {
      const val = snapshot.val();
      if (val) {
        const historyArray: SpinHistoryLog[] = Array.isArray(val)
          ? val.filter(Boolean)
          : Object.values(val);
        // Sort newest first
        this.history = historyArray.sort((a, b) => b.timestamp - a.timestamp);
        this.saveToStorage('history', this.history);
        callback(this.history);
      } else {
        this.history = [];
        this.saveToStorage('history', []);
        callback([]);
      }
    });
    return () => unsub();
  }

  subscribeRafflePrizes(callback: (prizes: RafflePrize[]) => void): () => void {
    const prizesRef = ref(this.db, 'raffle/prizes');
    const unsub: Unsubscribe = onValue(prizesRef, snapshot => {
      const val = snapshot.val();
      if (val) {
        const rawArray: Partial<RafflePrize>[] = Array.isArray(val)
          ? val.filter(Boolean)
          : Object.values(val);
        this.rafflePrizes = rawArray.map((p, idx) => normalizeRafflePrize(p, idx));
        this.saveToStorage('raffle_prizes', this.rafflePrizes);
        callback(this.rafflePrizes);
      } else {
        this.rafflePrizes = DEFAULT_RAFFLE_PRIZES;
        set(prizesRef, DEFAULT_RAFFLE_PRIZES);
        this.saveToStorage('raffle_prizes', DEFAULT_RAFFLE_PRIZES);
        callback(DEFAULT_RAFFLE_PRIZES);
      }
    });
    return () => unsub();
  }

  subscribeRaffleState(callback: (state: RaffleState) => void): () => void {
    const stateRef = ref(this.db, 'raffle/state');
    const unsub: Unsubscribe = onValue(stateRef, snapshot => {
      const val = snapshot.val();
      if (val) {
        this.raffleState = {
          ...DEFAULT_RAFFLE_STATE,
          ...val,
          spinData: val.spinData || null,
          lastEliminated: val.lastEliminated || null,
        };
        this.saveToStorage('raffle_state', this.raffleState);
        callback(this.raffleState);
      } else {
        this.raffleState = DEFAULT_RAFFLE_STATE;
        set(stateRef, DEFAULT_RAFFLE_STATE);
        this.saveToStorage('raffle_state', DEFAULT_RAFFLE_STATE);
        callback(DEFAULT_RAFFLE_STATE);
      }
    });
    return () => unsub();
  }

  subscribeRaffleHistory(callback: (history: RaffleHistoryLog[]) => void): () => void {
    const historyRef = ref(this.db, 'raffle/history');
    const unsub: Unsubscribe = onValue(historyRef, snapshot => {
      const val = snapshot.val();
      if (val) {
        const arr: RaffleHistoryLog[] = Array.isArray(val)
          ? val.filter(Boolean)
          : Object.values(val);
        this.raffleHistory = arr.sort((a, b) => b.timestamp - a.timestamp);
        this.saveToStorage('raffle_history', this.raffleHistory);
        callback(this.raffleHistory);
      } else {
        this.raffleHistory = [];
        this.saveToStorage('raffle_history', []);
        callback([]);
      }
    });
    return () => unsub();
  }

  async updateConfig(updates: Partial<GameConfig>): Promise<void> {
    this.config = { ...this.config, ...updates };
    this.saveToStorage('config', this.config);
    await update(ref(this.db, 'config'), updates);
  }

  async updateGameState(updates: Partial<GameState>): Promise<void> {
    this.gameState = { ...this.gameState, ...updates };
    this.saveToStorage('gameState', this.gameState);
    await update(ref(this.db, 'gameState'), updates);
  }

  async updateSlices(slices: SliceItem[]): Promise<void> {
    this.slices = [...slices];
    this.saveToStorage('slices', this.slices);
    await set(ref(this.db, 'slices'), slices);
  }

  async updatePlayers(players: PlayerItem[]): Promise<void> {
    this.players = [...players];
    this.saveToStorage('players', this.players);
    await set(ref(this.db, 'players'), players);
  }

  async triggerSpin(
    activePlayerId: string,
    playerName: string,
    triggeredBy: 'MANUAL' | 'AUTO'
  ): Promise<boolean> {
    const activeSlices = this.slices.filter(
      s => (s.stock === -1 || s.wonCount < s.stock) && s.percentage > 0
    );
    if (activeSlices.length === 0) {
      return false;
    }

    const winningSlice = selectWinningSlice(this.slices);
    const startAngle = this.gameState.spinData?.targetAngle || 0;
    const targetAngle = calculateTargetAngle(startAngle, winningSlice.id, this.slices, 8);

    const spinData = {
      spinId: `spin_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      targetAngle,
      durationMs: 6000,
      startAngle,
      startTimestamp: Date.now(),
      winningSliceId: winningSlice.id,
      winningLabel: winningSlice.label,
      playerName: playerName || 'Player',
      triggeredBy,
    };

    let didSucceed = false;
    const stateRef = ref(this.db, 'gameState');

    await runTransaction(stateRef, (currentState: GameState | null) => {
      if (
        !currentState ||
        (currentState.status !== 'COUNTDOWN' && currentState.status !== 'IDLE')
      ) {
        // Abort transaction if not in ready state
        return;
      }
      didSucceed = true;
      return {
        ...currentState,
        status: 'SPINNING',
        activePlayerId,
        spinData,
      };
    });

    return didSucceed;
  }

  async completeSpin(
    winnerSliceId: string,
    playerName: string,
    triggeredBy: 'MANUAL' | 'AUTO'
  ): Promise<void> {
    if (this.gameState.status !== 'SPINNING') {
      return;
    }

    const slice = this.slices.find(s => s.id === winnerSliceId);
    const prizeLabel = slice ? slice.label : 'Prize';

    // 1. Update wonCount
    const updatedSlices = this.slices.map(s => {
      if (s.id === winnerSliceId) {
        const newWonCount = s.wonCount + 1;
        const isDepleted = s.stock !== -1 && newWonCount >= s.stock;
        return {
          ...s,
          wonCount: newWonCount,
          percentage: isDepleted ? 0 : s.percentage,
        };
      }
      return s;
    });

    await this.updateSlices(updatedSlices);

    // 2. Add history log
    const newLog: SpinHistoryLog = {
      id: `log_${Date.now()}`,
      round: this.history.length + 1,
      timestamp: Date.now(),
      playerName: playerName || 'Player',
      prizeLabel,
      triggerType: triggeredBy,
    };

    await set(ref(this.db, `history/${newLog.id}`), newLog);

    // 3. Set status to RESULT
    await this.updateGameState({
      status: 'RESULT',
    });
  }

  async resetStats(): Promise<void> {
    this.history = [];
    this.saveToStorage('history', []);
    await set(ref(this.db, 'history'), null);
    const resetSlices = this.slices.map(s => ({
      ...s,
      wonCount: 0,
    }));
    await this.updateSlices(resetSlices);
  }

  // Raffle Draw Mode Mutations
  async updateRafflePrizes(prizes: RafflePrize[]): Promise<void> {
    this.rafflePrizes = [...prizes];
    this.saveToStorage('raffle_prizes', this.rafflePrizes);
    await set(ref(this.db, 'raffle/prizes'), prizes);
  }

  async updateRaffleState(updates: Partial<RaffleState>): Promise<void> {
    this.raffleState = { ...this.raffleState, ...updates };
    this.saveToStorage('raffle_state', this.raffleState);
    await update(ref(this.db, 'raffle/state'), updates);
  }

  private buildNextRaffleSpin(
    prize: RafflePrize,
    currentState: RaffleState
  ): { nextRound: number; spinData: RaffleSpinData } | null {
    const remaining = getRemainingRaffleEntries(prize);
    if (remaining.length === 0) return null;

    const targetRound = Math.max(1, prize.targetRound || 1);
    const nextRound = (currentState.currentRound || 0) + 1;

    if (currentState.status === 'IDLE' && (currentState.currentRound || 0) === 0 && remaining.length < targetRound) {
      return null;
    }

    const isFinalRound = nextRound >= targetRound || remaining.length === 1;
    const selected = selectRandomRaffleEntry(remaining);
    const startAngle = currentState.spinData?.targetAngle || 0;
    const minRotations = isFinalRound ? 8 : 6;
    const targetAngle = calculateRaffleTargetAngle(startAngle, selected.id, remaining, minRotations);
    const durationSec = isFinalRound
      ? Math.max(1, prize.finalSpinDurationSec || 6)
      : Math.max(1, prize.spinDurationSec || 4);

    return {
      nextRound,
      spinData: {
        spinId: `rspin_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        prizeId: prize.id,
        round: nextRound,
        targetRound,
        isFinalRound,
        startAngle,
        targetAngle,
        durationMs: durationSec * 1000,
        startTimestamp: Date.now(),
        selectedEntryId: selected.id,
        selectedName: selected.name,
      },
    };
  }

  async triggerRaffleSpin(prizeId: string): Promise<boolean> {
    const prizeIndex = this.rafflePrizes.findIndex(p => p.id === prizeId);
    if (prizeIndex === -1) return false;
    const prize = this.rafflePrizes[prizeIndex];
    if (!prize || prize.winner) return false;

    let didSucceed = false;
    let directWinnerSpin: RaffleSpinData | null = null;
    const stateRef = ref(this.db, 'raffle/state');

    const txResult = await runTransaction(stateRef, (current: RaffleState | null) => {
      didSucceed = false;
      directWinnerSpin = null;
      const state: RaffleState = current
        ? { ...DEFAULT_RAFFLE_STATE, ...current }
        : { ...DEFAULT_RAFFLE_STATE, activePrizeId: prizeId };

      if (state.status !== 'IDLE' && state.status !== 'PAUSED') {
        return;
      }

      const effectiveState: RaffleState =
        state.activePrizeId === prizeId
          ? state
          : {
              ...DEFAULT_RAFFLE_STATE,
              activePrizeId: prizeId,
              currentRound: prize.eliminatedIds.length,
            };

      // If resuming mid-draw with only 1 survivor left, crown immediately without a 1-person spin
      const remaining = getRemainingRaffleEntries(prize);
      if (effectiveState.currentRound > 0 && remaining.length === 1) {
        const survivor = remaining[0];
        const nextRound = effectiveState.currentRound + 1;
        const winSpinId = `rwin_resume_${Date.now()}`;
        const angle = effectiveState.spinData?.targetAngle || 0;
        const winSpin: RaffleSpinData = {
          spinId: winSpinId,
          prizeId: prize.id,
          round: nextRound,
          targetRound: Math.max(1, prize.targetRound || 1),
          isFinalRound: true,
          startAngle: angle,
          targetAngle: angle,
          durationMs: 0,
          startTimestamp: Date.now(),
          selectedEntryId: survivor.id,
          selectedName: survivor.name,
        };
        didSucceed = true;
        directWinnerSpin = winSpin;
        return {
          activePrizeId: prizeId,
          status: 'WINNER',
          currentRound: nextRound,
          pauseRequested: false,
          spinData: winSpin,
          lastEliminated: null,
        };
      }

      const built = this.buildNextRaffleSpin(prize, effectiveState);
      if (!built) return;

      didSucceed = true;
      return {
        activePrizeId: prizeId,
        status: 'SPINNING',
        currentRound: built.nextRound,
        pauseRequested: false,
        spinData: built.spinData,
        lastEliminated: null,
      };
    });

    const committed = Boolean(txResult?.committed && didSucceed);
    if (committed && directWinnerSpin) {
      await this.persistDirectRaffleWinner(prizeIndex, prize, directWinnerSpin);
    }
    return committed;
  }

  private async persistDirectRaffleWinner(
    prizeIndex: number,
    prize: RafflePrize,
    winSpin: RaffleSpinData
  ): Promise<void> {
    const winnerRecord = {
      entryId: winSpin.selectedEntryId,
      name: winSpin.selectedName,
      round: winSpin.round,
      wonAt: Date.now(),
    };
    this.rafflePrizes = this.rafflePrizes.map((p, i) =>
      i === prizeIndex ? { ...p, winner: winnerRecord } : p
    );
    this.saveToStorage('raffle_prizes', this.rafflePrizes);
    await set(ref(this.db, `raffle/prizes/${prizeIndex}/winner`), winnerRecord);

    const newLog: RaffleHistoryLog = {
      id: winSpin.spinId,
      prizeId: prize.id,
      prizeName: prize.name,
      winnerName: winSpin.selectedName,
      totalEntries: prize.entries.length,
      winningRound: winSpin.round,
      timestamp: Date.now(),
    };
    await set(ref(this.db, `raffle/history/${winSpin.spinId}`), newLog);
  }

  async completeRaffleSpin(spinId: string): Promise<void> {
    let committedSpin: RaffleSpinData | null = null;
    const stateRef = ref(this.db, 'raffle/state');

    const txResult = await runTransaction(stateRef, (current: RaffleState | null) => {
      committedSpin = null;
      if (!current || current.status !== 'SPINNING' || current.spinData?.spinId !== spinId) {
        return;
      }

      committedSpin = current.spinData;
      if (current.spinData.isFinalRound) {
        return {
          ...current,
          status: 'WINNER',
          pauseRequested: false,
        };
      }

      return {
        ...current,
        status: current.pauseRequested ? 'PAUSED' : 'ELIMINATING',
        pauseRequested: false,
        lastEliminated: {
          entryId: current.spinData.selectedEntryId,
          name: current.spinData.selectedName,
          round: current.spinData.round,
          shownAt: Date.now(),
        },
      };
    });

    if (!txResult?.committed || !committedSpin) return;
    const spin: RaffleSpinData = committedSpin;
    const prizeIndex = this.rafflePrizes.findIndex(p => p.id === spin.prizeId);
    if (prizeIndex === -1) return;
    const prize = this.rafflePrizes[prizeIndex];

    if (spin.isFinalRound) {
      const winnerRecord = {
        entryId: spin.selectedEntryId,
        name: spin.selectedName,
        round: spin.round,
        wonAt: Date.now(),
      };
      this.rafflePrizes = this.rafflePrizes.map((p, i) =>
        i === prizeIndex ? { ...p, winner: winnerRecord } : p
      );
      this.saveToStorage('raffle_prizes', this.rafflePrizes);
      // Targeted child write so finishing this prize never clobbers edits on other prizes
      await set(ref(this.db, `raffle/prizes/${prizeIndex}/winner`), winnerRecord);

      const newLog: RaffleHistoryLog = {
        id: spin.spinId,
        prizeId: prize.id,
        prizeName: prize.name,
        winnerName: spin.selectedName,
        totalEntries: prize.entries.length,
        winningRound: spin.round,
        timestamp: Date.now(),
      };
      // Deterministic spinId key ensures defense-in-depth idempotency
      await set(ref(this.db, `raffle/history/${spin.spinId}`), newLog);
    } else if (!prize.eliminatedIds.includes(spin.selectedEntryId)) {
      const nextEliminated = [...prize.eliminatedIds, spin.selectedEntryId];
      this.rafflePrizes = this.rafflePrizes.map((p, i) =>
        i === prizeIndex ? { ...p, eliminatedIds: nextEliminated } : p
      );
      this.saveToStorage('raffle_prizes', this.rafflePrizes);
      await set(ref(this.db, `raffle/prizes/${prizeIndex}/eliminatedIds`), nextEliminated);
    }
  }

  async advanceRaffleFromElimination(expectedSpinId: string): Promise<boolean> {
    let didAdvance = false;
    let directWinnerSpin: RaffleSpinData | null = null;
    let directPrizeIndex = -1;
    const stateRef = ref(this.db, 'raffle/state');

    const txResult = await runTransaction(stateRef, (current: RaffleState | null) => {
      didAdvance = false;
      directWinnerSpin = null;
      directPrizeIndex = -1;
      if (
        !current ||
        current.status !== 'ELIMINATING' ||
        current.spinData?.spinId !== expectedSpinId
      ) {
        return;
      }

      const prizeIndex = this.rafflePrizes.findIndex(p => p.id === current.activePrizeId);
      if (prizeIndex === -1) return;
      const prize = this.rafflePrizes[prizeIndex];
      if (!prize || prize.winner) return;

      // Ensure just-eliminated entry is excluded even if prizes listener is a few ms behind
      const lastElimId = current.lastEliminated?.entryId;
      const prizeWithElim: RafflePrize =
        lastElimId && !prize.eliminatedIds.includes(lastElimId)
          ? { ...prize, eliminatedIds: [...prize.eliminatedIds, lastElimId] }
          : prize;

      const remaining = getRemainingRaffleEntries(prizeWithElim);
      // If only 1 survivor remains after penultimate elimination, announce them immediately without spinning 1 slice!
      if (remaining.length === 1) {
        const survivor = remaining[0];
        const nextRound = (current.currentRound || 0) + 1;
        const winSpinId = `rwin_${expectedSpinId}`;
        const angle = current.spinData?.targetAngle || 0;
        const winSpin: RaffleSpinData = {
          spinId: winSpinId,
          prizeId: prize.id,
          round: nextRound,
          targetRound: Math.max(1, prize.targetRound || 1),
          isFinalRound: true,
          startAngle: angle,
          targetAngle: angle,
          durationMs: 0,
          startTimestamp: Date.now(),
          selectedEntryId: survivor.id,
          selectedName: survivor.name,
        };
        didAdvance = true;
        directWinnerSpin = winSpin;
        directPrizeIndex = prizeIndex;
        return {
          activePrizeId: prize.id,
          status: 'WINNER',
          currentRound: nextRound,
          pauseRequested: false,
          spinData: winSpin,
          lastEliminated: null,
        };
      }

      const built = this.buildNextRaffleSpin(prizeWithElim, current);
      if (!built) return;

      didAdvance = true;
      return {
        activePrizeId: prize.id,
        status: 'SPINNING',
        currentRound: built.nextRound,
        pauseRequested: false,
        spinData: built.spinData,
        lastEliminated: null,
      };
    });

    const committed = Boolean(txResult?.committed && didAdvance);
    if (committed && directWinnerSpin && directPrizeIndex >= 0) {
      const prize = this.rafflePrizes[directPrizeIndex];
      if (prize) {
        await this.persistDirectRaffleWinner(directPrizeIndex, prize, directWinnerSpin);
      }
    }
    return committed;
  }

  async pauseRaffle(): Promise<void> {
    const stateRef = ref(this.db, 'raffle/state');
    await runTransaction(stateRef, (current: RaffleState | null) => {
      if (!current) return;
      if (current.status === 'ELIMINATING') {
        return { ...current, status: 'PAUSED', pauseRequested: false };
      }
      if (current.status === 'SPINNING') {
        return { ...current, pauseRequested: true };
      }
      return;
    });
  }

  async resetRafflePrize(prizeId: string): Promise<void> {
    const updatedPrizes = this.rafflePrizes.map(p => {
      if (p.id === prizeId) {
        return {
          ...p,
          eliminatedIds: [],
          winner: null,
          winnerRemovedFromOthers: false,
        };
      }
      const filteredDisq = (p.disqualifiedEntries || []).filter(d => d.byPrizeId !== prizeId);
      return { ...p, disqualifiedEntries: filteredDisq };
    });
    await this.updateRafflePrizes(updatedPrizes);

    if (this.raffleState.activePrizeId === prizeId) {
      await this.updateRaffleState({
        status: 'IDLE',
        currentRound: 0,
        pauseRequested: false,
        spinData: null,
        lastEliminated: null,
      });
    }
  }

  async resetAllRafflePrizes(): Promise<void> {
    const updatedPrizes = this.rafflePrizes.map(p => ({
      ...p,
      eliminatedIds: [],
      disqualifiedEntries: [],
      winner: null,
      winnerRemovedFromOthers: false,
    }));
    await this.updateRafflePrizes(updatedPrizes);
    await this.updateRaffleState({
      status: 'IDLE',
      currentRound: 0,
      pauseRequested: false,
      spinData: null,
      lastEliminated: null,
    });
  }

  async removeWinnerFromOtherPrizes(wonPrizeId: string): Promise<number> {
    const wonPrize = this.rafflePrizes.find(p => p.id === wonPrizeId);
    if (!wonPrize || !wonPrize.winner) return 0;

    const targetKey = normalizeParticipantName(wonPrize.winner.name);
    let updatedCount = 0;

    const updatedPrizes = this.rafflePrizes.map(p => {
      if (p.id === wonPrizeId) {
        return { ...p, winnerRemovedFromOthers: true };
      }
      if (p.winner !== null) return p;

      const existingDisq = p.disqualifiedEntries || [];
      const matchingEntries = p.entries.filter(
        e =>
          normalizeParticipantName(e.name) === targetKey &&
          !existingDisq.some(d => d.entryId === e.id)
      );
      if (matchingEntries.length === 0) return p;

      updatedCount++;
      return {
        ...p,
        disqualifiedEntries: [
          ...existingDisq,
          ...matchingEntries.map(e => ({
            entryId: e.id,
            byPrizeId: wonPrize.id,
            byPrizeName: wonPrize.name,
          })),
        ],
      };
    });

    await this.updateRafflePrizes(updatedPrizes);
    return updatedCount;
  }

  async resetRaffleHistory(): Promise<void> {
    this.raffleHistory = [];
    this.saveToStorage('raffle_history', []);
    await set(ref(this.db, 'raffle/history'), null);
  }

  async switchStageToWheel(): Promise<void> {
    if (
      this.gameState.status === 'SPINNING' ||
      this.raffleState.status === 'SPINNING' ||
      this.raffleState.status === 'ELIMINATING'
    ) {
      return;
    }

    if (this.raffleState.status === 'WINNER') {
      await this.updateRaffleState({
        status: 'IDLE',
        spinData: null,
        lastEliminated: null,
        pauseRequested: false,
      });
    }
    await this.updateConfig({ activeMode: 'WHEEL' });
  }

  async switchStageToRafflePrize(prizeId: string): Promise<void> {
    if (
      this.gameState.status === 'SPINNING' ||
      this.raffleState.status === 'SPINNING' ||
      this.raffleState.status === 'ELIMINATING'
    ) {
      return;
    }

    if (this.gameState.status === 'COUNTDOWN') {
      const remaining = Math.max(
        1,
        Math.floor((this.gameState.timerEndTimestamp - Date.now()) / 1000)
      );
      await this.updateGameState({
        status: 'IDLE',
        isPaused: true,
        remainingSecWhenPaused: remaining,
        timerEndTimestamp: 0,
      });
    }

    const prize = this.rafflePrizes.find(p => p.id === prizeId);
    const currentRound = prize ? prize.eliminatedIds.length : 0;

    await this.updateRaffleState({
      activePrizeId: prizeId,
      status: 'IDLE',
      currentRound,
      pauseRequested: false,
      spinData: null,
      lastEliminated: null,
    });
    await this.updateConfig({ activeMode: 'RAFFLE' });
  }
}
