/**
 * Plays the real rules with a scripted player, fast. `npm run sim`
 * Profiles differ in how often they shoot, how well, and how often they run drills and quests.
 */
import { Game } from '../src/core/game';
import { newState } from '../src/core/state';
import { fmt, time } from '../src/core/format';
import { HELPERS } from '../src/content/helpers';
import { DRILLS } from '../src/content/drills';
import { PERKS, QUEST_DEFS, SHED } from '../src/content/meta';
import type { DrillId, Rank } from '../src/core/types';

export interface Profile { name: string; /** share of time shooting */ active: number; hps: number; quality: number; rank: number; quest: number }
export const PROFILES: Profile[] = [
  { name: 'idler', active: 0.05, hps: 1.0, quality: 0.5, rank: 1, quest: 40 },
  { name: 'casual', active: 0.35, hps: 1.2, quality: 0.6, rank: 2, quest: 55 },
  { name: 'sharp', active: 0.75, hps: 1.9, quality: 0.8, rank: 4, quest: 85 },
];
export function rngFrom(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Buy whatever pays for itself soonest, like a sensible player. */
function shop(g: Game, p: Profile) {
  for (let k = 0; k < 40; k++) {
    let act: (() => void) | null = null, best = Infinity;
    const tps = g.baseTps(), shots = p.active * p.hps;
    HELPERS.forEach((h, i) => {
      if (!g.helperVisible(i)) return;
      const c = g.helperCost(h.id), jump = g.nextMilestone(h.id) === g.owned(h.id) + 1 ? g.owned(h.id) * g.helperRate(h.id) : 0;
      const pay = c / (g.helperRate(h.id) + jump);
      if (pay < best) { best = pay; act = () => g.buyHelper(h.id, 1); }
    });
    const rc = g.rigCost(), gain = (g.rigValue(g.s.rig + 1) - g.rigValue()) * g.mods().all * g.mods().shot * shots;
    if (gain > 0 && rc / gain < best) { best = rc / gain; act = () => g.buyRig(); }
    for (const u of g.openUpgrades()) {
      const v = u.fx.t === 'helper' ? g.owned(u.fx.id) * g.helperRate(u.fx.id) * (u.fx.x - 1) : u.fx.t === 'all' ? tps * (u.fx.x - 1) : tps * 0.1 * p.active;
      if (u.cost / v < best) { best = u.cost / v; act = () => g.buyUpgrade(u.id); }
    }
    const before = g.s.tin; (act as (() => void) | null)?.();
    if (g.s.tin === before) return;
  }
}

export function run(p: Profile, hours: number, seed = 1, log = false) {
  const rng = rngFrom(seed), g = new Game(newState(0), rng), marks: [string, number][] = [];
  const mark = (n: string, t: number) => { if (!marks.some((m) => m[0] === n)) marks.push([n, t]); };
  let golden = false, drillAt = 90, lastBuy = 0, gap = 0, gapAt = 0;
  g.on((e) => { if (e.t === 'golden') golden = true; if (e.t === 'helpers') { const now = g.s.stats.playSec; if (now - lastBuy > gap && now < 5400) { gap = now - lastBuy; gapAt = lastBuy; } lastBuy = now; } });
  const end = hours * 3600; let acc = 0;
  for (let t = 0; t < end; t++) {
    g.tick(1);
    const on = (t % 120) < 120 * p.active || t < 60;
    if (on) for (acc += p.hps; acc >= 1; acc--) g.hit({ kind: (['speed', 'precision', 'tracking'] as const)[t % 3], quality: p.quality });
    if (golden) { golden = false; if (rng() < 0.3 + p.active * 0.8) g.golden(); }
    if (t >= drillAt) {
      const d = DRILLS.filter((x) => g.drillOpen(x.id)).sort((a, b) => (g.s.drills[b.id]?.fresh ?? 1) - (g.s.drills[a.id]?.fresh ?? 1))[0];
      if (d) {
        const plays = g.s.drills[d.id]?.plays ?? 0, r = Math.min(p.rank, 1 + Math.floor(plays / 2)) as Rank;
        g.finishDrill({ id: d.id as DrillId, score: r ? d.thresholds[r - 1] : 0, accuracy: 0.8, hits: 30, shots: 36, reactionMs: 400, bestStreak: 9 });
      }
      drillAt = t + 60 / (0.05 + p.active * 0.5);
    }
    if (g.s.tickets > 0 && t % 90 === 0) {
      const q = QUEST_DEFS.filter((x) => g.questOpen(x.id)).sort((a, b) => g.s.quests[a.id].plays - g.s.quests[b.id].plays)[0];
      if (q && g.startQuest(q.id)) g.finishQuest(q.id, { score: p.quest, headline: '', stats: [], found: [] });
      for (const s of SHED) while (g.buyShed(s.id));
    }
    if (t % 5 === 0) shop(g, p);
    HELPERS.forEach((h) => { if (g.owned(h.id)) mark(h.name, t); });
    if (g.ribbonGain() >= 1) mark('first ribbon', t);
    const want = Math.max(6, g.s.ribbonsEver * 0.5);
    if (g.ribbonGain() >= want) {
      const n = g.prestige(); mark(`trip ${g.s.prestiges} (+${n}, ${g.s.zone})`, t);
      const pr = [...PERKS]; let again = true;
      while (again) { again = false; pr.sort((a, b) => g.perkCost(a.id) - g.perkCost(b.id)); for (const x of pr) if (g.buyPerk(x.id)) { again = true; break; } }
    }
  }
  if (log) {
    console.log(`\n== ${p.name}, ${hours} h: life ${fmt(g.s.lifeTin)}, ribbons ${fmt(g.s.ribbonsEver)}, trips ${g.s.prestiges}, zone ${g.s.zone}, to-do ${g.s.todo}, skills ${(['speed', 'precision', 'tracking'] as const).map((k) => g.level(k)).join('/')}`);
    console.log(`   longest wait to buy in first 90 min: ${time(gap)} at ${time(gapAt)}`);
    for (const [n, t] of marks.slice(0, 26)) console.log(`   ${time(t).padStart(9)}  ${n}`);
  }
  return { g, marks, gap };
}
if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/sim.ts')) for (const p of PROFILES) if (!process.argv[2] || process.argv[2] === p.name) run(p, +(process.argv[3] ?? 8), 1, true);
