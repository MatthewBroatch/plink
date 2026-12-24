import type { DrillDef, DrillId } from './types';
import { DRILLS } from '../content/drills';

/**
 * Today's round: one minute, the same for everyone. The date alone decides the drill, the twist and where things turn up,
 * so a link to a friend only has to carry the day, a name and how the score grew. No server knows about any of it.
 */
export type TwistId = 'small' | 'big' | 'finale' | 'streak' | 'gold' | 'steep';
export interface TwistDef { id: TwistId; name: string; text: string; /** How much it moves a typical score: worked out with the aim model. */ worth: number }
export const TWISTS: Record<TwistId, TwistDef> = {
  small: { id: 'small', name: 'Small fry', text: 'Everything is smaller.', worth: 0.88 },
  big: { id: 'big', name: 'Big day', text: 'Everything is bigger.', worth: 1.1 },
  finale: { id: 'finale', name: 'Big finish', text: 'The last 15 seconds pay double.', worth: 1.26 },
  streak: { id: 'streak', name: 'On a roll', text: 'Hits in a row pay more, up to double. A miss starts you over.', worth: 1.4 },
  gold: { id: 'gold', name: 'Lucky eighth', text: 'Every eighth hit pays four times over.', worth: 1.38 },
  steep: { id: 'steep', name: 'Steady hands', text: 'A miss costs three times as much.', worth: 0.92 },
};
/** Tracking has no single hits, and Full Yard shares its layout with the yard, so not every twist fits every drill. */
const FITS: Record<DrillId, TwistId[]> = {
  sixpack: ['small', 'big', 'finale', 'streak', 'gold', 'steep'], caps: ['big', 'finale', 'streak', 'gold', 'steep'], quickdraw: ['small', 'finale', 'streak', 'gold'],
  ducks: ['small', 'big', 'finale', 'streak', 'gold', 'steep'], balloon: ['small', 'big', 'finale'], fullyard: ['finale', 'streak', 'gold', 'steep'],
};
/** Tracking has a ceiling, a flawless minute being 18,720, and feels the size of the balloon more than clicks do. */
const BALLOON_WORTH: Partial<Record<TwistId, number>> = { small: 0.76, big: 1.06 };
export const worthOf = (drill: DrillId, twist: TwistDef): number => (drill === 'balloon' ? BALLOON_WORTH[twist.id] : undefined) ?? twist.worth;
export const ROUND_SECONDS = 60;
/** The score is noted this often. The ghost is drawn between the notes. */
export const TRACE_STEP = 2, TRACE_LEN = ROUND_SECONDS / TRACE_STEP;
export interface Ghost { name: string; trace: number[]; /** The player's own best, not a friend. */ self?: boolean }
/** Rides along on the DrillDef while a round is played. */
export interface RoundSpec { day: number; seed: number; twist: TwistDef; ghost: Ghost | null; /** Set in a live race (src/live), which has no day and no ghost. */ live?: Live | null }
/** Someone on the other end, right now. */
export interface Live { name: string; them(): number; tell(score: number): void }

/** Small, fast and good enough: mulberry32. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Independent numbers for the nth thing in a round, however the player got there. */
export const deal = (seed: number, n: number): (() => number) => rng(Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) + Math.imul(n + 1, 0xc2b2ae35));

const FIRST = Math.floor(Date.UTC(2026, 11, 23) / 864e5);
/** Round 1 is 23 December 2026. The player's own calendar decides, so the new one comes at their midnight. */
export function dayOf(now: number): number { const d = new Date(now); return Math.max(1, Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5) - FIRST + 1); }
/** Seconds to the player's next midnight. */
export function untilNext(now: number): number { const d = new Date(now); return (new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() - now) / 1000; }

/** Every drill once in six days, in a new order each time, and never the same one two days running. */
function drillOn(day: number): DrillDef {
  const order = (block: number): DrillDef[] => { const r = rng(block * 7919 + 17), a = [...DRILLS]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };
  const n = DRILLS.length, block = Math.floor((day - 1) / n), a = order(block);
  if (block > 0 && order(block - 1)[n - 1] === a[0] && a.length > 1) [a[0], a[1]] = [a[1]!, a[0]!];
  return a[(day - 1) % n]!;
}
export function roundOf(day: number, ghost: Ghost | null = null): DrillDef & { round: RoundSpec } {
  const base = drillOn(day), seed = Math.floor(rng(day * 104729 + 3)() * 2 ** 32), fits = FITS[base.id], twist = TWISTS[fits[Math.floor(rng(seed ^ 0x5bd1e995)() * fits.length)]!];
  const by = (ROUND_SECONDS / base.seconds) * worthOf(base.id, twist);
  return { ...base, seconds: ROUND_SECONDS, thresholds: base.thresholds.map((t) => Math.round((t * by) / 100) * 100) as DrillDef['thresholds'], round: { day, seed, twist, ghost } };
}
/** What the ghost had after `t` seconds. */
export function ghostAt(trace: readonly number[], t: number): number {
  const x = Math.min(trace.length, Math.max(0, t / TRACE_STEP)), i = Math.floor(x), a = i ? trace[i - 1]! : 0, b = trace[i] ?? a;
  return Math.round(a + (b - a) * (x - i));
}

// ---------- Names and links ----------
export const NAME_MAX = 16;
/** One short line of ordinary text, whatever was typed or arrived in a link. */
export const cleanName = (x: string): string => [...x.normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim()].slice(0, NAME_MAX).join('').trim();
export const goodTrace = (x: unknown): x is number[] => Array.isArray(x) && x.length === TRACE_LEN && x.every((n) => Number.isInteger(n) && n >= 0 && n <= 1e6);

export interface Challenge { day: number; ghost: Ghost }
const VERSION = 1;
const sum = (b: readonly number[]): number => b.reduce((a, x) => (Math.imul(a, 31) + x) & 0xff, 7);
export function packChallenge(c: Challenge): string {
  const name = [...new TextEncoder().encode(cleanName(c.ghost.name))], out = [VERSION, c.day & 255, (c.day >> 8) & 255, name.length, ...name];
  let was = 0;
  for (const n of c.ghost.trace) { let v = n >= was ? (n - was) * 2 : (was - n) * 2 - 1; was = n; do { out.push((v & 127) | (v > 127 ? 128 : 0)); v = Math.floor(v / 128); } while (v); }
  out.push(sum(out));
  return btoa(String.fromCharCode(...out)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
/** null for anything that is not a whole, sensible challenge. Links come from strangers. */
export function readChallenge(code: string): Challenge | null {
  if (!/^[\w-]{20,400}$/.test(code)) return null;
  try {
    const b = [...atob(code.replace(/-/g, '+').replace(/_/g, '/'))].map((c) => c.charCodeAt(0));
    if (b.pop() !== sum(b) || b[0] !== VERSION) return null;
    const day = b[1]! + b[2]! * 256, len = b[3]!; let i = 4 + len, was = 0;
    const name = cleanName(new TextDecoder().decode(Uint8Array.from(b.slice(4, i)))), trace: number[] = [];
    while (i < b.length) { let v = 0, m = 1, x: number; do { if (i >= b.length || m > 2 ** 28) return null; x = b[i++]!; v += (x & 127) * m; m *= 128; } while (x & 128); was += v % 2 ? -(v + 1) / 2 : v / 2; trace.push(was); }
    return day >= 1 && goodTrace(trace) ? { day, ghost: { name: name || 'A friend', trace } } : null;
  } catch { return null; }
}
export const challengeLink = (page: string, c: Challenge): string => `${page.replace(/[?#].*$/, '')}#vs=${packChallenge(c)}`;
export const codeIn = (hash: string): string | null => /^#vs=([\w-]+)$/.exec(hash)?.[1] ?? null;
