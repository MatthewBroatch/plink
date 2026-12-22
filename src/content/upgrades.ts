import type { GameState } from '../core/types';
import { HELPERS } from './helpers';

export type Effect =
  | { t: 'helper'; id: string; x: number }
  | { t: 'all'; x: number }
  | { t: 'shot'; x: number }
  | { t: 'shotPct'; add: number }
  | { t: 'crit'; add: number }
  | { t: 'flowMax'; add: number }
  | { t: 'flowHold'; add: number }
  /** Raises the most a hit streak can add to a hit. */
  | { t: 'streak'; add: number };
export interface UpgradeDef { id: string; name: string; blurb: string; cost: number; fx: Effect; show(s: GameState): boolean }

const NAMES: Record<string, [string, string, string]> = {
  kid: ['Bigger Pockets', 'Pocket Money', 'Skips School'],
  gnome: ['Pointier Hat', 'Fishing Rod Rifling', 'Gnome Union'],
  sprinkler: ['Kinked Hose', 'Mains Pressure', 'Fire Hydrant'],
  tennis: ['Fresh Balls', 'Topspin', 'Grand Slam'],
  scarecrow: ['Better Straw', 'Second Pole', 'Night Terrors'],
  grandma: ['Stronger Glasses', 'Mint Humbugs', 'Bridge Club'],
  crow: ['Shinier Pebbles', 'Murder', 'Unkindness'],
  vane: ['Oiled Bearings', 'Storm Season', 'True North'],
  tractor: ['Red Diesel', 'Combine Attachment', 'Harvest Moon'],
  satellite: ['Tin Foil', 'Geostationary Lawn', 'Orbital Plink'],
};
const TIERS = [{ n: 5, c: 12 }, { n: 20, c: 150 }, { n: 50, c: 8_000 }];

const perHelper: UpgradeDef[] = HELPERS.flatMap((h) => TIERS.map((t, i) => ({
  id: `${h.id}${i + 1}`, name: NAMES[h.id][i], blurb: `${h.plural} earn twice as much.`,
  cost: h.cost * t.c, fx: { t: 'helper', id: h.id, x: 2 } as Effect,
  show: (s: GameState) => (s.helpers[h.id] ?? 0) >= t.n,
})));

const active: [string, string, string, number, Effect][] = [
  ['pct1', 'Good Eye', 'Your hits take a third as much again of what helpers earn.', 400, { t: 'shotPct', add: 0.001 }],
  ['shot1', 'Steel Ball Bearings', 'Your shots pay 60% more.', 900, { t: 'shot', x: 1.6 }],
  ['streak1', 'Hot Streak', 'Every hit in a row pays more, up to 30%. Fast, clean hits build it quicker. One miss and it is gone.', 2_000, { t: 'streak', add: 0.3 }],
  ['flow1', 'Humming', 'Flow can climb 0.15x higher.', 6_000, { t: 'flowMax', add: 0.15 }],
  ['all1', 'Longer Fence', 'All tin up 25%.', 25_000, { t: 'all', x: 1.25 }],
  ['crit1', 'Sweet Spot', 'Crit chance up 3 points.', 60_000, { t: 'crit', add: 0.03 }],
  ['pct2', 'Keen Eye', 'Your hits take a bigger cut of what helpers earn.', 250_000, { t: 'shotPct', add: 0.001 }],
  ['hold1', 'Deep Breath', 'Flow drains 30% slower.', 900_000, { t: 'flowHold', add: 0.3 }],
  ['all2', 'Recycling Contract', 'All tin up 50%.', 6e6, { t: 'all', x: 1.5 }],
  ['streak2', 'On a Roll', 'A streak can now add up to 40%.', 8e6, { t: 'streak', add: 0.1 }],
  ['shot2', 'Hollow Whistlers', 'Your shots pay a quarter as much again.', 2e7, { t: 'shot', x: 1.25 }],
  ['pct3', 'Eagle Eye', 'Your hits take a bigger cut again of what helpers earn.', 1e8, { t: 'shotPct', add: 0.001 }],
  ['flow2', 'The Zone', 'Flow can climb 0.2x higher.', 6e8, { t: 'flowMax', add: 0.2 }],
  ['all3', 'Smelting Rights', 'All tin doubled.', 2e9, { t: 'all', x: 2 }],
  ['streak3', 'Untouchable', 'A streak can now add up to 55%.', 2e10, { t: 'streak', add: 0.15 }],
  ['crit2', 'Dead Centre', 'Crit chance up 3 points.', 4e10, { t: 'crit', add: 0.03 }],
  ['all4', 'Tin Standard', 'The currency is you now. All tin doubled.', 1.5e12, { t: 'all', x: 2 }],
  ['all5', 'Heavy Metal', 'All tin tripled.', 1e14, { t: 'all', x: 3 }],
  ['all6', 'Periodic Table', 'All tin tripled.', 2e16, { t: 'all', x: 3 }],
];
export const UPGRADES: UpgradeDef[] = [
  ...perHelper,
  ...active.map(([id, name, blurb, cost, fx]) => ({ id, name, blurb, cost, fx, show: (s: GameState) => s.runTin >= cost * 0.25 })),
].sort((a, b) => a.cost - b.cost);
export const UPGRADE = Object.fromEntries(UPGRADES.map((u) => [u.id, u])) as Record<string, UpgradeDef>;
