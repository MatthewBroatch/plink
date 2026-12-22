import type { GameState } from '../core/types';
import { HELPERS } from './helpers';

export type Effect =
  | { t: 'helper'; id: string; x: number }
  | { t: 'all'; x: number }
  | { t: 'shot'; x: number }
  | { t: 'shotPct'; add: number }
  | { t: 'crit'; add: number }
  | { t: 'flowMax'; add: number }
  | { t: 'flowHold'; add: number };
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
const TIERS = [{ n: 5, c: 12 }, { n: 25, c: 400 }, { n: 75, c: 2.5e5 }];

const perHelper: UpgradeDef[] = HELPERS.flatMap((h) => TIERS.map((t, i) => ({
  id: `${h.id}${i + 1}`, name: NAMES[h.id][i], blurb: `${h.plural} earn twice as much.`,
  cost: h.cost * t.c, fx: { t: 'helper', id: h.id, x: 2 } as Effect,
  show: (s: GameState) => (s.helpers[h.id] ?? 0) >= t.n,
})));

const active: [string, string, string, number, Effect][] = [
  ['pct1', 'Good Eye', 'Each hit also pays 2% of your tin per second.', 400, { t: 'shotPct', add: 0.02 }],
  ['shot1', 'Steel Ball Bearings', 'Your shots pay double.', 900, { t: 'shot', x: 2 }],
  ['flow1', 'Humming', 'Flow can climb 0.25x higher.', 6_000, { t: 'flowMax', add: 0.25 }],
  ['all1', 'Longer Fence', 'All tin up 25%.', 25_000, { t: 'all', x: 1.25 }],
  ['crit1', 'Sweet Spot', 'Crit chance up 5 points.', 60_000, { t: 'crit', add: 0.05 }],
  ['pct2', 'Keen Eye', 'Each hit pays a further 2% of your tin per second.', 250_000, { t: 'shotPct', add: 0.02 }],
  ['hold1', 'Deep Breath', 'Flow drains 30% slower.', 900_000, { t: 'flowHold', add: 0.3 }],
  ['all2', 'Recycling Contract', 'All tin up 50%.', 6e6, { t: 'all', x: 1.5 }],
  ['shot2', 'Hollow Whistlers', 'Your shots pay triple.', 2e7, { t: 'shot', x: 3 }],
  ['pct3', 'Eagle Eye', 'Each hit pays a further 3% of your tin per second.', 1.5e8, { t: 'shotPct', add: 0.03 }],
  ['flow2', 'The Zone', 'Flow can climb 0.5x higher.', 1e9, { t: 'flowMax', add: 0.5 }],
  ['all3', 'Smelting Rights', 'All tin doubled.', 2e10, { t: 'all', x: 2 }],
  ['crit2', 'Dead Centre', 'Crit chance up 10 points.', 1.5e11, { t: 'crit', add: 0.1 }],
  ['all4', 'Tin Standard', 'The currency is you now. All tin doubled.', 5e12, { t: 'all', x: 2 }],
  ['all5', 'Heavy Metal', 'All tin tripled.', 5e14, { t: 'all', x: 3 }],
  ['all6', 'Periodic Table', 'All tin tripled.', 1e17, { t: 'all', x: 3 }],
];
export const UPGRADES: UpgradeDef[] = [
  ...perHelper,
  ...active.map(([id, name, blurb, cost, fx]) => ({ id, name, blurb, cost, fx, show: (s: GameState) => s.runTin >= cost * 0.25 })),
].sort((a, b) => a.cost - b.cost);
export const UPGRADE = Object.fromEntries(UPGRADES.map((u) => [u.id, u])) as Record<string, UpgradeDef>;
