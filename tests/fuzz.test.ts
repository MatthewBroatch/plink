/**
 * Property tests: long random sequences of every public Game action, with awkward values.
 * A failure prints the seed and the step, so it replays exactly.
 */
import { describe, expect, it } from 'vitest';
import { Game } from '../src/core/game';
import { deserialize, exportCode, importCode, newState, serialize } from '../src/core/state';
import { HELPERS } from '../src/content/helpers';
import { UPGRADES } from '../src/content/upgrades';
import { DRILLS } from '../src/content/drills';
import { COLLECTIBLES } from '../src/content/collectibles';
import { PERKS, QUEST_DEFS, SHED, TUNE, ZONES } from '../src/content/meta';
import { TARGETS } from '../src/content/targets';
import { rngFrom } from '../scripts/player';
import type { GameState, Skill } from '../src/core/types';

const SKILLS: Skill[] = ['speed', 'precision', 'tracking'];
const clone = (s: GameState) => structuredClone(s);

/** The helpers wait for the bullseyes. */
const YARD = { can: 1, plate: 1 };

/** A fresh backyard, or somewhere around hour 100 and beyond. */
function start(kind: 'fresh' | 'late' | 'absurd'): GameState {
  const s = newState(0);
  if (kind === 'fresh') return s;
  const big = kind === 'late' ? 1e26 : 1e200;
  s.tin = s.runTin = s.lifeTin = big;
  HELPERS.forEach((h, i) => (s.helpers[h.id] = (kind === 'late' ? 300 : 900) - i * 10));
  s.xp = { speed: 2e5, precision: 2e5, tracking: 2e5 };
  s.ribbons = s.ribbonsEver = kind === 'late' ? 50_000 : 1e12;
  s.res = { fish: 1e7, mulch: 1e7, glow: 1e7, chalk: 1e7 };
  s.targets = kind === 'late' ? { ...YARD } : Object.fromEntries(TARGETS.map((t) => [t.id, 200]));
  return s;
}

function act(g: Game, rng: () => number): string {
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rng() * a.length)]!;
  const s = g.s;
  const moves: [string, () => void][] = [
    ['tick', () => g.tick(pick([0, 1e-9, 0.016, 0.5, 0.5, 1, 7, 60, 1e4, 1e7]))],
    ['away', () => { g.away(pick([0, 0.001, 31, 3600, 4 * 3600, 1e9])); }],
    ['hit', () => {
      const r = g.hit({ kind: pick(SKILLS), quality: pick([-5, 0, 0.3, 0.85, 1, 99]), target: pick([undefined, 'can', 'plate', 'coin'] as const), coin: pick([undefined, undefined, 1, 2, 3] as const) });
      expect(r.tin).toBeGreaterThanOrEqual(0);
    }],
    ['balloon', () => { g.balloon(); }],
    ['local enemy', () => {
      const l = g.nextLocal(), was = s.tin; if (l) { g.meetLocal(l.id); expect(g.nextLocal()).toBe(null); expect(g.yard().local).toBe(l.id); }
      g.beaten(); if (s.zone === 'backyard') expect(s.tin).toBe(was); else expect(s.tin).toBeGreaterThanOrEqual(was);
    }],
    ['arrive', () => { const next = g.nextTarget(); if (next) { expect(g.openTarget(next)).toBe(true); expect(g.target(next)).toBe(1); } }],
    ['wrong arrival', () => {
      const id = pick(TARGETS).id; if (id === g.nextTarget()) return;
      const had = { ...s.targets }; expect(g.openTarget(id)).toBe(false); expect(s.targets).toEqual(had);
    }],
    ['target level', () => {
      const id = pick(TARGETS).id, level = g.target(id), tin = s.tin;
      if (g.buyTarget(id)) { expect(level).toBeGreaterThan(0); expect(g.target(id)).toBe(level + 1); }
      else { expect(s.tin).toBe(tin); expect(g.target(id)).toBe(level); }
    }],
    ['quick-buy', () => {
      if (rng() < 0.5) s.perks.quick = 1; else delete s.perks.quick;
      const tin = s.tin;
      if (g.buySuggested()) expect(g.perk('quick')).toBeGreaterThan(0); else expect(s.tin).toBe(tin);
    }],
    ['miss', () => g.miss()],
    ['track', () => { g.track(pick([0, 0.016, 0.2, 5]), rng() < 0.8); }],
    ['golden', () => { g.golden(); }],
    ['drill', () => {
      const d = pick(DRILLS);
      const out = g.finishDrill({ id: d.id, score: pick([-100, 0, ...d.thresholds, 1e12]), accuracy: rng(), hits: pick([0, 4, 5, 60]), shots: 60, reactionMs: pick([null, 0, 150, 900]), bestStreak: 3 });
      expect(out.tin).toBeGreaterThanOrEqual(0);
    }],
    ['quest', () => {
      const q = pick(QUEST_DEFS);
      if (rng() < 0.5) g.startQuest(q.id);
      const out = g.finishQuest(q.id, { score: pick([-10, 0, 50, 100, 1000]), headline: '', stats: [], found: [pick(COLLECTIBLES).id, pick(COLLECTIBLES).id, 'nothing'] });
      expect(out.amount).toBeGreaterThan(0);
    }],
    ['helper', () => { const h = pick(HELPERS), n = pick([1, 10, g.maxBuy(h.id), 0, -3]), had = s.tin; if (!g.buyHelper(h.id, n)) expect(s.tin).toBe(had); }],
    ['rig', () => { g.buyRig(); }],
    ['upgrade', () => { g.buyUpgrade(pick(UPGRADES).id); }],
    ['shed', () => { g.buyShed(pick(SHED).id); }],
    ['perk', () => { g.buyPerk(pick(PERKS).id); }],
    ['zone', () => { const z = pick(ZONES).id; expect(g.setZone(z)).toBe(g.zoneOpen(z)); }],
    ['prestige', () => { const gain = g.ribbonGain(), ever = s.ribbonsEver; expect(g.prestige()).toBe(gain >= 1 ? gain : 0); if (gain >= 1) expect(s.ribbonsEver).toBe(ever + gain); }],
    // Buying at exactly the price: hand over that much tin and it must go through.
    ['exact', () => {
      const h = pick(HELPERS), n = pick([1, 2, 10, 75]), c = g.helperCost(h.id, n);
      if (!Number.isFinite(c)) return;
      const open = g.helpersOpen();
      s.tin = c; expect(g.buyHelper(h.id, n)).toBe(open); expect(s.tin).toBe(open ? 0 : c);
    }],
    ['windfall', () => { s.tin += s.tin + 10 ** Math.floor(rng() * 12); s.runTin += s.tin; s.lifeTin += s.tin; }],
    ['perks on', () => { s.perks.errands = 1; s.perks.list = 1; s.perks.lunch = 5; }],
    ['reload', () => { g.s = deserialize(serialize(g.s), 0); (g as unknown as { cache: null }).cache = null; }],
  ];
  // Ticks happen most, as in play.
  const [name, f] = rng() < 0.3 ? moves[0]! : pick(moves);
  f();
  return name;
}

function check(g: Game, where: string) {
  const s = g.s, bad: string[] = [];
  const good = (name: string, v: number) => { if (!(Number.isFinite(v) && v >= 0)) bad.push(`${name}=${v}`); };
  good('tin', s.tin); good('runTin', s.runTin); good('lifeTin', s.lifeTin); good('ribbons', s.ribbons); good('ribbonsEver', s.ribbonsEver); good('tickets', s.tickets); good('ticketT', s.ticketT);
  for (const [k, v] of Object.entries(s.res)) good(k, v);
  for (const [k, v] of Object.entries(s.helpers)) { good(k, v); if (!Number.isInteger(v)) bad.push(`${k} not whole`); }
  for (const k of SKILLS) good(`xp.${k}`, s.xp[k]);
  for (const [k, v] of Object.entries(s.targets)) { good(`target ${k}`, v!); if (!Number.isInteger(v)) bad.push(`target ${k} not whole`); }
  good('streakMult', g.streakMult());
  if (!(s.flow >= 0 && s.flow <= 1)) bad.push(`flow=${s.flow}`);
  good('baseTps', g.baseTps()); good('tps', g.tps()); good('shotValue', g.shotValue());
  const m = g.mods();
  good('mods.all', m.all); good('mods.shot', m.shot);
  expect(bad, where).toEqual([]);
}

describe('random play', () => {
  for (const kind of ['fresh', 'late', 'absurd'] as const) {
    it(`keeps the books straight from a ${kind} start`, () => {
      for (let seed = 1; seed <= 25; seed++) {
        const rng = rngFrom(seed), g = new Game(start(kind), rng);
        for (let i = 0; i < 300; i++) {
          const name = act(g, rng), where = `${kind} seed ${seed} step ${i} (${name})`;
          check(g, where);
          if (i % 7 === 0) {
            // The cached multipliers match a game built from the same state.
            expect(g.mods(), where).toEqual(new Game(clone(g.s)).mods());
            expect(deserialize(serialize(g.s), 0), where).toEqual(g.s);
          }
        }
        expect(importCode(exportCode(g.s), 0)).toEqual(g.s);
      }
    }, 30_000);
  }

  it('never serves stale multipliers, checked after every single action', () => {
    for (let seed = 100; seed < 110; seed++) {
      const rng = rngFrom(seed), g = new Game(start(seed % 2 ? 'late' : 'fresh'), rng);
      g.on(() => void g.mods()); // A UI reads mods from inside events.
      for (let i = 0; i < 300; i++) { const name = act(g, rng); expect(g.mods(), `seed ${seed} step ${i} (${name})`).toEqual(new Game(clone(g.s)).mods()); }
    }
  }, 30_000);
});

describe('buying at the edges', () => {
  it('sells no helper in a brand-new yard, however rich', () => {
    for (const h of HELPERS) { const g = new Game(newState(0)); g.s.tin = 1e200; expect(g.buyHelper(h.id, 1), h.id).toBe(false); expect(g.s.tin).toBe(1e200); }
  });
  it('maxBuy at the price of n takes n (or, from a rounding fault below, n - 1), and fewer when short', () => {
    for (const h of HELPERS) for (const owned of [0, 1, 9, 37, 250, 1000]) for (const n of [1, 2, 10, 64, 500]) {
      const g = new Game(newState(0)); g.s.helpers[h.id] = owned;
      const c = g.helperCost(h.id, n), where = `${h.id} owned ${owned} n ${n}`;
      g.s.tin = c; expect([n - 1, n], where).toContain(g.maxBuy(h.id));
      // Past 2^52 one tin is below the spacing of doubles, so step by a relative amount.
      g.s.tin = c > 1e9 ? c * (1 - 1e-9) : c - 1; expect(g.maxBuy(h.id), where).toBeLessThan(n);
    }
  });
  it('maxBuy stays affordable and quick with enormous piles', () => {
    for (const tin of [1e26, 1e100, 1e200, 1e300]) for (const h of HELPERS) {
      const g = new Game(newState(0)); g.s.tin = tin; g.s.targets = { ...YARD };
      const n = g.maxBuy(h.id);
      expect(g.helperCost(h.id, n)).toBeLessThanOrEqual(tin);
      expect(g.helperCost(h.id, n + 1)).toBeGreaterThan(tin);
      expect(g.buyHelper(h.id, n)).toBe(true); expect(g.s.tin).toBeGreaterThanOrEqual(0);
    }
  });
  it('sells every upgrade, shed level and perk at exactly its price', () => {
    for (const u of UPGRADES) {
      const s = start('late'); s.helpers = Object.fromEntries(HELPERS.map((h) => [h.id, 100])); s.tin = u.cost;
      expect(new Game(s).buyUpgrade(u.id), u.id).toBe(true); expect(s.tin).toBe(0);
    }
    for (const d of SHED) {
      const g = new Game(newState(0));
      for (let l = 0; l < d.max; l++) { for (const [r, c] of Object.entries(g.shedCost(d.id))) g.s.res[r as keyof GameState['res']] = c!; expect(g.buyShed(d.id), `${d.id} ${l}`).toBe(true); }
      g.s.res = { fish: 1e12, mulch: 1e12, glow: 1e12, chalk: 1e12 }; expect(g.buyShed(d.id)).toBe(false);
    }
    for (const d of PERKS) {
      const g = new Game(newState(0));
      for (let l = 0; l < d.max; l++) { g.s.ribbons = g.perkCost(d.id); expect(g.buyPerk(d.id), `${d.id} ${l}`).toBe(true); expect(g.s.ribbons).toBe(0); }
      g.s.ribbons = 1e12; expect(g.buyPerk(d.id)).toBe(false);
    }
  });
  it('auto-buy perks spend at most what is there', () => {
    const g = new Game(newState(0), () => 0.99); g.s.perks = { errands: 1, list: 1 }; g.s.targets = { ...YARD };
    for (let i = 0; i < 3000; i++) { g.s.tin += 10 ** (i % 14); g.s.runTin += 10 ** (i % 14); g.tick(1); expect(g.s.tin).toBeGreaterThanOrEqual(0); }
    expect(g.s.upgrades.length).toBeGreaterThan(5); expect(g.owned('kid')).toBeGreaterThan(0);
  });
});

describe('road trip at the edges', () => {
  it('flips exactly where ribbonNextAt says, out to large counts', () => {
    const g = new Game(newState(0));
    for (let n = 1; n < 100_000; n = Math.ceil(n * 1.3) + 1) {
      g.s.runTin = TUNE.ribbonAt * ((n + 0.5) / 3) ** (1 / TUNE.ribbonPow); // between n and n + 1
      const have = g.ribbonGain(), at = g.ribbonNextAt();
      g.s.runTin = at * (1 + 1e-9); expect(g.ribbonGain(), `${n}`).toBeGreaterThan(have);
      g.s.runTin = at * (1 - 1e-9); expect(g.ribbonGain(), `${n}`).toBe(have);
    }
  });
  it('a second trip straight after the first gives nothing and takes nothing', () => {
    const g = new Game(start('late')); expect(g.prestige()).toBeGreaterThan(0);
    const after = clone(g.s); expect(g.prestige()).toBe(0); expect(g.s).toEqual(after);
  });
});

describe('time and saves', () => {
  it('loads mid-buff with the same rates and lets the buff run out', () => {
    const g = new Game(newState(0), () => 0.1); g.s.helpers.kid = 20; g.golden(); g.tick(3);
    const back = new Game(deserialize(serialize(g.s), 0), () => 0.1);
    expect(back.tps()).toBe(g.tps()); expect(back.s.buffs).toEqual(g.s.buffs);
    for (let i = 0; i < 100; i++) back.tick(0.5);
    expect(back.s.buffs).toEqual([]); expect(back.tps()).toBeLessThan(g.tps());
  });
  it('time away is monotonic, capped, and drops boosts', () => {
    let last = 0;
    for (const sec of [0, 1, 60, 3600, 4 * 3600, 1e5, 1e12]) {
      const g = new Game(newState(0), () => 0.1); g.s.helpers.kid = 20; g.golden();
      const r = g.away(sec);
      expect(r.tin).toBeGreaterThanOrEqual(last); last = r.tin;
      expect(r.counted).toBeLessThanOrEqual(g.awayCap()); expect(g.s.buffs).toEqual([]); expect(g.s.flow).toBe(0); expect(g.s.tickets).toBeLessThanOrEqual(g.ticketMax());
    }
  });
});

describe('content order', () => {
  it('unlocks drills, quests and locations in listed order', () => {
    const g = new Game(newState(0));
    const rising = (a: number[]) => a.every((x, i) => i === 0 || x > a[i - 1]!);
    expect(rising(DRILLS.map((d) => { let lo = 0; while (lo < 1e12) { g.s.lifeTin = lo; if (g.drillOpen(d.id)) break; lo = lo ? lo * 1.5 : 1; } return lo; }))).toBe(true);
    expect(rising(QUEST_DEFS.map((q) => q.unlock))).toBe(true);
    expect(rising(ZONES.map((z) => z.ribbons))).toBe(true);
    expect(rising(ZONES.map((z) => z.mult))).toBe(true);
  });
});

/**
 * Real faults in src/core. Each is marked `it.fails` while the fault is there; once the fix from
 * docs/ECONOMY.md is in, vitest reports it as unexpectedly passing and `.fails` should be removed.
 */
describe('known faults in core', () => {
  const sane = (g: Game) => { check(g, 'after'); expect(deserialize(serialize(g.s), 0)).toEqual(g.s); };

  it('maxBuy takes all 115 when the tin is exactly their price', () => {
    const g = new Game(newState(0)); g.s.helpers.sprinkler = 2; g.s.tin = g.helperCost('sprinkler', 115);
    expect(g.maxBuy('sprinkler')).toBe(115);
  });
  it('a save naming an unknown location still opens', () => {
    const g = new Game(deserialize('{"v":1,"zone":"atlantis"}', 0));
    expect(() => g.tps()).not.toThrow();
  });
  it('a save with a broken boost or a text helper count is repaired', () => {
    const g = new Game(deserialize('{"v":1,"buffs":[null],"helpers":{"kid":"7"}}', 0));
    expect(() => g.tps()).not.toThrow();
    expect(typeof g.owned('kid')).toBe('number');
  });
  it('a quest score that is not a number leaves the tin alone', () => {
    const g = new Game(newState(0)); g.s.helpers.kid = 5;
    g.finishQuest('fishing', { score: NaN, headline: '', stats: [], found: [] });
    sane(g);
  });
  it('a hit of unknown quality leaves the tin alone', () => {
    const g = new Game(newState(0)); g.hit({ kind: 'speed', quality: NaN }); sane(g);
  });
  it('a drill score that is not a number is not stored', () => {
    const g = new Game(newState(0)); g.finishDrill({ id: 'sixpack', score: NaN, accuracy: 0, hits: 0, shots: 0, reactionMs: null, bestStreak: 0 }); sane(g);
  });
  it('refuses to buy a fraction or a non-number of helpers', () => {
    const g = new Game(newState(0)); g.s.tin = 1000;
    expect(g.buyHelper('kid', 1.5)).toBe(false);
    expect(g.buyHelper('kid', NaN)).toBe(false);
    expect(g.s.tin).toBe(1000);
  });
  it('a drill payout ignores golden-can boosts, as it ignores Flow', () => {
    const pay = (boost: boolean) => {
      const g = new Game(newState(0), () => 0.5); // 0.5 rolls Hot Hands
      if (boost) g.golden();
      return g.finishDrill({ id: 'sixpack', score: 0, accuracy: 1, hits: 1, shots: 1, reactionMs: null, bestStreak: 1 }).tin;
    };
    expect(pay(true)).toBe(pay(false));
  });
});
