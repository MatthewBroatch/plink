/** Guards the tuning: one simulated casual player, a few hours. Wide bounds; `npm run sim` has the real table. */
import { describe, expect, it } from 'vitest';
import { PROFILES, simulate } from '../scripts/player';
import { ACHIEVEMENTS, TODOS } from '../src/content/goals';

describe('pacing', () => {
  const r = simulate(PROFILES.find((p) => p.name === 'casual')!, 6, 1);
  const min = (name: string) => r.marks[name]! / 60;

  it('opens quickly', () => {
    expect(r.marks.helper).toBeLessThan(30);
    expect(min('upgrade')).toBeLessThan(3);
    expect(r.marks.drill).toBeLessThan(90);
    expect(min('fishing')).toBeGreaterThan(5);
    expect(min('fishing')).toBeLessThan(14);
    expect(r.gap1).toBeLessThan(8 * 60);
    expect(r.gap3).toBeLessThan(13 * 60);
  });
  it('offers the first road trip after about an hour and a quarter', () => {
    expect(r.trips[0]!.at / 60).toBeGreaterThan(60);
    expect(r.trips[0]!.at / 60).toBeLessThan(110);
    expect(r.trips[0]!.gain).toBeGreaterThanOrEqual(6);
    expect(r.trips[0]!.gain).toBeLessThanOrEqual(10);
  });
  it('keeps any one source of tin under half, and each active one worth doing', () => {
    const total = Object.values(r.split).reduce((a, b) => a + b, 0);
    for (const k of ['shots', 'drills', 'quests', 'golden'] as const) {
      expect(r.split[k] / total, k).toBeGreaterThan(0.05);
      expect(r.split[k] / total, k).toBeLessThan(0.5);
    }
  });
  it('has to-do and achievement entries that are unique', () => {
    expect(new Set(TODOS.map((t) => t.text)).size).toBe(TODOS.length);
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
  });
});
