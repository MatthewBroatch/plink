import type { DrillDef, DrillId } from '../core/types';
import { DRILLS } from '../content/drills';
import { TWISTS, rng, type Live, type RoundSpec, type TwistId } from '../core/round';

/** What the game and the matchmaking server say to each other. Bump LIVE_V when a race would no longer play the same: only equal versions meet. */
export const LIVE_V = 1;
export const RACE_SECONDS = 30, READY_SECONDS = 15;
/** Countdown, race, the last second and a slow connection. After this nobody is waited for. */
export const RACE_LIMIT = 3 + RACE_SECONDS + 12;

export type ToServer =
  | { t: 'find'; v: number; room: string | null; name: string }
  /** Busy with a drill or a side quest: keep my place, but do not call me. */
  | { t: 'hold'; on: boolean }
  | { t: 'stop' } | { t: 'yes' } | { t: 'no' } | { t: 'score'; n: number } | { t: 'done'; n: number };
export type ToClient =
  | { t: 'looking' }
  | { t: 'found'; seed: number; foe: string }
  /** The other one did not take it: still in the queue, at the front. */
  | { t: 'again' }
  | { t: 'missed' }
  | { t: 'go' }
  | { t: 'them'; n: number }
  | { t: 'end'; you: number; them: number; won: boolean | null; left: boolean };

/** The drill, twist and targets of a race, from the one number both players are given. */
const FITS: Record<DrillId, TwistId[]> = {
  sixpack: ['small', 'finale', 'streak', 'gold'], caps: ['big', 'finale', 'streak', 'gold'], quickdraw: ['finale', 'streak'],
  ducks: ['big', 'finale', 'streak', 'gold'], balloon: ['small', 'finale'], fullyard: ['finale', 'streak', 'gold'],
};
export function raceOf(seed: number, live: Live | null = null): DrillDef & { round: RoundSpec } {
  const r = rng(seed), def = DRILLS[Math.floor(r() * DRILLS.length)]!, fits = FITS[def.id], twist = TWISTS[fits[Math.floor(r() * fits.length)]!];
  return { ...def, seconds: RACE_SECONDS, thresholds: def.thresholds.map((t) => Math.round((t * RACE_SECONDS * twist.worth) / def.seconds / 100) * 100) as DrillDef['thresholds'], round: { day: 0, seed: seed >>> 0, twist, ghost: null, live } };
}

/** Strangers never see what the other one typed: the server deals out names. */
const FIRST = ['Brave', 'Rusty', 'Sunny', 'Wobbly', 'Lucky', 'Sleepy', 'Dizzy', 'Jolly', 'Muddy', 'Speedy', 'Cosy', 'Peppery', 'Grumpy', 'Nimble', 'Toasty', 'Bold'];
const LAST = ['Turnip', 'Badger', 'Pickle', 'Teapot', 'Goose', 'Marrow', 'Wellington', 'Crumpet', 'Hedgehog', 'Radish', 'Bucket', 'Otter', 'Pumpkin', 'Biscuit', 'Magpie', 'Kettle'];
export const handle = (x: number): string => `${FIRST[Math.floor(x * 16) % 16]} ${LAST[Math.floor(x * 256) % 16]}`;

// ---------- Invites ----------
const ABC = 'abcdefghjkmnpqrstuvwxyz23456789';
export const newRoom = (): string => [...crypto.getRandomValues(new Uint8Array(10))].map((b) => ABC[b % ABC.length]).join('');
export const isRoom = (x: unknown): x is string => typeof x === 'string' && /^[a-hjkmnp-z2-9]{10}$/.test(x);
export const inviteLink = (page: string, room: string): string => `${page.replace(/[?#].*$/, '')}#live=${room}`;
export const roomIn = (hash: string): string | null => { const r = /^#live=(.+)$/.exec(hash)?.[1]; return isRoom(r) ? r : null; };
