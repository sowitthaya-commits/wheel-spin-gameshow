export interface SliceItem {
  id: string;
  label: string;
  color: string;
  percentage: number;
  stock: number;      // -1 means unlimited, >0 means limited stock
  wonCount: number;
}

export interface SliceAngle {
  id: string;
  label: string;
  color: string;
  startAngle: number; // in degrees [0, 360)
  endAngle: number;   // in degrees [0, 360]
  arcSpan: number;    // endAngle - startAngle
  percentage: number;
}

export interface PlayerItem {
  id: string;
  name: string;
}

export type GameStatus = 'IDLE' | 'COUNTDOWN' | 'SPINNING' | 'RESULT';

export interface SpinData {
  spinId: string;
  targetAngle: number;       // Final rotation angle in degrees
  durationMs: number;        // e.g. 6000ms
  startAngle: number;        // Starting rotation angle
  startTimestamp: number;    // Date.now() when spin triggered
  winningSliceId: string;
  winningLabel: string;
  playerName: string;
  triggeredBy: 'MANUAL' | 'AUTO';
}

export interface GameState {
  status: GameStatus;
  activePlayerId: string;
  isHoldManual: boolean;
  timerEndTimestamp: number;
  remainingSecWhenPaused: number;
  isPaused?: boolean;
  spinData: SpinData | null;
}

export type AppGameMode = 'WHEEL' | 'RAFFLE';

export interface GameConfig {
  gameTitle: string;
  logoUrl?: string;          // Base64 or image URL
  bgmTrack: string;
  timerDurationSec: number;
  activeMode?: AppGameMode;  // Defaults to 'WHEEL'
  adminPassword?: string;
  firebaseConfig?: {
    apiKey?: string;
    authDomain?: string;
    databaseURL?: string;
    projectId?: string;
    storageBucket?: string;
    messagingSenderId?: string;
    appId?: string;
  };
}

export interface SpinHistoryLog {
  id: string;
  round: number;
  timestamp: number;
  playerName: string;
  prizeLabel: string;
  triggerType: 'MANUAL' | 'AUTO';
}

export interface RaffleEntry {
  id: string;
  name: string;
}

export interface RaffleWinner {
  entryId: string;
  name: string;
  round: number;
  wonAt: number;
}

export interface RaffleDisqualification {
  entryId: string;
  byPrizeId: string;
  byPrizeName: string;
}

export interface RafflePrize {
  id: string;
  name: string;
  imageUrl?: string;
  entries: RaffleEntry[];
  eliminatedIds: string[];
  disqualifiedEntries?: RaffleDisqualification[];
  targetRound: number;
  spinDurationSec: number;
  finalSpinDurationSec: number;
  elimPauseSec: number;
  winner: RaffleWinner | null;
  winnerRemovedFromOthers?: boolean;
  shuffleSeed?: string;
}

export type RaffleStatus = 'IDLE' | 'SPINNING' | 'ELIMINATING' | 'PAUSED' | 'WINNER';

export interface RaffleSpinData {
  spinId: string;
  prizeId: string;
  round: number;
  targetRound: number;
  isFinalRound: boolean;
  startAngle: number;
  targetAngle: number;
  durationMs: number;
  startTimestamp: number;
  selectedEntryId: string;
  selectedName: string;
}

export interface RaffleState {
  activePrizeId: string;
  status: RaffleStatus;
  currentRound: number;
  pauseRequested?: boolean;
  spinData: RaffleSpinData | null;
  lastEliminated: {
    entryId: string;
    name: string;
    round: number;
    shownAt: number;
  } | null;
}

export interface RaffleHistoryLog {
  id: string;
  prizeId: string;
  prizeName: string;
  winnerName: string;
  totalEntries: number;
  winningRound: number;
  timestamp: number;
}
