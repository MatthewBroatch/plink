import type { CollectibleDef, QuestId } from '../../core/types';
import { COLLECTIBLES } from '../../content/collectibles';

export const TAU = Math.PI * 2;
export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** 0..1 position of v between a and b, clamped. */
export const inv = (a: number, b: number, v: number) => clamp((v - a) / (b - a));
export const smooth = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); };
/** Frame-rate independent approach: returns the blend factor for `rate` per second. */
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
/** Exactly 0 at 0: rounding used to leave it a hair below, and canvas throws on a negative radius. */
export const outBack = (t: number) => { if (t <= 0) return 0; t = clamp(t) - 1; return 1 + 2.7 * t * t * t + 1.7 * t * t; };
export const angDiff = (a: number, b: number) => {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
  return d;
};

/** All game randomness goes through here, so the dev harness can seed it. */
export const rnd = { f: Math.random as () => number };
export const rand = (a: number, b: number) => a + rnd.f() * (b - a);
export const irand = (a: number, b: number) => Math.floor(rand(a, b + 1));
export const chance = (p: number) => rnd.f() < p;
export const pick = <T>(a: readonly T[]): T => a[Math.floor(rnd.f() * a.length)]!;
export function mulberry(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Smooth 1D value noise in -1..1. */
export function noise(x: number): number {
  const i = Math.floor(x), f = x - i;
  const h = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
  return lerp(h(i), h(i + 1), f * f * (3 - 2 * f));
}

const RARITY_WEIGHT: Record<CollectibleDef['rarity'], number> = { common: 60, uncommon: 26, rare: 10, legendary: 2.5 };
export const collectible = (id: string): CollectibleDef | undefined => COLLECTIBLES.find((c) => c.id === id);
export const canDrop = (id: string, mastery: number) => (collectible(id)?.minLevel ?? 99) <= mastery;
export const rarityWeight = (c: CollectibleDef, mastery: number) =>
  RARITY_WEIGHT[c.rarity] * (c.rarity === 'common' ? 1 : 1 + mastery * 0.05);
/** Weighted pick by rarity among what this mastery level can find. */
export function rollDrop(quest: QuestId, mastery: number): CollectibleDef | null {
  const pool = COLLECTIBLES.filter((c) => c.quest === quest && c.minLevel <= mastery);
  let total = 0;
  for (const c of pool) total += rarityWeight(c, mastery);
  let r = rnd.f() * total;
  for (const c of pool) { r -= rarityWeight(c, mastery); if (r <= 0) return c; }
  return pool[pool.length - 1] ?? null;
}

/**
 * Turns raw points into 0..100 with diminishing returns: `half` points give 50.
 * `bite` above 1 makes the curve S-shaped, so a few lucky points stay worth little.
 */
export const curve = (points: number, half: number, bite = 1) => clamp(100 * (1 - Math.pow(0.5, Math.pow(Math.max(0, points) / half, bite))), 0, 100);
