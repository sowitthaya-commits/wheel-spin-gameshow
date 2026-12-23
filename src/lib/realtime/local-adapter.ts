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

type MessagePayload =
  | { type: 'CONFIG'; payload: GameConfig }
  | { type: 'GAME_STATE'; payload: GameState }
  | { type: 'SLICES'; payload: SliceItem[] }
  | { type: 'PLAYERS'; payload: PlayerItem[] }
  | { type: 'HISTORY'; payload: SpinHistoryLog[] }
  | { type: 'RAFFLE_PRIZES'; payload: RafflePrize[] }
  | { type: 'RAFFLE_STATE'; payload: RaffleState }
  | { type: 'RAFFLE_HISTORY'; payload: RaffleHistoryLog[] };

export class LocalBroadcastChannelAdapter implements RealtimeAdapter {
  private channelName: string;
  private channel: BroadcastChannel | null = null;
  private configListeners: Set<(config: GameConfig) => void> = new Set();
  private stateListeners: Set<(state: GameState) => void> = new Set();
  private sliceListeners: Set<(slices: SliceItem[]) => void> = new Set();
  private playerListeners: Set<(players: PlayerItem[]) => void> = new Set();
  private historyListeners: Set<(history: SpinHistoryLog[]) => void> = new Set();
  private rafflePrizeListeners: Set<(prizes: RafflePrize[]) => void> = new Set();
  private raffleStateListeners: Set<(state: RaffleState) => void> = new Set();
  private raffleHistoryListeners: Set<(history: RaffleHistoryLog[]) => void> = new Set();

  private config: GameConfig;
  private gameState: GameState;
  private slices: SliceItem[];
  private players: PlayerItem[];
  private history: SpinHistoryLog[] = [];
  private rafflePrizes: RafflePrize[];
  private raffleState: RaffleState;
  private raffleHistory: RaffleHistoryLog[] = [];

  constructor(channelName: string = 'game_show_wheel_sync') {
    this.channelName = channelName;
    this.config = this.loadFromStorage('config', DEFAULT_CONFIG);
    this.gameState = this.loadFromStorage('gameState', DEFAULT_GAME_STATE);
    this.slices = this.loadFromStorage('slices', DEFAULT_SLICES);
    this.players = this.loadFromStorage('players', DEFAULT_PLAYERS);
    this.history = this.loadFromStorage('history', []);
    this.rafflePrizes = this.loadFromStorage('raffle_prizes', DEFAULT_RAFFLE_PRIZES);
    this.raffleState = this.loadFromStorage('raffle_state', DEFAULT_RAFFLE_STATE);
    this.raffleHistory = this.loadFromStorage('raffle_history', []);

    if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
      try {
        this.channel = new BroadcastChannel(this.channelName);
        this.channel.onmessage = (event: MessageEvent<MessagePayload>) => {
          this.handleIncomingMessage(event.data);
        };
      } catch (err) {
        console.warn('BroadcastChannel error, running in memory-only sync', err);
      }
    }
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

  private post(msg: MessagePayload): void {
    if (this.channel) {
      try {
        this.channel.postMessage(msg);
      } catch (e) {
        console.warn('Post message failed', e);
      }
    }
  }

  private handleIncomingMessage(msg: MessagePayload): void {
    if (!msg || !msg.type) return;
    switch (msg.type) {
      case 'CONFIG':
        this.config = msg.payload;
        this.configListeners.forEach(cb => cb(this.config));
        break;
      case 'GAME_STATE':
        this.gameState = msg.payload;
        this.stateListeners.forEach(cb => cb(this.gameState));
        break;
      case 'SLICES':
        this.slices = msg.payload;
        this.sliceListeners.forEach(cb => cb(this.slices));
        break;
      case 'PLAYERS':
        this.players = msg.payload;
        this.playerListeners.forEach(cb => cb(this.players));
        break;
      case 'HISTORY':
        this.history = msg.payload;
        this.historyListeners.forEach(cb => cb(this.history));
        break;
      case 'RAFFLE_PRIZES':
        this.rafflePrizes = msg.payload;
        this.rafflePrizeListeners.forEach(cb => cb(this.rafflePrizes));
        break;
      case 'RAFFLE_STATE':
        this.raffleState = msg.payload;
        this.raffleStateListeners.forEach(cb => cb(this.raffleState));
        break;
      case 'RAFFLE_HISTORY':
        this.raffleHistory = msg.payload;
        this.raffleHistoryListeners.forEach(cb => cb(this.raffleHistory));
        break;
    }
  }

  // Getters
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

  // Subscriptions
  subscribeConfig(callback: (config: GameConfig) => void): () => void {
    this.configListeners.add(callback);
    callback(this.config);
    return () => this.configListeners.delete(callback);
  }

  subscribeGameState(callback: (state: GameState) => void): () => void {
    this.stateListeners.add(callback);
    callback(this.gameState);
    return () => this.stateListeners.delete(callback);
  }

  subscribeSlices(callback: (slices: SliceItem[]) => void): () => void {
    this.sliceListeners.add(callback);
    callback(this.slices);
    return () => this.sliceListeners.delete(callback);
  }

  subscribePlayers(callback: (players: PlayerItem[]) => void): () => void {
    this.playerListeners.add(callback);
    callback(this.players);
    return () => this.playerListeners.delete(callback);
  }

  subscribeHistory(callback: (history: SpinHistoryLog[]) => void): () => void {
    this.historyListeners.add(callback);
    callback(this.history);
    return () => this.historyListeners.delete(callback);
  }

  subscribeRafflePrizes(callback: (prizes: RafflePrize[]) => void): () => void {
    this.rafflePrizeListeners.add(callback);
    callback(this.rafflePrizes);
    return () => this.rafflePrizeListeners.delete(callback);
  }

  subscribeRaffleState(callback: (state: RaffleState) => void): () => void {
    this.raffleStateListeners.add(callback);
    callback(this.raffleState);
    return () => this.raffleStateListeners.delete(callback);
  }

  subscribeRaffleHistory(callback: (history: RaffleHistoryLog[]) => void): () => void {
    this.raffleHistoryListeners.add(callback);
    callback(this.raffleHistory);
    return () => this.raffleHistoryListeners.delete(callback);
  }

  // Mutations
  async updateConfig(updates: Partial<GameConfig>): Promise<void> {
    this.config = { ...this.config, ...updates };
    this.saveToStorage('config', this.config);
    this.post({ type: 'CONFIG', payload: this.config });
    this.configListeners.forEach(cb => cb(this.config));
  }

  async updateGameState(updates: Partial<GameState>): Promise<void> {
    this.gameState = { ...this.gameState, ...updates };
    this.saveToStorage('gameState', this.gameState);
    this.post({ type: 'GAME_STATE', payload: this.gameState });
    this.stateListeners.forEach(cb => cb(this.gameState));
  }

  async updateSlices(slices: SliceItem[]): Promise<void> {
    this.slices = [...slices];
    this.saveToStorage('slices', this.slices);
    this.post({ type: 'SLICES', payload: this.slices });
    this.sliceListeners.forEach(cb => cb(this.slices));
  }

  async updatePlayers(players: PlayerItem[]): Promise<void> {
    this.players = [...players];
    this.saveToStorage('players', this.players);
    this.post({ type: 'PLAYERS', payload: this.players });
    this.playerListeners.forEach(cb => cb(this.players));
  }

  async triggerSpin(
    activePlayerId: string,
    playerName: string,
    triggeredBy: 'MANUAL' | 'AUTO'
  ): Promise<boolean> {
    // Re-check latest state from storage for atomic lock
    const latestState = this.loadFromStorage('gameState', this.gameState);
    if (latestState.status !== 'COUNTDOWN' && latestState.status !== 'IDLE') {
      return false;
    }

    const activeSlices = this.slices.filter(
      s => (s.stock === -1 || s.wonCount < s.stock) && s.percentage > 0
    );
    if (activeSlices.length === 0) {
      return false;
    }

    const winningSlice = selectWinningSlice(this.slices);
    const startAngle = latestState.spinData?.targetAngle || 0;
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

    const nextState: GameState = {
      ...latestState,
      status: 'SPINNING',
      activePlayerId,
      spinData,
    };

    this.gameState = nextState;
    this.saveToStorage('gameState', nextState);
    this.post({ type: 'GAME_STATE', payload: nextState });
    this.stateListeners.forEach(cb => cb(nextState));

    return true;
  }

  async completeSpin(
    winnerSliceId: string,
    playerName: string,
    triggeredBy: 'MANUAL' | 'AUTO'
  ): Promise<void> {
    // Only proceed if currently in SPINNING state (prevents multi-screen duplicate completion)
    const latestState = this.loadFromStorage('gameState', this.gameState);
    if (latestState.status !== 'SPINNING') {
      return;
    }

    // Find winner slice
    const slice = this.slices.find(s => s.id === winnerSliceId);
    const prizeLabel = slice ? slice.label : 'Prize';

    // 1. Update slices wonCount and handle stock depletion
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

    this.history = [newLog, ...this.history];
    this.saveToStorage('history', this.history);
    this.post({ type: 'HISTORY', payload: this.history });
    this.historyListeners.forEach(cb => cb(this.history));

    // 3. Update game state to RESULT
    await this.updateGameState({
      status: 'RESULT',
    });
  }

  async resetStats(): Promise<void> {
    this.history = [];
    this.saveToStorage('history', []);
    this.post({ type: 'HISTORY', payload: [] });
    this.historyListeners.forEach(cb => cb([]));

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
    this.post({ type: 'RAFFLE_PRIZES', payload: this.rafflePrizes });
    this.rafflePrizeListeners.forEach(cb => cb(this.rafflePrizes));
  }

  async updateRaffleState(updates: Partial<RaffleState>): Promise<void> {
    const latest = this.loadFromStorage('raffle_state', this.raffleState);
    this.raffleState = { ...latest, ...updates };
    this.saveToStorage('raffle_state', this.raffleState);
    this.post({ type: 'RAFFLE_STATE', payload: this.raffleState });
    this.raffleStateListeners.forEach(cb => cb(this.raffleState));
  }

  private buildNextRaffleSpin(
    prize: RafflePrize,
    currentState: RaffleState
  ): { nextRound: number; spinData: RaffleSpinData } | null {
    const remaining = getRemainingRaffleEntries(prize);
    if (remaining.length === 0) return null;

    const targetRound = Math.max(1, prize.targetRound || 1);
    const nextRound = currentState.currentRound + 1;

    // Starting fresh from IDLE requires enough remaining entries to reach targetRound
    if (currentState.status === 'IDLE' && currentState.currentRound === 0 && remaining.length < targetRound) {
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

    const spinData: RaffleSpinData = {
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
    };

    return { nextRound, spinData };
  }

  async triggerRaffleSpin(prizeId: string): Promise<boolean> {
    const latestState = this.loadFromStorage('raffle_state', this.raffleState);
    if (latestState.status !== 'IDLE' && latestState.status !== 'PAUSED') {
      return false;
    }

    const latestPrizes = this.loadFromStorage('raffle_prizes', this.rafflePrizes);
    const prize = latestPrizes.find(p => p.id === prizeId);
    if (!prize || prize.winner) return false;

    const effectiveState: RaffleState =
      latestState.activePrizeId === prizeId
        ? latestState
        : {
            ...DEFAULT_RAFFLE_STATE,
            activePrizeId: prizeId,
            currentRound: prize.eliminatedIds.length,
          };

    // If resuming mid-draw with only 1 survivor remaining, crown them directly without spinning a 1-person wheel
    const remaining = getRemainingRaffleEntries(prize);
    if (effectiveState.currentRound > 0 && remaining.length === 1) {
      await this.crownSoleSurvivor(prize, latestPrizes, effectiveState, remaining[0], `resume_${Date.now()}`);
      return true;
    }

    const built = this.buildNextRaffleSpin(prize, effectiveState);
    if (!built) return false;

    const nextState: RaffleState = {
      activePrizeId: prizeId,
      status: 'SPINNING',
      currentRound: built.nextRound,
      pauseRequested: false,
      spinData: built.spinData,
      lastEliminated: null,
    };

    this.raffleState = nextState;
    this.saveToStorage('raffle_state', nextState);
    this.post({ type: 'RAFFLE_STATE', payload: nextState });
    this.raffleStateListeners.forEach(cb => cb(nextState));
    return true;
  }

  async completeRaffleSpin(spinId: string): Promise<void> {
    const latestState = this.loadFromStorage('raffle_state', this.raffleState);
    if (latestState.status !== 'SPINNING' || latestState.spinData?.spinId !== spinId) {
      return;
    }

    const spin = latestState.spinData;
    const latestPrizes = this.loadFromStorage('raffle_prizes', this.rafflePrizes);
    const prize = latestPrizes.find(p => p.id === spin.prizeId);
    if (!prize) return;

    if (spin.isFinalRound) {
      const winnerRecord = {
        entryId: spin.selectedEntryId,
        name: spin.selectedName,
        round: spin.round,
        wonAt: Date.now(),
      };
      const updatedPrizes = latestPrizes.map(p =>
        p.id === prize.id ? { ...p, winner: winnerRecord } : p
      );

      const newLog: RaffleHistoryLog = {
        id: `rlog_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
        prizeId: prize.id,
        prizeName: prize.name,
        winnerName: spin.selectedName,
        totalEntries: prize.entries.length,
        winningRound: spin.round,
        timestamp: Date.now(),
      };
      const latestHistory = this.loadFromStorage('raffle_history', this.raffleHistory);
      const nextHistory = [newLog, ...latestHistory];

      const nextState: RaffleState = {
        ...latestState,
        status: 'WINNER',
        pauseRequested: false,
      };

      // Write state first for atomic CAS across concurrent callers
      this.raffleState = nextState;
      this.saveToStorage('raffle_state', nextState);
      this.post({ type: 'RAFFLE_STATE', payload: nextState });
      this.raffleStateListeners.forEach(cb => cb(nextState));

      await this.updateRafflePrizes(updatedPrizes);

      this.raffleHistory = nextHistory;
      this.saveToStorage('raffle_history', nextHistory);
      this.post({ type: 'RAFFLE_HISTORY', payload: nextHistory });
      this.raffleHistoryListeners.forEach(cb => cb(nextHistory));
    } else {
      const nextStatus = latestState.pauseRequested ? 'PAUSED' : 'ELIMINATING';
      const nextState: RaffleState = {
        ...latestState,
        status: nextStatus,
        pauseRequested: false,
        lastEliminated: {
          entryId: spin.selectedEntryId,
          name: spin.selectedName,
          round: spin.round,
          shownAt: Date.now(),
        },
      };

      // Write state first for atomic CAS
      this.raffleState = nextState;
      this.saveToStorage('raffle_state', nextState);
      this.post({ type: 'RAFFLE_STATE', payload: nextState });
      this.raffleStateListeners.forEach(cb => cb(nextState));

      const alreadyEliminated = prize.eliminatedIds.includes(spin.selectedEntryId);
      if (!alreadyEliminated) {
        const updatedPrizes = latestPrizes.map(p =>
          p.id === prize.id
            ? { ...p, eliminatedIds: [...p.eliminatedIds, spin.selectedEntryId] }
            : p
        );
        await this.updateRafflePrizes(updatedPrizes);
      }
    }
  }

  private async crownSoleSurvivor(
    prize: RafflePrize,
    latestPrizes: RafflePrize[],
    currentState: RaffleState,
    survivor: { id: string; name: string },
    sourceId: string
  ): Promise<void> {
    const nextRound = (currentState.currentRound || 0) + 1;
    const winSpinId = `rwin_${sourceId}`;
    const targetRound = Math.max(1, prize.targetRound || 1);
    const angle = currentState.spinData?.targetAngle || 0;

    const winnerState: RaffleState = {
      activePrizeId: prize.id,
      status: 'WINNER',
      currentRound: nextRound,
      pauseRequested: false,
      spinData: {
        spinId: winSpinId,
        prizeId: prize.id,
        round: nextRound,
        targetRound,
        isFinalRound: true,
        startAngle: angle,
        targetAngle: angle,
        durationMs: 0,
        startTimestamp: Date.now(),
        selectedEntryId: survivor.id,
        selectedName: survivor.name,
      },
      lastEliminated: null,
    };

    // Commit state first for atomic CAS across concurrent callers
    this.raffleState = winnerState;
    this.saveToStorage('raffle_state', winnerState);
    this.post({ type: 'RAFFLE_STATE', payload: winnerState });
    this.raffleStateListeners.forEach(cb => cb(winnerState));

    const winnerRecord = {
      entryId: survivor.id,
      name: survivor.name,
      round: nextRound,
      wonAt: Date.now(),
    };
    const updatedPrizes = latestPrizes.map(p =>
      p.id === prize.id ? { ...p, winner: winnerRecord } : p
    );
    await this.updateRafflePrizes(updatedPrizes);

    const newLog: RaffleHistoryLog = {
      id: winSpinId,
      prizeId: prize.id,
      prizeName: prize.name,
      winnerName: survivor.name,
      totalEntries: prize.entries.length,
      winningRound: nextRound,
      timestamp: Date.now(),
    };
    const latestHistory = this.loadFromStorage('raffle_history', this.raffleHistory);
    const nextHistory = [newLog, ...latestHistory];
    this.raffleHistory = nextHistory;
    this.saveToStorage('raffle_history', nextHistory);
    this.post({ type: 'RAFFLE_HISTORY', payload: nextHistory });
    this.raffleHistoryListeners.forEach(cb => cb(nextHistory));
  }

  async advanceRaffleFromElimination(expectedSpinId: string): Promise<boolean> {
    const latestState = this.loadFromStorage('raffle_state', this.raffleState);
    if (
      latestState.status !== 'ELIMINATING' ||
      latestState.spinData?.spinId !== expectedSpinId
    ) {
      return false;
    }

    const latestPrizes = this.loadFromStorage('raffle_prizes', this.rafflePrizes);
    const prize = latestPrizes.find(p => p.id === latestState.activePrizeId);
    if (!prize || prize.winner) return false;

    const remaining = getRemainingRaffleEntries(prize);
    // If only 1 survivor remains after penultimate elimination, announce them immediately without spinning 1 slice!
    if (remaining.length === 1) {
      await this.crownSoleSurvivor(prize, latestPrizes, latestState, remaining[0], expectedSpinId);
      return true;
    }

    const built = this.buildNextRaffleSpin(prize, latestState);
    if (!built) return false;

    const nextState: RaffleState = {
      activePrizeId: prize.id,
      status: 'SPINNING',
      currentRound: built.nextRound,
      pauseRequested: false,
      spinData: built.spinData,
      lastEliminated: null,
    };

    this.raffleState = nextState;
    this.saveToStorage('raffle_state', nextState);
    this.post({ type: 'RAFFLE_STATE', payload: nextState });
    this.raffleStateListeners.forEach(cb => cb(nextState));
    return true;
  }

  async pauseRaffle(): Promise<void> {
    const latestState = this.loadFromStorage('raffle_state', this.raffleState);
    if (latestState.status === 'ELIMINATING') {
      await this.updateRaffleState({ status: 'PAUSED', pauseRequested: false });
    } else if (latestState.status === 'SPINNING') {
      await this.updateRaffleState({ pauseRequested: true });
    }
  }

  async resetRafflePrize(prizeId: string): Promise<void> {
    const latestPrizes = this.loadFromStorage('raffle_prizes', this.rafflePrizes);
    const updatedPrizes = latestPrizes.map(p => {
      if (p.id === prizeId) {
        return {
          ...p,
          eliminatedIds: [],
          winner: null,
          winnerRemovedFromOthers: false,
        };
      }
      // Reverse any cross-prize disqualifications caused by this prize (rehearsal-safe)
      const filteredDisq = (p.disqualifiedEntries || []).filter(d => d.byPrizeId !== prizeId);
      return { ...p, disqualifiedEntries: filteredDisq };
    });

    await this.updateRafflePrizes(updatedPrizes);

    const latestState = this.loadFromStorage('raffle_state', this.raffleState);
    if (latestState.activePrizeId === prizeId) {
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
    const latestPrizes = this.loadFromStorage('raffle_prizes', this.rafflePrizes);
    const updatedPrizes = latestPrizes.map(p => ({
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
    const latestPrizes = this.loadFromStorage('raffle_prizes', this.rafflePrizes);
    const wonPrize = latestPrizes.find(p => p.id === wonPrizeId);
    if (!wonPrize || !wonPrize.winner) return 0;

    const targetKey = normalizeParticipantName(wonPrize.winner.name);
    let updatedCount = 0;

    const updatedPrizes = latestPrizes.map(p => {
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
    this.post({ type: 'RAFFLE_HISTORY', payload: [] });
    this.raffleHistoryListeners.forEach(cb => cb([]));
  }

  async switchStageToWheel(): Promise<void> {
    const latestGame = this.loadFromStorage('gameState', this.gameState);
    const latestRaffle = this.loadFromStorage('raffle_state', this.raffleState);
    if (
      latestGame.status === 'SPINNING' ||
      latestRaffle.status === 'SPINNING' ||
      latestRaffle.status === 'ELIMINATING'
    ) {
      return;
    }

    if (latestRaffle.status === 'WINNER') {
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
    const latestGame = this.loadFromStorage('gameState', this.gameState);
    const latestRaffle = this.loadFromStorage('raffle_state', this.raffleState);
    if (
      latestGame.status === 'SPINNING' ||
      latestRaffle.status === 'SPINNING' ||
      latestRaffle.status === 'ELIMINATING'
    ) {
      return;
    }

    // Auto-pause active Wheel countdown so Stage never triggers an off-screen AUTO spin
    if (latestGame.status === 'COUNTDOWN') {
      const remaining = Math.max(
        1,
        Math.floor((latestGame.timerEndTimestamp - Date.now()) / 1000)
      );
      await this.updateGameState({
        status: 'IDLE',
        isPaused: true,
        remainingSecWhenPaused: remaining,
        timerEndTimestamp: 0,
      });
    }

    const latestPrizes = this.loadFromStorage('raffle_prizes', this.rafflePrizes);
    const prize = latestPrizes.find(p => p.id === prizeId);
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
