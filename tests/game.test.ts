import { describe, expect, it } from 'vitest';
import { Game, masteryLevel, masteryXpAt, skillLevel, skillXpAt } from '../src/core/game';
import { deserialize, exportCode, importCode, newState, serialize } from '../src/core/state';
import { fmt, time } from '../src/core/format';
import { HELPERS } from '../src/content/helpers';
import { UPGRADES } from '../src/content/upgrades';
import { TUNE } from '../src/content/meta';

/** A game just past the opening: the bullseyes have arrived, so helpers can be hired. */
const make = (rng = () => 0.99) => new Game({ ...newState(0), targets: { can: 1, plate: 1 } }, rng);

describe('economy', () => {
  it('earns nothing with no helpers and pays per hit', () => {
    const g = make(); g.tick(1);
    expect(g.s.tin).toBe(0);
    const r = g.hit({ kind: 'speed', quality: 0.5 });
    expect(r.tin).toBeGreaterThan(0.5); expect(g.s.tin).toBe(r.tin);
  });
  it('buys in bulk for the same price as one by one', () => {
    const a = make(), b = make(); a.s.tin = b.s.tin = 1e6;
    a.buyHelper('kid', 9); for (let i = 0; i < 9; i++) b.buyHelper('kid', 1);
    expect(Math.abs(a.s.tin - b.s.tin)).toBeLessThan(10);
  });
  it('maxBuy is affordable, and one more is not', () => {
    const g = make(); g.s.tin = 98_765;
    const n = g.maxBuy('kid');
    expect(g.helperCost('kid', n)).toBeLessThanOrEqual(g.s.tin);
    expect(g.helperCost('kid', n + 1)).toBeGreaterThan(g.s.tin);
  });
  it('refuses what it cannot afford and never goes negative', () => {
    const g = make();
    expect(g.buyHelper('kid', 1)).toBe(false); expect(g.buyRig()).toBe(false); expect(g.buyUpgrade('all1')).toBe(false); expect(g.buyShed('compost')).toBe(false);
    expect(g.s.tin).toBe(0);
  });
  it('doubles a helper at a milestone', () => {
    const g = make(); g.s.tin = 1e9; g.buyHelper('kid', 9);
    const r = g.helperRate('kid'); g.buyHelper('kid', 1);
    expect(g.helperRate('kid')).toBeCloseTo(r * 2);
  });
  it('Flow raises all tin, holds briefly, then drains', () => {
    const g = make(); g.s.helpers.kid = 5;
    const base = g.tps();
    for (let i = 0; i < 60; i++) g.hit({ kind: 'speed', quality: 1 });
    expect(g.s.flow).toBe(1); expect(g.tps()).toBeGreaterThan(base * (TUNE.flowMaxBase - 0.01));
    g.tick(1); expect(g.s.flow).toBe(1);
    for (let i = 0; i < 60; i++) g.tick(0.5);
    expect(g.s.flow).toBe(0);
  });
  it('pays the same whatever the frame rate', () => {
    const a = make(), b = make(); a.s.helpers.kid = b.s.helpers.kid = 9;
    for (let i = 0; i < 10; i++) a.tick(1); for (let i = 0; i < 1000; i++) b.tick(0.01);
    expect(b.s.tin).toBeCloseTo(a.s.tin, 0);
  });
});

describe('drills and quests', () => {
  const run = (score: number) => ({ id: 'sixpack' as const, score, accuracy: 0.9, hits: 40, shots: 44, reactionMs: 400, bestStreak: 12 });
  it('keeps the best rank for good and pays less when stale', () => {
    const g = make(); g.s.helpers.gnome = 10;
    const p1 = g.finishDrill(run(1e9)); expect(p1.rank).toBe(5); expect(p1.nextAt).toBeNull();
    const p2 = g.finishDrill(run(0)); expect(p2.rank).toBe(0); expect(g.rankPoints()).toBe(5); expect(p2.fresh).toBeCloseTo(0.6);
    expect(g.sources()[0].x).toBeCloseTo(1.3);
  });
  it('spends one ticket, pays the resource, ignores unknown finds', () => {
    const g = make(); g.s.lifeTin = 1e9;
    expect(g.startQuest('fishing')).toBe(true); expect(g.s.tickets).toBe(1);
    const p = g.finishQuest('fishing', { score: 60, headline: '', stats: [], found: ['no-such-fish'] });
    expect(p.amount).toBe(19); expect(g.s.res.fish).toBe(19); expect(g.collected()).toBe(0);
    g.startQuest('fishing'); expect(g.startQuest('fishing')).toBe(false);
  });
  it('prints tickets over time and stops at the cap', () => {
    const g = make(); g.s.tickets = 0; g.away(481); expect(g.s.tickets).toBe(1); g.away(1e6); expect(g.s.tickets).toBe(3);
  });
});

describe('road trip', () => {
  it('resets the run and keeps the rest', () => {
    const g = make(); g.s.runTin = g.s.lifeTin = g.s.tin = 1e13; g.s.helpers.kid = 40; g.s.xp.speed = 500; g.s.shed.compost = 2;
    const want = g.ribbonGain(); expect(want).toBeGreaterThan(3);
    expect(g.prestige()).toBe(want);
    expect([g.s.tin, g.s.runTin, g.owned('kid'), g.s.ribbons]).toEqual([0, 0, 0, want]);
    expect(g.s.xp.speed).toBe(500); expect(g.shed('compost')).toBe(2); expect(g.s.zone).not.toBe('backyard');
  });
  it('does nothing when there is nothing to win', () => { const g = make(); g.s.tin = 5; expect(g.prestige()).toBe(0); expect(g.s.tin).toBe(5); });
  it('nextAt is the exact tipping point', () => {
    const g = make(); g.s.runTin = 5e11; const n = g.ribbonGain(), at = g.ribbonNextAt();
    g.s.runTin = at * 1.0001; expect(g.ribbonGain()).toBe(n + 1); g.s.runTin = at * 0.9999; expect(g.ribbonGain()).toBe(n);
  });
});

describe('away', () => {
  it('caps the hours and pays a reduced rate', () => {
    const g = make(); g.s.helpers.kid = 10; const t = g.baseTps();
    const r = g.away(1e6); expect(r.counted).toBe(4 * 3600); expect(r.tin).toBeCloseTo(t * 4 * 3600 * 0.5);
  });
});

describe('save', () => {
  it('survives a round trip and a save code', () => {
    const g = make(); g.s.tin = 123.5; g.s.helpers.kid = 3; g.s.upgrades = ['kid1']; g.s.found.x = 2;
    expect(deserialize(serialize(g.s), 0)).toEqual(g.s); expect(importCode(` ${exportCode(g.s)}\n`, 0)).toEqual(g.s);
  });
  it('fills in fields an older save lacks and repairs bad numbers', () => {
    const s = deserialize('{"v":1,"tin":null,"runTin":7,"settings":{"master":0.2}}', 0);
    expect(s.tin).toBe(0); expect(s.runTin).toBe(7); expect(s.settings.master).toBe(0.2); expect(s.settings.fov).toBe(90);
  });
  it('rejects rubbish', () => { for (const x of ['', '{}', 'PLINK1:zzz', '[]']) expect(() => importCode(x, 0)).toThrow(); expect(() => deserialize('{"v":9}', 0)).toThrow(); });
});

describe('content and format', () => {
  it('has unique ids and rising helper costs', () => {
    expect(new Set(UPGRADES.map((u) => u.id)).size).toBe(UPGRADES.length);
    HELPERS.slice(1).forEach((h, i) => { expect(h.cost).toBeGreaterThan(HELPERS[i].cost); });
  });
  it('levels and thresholds agree', () => {
    for (let l = 1; l < 60; l++) expect(skillLevel(skillXpAt(l) + 1e-6)).toBe(l);
    for (let l = 1; l <= 20; l++) expect(masteryLevel(masteryXpAt(l) + 1e-6)).toBe(l);
  });
  it('formats', () => {
    expect([0, 1.5, 999, 999.9, 1234, 999_999, 1e6, 1.5e15].map(fmt)).toEqual(['0', '1.5', '999', '1.00K', '1.23K', '1.00M', '1.00M', '1.50Qa']);
    expect([5, 65, 3600, 5400].map(time)).toEqual(['5s', '1m 5s', '1h', '1h 30m']);
  });
});
