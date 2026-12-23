/** Guards the tuning: one simulated casual player, a few hours. Wide bounds; `npm run sim` has the real table. */
import { describe, expect, it } from 'vitest';
import { PROFILES, simulate } from '../scripts/player';
import { ACHIEVEMENTS, TODOS } from '../src/content/goals';

describe('pacing', () => {
  const r = simulate(PROFILES.find((p) => p.name === 'casual')!, 6, 1);
  const min = (name: string) => r.marks[name]! / 60;

  it('brings the yard in one thing at a time', () => {
    expect(r.marks.popgun).toBeLessThan(30);
    expect(r.marks['target:plate']).toBeGreaterThan(60);
    expect(r.marks['target:plate']).toBeLessThan(150);
    expect(r.marks.helper! - r.marks['target:plate']!).toBeLessThan(45);
    expect(min('drill')).toBeGreaterThan(2);
    expect(min('drill')).toBeLessThan(5);
    const arrivals = ['target:plate', 'target:balloon', 'target:golden', 'target:coin'].map(min);
    expect(arrivals).toEqual([...arrivals].sort((a, b) => a - b));
    expect(min('target:balloon')).toBeLessThan(8);
    expect(min('target:golden')).toBeLessThan(11);
    expect(min('target:coin')).toBeGreaterThan(9);
    expect(min('target:coin')).toBeLessThan(19);
    expect(min('fishing')).toBeGreaterThan(7);
    expect(min('fishing')).toBeLessThan(14);
  });
  it('keeps something within reach', () => {
    expect(min('l3:can')).toBeLessThan(6);
    expect(r.yard15).toBeGreaterThanOrEqual(8);
    expect(r.yard15).toBeLessThanOrEqual(22);
    expect(r.dry15).toBeLessThan(4 * 60);
    expect(r.gap1).toBeLessThan(8 * 60);
    expect(r.gap3).toBeLessThan(13 * 60);
  });
  it('offers the first road trip after about an hour and a quarter', () => {
    expect(r.trips[0]!.at / 60).toBeGreaterThan(62);
    expect(r.trips[0]!.at / 60).toBeLessThan(100);
    expect(r.trips[0]!.gain).toBeGreaterThanOrEqual(5);
    expect(r.trips[0]!.gain).toBeLessThanOrEqual(10);
  });
  it('stays an idle game that rewards playing', () => {
    const total = Object.values(r.split).reduce((a, b) => a + b, 0);
    // Flow is what aiming adds to the helpers' own tin.
    expect((r.split.helpers + r.split.flow) / total).toBeGreaterThan(0.35);
    for (const k of ['drills', 'quests', 'golden', 'balloons'] as const) {
      // The golden barrel and the balloon are each held to a quarter of what the yard pays, and the yard is a small
      // part of all tin, so their floor is lower than the others'. Bosses take a slice too, and this is one seed: the median is 4%.
      expect(r.split[k] / total, k).toBeGreaterThan(k === 'golden' || k === 'balloons' ? 0.015 : 0.03);
      expect(r.split[k] / total, k).toBeLessThan(0.4);
    }
    // One seed of a noisy measure: the table in docs/ECONOMY.md has the medians.
    for (const [h, x] of Object.entries(r.ratio)) { expect(x, `${h} h`).toBeGreaterThan(1.5); expect(x, `${h} h`).toBeLessThan(20); } // a boss or two lands in the first half hour
  });
  it('has to-do and achievement entries that are unique', () => {
    expect(new Set(TODOS.map((t) => t.text)).size).toBe(TODOS.length);
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
  });
});
