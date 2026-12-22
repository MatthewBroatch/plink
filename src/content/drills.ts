import type { DrillDef } from '../core/types';

// Thresholds are set by Range & Gunfeel, who own the scoring.
export const DRILLS: DrillDef[] = [
  { id: 'sixpack', name: 'Six Pack', skill: 'speed', seconds: 30, blurb: 'Three cans up at all times. Clear them as fast as you can.', thresholds: [800, 1800, 3000, 4400, 6000] },
  { id: 'caps', name: 'Bottle Caps', skill: 'precision', seconds: 30, blurb: 'Tiny caps, one at a time. Misses cost you.', thresholds: [800, 1800, 3000, 4400, 6000] },
  { id: 'balloon', name: 'Runaway Balloon', skill: 'tracking', seconds: 30, blurb: 'Hold fire and stay on it. It does not want you to.', thresholds: [800, 1800, 3000, 4400, 6000] },
  { id: 'quickdraw', name: 'Quick Draw', skill: 'speed', seconds: 30, blurb: 'Wait for it. One target, one shot, pure reaction.', thresholds: [800, 1800, 3000, 4400, 6000] },
  { id: 'ducks', name: 'Duck Row', skill: 'tracking', seconds: 30, blurb: 'Wooden ducks, three rows, three speeds. Lead your shots.', thresholds: [800, 1800, 3000, 4400, 6000] },
  { id: 'fullyard', name: 'Full Yard', skill: 'all', seconds: 45, blurb: 'Everything at once. The exam.', thresholds: [1200, 2700, 4500, 6600, 9000] },
];
