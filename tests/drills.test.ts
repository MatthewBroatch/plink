import { describe, expect, it } from 'vitest';
import { DRILLS } from '../src/content/drills';
import { deserialize, newState, serialize } from '../src/core/state';
import { AIMERS, SIMS, duckRun } from '../src/range/aimModel';
import { balloonRate } from '../src/range/scoring';

const top = (id: string): number => DRILLS.find((d) => d.id === id)!.thresholds[4];
const typical = (n: number, f: () => number): number => Array.from({ length: n }, f).sort((a, b) => a - b)[n >> 1]!;

describe('drill stars', () => {
  it('leave room for missed ducks, even on a narrow phone', () => {
    for (const inner of [3.9, 1.6]) expect(top('ducks')).toBeLessThan(typical(25, () => duckRun(null, inner)) * 0.82);
  });
  it('are within reach of the best on both tracking drills, and not of the merely good', () => {
    const [good, elite] = [AIMERS[2]!, AIMERS[4]!];
    expect(typical(60, () => duckRun(elite))).toBeGreaterThan(top('ducks')); expect(typical(60, () => duckRun(good))).toBeLessThan(top('ducks') * 0.8);
    expect(typical(40, () => SIMS.balloon!.run(elite))).toBeGreaterThan(top('balloon') * 0.95); expect(typical(40, () => SIMS.balloon!.run(good))).toBeLessThan(top('balloon') * 0.8);
    expect(top('balloon')).toBeLessThan(30 * balloonRate(0.5) * 0.9);
  });
  it('are handed out for old duck scores that earn them now', () => {
    const s = newState(0); s.drills.ducks = { best: 9000, rank: 3, plays: 4, fresh: 1, history: [9000], bestReaction: null }; s.drills.balloon = { best: 7700, rank: 5, plays: 1, fresh: 1, history: [], bestReaction: null };
    const b = deserialize(serialize(s), 0); expect(b.drills.ducks!.rank).toBe(5); expect(b.drills.ducks!.best).toBe(9000); expect(b.drills.balloon!.rank).toBe(5);
  });
});
