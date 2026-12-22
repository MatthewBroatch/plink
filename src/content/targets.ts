/** Everything you can shoot in the yard. They turn up in this order, each with a boss-fight entrance; levels are bought. */
export type TargetId = 'can' | 'plate' | 'balloon' | 'golden' | 'coin';
export interface TargetDef {
  id: TargetId; name: string; blurb: string;
  /** The entrance: a big name and one line under it. */
  title: string; line: string;
  /** Lifetime tin that brings it. Cans come first, a moment after the player starts to aim. */
  open: number;
  /** Tin for level 2, and how fast that grows. */
  cost: number; growth: number;
  /** Extra pay per hit that levels work toward: 1 = at most double. Quick at first, then it levels off, so shooting never outgrows the helpers. */
  top: number;
  /** What each level in TARGET_STEPS brings. */
  steps: string[];
}
/** Share of the way to `top` left after each level. */
export const TARGET_CURVE = 0.52;
/** Levels that bring more than pay. Few and big: every level should be noticed. */
export const TARGET_STEPS = [2, 4, 7, 11];
export const TARGETS: TargetDef[] = [
  { id: 'can', name: 'Cans', title: 'Tin Cans', line: 'They have sat on that fence for years. No more.', blurb: 'The bread and butter.', open: 0, cost: 90, growth: 12, top: 5.5, steps: ['a fifth can', 'a sixth can', 'a seventh can', 'an eighth can'] },
  { id: 'plate', name: 'Bullseyes', title: 'The Bullseyes', line: 'Round. Smug. Hanging on your washing line.', blurb: 'They swing on the washing line. The nearer the middle, the more they pay.', open: 1_500, cost: 3_000, growth: 13, top: 2, steps: ['a third bullseye', 'a fourth bullseye', 'a fifth bullseye', 'a sixth bullseye'] },
  { id: 'balloon', name: 'Balloon', title: 'The Balloon', line: 'Full of hot air. Hold fire and fix that.', blurb: 'Drifts by now and then. Hold fire until it bursts, and all tin goes up for a while.', open: 190_000, cost: 150_000, growth: 14, top: 1, steps: ['balloons 20% sooner', 'balloons 40% sooner', 'balloons 55% sooner', 'balloons 65% sooner'] },
  { id: 'golden', name: 'Golden Barrel', title: 'The Golden Barrel', line: 'It rolls in rich. See that it leaves poor.', blurb: 'Rolls through every few minutes. Shoot it for a big boost.', open: 800_000, cost: 600_000, growth: 14, top: 1, steps: ['barrels 10% sooner', 'barrels 20% sooner', 'barrels 30% sooner', 'barrels 40% sooner'] },
  { id: 'coin', name: 'Coins', title: 'Loose Change', line: 'Hit it and it jumps. Keep hitting it.', blurb: 'Hit one and it jumps somewhere new. Every shot costs it time, so do not waste any.', open: 5_500_000, cost: 8_000_000, growth: 11, top: 2, steps: ['silver coins', 'gold coins', 'coins that last a second longer', 'coins twice as often'] },
];
export const TARGET = Object.fromEntries(TARGETS.map((t) => [t.id, t])) as Record<TargetId, TargetDef>;
