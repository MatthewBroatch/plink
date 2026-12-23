import { LOCAL } from '../src/content/locals';
import { describe, expect, it } from 'vitest';
import { Game } from '../src/core/game';
import { deserialize, newState, serialize } from '../src/core/state';
import { GUIDE, gateProgress, nextUp, waiting } from '../src/content/guide';
import { reveal } from '../src/content/reveal';
import { TARGET, TARGETS } from '../src/content/targets';
import { GUN_COST, GUN_GROWTH, GUN_LOOKS } from '../src/content/gun';
import { DRILLS } from '../src/content/drills';
import { DRILL_UNLOCK, QUEST_DEFS, TUNE } from '../src/content/meta';

const make = () => new Game(newState(0), () => 0.99);

describe('guide', () => {
  it('introduces every drill and side quest once', () => {
    expect(new Set(GUIDE.map((e) => e.id)).size).toBe(GUIDE.length);
    for (const d of DRILLS) expect(GUIDE.some((e) => e.id === `drill-${d.id}`)).toBe(true);
    for (const q of QUEST_DEFS) expect(GUIDE.some((e) => e.id === `quest-${q.id}`)).toBe(true);
    for (const e of GUIDE) expect(e.lines(make()).every((l) => l.length > 10)).toBe(true);
  });
  it('waits for the unlock, then stays until opened or used', () => {
    const g = make(); expect(waiting(g)).toEqual([]);
    g.s.lifeTin = DRILL_UNLOCK.sixpack; expect(waiting(g).map((e) => e.id).filter((id) => id.startsWith('drill-'))).toEqual(['drill-sixpack']);
    g.s.seen.push('drill-sixpack'); expect(waiting(g).map((e) => e.id)).not.toContain('drill-sixpack');
    g.s.lifeTin = 1e12; const n = waiting(g).length; g.s.quests.fishing.plays = 1; expect(waiting(g).length).toBe(n - 1);
  });
  it('shows what a returning player missed, from a save made before the guide existed', () => {
    const g = make(); g.s.lifeTin = 1e12; const old = JSON.parse(serialize(g.s)); delete old.seen; delete old.stats.pops;
    const back = new Game(deserialize(JSON.stringify(old), 0));
    expect(back.s.stats.pops).toBe(0); expect(waiting(back).map((e) => e.id)).toContain('quest-fishing');
  });
  it('names the next unlock with rising progress, and runs out after the first trip', () => {
    const g = make(); expect(nextUp(g)!.name).toBe('a new enemy');
    for (const t of TARGETS) g.s.targets[t.id] = 1;
    let name = '', last = -1, changes = 0;
    for (let tin = 100; tin < 1e12; tin *= 1.2) { g.s.lifeTin = tin; const n = nextUp(g); if (!n) break; if (n.name === name) expect(n.at, name).toBeGreaterThanOrEqual(last); else { name = n.name; changes++; } last = n.at; }
    expect(changes).toBeGreaterThan(6);
    expect(gateProgress(0, 10)).toBe(0); expect(gateProgress(99, 10)).toBe(1);
    g.s.lifeTin = 1e20; g.s.prestiges = 1; expect(nextUp(g)).toBeNull();
  });
});

describe('balloon, coins and quick-buy', () => {
  it('a burst fills Flow, pays, and lifts all tin for a while without stacking', () => {
    const g = make(); g.s.helpers.kid = 5; g.balloon(); const once = g.tps();
    expect(g.s.flow).toBe(1); expect(once).toBeCloseTo(g.baseTps() * g.flowMult() * TUNE.tailwind);
    g.balloon(); expect(g.tps()).toBeCloseTo(once); g.tick(TUNE.tailwindSec + 0.1); expect(g.s.buffs).toEqual([]);
  });
  it('targets turn up in order as tin is earned, then level up for more pay and more of them', () => {
    const g = make(); expect(g.yard().cans).toBe(0); expect(g.nextTarget()).toBe('can'); expect(g.openTarget('plate')).toBe(false); g.openTarget('can'); expect(g.nextTarget()).toBeNull();
    expect(g.yard()).toMatchObject({ cans: 4, plates: 0, balloonEvery: 0, coinTier: 0 });
    g.s.tin = 1e30;
    expect(g.buyTarget('plate')).toBe(false); // tin in hand does not bring it, tin earned does
    g.s.lifeTin = TARGETS[1]!.open; expect(g.nextTarget()).toBe('plate'); g.s.lifeTin = 1e30; expect(g.openTarget('balloon')).toBe(false);
    for (const id of ['plate', 'balloon', 'golden', 'coin'] as const) expect(g.openTarget(id)).toBe(true);
    expect(g.nextTarget()).toBeNull(); expect(g.s.tin).toBe(1e30);
    const open = g.yard(); expect(open.plates).toBe(2); expect(open.balloonEvery).toBeGreaterThan(0); expect(open.coinTier).toBe(1);
    const pay = () => { g.s.flow = 1; return g.hit({ kind: 'precision', quality: 1, target: 'plate' }).tin; }, before = pay();
    for (const t of TARGETS) while (g.target(t.id) < 11) expect(g.buyTarget(t.id)).toBe(true);
    const full = g.yard(); expect(full).toMatchObject({ cans: 8, plates: 6, coinTier: 3 }); expect(full.balloonEvery).toBeLessThan(open.balloonEvery); expect(full.coinEvery).toBeLessThan(open.coinEvery);
    expect(pay()).toBeGreaterThan(before * 1.8);
  });
  it('helpers wait for the bullseyes', () => {
    const g = make(); g.s.tin = 1e6; g.openTarget('can'); expect(g.buyHelper('kid', 1)).toBe(false); expect(reveal(g).helpers).toBe(false);
    g.s.lifeTin = TARGET.plate.open; g.openTarget('plate'); expect(reveal(g).helpers).toBe(true); expect(g.buyHelper('kid', 1)).toBe(true);
  });
  it('a hit streak pays more once bought, builds faster with better hits, stops at its cap, and a miss ends it', () => {
    const g = make(), hit = (q: number) => g.hit({ kind: 'speed', quality: q, target: 'can' });
    for (let i = 0; i < 20; i++) hit(1); expect(g.streakMult()).toBe(1); g.miss(); expect(g.streak).toBe(0);
    g.s.runTin = g.s.tin = 1e6; expect(g.buyUpgrade('streak1')).toBe(true);
    for (let i = 0; i < 5; i++) hit(0); const slow = g.streakMult(); g.miss(); expect(g.streakMult()).toBe(1);
    for (let i = 0; i < 5; i++) hit(1); expect(g.streakMult()).toBeGreaterThan(slow);
    for (let i = 0; i < 500; i++) hit(1); expect(g.streakMult()).toBeCloseTo(1.3); expect(g.streak).toBe(505);
    g.miss(); expect(g.streakMult()).toBe(1);
  });
  it('no golden barrel comes before it is opened, and one comes soon after', () => {
    const g = make(); let n = 0; g.on((e) => { if (e.t === 'golden') n++; });
    for (let i = 0; i < 1200; i++) g.tick(0.5); expect(n).toBe(0);
    g.s.targets = { can: 1, plate: 1, balloon: 1 }; g.s.lifeTin = 1e6; g.openTarget('golden'); for (let i = 0; i < 30; i++) g.tick(0.5); expect(n).toBe(1);
  });
  it('a road trip keeps targets open and resets their levels; old saves keep what they had', () => {
    const g = make(); g.s.targets = { can: 9, plate: 7, balloon: 0 }; g.s.runTin = 1e15; g.prestige(); expect(g.s.targets).toEqual({ can: 1, plate: 1, balloon: 0 });
    const old = JSON.parse(serialize(make().s)); delete old.targets; old.lifeTin = TARGET.balloon.open;
    const kept = deserialize(JSON.stringify(old), 0).targets; expect(kept).toMatchObject({ can: 1, plate: 1, balloon: 1 }); expect(kept.coin ?? 0).toBe(0);
  });
  it('the popgun keeps each look for a while', () => {
    const gaps = GUN_LOOKS.slice(1).map((l, i) => l.at - GUN_LOOKS[i]!.at); expect(gaps[0]).toBe(1); expect(Math.min(...gaps.slice(1))).toBeGreaterThanOrEqual(2);
    const g = make(), names: string[] = []; g.on((e) => { if (e.t === 'gun') names.push(e.name); }); g.s.tin = 1e30; expect(g.gunName()).toBe('Twig'); g.buyRig(); expect(g.gunName()).toBe('Popgun'); while (g.gunNext()) g.buyRig();
    expect(names).toEqual(GUN_LOOKS.slice(1).map((l) => l.name));
  });
  it('levels lift helpers too, and pay per hit levels off, so shooting cannot outgrow the idle game', () => {
    const g = make(); g.s.helpers.kid = 50; const idle = g.baseTps(); g.s.targets = { can: 11, plate: 11, balloon: 11, golden: 11, coin: 11 }; const h = new Game(g.s, () => 0.99);
    expect(h.baseTps()).toBeCloseTo(idle * (1 + TUNE.targetAll * 50));
    for (const t of TARGETS) { expect(h.targetMult(t.id, 2)).toBeGreaterThan(1 + t.top * 0.4); expect(h.targetMult(t.id, 1000)).toBeLessThanOrEqual(1 + t.top); }
  });
  it('quick-buy offers the popgun when it is the best buy', () => { const g = make(); g.s.tin = g.rigCost(); expect(g.suggest()).toMatchObject({ kind: 'rig', cost: GUN_COST }); });
  it('big yard levels keep the old total: the same tin buys about the same popgun, all the way up', () => {
    const old = (l: number) => (1 + l) * 2 ** Math.floor(l / 10), spent = (n: number) => GUN_COST * (GUN_GROWTH ** n - 1) / (GUN_GROWTH - 1);
    for (let n = 1; n <= 20; n++) { const fine = Math.log(1 + spent(n) / 48) / Math.log(1.25), ratio = 2 * make().rigValue(n) / old(fine); /* halved when the backyard began to pay double */ expect(ratio, `level ${n}`).toBeGreaterThan(0.65); expect(ratio, `level ${n}`).toBeLessThan(1.45); expect(make().rigValue(n) / make().rigValue(n - 1), `level ${n}`).toBeGreaterThan(1.3); }
  });
  it('saves with small levels are converted once, without gaining or losing much', () => {
    const s = JSON.parse(serialize(make().s)); delete s.yard; s.rig = 40; s.targets = { can: 9, plate: 1 };
    const once = deserialize(JSON.stringify(s), 0); expect(once.targets).toEqual({ can: 3, plate: 1 }); const paid = 48 * (1.25 ** 40 - 1), at = (n: number) => GUN_COST * (GUN_GROWTH ** n - 1) / (GUN_GROWTH - 1); expect(at(once.rig)).toBeLessThanOrEqual(paid * 1.001); expect(at(once.rig + 1)).toBeGreaterThan(paid);
    expect(deserialize(serialize(once), 0)).toEqual(once);
  });
  it('quick-buy waits for its perk', () => { const g = make(); g.s.tin = 1e6; expect(g.buySuggested()).toBe(false); g.s.perks.quick = 1; expect(g.buySuggested()).toBe(true); });
  it('quick-buy buys what it names, or nothing', () => {
    const g = make(); g.s.targets = { can: 1, plate: 1 }; g.s.perks.quick = 1; expect(g.buySuggested()).toBe(false);
    for (let i = 0; i < 200; i++) { g.s.tin = g.s.runTin = 10 ** (1 + i / 20); const o = g.suggest(), t = g.s.tin; expect(g.buySuggested()).toBe(o.cost <= t); expect(g.s.tin).toBeGreaterThanOrEqual(0); }
    expect(g.baseTps()).toBeGreaterThan(100);
  });
});

describe('a new player sees almost nothing', () => {
  it('starts with no shop, tabs, Flow, list or bar', () => { expect(Object.values(reveal(make())).some(Boolean)).toBe(false); });
  it('never hides a part again, road trip included', () => {
    const g = make(); let before = reveal(g);
    const step = () => { const now = reveal(g); for (const k of Object.keys(now) as (keyof typeof now)[]) if (before[k]) expect(now[k], k).toBe(true); before = now; };
    for (let i = 0; i < 400; i++) { for (let k = 0; k < 5; k++) g.hit({ kind: 'speed', quality: 0.7, target: 'can' }); g.s.perks.quick = 1; g.buySuggested(); const n = g.nextTarget(); if (n) g.openTarget(n); g.tick(1); step(); }
    g.s.runTin = g.s.lifeTin = 1e15; step(); g.prestige(); step();
  });
});

describe('the enemies of the road trip stops', () => {
  it('has one for every stop but the backyard, and each is introduced once', () => {
    expect(LOCAL.backyard).toBeUndefined();
    for (const zone of ['fair', 'quarry', 'boardwalk', 'moon'] as const) {
      const g = make(); g.s.zone = zone; g.s.targets = { can: 1 }; expect(g.yard().local).toBe(null);
      const l = g.nextLocal()!; expect(l.zone).toBe(zone); g.meetLocal(l.id); g.meetLocal(l.id);
      expect(g.nextLocal()).toBe(null); expect(g.yard().local).toBe(l.id); expect(g.s.seen.filter((x) => x === `local-${l.id}`)).toHaveLength(1);
      expect(deserialize(serialize(g.s), 0).seen).toContain(`local-${l.id}`);
    }
  });
  it('waits for the cans, and pays and counts when beaten', () => {
    const g = make(); g.s.zone = 'fair'; g.s.targets = {}; expect(g.nextLocal()).toBe(null);
    g.s.targets = { can: 1, plate: 1 }; g.s.helpers.kid = 50; const was = g.s.tin, r = g.beaten();
    expect(g.s.tin - was).toBeGreaterThanOrEqual(g.baseTps() * TUNE.localSec * 0.999); expect(r.text).toBe(LOCAL.fair!.beaten); expect(g.s.stats.locals).toBe(1); expect(g.s.seen).toContain('beat-hotdog');
  });
  it('is not there in the backyard, and pays nothing', () => {
    const g = make(); g.s.targets = { can: 1 }; expect(g.nextLocal()).toBe(null); g.beaten(); expect(g.s.tin).toBe(0); expect(g.s.stats.locals).toBe(0);
  });
  it('gives an old save a count of its own', () => {
    const old = JSON.parse(serialize(make().s)); delete old.stats.locals; expect(deserialize(JSON.stringify(old), 0).stats.locals).toBe(0);
  });
});

describe('shopping spree', () => {
  it('is offered after Quick Hands, and only holds buttons that cost tin', async () => {
    const { PERKS } = await import('../src/content/meta'); const p = PERKS.find((x) => x.id === 'hold')!; expect(p.after).toBe('quick'); expect(PERKS.findIndex((x) => x.id === 'hold')).toBeGreaterThan(PERKS.findIndex((x) => x.id === 'quick'));
  });
});
