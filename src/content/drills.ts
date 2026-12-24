import type { DrillDef } from '../core/types';

// Thresholds are set by Range & Gunfeel, who own the scoring.
export const DRILLS: DrillDef[] = [
  { id: 'sixpack', name: 'Six Pack', skill: 'speed', seconds: 30, blurb: 'Three cans up at all times. Clear them as fast as you can.', thresholds: [2300, 3700, 5300, 7000, 9200] },
  { id: 'caps', name: 'Bottle Caps', skill: 'precision', seconds: 30, blurb: 'Tiny caps, one at a time. Misses cost you.', thresholds: [1300, 2800, 4400, 6000, 8200] },
  { id: 'balloon', name: 'Runaway Balloon', skill: 'tracking', seconds: 30, blurb: 'Hold fire and stay on it. It does not want you to.', thresholds: [1900, 3400, 5000, 6500, 8000] },
  { id: 'quickdraw', name: 'Quick Draw', skill: 'speed', seconds: 30, blurb: 'Wait for it. One target, one shot, pure reaction.', thresholds: [400, 1500, 2600, 3600, 4600] },
  { id: 'ducks', name: 'Duck Row', skill: 'tracking', seconds: 30, blurb: 'Wooden ducks, three rows, three speeds. Change rows for a bonus.', thresholds: [1800, 3500, 5200, 6800, 8600] },
  { id: 'fullyard', name: 'Full Yard', skill: 'all', seconds: 45, blurb: 'Everything at once. The exam.', thresholds: [5600, 7900, 9900, 12200, 15200] },
];
