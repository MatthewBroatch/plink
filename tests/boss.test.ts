import { describe, expect, it } from 'vitest';
import { BOSSES } from '../src/content/bosses';
import { TUNE, ZONES } from '../src/content/meta';
import { Game } from '../src/core/game';
import { deserialize, exportCode, importCode, newState, serialize } from '../src/core/state';
import { terms } from '../src/range/boss';
import { BOSS_ART, bossGeometry, one } from '../src/range/bossart';
import { atHome, mayMoveIn, movedIn } from '../src/site';

const make = () => { const g = new Game({ ...newState(0), targets: { can: 1 } }, () => 0.99); g.s.helpers.kid = 20; g.s.tin = g.s.runTin = g.s.lifeTin = 1e9; return g; };

describe('stops', () => {
  it('pay 2, 4, 8, 16 and 32 times', () => { expect(ZONES.map((z) => z.mult)).toEqual([2, 4, 8, 16, 32]); });
  it('stay open for whoever had already got there', () => {
    const s = JSON.parse(serialize(newState(0))); delete s.stops; s.ribbonsEver = 400; const g = new Game(deserialize(JSON.stringify(s), 0));
    expect(ZONES.map((z) => g.zoneOpen(z.id))).toEqual([true, true, true, true, false]);
    expect(ZONES.map((z) => new Game({ ...newState(0), ribbonsEver: 400 }).zoneOpen(z.id))).toEqual([true, true, true, false, false]);
  });
});
describe('bosses', () => {
  it('come once there is something to steal, one to a stop', () => {
    const g = make(); g.s.runTin = 1; expect(g.nextBoss()).toBe(null); g.s.runTin = 1e9; expect(g.nextBoss()!.id).toBe('binzilla'); expect(new Set(BOSSES.map((b) => b.zone)).size).toBe(ZONES.length);
  });
  it('pay tin, ribbons for this trip and, once each, a lift for good', () => {
    const g = make(), tps = g.baseTps(), tin = g.s.tin; g.bossOver(true); expect(g.s.tin).toBeGreaterThan(tin); expect(g.trophies()).toBe(1); expect(g.baseTps() / tps).toBeGreaterThanOrEqual(1 + TUNE.bossTrophy); /* and its award */ expect(g.nextBoss()).toBe(null); expect(g.bossRibbons()).toBeCloseTo(1.1);
    const once = g.baseTps(); g.tick(TUNE.bossRest + 1); expect(g.nextBoss()).not.toBe(null); for (let i = 0; i < 9; i++) g.bossOver(true); expect(g.trophies()).toBe(1); expect(g.baseTps() / once).toBeLessThan(1.1); expect(g.bossRibbons()).toBeCloseTo(1.5);
  });
  it('can win, and make off with tin until they are beaten', () => {
    const g = make(); g.s.flow = 0.8; const tin = g.s.tin, r = g.bossOver(false), took = tin - g.s.tin; expect(took).toBeGreaterThan(0); expect(took).toBeLessThanOrEqual(tin * TUNE.bossTakes); expect(r.title).toContain('wins'); expect(g.s.flow).toBe(0); expect(g.s.boss.loot).toBe(took);
    expect(g.nextBoss()).toBe(null); expect(g.canCallBoss()).toBe(true); const before = g.s.tin; g.bossOver(true); expect(g.s.tin).toBeGreaterThan(before + took); expect(g.s.boss.loot).toBe(0);
  });
  it('do not mind being walked out on', () => { const g = make(), tin = g.s.tin; g.bossOver(null); expect(g.s.tin).toBe(tin); expect(g.s.boss.losses).toBe(0); expect(g.nextBoss()).toBe(null); });
  it('get harder with every win, and never impossible', () => {
    for (let l = 1; l <= 5; l++) { const a = terms(l - 1), b = terms(l); expect(b.junk).toBeGreaterThan(a.junk); expect(b.every).toBeLessThan(a.every); expect(b.lit).toBeLessThan(a.lit); expect(b.hold).toBeGreaterThan(a.hold); }
    expect(terms(99)).toEqual(terms(5)); const t = terms(5); expect(t.junk * t.every + t.weak + t.hold).toBeLessThan(t.seconds * 0.6); expect(t.every).toBeGreaterThan(0.7); expect(t.air).toBeGreaterThan(2);
  });
  it('are all built, with nothing out of place', () => {
    for (const b of BOSSES) {
      const a = BOSS_ART[b.id], g = bossGeometry(b.id); g.computeBoundingBox(); expect(g.boundingBox!.max.y, b.id).toBeLessThan(2.6); expect(g.boundingBox!.min.y, b.id).toBeGreaterThan(-1.9); expect(a.spots.length).toBeGreaterThan(3); expect(a.parts).toHaveLength(3);
      for (const j of a.junk) { const q = one(j); q.computeBoundingSphere(); expect(q.boundingSphere!.radius).toBeLessThan(0.6); }
    }
  });
});
describe('moving house', () => {
  it('brings the save and the link along', () => {
    const g = make(), m = movedIn(`#move=${exportCode(g.s)}~vs=abc-1`)!; expect(m.rest).toBe('#vs=abc-1'); expect(importCode(m.code, 0).helpers.kid).toBe(20); expect(movedIn(`#move=${exportCode(g.s)}`)!.rest).toBe('');
    expect(movedIn('#live=abc')).toBe(null); expect(movedIn('#move=<script>')).toBe(null);
  });
  it('never replaces a game that is under way without asking', () => { expect(mayMoveIn(null, 9)).toBe('yes'); expect(mayMoveIn(20, 9000)).toBe('yes'); expect(mayMoveIn(200, 100)).toBe('no'); expect(mayMoveIn(4000, 9000)).toBe('ask'); expect(mayMoveIn(4000, 900)).toBe('no'); });
  it('knows home from a copy', () => { expect(atHome('plink-game.pages.dev')).toBe(true); expect(atHome('localhost')).toBe(false); expect(atHome('plink-game.pages.dev.evil.test')).toBe(false); });
});
