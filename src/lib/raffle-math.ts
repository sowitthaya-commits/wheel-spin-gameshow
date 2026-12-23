import { RaffleEntry, RafflePrize, SliceItem } from '../types/game';
import { calculateTargetAngle } from './wheel-math';

/**
 * Curated 8-color high-contrast game-show palette for dense 40–50 slice raffle wheels.
 * Ensures adjacent slices remain visually distinct and white text pops cleanly.
 */
export const RAFFLE_WHEEL_PALETTE: string[] = [
  '#B91C1C', // Royal Crimson
  '#D97706', // Deep Gold Amber
  '#047857', // Emerald
  '#1D4ED8', // Royal Sapphire
  '#7E22CE', // Imperial Violet
  '#C2410C', // Burnt Orange
  '#0F766E', // Deep Teal
  '#9D174D', // Ruby Magenta
];

/**
 * Normalizes a participant name for case-insensitive, whitespace-insensitive matching.
 */
export function normalizeParticipantName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Deterministic 32-bit FNV-1a string hash for seeding PRNG across all synced screens.
 */
function hashSeed(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

/**
 * Mulberry32 deterministic PRNG returning floats in [0, 1).
 */
function createSeededRandom(seed: string): () => number {
  let state = hashSeed(seed);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministically shuffles RaffleEntry items using Fisher-Yates so every synced screen
 * (projector, mobile viewer, admin) renders the exact same randomized wheel slice order.
 */
export function shuffleRaffleEntries(entries: RaffleEntry[], seed: string): RaffleEntry[] {
  const result = [...entries];
  if (result.length <= 1) return result;

  const rand = createSeededRandom(seed || 'default_raffle_seed');
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

/**
 * Returns active entries remaining for a prize in deterministic shuffled wheel order
 * (excluding eliminated and cross-prize disqualified entries while keeping relative positions stable).
 */
export function getRemainingRaffleEntries(prize: RafflePrize): RaffleEntry[] {
  const eliminatedSet = new Set(prize.eliminatedIds || []);
  const disqualifiedSet = new Set(
    (prize.disqualifiedEntries || []).map(d => d.entryId)
  );

  const shuffledAll = shuffleRaffleEntries(prize.entries || [], prize.shuffleSeed || prize.id);
  return shuffledAll.filter(
    entry => !eliminatedSet.has(entry.id) && !disqualifiedSet.has(entry.id)
  );
}

/**
 * Converts active RaffleEntry items into equal-probability SliceItems for WheelCanvas.
 */
export function entriesToWheelSlices(entries: RaffleEntry[]): SliceItem[] {
  if (entries.length === 0) return [];
  const equalPercentage = 100 / entries.length;

  return entries.map((entry, idx) => ({
    id: entry.id,
    label: entry.name,
    color: RAFFLE_WHEEL_PALETTE[idx % RAFFLE_WHEEL_PALETTE.length],
    percentage: equalPercentage,
    stock: -1,
    wonCount: 0,
  }));
}

/**
 * Uniformly selects one random entry from the provided entries array.
 */
export function selectRandomRaffleEntry(entries: RaffleEntry[]): RaffleEntry {
  if (entries.length === 0) {
    throw new Error('No raffle entries available to select.');
  }
  const index = Math.floor(Math.random() * entries.length);
  return entries[index];
}

/**
 * Computes the deterministic final rotation angle landing `selectedEntryId` under the 270 deg top pointer.
 */
export function calculateRaffleTargetAngle(
  currentAngle: number,
  selectedEntryId: string,
  entries: RaffleEntry[],
  minRotations: number = 6
): number {
  const slices = entriesToWheelSlices(entries);
  return calculateTargetAngle(currentAngle, selectedEntryId, slices, minRotations);
}
