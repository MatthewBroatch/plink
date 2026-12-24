/** Golden barrels are rare and lucky: one run reads anything from 0.3% to 6% of all tin, so this takes the middle of three. A file of its own, to run beside the others. */
import { expect, it } from 'vitest';
import { PROFILES, simulate } from '../scripts/player';

it('golden barrels are worth having, and are not the whole game', () => {
  const share = [2, 3, 4].map((seed) => { const { split } = simulate(PROFILES.find((p) => p.name === 'casual')!, 6, seed); return split.golden / Object.values(split).reduce((a, b) => a + b, 0); }).sort((a, b) => a - b)[1]!;
  expect(share).toBeGreaterThan(0.02); expect(share).toBeLessThan(0.4);
}, 60_000);
