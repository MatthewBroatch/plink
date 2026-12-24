import type { GameState, Settings } from './types';
import { ZONES } from '../content/meta';
import { TARGETS } from '../content/targets';
import { DRILLS } from '../content/drills';
import { gunFromFine } from '../content/gun';
import { cleanName, goodTrace } from './round';

export const DEFAULT_SETTINGS: Settings = {
  master: 0.7, aimMode: 'fps', sensitivity: 0.05, fov: 90,
  crosshair: { style: 'cross', color: '#ffffff', size: 9, gap: 4 },
  reducedMotion: false, quality: 'high', notation: 'suffix', showFps: false, counts: true,
};

export function newState(now: number): GameState {
  return {
    v: 1, tin: 0, runTin: 0, lifeTin: 0, helpers: {}, upgrades: [], rig: 0, yard: 2, targets: {},
    xp: { speed: 0, precision: 0, tracking: 0 }, flow: 0, drills: {},
    quests: { fishing: { xp: 0, plays: 0, best: 0 }, leaves: { xp: 0, plays: 0, best: 0 }, fireflies: { xp: 0, plays: 0, best: 0 }, darts: { xp: 0, plays: 0, best: 0 } },
    res: { fish: 0, mulch: 0, glow: 0, chalk: 0 }, shed: {}, found: {},
    tickets: 2, ticketT: 0, ribbons: 0, ribbonsEver: 0, perks: {}, prestiges: 0,
    zone: 'backyard', buffs: [], goldenIn: 60, todo: 0, achievements: [], seen: [],
    stats: { shots: 0, hits: 0, bulls: 0, trackSec: 0, golden: 0, pops: 0, coins: 0, locals: 0, playSec: 0, seenSec: 0, bestTps: 0, startedAt: now },
    daily: { day: 0, best: 0, trace: [], tries: 0, days: 0, wins: 0 }, live: { races: 0, wins: 0 }, liveQuests: { races: 0, wins: 0 }, boss: { beaten: {}, losses: 0, run: 0, rest: 0, lost: false, loot: 0 }, stops: 1, rival: null, name: '',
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

/** merge() checks known fields only: the open-ended ones are checked here. */
function repair(s: GameState): GameState {
  if (!ZONES.some((z) => z.id === s.zone)) s.zone = 'backyard';
  s.buffs = s.buffs.filter((b) => isObj(b) && Number.isFinite(b.mult) && Number.isFinite(b.left));
  s.boss.beaten = Object.fromEntries(Object.entries(s.boss.beaten).filter(([, n]) => Number.isInteger(n) && n > 0));
  for (const k of ['helpers', 'shed', 'perks', 'found', 'targets'] as const) {
    s[k] = Object.fromEntries(Object.entries(s[k]).filter(([, n]) => Number.isInteger(n) && n >= 0));
  }
  // Duck Row once asked for more than its ducks were worth: a best from then gets the stars it earns now.
  const ducks = s.drills.ducks; if (isObj(ducks) && Number.isFinite(ducks.best)) ducks.rank = Math.max(ducks.rank, DRILLS.find((d) => d.id === 'ducks')!.thresholds.filter((t) => ducks.best >= t).length) as typeof ducks.rank;
  if (!goodTrace(s.daily.trace)) { s.daily.trace = []; s.daily.best = 0; }
  const r: unknown = s.rival;
  s.rival = isObj(r) && Number.isInteger(r.day) && (r.day as number) > 0 && typeof r.name === 'string' && goodTrace(r.trace) ? { day: r.day as number, name: cleanName(r.name) || 'A friend', trace: r.trace, beaten: r.beaten === true } : null;
  s.name = cleanName(s.name);
  return s;
}

export const serialize = (s: GameState) => JSON.stringify(s);
/** Throws on something that is not a PLINK save. */
export function deserialize(json: string, now: number): GameState {
  const raw: unknown = JSON.parse(json);
  if (!isObj(raw) || raw.v !== 1) throw new Error('Not a PLINK save');
  const s = merge(newState(now), raw);
  // Saves from before targets had levels keep every target they had already earned enough for.
  if (!isObj(raw.targets)) for (const t of TARGETS) if (s.lifeTin >= t.open) s.targets[t.id] = 1;
  if (isObj(raw.stats) && raw.stats.seenSec === undefined) s.stats.seenSec = s.stats.playSec; // not a new player
  if (raw.yard !== 2) { // small levels: keep what was paid for, in big ones
    s.yard = 2; s.rig = gunFromFine(Math.max(0, s.rig));
    for (const k of Object.keys(s.targets)) if (s.targets[k]! > 1) s.targets[k] = 1 + Math.floor((s.targets[k]! - 1) / 4);
  }
  // Stops used to open sooner. Whoever had been let in stays in.
  if (raw.stops === undefined) s.stops = [0, 3, 50, 350, 2_800].filter((n) => s.ribbonsEver >= n).length;
  return repair(s);
}
export const exportCode = (s: GameState) => 'PLINK1:' + btoa(unescape(encodeURIComponent(serialize(s))));
export function importCode(code: string, now: number): GameState {
  const c = code.trim();
  if (!c.startsWith('PLINK1:')) throw new Error('That is not a PLINK save code');
  return deserialize(decodeURIComponent(escape(atob(c.slice(7)))), now);
}
