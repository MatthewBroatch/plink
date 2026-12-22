import type { GameState, Settings } from './types';

export const DEFAULT_SETTINGS: Settings = {
  master: 0.7, aimMode: 'cursor', sensitivity: 0.05, fov: 90,
  crosshair: { style: 'cross', color: '#ffffff', size: 9, gap: 4 },
  reducedMotion: false, quality: 'high', notation: 'suffix',
};

export function newState(now: number): GameState {
  return {
    v: 1, tin: 0, runTin: 0, lifeTin: 0, helpers: {}, upgrades: [], rig: 0,
    xp: { speed: 0, precision: 0, tracking: 0 }, flow: 0, drills: {},
    quests: { fishing: { xp: 0, plays: 0, best: 0 }, leaves: { xp: 0, plays: 0, best: 0 }, fireflies: { xp: 0, plays: 0, best: 0 }, darts: { xp: 0, plays: 0, best: 0 } },
    res: { fish: 0, mulch: 0, glow: 0, chalk: 0 }, shed: {}, found: {},
    tickets: 2, ticketT: 0, ribbons: 0, ribbonsEver: 0, perks: {}, prestiges: 0,
    zone: 'backyard', buffs: [], goldenIn: 60, todo: 0, achievements: [],
    stats: { shots: 0, hits: 0, bulls: 0, trackSec: 0, golden: 0, playSec: 0, bestTps: 0, startedAt: now },
    settings: structuredClone(DEFAULT_SETTINGS), savedAt: now,
  };
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
/** Saved values win where the type matches the default; new fields keep their default. */
function merge<T>(base: T, saved: unknown): T {
  if (isObj(base)) {
    if (!isObj(saved)) return base;
    const out: Record<string, unknown> = { ...base };
    for (const k of Object.keys(saved)) {
      if (k === '__proto__') continue;
      out[k] = k in base ? merge((base as Record<string, unknown>)[k], saved[k]) : saved[k];
    }
    return out as T;
  }
  if (Array.isArray(base)) return (Array.isArray(saved) ? saved : base) as T;
  if (typeof base === 'number') return (typeof saved === 'number' && Number.isFinite(saved) ? saved : base) as T;
  return (typeof saved === typeof base ? saved : base) as T;
}

export const serialize = (s: GameState) => JSON.stringify(s);
/** Throws on something that is not a PLINK save. */
export function deserialize(json: string, now: number): GameState {
  const raw: unknown = JSON.parse(json);
  if (!isObj(raw) || raw.v !== 1) throw new Error('Not a PLINK save');
  return merge(newState(now), raw);
}
export const exportCode = (s: GameState) => 'PLINK1:' + btoa(unescape(encodeURIComponent(serialize(s))));
export function importCode(code: string, now: number): GameState {
  const c = code.trim();
  if (!c.startsWith('PLINK1:')) throw new Error('That is not a PLINK save code');
  return deserialize(decodeURIComponent(escape(atob(c.slice(7)))), now);
}
