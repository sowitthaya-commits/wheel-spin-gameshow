import {
  GameConfig,
  GameState,
  SliceItem,
  PlayerItem,
  SpinHistoryLog,
  RafflePrize,
  RaffleState,
  RaffleHistoryLog,
} from '../../types/game';

export interface RealtimeAdapter {
  // Subscriptions
  subscribeConfig(callback: (config: GameConfig) => void): () => void;
  subscribeGameState(callback: (state: GameState) => void): () => void;
  subscribeSlices(callback: (slices: SliceItem[]) => void): () => void;
  subscribePlayers(callback: (players: PlayerItem[]) => void): () => void;
  subscribeHistory(callback: (history: SpinHistoryLog[]) => void): () => void;
  subscribeRafflePrizes(callback: (prizes: RafflePrize[]) => void): () => void;
  subscribeRaffleState(callback: (state: RaffleState) => void): () => void;
  subscribeRaffleHistory(callback: (history: RaffleHistoryLog[]) => void): () => void;

  // Sync Getters
  getConfig(): GameConfig;
  getGameState(): GameState;
  getSlices(): SliceItem[];
  getPlayers(): PlayerItem[];
  getHistory(): SpinHistoryLog[];
  getRafflePrizes(): RafflePrize[];
  getRaffleState(): RaffleState;
  getRaffleHistory(): RaffleHistoryLog[];

  // Mutations (Wheel Spin Mode)
  updateConfig(updates: Partial<GameConfig>): Promise<void>;
  updateGameState(updates: Partial<GameState>): Promise<void>;
  updateSlices(slices: SliceItem[]): Promise<void>;
  updatePlayers(players: PlayerItem[]): Promise<void>;
  triggerSpin(
    activePlayerId: string,
    playerName: string,
    triggeredBy: 'MANUAL' | 'AUTO'
  ): Promise<boolean>;
  completeSpin(
    winnerSliceId: string,
    playerName: string,
    triggeredBy: 'MANUAL' | 'AUTO'
  ): Promise<void>;
  resetStats(): Promise<void>;

  // Mutations (Raffle Draw Mode & Safe Stage Switching)
  updateRafflePrizes(prizes: RafflePrize[]): Promise<void>;
  updateRaffleState(updates: Partial<RaffleState>): Promise<void>;
  triggerRaffleSpin(prizeId: string): Promise<boolean>;
  completeRaffleSpin(spinId: string): Promise<void>;
  advanceRaffleFromElimination(expectedSpinId: string): Promise<boolean>;
  pauseRaffle(): Promise<void>;
  resetRafflePrize(prizeId: string): Promise<void>;
  resetAllRafflePrizes(): Promise<void>;
  removeWinnerFromOtherPrizes(wonPrizeId: string): Promise<number>;
  resetRaffleHistory(): Promise<void>;
  switchStageToWheel(): Promise<void>;
  switchStageToRafflePrize(prizeId: string): Promise<void>;
}

export const DEFAULT_CONFIG: GameConfig = {
  gameTitle: 'LUCKY SPIN SHOW',
  bgmTrack: 'arcade_gold',
  timerDurationSec: 60,
  activeMode: 'WHEEL',
};

export const DEFAULT_SLICES: SliceItem[] = [
  { id: 'slice_1', label: 'JACKPOT: iPhone 16', color: '#141418', percentage: 5, stock: 1, wonCount: 0 },
  { id: 'slice_2', label: 'Voucher 1,000฿', color: '#E5A912', percentage: 15, stock: 5, wonCount: 0 },
  { id: 'slice_3', label: 'AirPods 4', color: '#F97316', percentage: 10, stock: 2, wonCount: 0 },
  { id: 'slice_4', label: 'Voucher 500฿', color: '#9333EA', percentage: 25, stock: 10, wonCount: 0 },
  { id: 'slice_5', label: 'Starbucks Card', color: '#10B981', percentage: 20, stock: 15, wonCount: 0 },
  { id: 'slice_6', label: 'Lucky Keychain', color: '#EC4899', percentage: 25, stock: 50, wonCount: 0 },
];

export const DEFAULT_PLAYERS: PlayerItem[] = [
  { id: 'player_1', name: 'คุณสมชาย' },
  { id: 'player_2', name: 'คุณสมหญิง' },
  { id: 'player_3', name: 'คุณอนันต์' },
];

export const DEFAULT_GAME_STATE: GameState = {
  status: 'IDLE',
  activePlayerId: 'player_1',
  isHoldManual: false,
  timerEndTimestamp: 0,
  remainingSecWhenPaused: 60,
  isPaused: false,
  spinData: null,
};

export const DEFAULT_RAFFLE_PRIZES: RafflePrize[] = [1, 2, 3, 4].map(num => ({
  id: `raffle_prize_${num}`,
  name: `รางวัลที่ ${num}`,
  imageUrl: '',
  entries: [],
  eliminatedIds: [],
  disqualifiedEntries: [],
  targetRound: 10,
  spinDurationSec: 4,
  finalSpinDurationSec: 6,
  elimPauseSec: 2.5,
  winner: null,
  winnerRemovedFromOthers: false,
}));

export const DEFAULT_RAFFLE_STATE: RaffleState = {
  activePrizeId: 'raffle_prize_1',
  status: 'IDLE',
  currentRound: 0,
  pauseRequested: false,
  spinData: null,
  lastEliminated: null,
};
