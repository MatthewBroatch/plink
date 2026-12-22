/**
 * The simulated player: a person, not an optimiser. They look at the shop now and then, misjudge value a bit,
 * stop shooting to run drills and side quests, find collectibles by rarity, and get better with practice.
 * Everything random comes from one seed. The rules are the real ones in src/core.
 */
import { Game } from '../src/core/game';
import { newState } from '../src/core/state';
import { HELPERS } from '../src/content/helpers';
import { DRILLS } from '../src/content/drills';
import { COLLECTIBLES } from '../src/content/collectibles';
import { PERKS, QUEST_DEFS, SHED, TUNE, ZONES } from '../src/content/meta';
import { TODOS } from '../src/content/goals';
import { canDrop, rarityWeight } from '../src/quests/lib/util';
import type { CollectibleDef, DrillId, GameState, QuestId, Skill, ZoneId } from '../src/core/types';

export interface Profile {
  name: string;
  /** Share of the time spent shooting in the yard. */
  active: number; hps: number; quality: number;
  /** Mean seconds between visits to the shop. */
  shop: number;
  /** Mean seconds between drills, and whether they go and do a side quest when a ticket is waiting (mean delay). */
  drillEvery: number; questDelay: number;
  /** Chance to notice and hit a golden can. */
  golden: number;
  /** Aim level 0..4 (src/range/aimModel.ts: first go, average, good, skilled, elite), at first and after much practice. */
  aim: [number, number];
  /** Side-quest score, first try and practised. */
  quest: [number, number];
}
export const PROFILES: Profile[] = [
  { name: 'idler', active: 0.06, hps: 1.0, quality: 0.5, shop: 150, drillEvery: 900, questDelay: 600, golden: 0.25, aim: [0.3, 1.2], quest: [35, 50] },
  { name: 'casual', active: 0.35, hps: 1.3, quality: 0.6, shop: 30, drillEvery: 240, questDelay: 90, golden: 0.7, aim: [0.6, 2.3], quest: [45, 68] },
  { name: 'sharp', active: 0.75, hps: 2.0, quality: 0.8, shop: 15, drillEvery: 140, questDelay: 30, golden: 0.95, aim: [2.0, 3.5], quest: [70, 90] },
];

export function rngFrom(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Median 30 s scores at aim levels 0..4, printed by `npx tsx src/range/aimModel.ts`. */
const SCORES: Record<DrillId, number[]> = {
  sixpack: [2920, 4340, 5820, 7500, 10080], caps: [1700, 3100, 4710, 6410, 8710], quickdraw: [390, 1530, 2680, 3720, 4720],
  balloon: [2800, 4560, 5790, 6810, 7570], ducks: [2910, 4470, 6040, 7780, 10550], fullyard: [5670, 7400, 9150, 11030, 13810],
};

export type Source = 'helpers' | 'shots' | 'drills' | 'quests' | 'golden' | 'todos';
export const SOURCES: Source[] = ['helpers', 'shots', 'drills', 'quests', 'golden', 'todos'];

export interface Trip { at: number; gain: number; ever: number; zone: ZoneId; tps: number; rebuild: number | null }
export interface Result {
  profile: string; seed: number; hours: number;
  /** First time (s) each thing happened. */
  marks: Record<string, number>;
  trips: Trip[];
  /** Longest stretch (s) with nothing worth buying, first hour and hours 1 to 3. */
  gap1: number; gap3: number; gap1At: number; gap3At: number;
  /** Tin by source over the first `splitHours`. */
  split: Record<Source, number>;
  /** To-do rewards in seconds of the income of the moment. */
  todos: { text: string; at: number; secs: number | null }[];
  todo: number;
  /** Active earnings over idle earnings from the same state, at a few points. */
  ratio: Record<string, number>;
  /** log10 lifetime tin, ribbons, trips, at a few hours. */
  curve: { h: number; life: number; ribbons: number; trips: number }[];
  ranks: number; found: number; mastery: number[]; skills: number[];
}

interface Hooks { earn(src: Source, tin: number): void }

/** One person at one Game. `step` is one second of played time. */
export class Player {
  /** Leave once a trip would add this share of the ribbons already earned. */
  static leaveAt = 0.6;
  t = 0;
  private acc = 0;
  private cycle = 0; private cycleOn = 0; private cycleLen = 120;
  private shopAt = 3; private drillAt = 100; private questAt = 0; private goldenAt = -1;
  private busy = 0; private busyShooting = false; private questing: QuestId | null = null;
  private drillPlays = 0; private kind = 0;
  /** Set by a purchase that raised income by at least 1%, or a shed/perk buy. */
  bought = false;
  onTrip: (before: { gain: number; tps: number }) => void = () => {};
  /** Set on a forked copy that must not take a road trip. */
  stays = false;
  /** An idler who never starts a drill or a quest. */
  never() { this.drillAt = Infinity; this.questAt = Infinity; }
  /** Seconds into the current run. */
  runAge() { return this.t - this.runStart; }

  constructor(public g: Game, public p: Profile, public rng: () => number, private hooks: Hooks = { earn: () => {} }) {
    g.on((e) => {
      if (e.t === 'golden') this.goldenAt = this.t + 2 + this.rng() * 4;
    });
    this.newCycle();
  }

  private jitter(mean: number) { return mean * (0.4 + this.rng() * 1.2); }
  private newCycle() { this.cycle = 0; this.cycleLen = this.jitter(150); this.cycleOn = this.cycleLen * this.p.active; }
  private shooting() { return this.t < 60 || this.cycle < this.cycleOn; }
  private get state(): GameState { return this.g.s; }

  private shoot(n: number) {
    const g = this.g;
    for (this.acc += n; this.acc >= 1; this.acc--) {
      const k = (['speed', 'speed', 'precision', 'tracking'] as const)[this.kind++ % 4] as Skill;
      if (this.rng() < 0.08) { g.miss(); continue; }
      const boost = g.buff('frenzy') * g.buff('hands'), r = g.hit({ kind: k, quality: Math.min(1, Math.max(0, this.p.quality + (this.rng() - 0.5) * 0.4)) });
      this.hooks.earn('shots', r.tin / boost); this.hooks.earn('golden', r.tin - r.tin / boost);
    }
  }

  step() {
    const g = this.g, s = this.state, p = this.p;
    this.t++;
    if (++this.cycle >= this.cycleLen) this.newCycle();

    const base = g.baseTps(), flow = g.flowMult(), before = s.lifeTin, todo = s.todo;
    g.tick(1);
    let passive = s.lifeTin - before;
    for (let i = todo; i < s.todo; i++) { const r = TODOS[i]!.tin ?? 0; passive -= r; this.hooks.earn('todos', r); }
    this.hooks.earn('helpers', base);
    this.hooks.earn('shots', base * (flow - 1));
    this.hooks.earn('golden', Math.max(0, passive - base * flow));

    if (this.busy > 0) {
      this.busy--;
      if (this.busyShooting) this.shoot(p.hps * 1.1);
      if (this.busy === 0 && this.questing) this.endQuest();
      if (this.goldenAt >= 0 && this.t >= this.goldenAt) { this.goldenAt = -1; s.goldenIn = 8; }
      return;
    }
    if (this.shooting()) this.shoot(p.hps);
    if (this.goldenAt >= 0 && this.t >= this.goldenAt) {
      this.goldenAt = -1;
      if (this.rng() < p.golden) { const b = s.lifeTin; g.golden(); this.hooks.earn('golden', s.lifeTin - b); }
    }
    if (this.t >= this.shopAt) { this.shop(); this.shopAt = this.t + this.jitter(this.t < 90 ? 6 : this.t < 600 ? Math.min(p.shop, 20) : p.shop); }
    if (this.t >= this.drillAt) this.startDrill();
    else if (s.tickets > 0 && this.t >= this.questAt) this.startQuest();
  }

  private startDrill() {
    const g = this.g, s = this.state;
    const open = DRILLS.filter((d) => g.drillOpen(d.id));
    if (!open.length) { this.drillAt = this.t + 10; return; }
    const value = (id: DrillId) => (s.drills[id] ? s.drills[id]!.fresh - s.drills[id]!.rank * 0.05 : 2);
    const d = open.sort((a, b) => value(b.id) - value(a.id))[0]!;
    const [from, to] = this.p.aim, level = to - (to - from) * Math.exp(-this.drillPlays / 25) - (s.drills[d.id] ? 0 : 0.3);
    const l = Math.max(0, Math.min(3.999, level)), i = Math.floor(l), row = SCORES[d.id];
    const score = (row[i]! + (row[i + 1]! - row[i]!) * (l - i)) * (0.88 + this.rng() * 0.24);
    this.shoot(d.seconds * this.p.hps * 1.1);
    const b = s.lifeTin;
    g.finishDrill({ id: d.id, score, accuracy: 0.8, hits: 30, shots: 36, reactionMs: d.id === 'quickdraw' ? 420 - level * 60 : null, bestStreak: 9 });
    this.hooks.earn('drills', s.lifeTin - b);
    this.drillPlays++;
    this.busy = 8; this.busyShooting = false;
    this.drillAt = this.t + d.seconds + this.jitter(this.p.drillEvery);
  }

  private startQuest() {
    const g = this.g, s = this.state;
    const open = QUEST_DEFS.filter((q) => g.questOpen(q.id));
    if (!open.length) { this.questAt = this.t + 30; return; }
    const q = open.sort((a, b) => s.quests[a.id].plays - s.quests[b.id].plays)[0]!;
    if (!g.startQuest(q.id)) return;
    this.questing = q.id; this.busy = 80; this.busyShooting = false;
    this.questAt = this.t + 80 + this.jitter(this.p.questDelay);
  }
  private endQuest() {
    const g = this.g, s = this.state, id = this.questing!, [from, to] = this.p.quest;
    this.questing = null;
    const score = Math.max(0, Math.min(100, to - (to - from) * Math.exp(-s.quests[id].plays / 6) + (this.rng() - 0.5) * 30));
    const b = s.lifeTin;
    g.finishQuest(id, { score, headline: '', stats: [], found: this.loot(id, score) });
    this.hooks.earn('quests', s.lifeTin - b);
  }

  /** What each quest drops, after the drop code in src/quests. */
  private loot(quest: QuestId, score: number): string[] {
    const m = this.g.mastery(quest), rng = this.rng, skill = score / 100;
    const roll = (): string => {
      const pool: CollectibleDef[] = COLLECTIBLES.filter((c) => c.quest === quest && c.minLevel <= m);
      let r = rng() * pool.reduce((n, c) => n + rarityWeight(c, m), 0);
      for (const c of pool) if ((r -= rarityWeight(c, m)) <= 0) return c.id;
      return pool[pool.length - 1]!.id;
    };
    const out: string[] = [], some = (n: number, chance: number) => { for (let i = 0; i < n; i++) if (rng() < chance) out.push(roll()); };
    if (quest === 'fishing') {
      // Every catch is a find. Invert the score curve to points, about 17 points a fish.
      const pts = 94 * Math.pow(Math.log(1 - Math.min(0.97, skill)) / Math.log(0.5), 1 / 1.3);
      some(Math.round(pts / 17), 1);
    } else if (quest === 'leaves') some(3 + (m >= 6 ? 1 : 0) + (m >= 12 ? 1 : 0), Math.min(1, skill + 0.15));
    else if (quest === 'fireflies') some(3 + (m >= 8 ? 1 : 0) + (m >= 14 ? 1 : 0) + (m >= 20 ? 2 : 0), 0.3 + 0.6 * skill);
    else {
      const give = (id: string, p: number) => { if (canDrop(id, m) && rng() < p) out.push(id); };
      give('dart-beermat', 0.75); give('dart-balloon', 0.7 * skill); give('dart-queen', 0.55 * skill);
      give('dart-tankard', 0.55 * skill); give('dart-ferret', 0.35 * skill ** 2); give('dart-chalk', 0.3 * skill ** 3);
    }
    return out;
  }

  // ---------- The shop ----------
  private income() { const m = this.g.mods(); return this.g.baseTps() + this.p.active * this.p.hps * this.g.rigValue() * m.all * m.shot; }

  private shop() {
    const g = this.g, s = this.state;
    for (const d of SHED) while (g.buyShed(d.id)) this.bought = true;
    const shots = this.p.active * this.p.hps;
    // How wrong this person is about each thing today.
    const hunch: Record<string, number> = {}, err = (k: string) => (hunch[k] ??= Math.exp((this.rng() - 0.5) * 1.4));
    for (let k = 0; k < 40; k++) {
      // The fridge list is the tutorial: people do what it says.
      const text = TODOS[s.todo]?.text ?? '';
      const wanted = /kid/i.test(text) ? 'kid' : /gnome/i.test(text) ? 'gnome' : /slingshot/.test(text) ? 'rig' : /tennis/.test(text) ? 'tennis' : /scarecrow/i.test(text) ? 'scarecrow' : /grandma/i.test(text) ? 'grandma' : /satellite/.test(text) ? 'satellite' : '';
      let act: (() => boolean) | null = null, best = Infinity, price = 0;
      const tps = g.baseTps(), flowIncome = Math.max(0.1, this.income()), mods = g.mods();
      const consider = (id: string, cost: number, gain: number, buy: () => boolean) => {
        if (!(gain > 0)) return;
        // Payback time, plus how long they would have to wait for it.
        const score = (cost / gain + 2 * Math.max(0, cost - s.tin) / flowIncome) * err(id) * (id === wanted ? 0.3 : 1);
        if (score < best) { best = score; act = buy; price = cost; }
      };
      HELPERS.forEach((h, i) => {
        if (!g.helperVisible(i)) return;
        const next = g.nextMilestone(h.id), n = next !== null && next - g.owned(h.id) <= 8 ? next - g.owned(h.id) : 1;
        const jump = n > 1 || next === g.owned(h.id) + 1 ? (g.owned(h.id) + n) * g.helperRate(h.id) : 0;
        consider(h.id, g.helperCost(h.id, n), n * g.helperRate(h.id) + jump, () => g.buyHelper(h.id, n));
        if (n > 1) consider(h.id, g.helperCost(h.id), g.helperRate(h.id), () => g.buyHelper(h.id, 1));
      });
      consider('rig', g.rigCost(), (g.rigValue(s.rig + 1) - g.rigValue()) * mods.all * mods.shot * shots, () => g.buyRig());
      for (const u of g.openUpgrades()) {
        const v = u.fx.t === 'helper' ? g.owned(u.fx.id) * g.helperRate(u.fx.id) * (u.fx.x - 1)
          : u.fx.t === 'all' ? this.income() * (u.fx.x - 1)
          : u.fx.t === 'shot' ? (this.income() - tps) * (u.fx.x - 1) + 0.03 * tps * this.p.active
          : u.fx.t === 'shotPct' ? u.fx.add * tps * (1 + shots) : 0.12 * tps * (0.3 + this.p.active);
        // People like upgrades more than the numbers say.
        consider(u.id, u.cost * 0.6, v, () => g.buyUpgrade(u.id));
      }
      if (!act || price * 0.6 > s.tin) break;
      const had = this.income(), upgrades = s.upgrades.length;
      if (!(act as () => boolean)()) break;
      if (s.upgrades.length > upgrades || this.income() - had > had * 0.01) this.bought = true;
      else this.gained += this.income() - had;
    }
    // Several small buys that add up to something count too.
    if (this.gained > this.income() * 0.02) { this.bought = true; this.gained = 0; }
    this.maybeLeave();
  }
  private gained = 0;
  private runStart = 0;

  private maybeLeave() {
    const g = this.g, s = this.state, gain = g.ribbonGain();
    const want = Math.max(6, Math.ceil(s.ribbonsEver * Player.leaveAt));
    const bored = this.t - this.runStart > 3 * 3600 && gain >= Math.max(6, s.ribbonsEver * 0.15);
    if (this.stays || (gain < want && !bored)) return;
    const before = { gain, tps: g.baseTps() };
    g.prestige(); this.runStart = this.t; this.gained = 0;
    const perks = [...PERKS];
    for (let again = true; again;) {
      again = false; perks.sort((a, b) => g.perkCost(a.id) - g.perkCost(b.id));
      for (const x of perks) if (g.buyPerk(x.id)) { again = true; this.bought = true; break; }
    }
    this.shopAt = this.t + 2;
    this.onTrip(before);
  }
}

const RATIO_AT = [0.5, 3, 10];
const CURVE_AT = [1, 3, 10, 25, 50, 100];

/**
 * Earnings over 20 minutes from the same state: playing as `p`, against leaving it to idle.
 * Both sides visit the shop; neither takes a road trip.
 */
function forkRatio(state: GameState, p: Profile, seed: number) {
  const idle: Profile = { ...p, active: 0, golden: 0, drillEvery: 1e12, questDelay: 1e12 };
  const earn = (who: Profile) => {
    const rng = rngFrom(seed), g = new Game(structuredClone(state), rng), from = g.s.lifeTin;
    g.s.buffs = []; g.s.flow = 0;
    const player = new Player(g, who, rng);
    player.t = 1000; player.stays = true;
    if (who === idle) player.never();
    for (let i = 0; i < 1200; i++) player.step();
    return g.s.lifeTin - from;
  };
  return earn(p) / Math.max(1e-9, earn(idle));
}

export function simulate(p: Profile, hours: number, seed: number, splitHours = 10): Result {
  const rng = rngFrom(seed), g = new Game(newState(0), rng);
  const marks: Record<string, number> = {}, split = Object.fromEntries(SOURCES.map((k) => [k, 0])) as Record<Source, number>;
  const recent: number[] = []; let thisSecond = 0;
  const out: Result = { profile: p.name, seed, hours, marks, trips: [], gap1: 0, gap3: 0, gap1At: 0, gap3At: 0, split, todos: [], todo: 0, ratio: {}, curve: [], ranks: 0, found: 0, mastery: [], skills: [] };
  const who = new Player(g, p, rng, { earn: (src, tin) => { if (who.t <= splitHours * 3600) split[src] += tin; if (src !== 'todos') thisSecond += tin; } });
  const mark = (n: string) => { marks[n] ??= who.t; };
  g.on((e) => {
    if (e.t === 'todo') {
      const td = TODOS[g.s.todo - 1]!;
      const window = recent.slice(-240), rate = window.reduce((a, b) => a + b, 0) / Math.max(1, window.length);
      out.todos.push({ text: td.text, at: who.t, secs: td.tin ? td.tin / Math.max(0.01, rate) : null });
    }
  });
  who.onTrip = ({ gain, tps }) => { out.trips.push({ at: who.t, gain, ever: g.s.ribbonsEver, zone: g.s.zone, tps, rebuild: null }); mark(`zone:${g.s.zone}`); };

  let lastBuy = 0;
  const end = hours * 3600;
  while (who.t < end) {
    thisSecond = 0; who.bought = false;
    who.step();
    recent.push(thisSecond); if (recent.length > 600) recent.splice(0, 300);
    const t = who.t, s = g.s;
    if (who.bought) {
      const gap = t - lastBuy;
      if (lastBuy < 3600) { if (gap > out.gap1) { out.gap1 = gap; out.gap1At = lastBuy; } }
      else if (lastBuy < 3 * 3600 && gap > out.gap3) { out.gap3 = gap; out.gap3At = lastBuy; }
      lastBuy = t;
    }
    if (Object.keys(s.helpers).length) mark('helper');
    if (s.upgrades.length) mark('upgrade');
    if (marks['drill'] === undefined && g.drillOpen('sixpack')) mark('drill');
    for (const q of QUEST_DEFS) if (marks[q.id] === undefined && g.questOpen(q.id)) mark(q.id);
    for (const h of HELPERS) if (marks[h.id] === undefined && s.helpers[h.id]) mark(h.id);
    if (t % 5 === 0) {
      const gain = g.ribbonGain();
      if (gain >= 1) mark('ribbon1');
      if (gain >= (TUNE as { ribbonMin?: number }).ribbonMin!) mark('ribbonMin');
      const last = out.trips[out.trips.length - 1];
      if (last && last.rebuild === null && g.baseTps() >= last.tps) last.rebuild = t - last.at;
      for (const z of ZONES) if (s.ribbonsEver >= z.ribbons) mark(`open:${z.id}`);
    }
    // Sampled mid-run: right after a road trip an idle game has nothing running.
    for (const h of RATIO_AT) if (out.ratio[h] === undefined && t >= h * 3600 && who.runAge() >= 900) out.ratio[h] = forkRatio(s, p, seed + h * 10);
    for (const h of CURVE_AT) if (t === h * 3600) out.curve.push({ h, life: Math.log10(Math.max(1, s.lifeTin)), ribbons: s.ribbonsEver, trips: s.prestiges });
  }
  out.todo = g.s.todo; out.ranks = g.rankPoints(); out.found = g.collected();
  out.mastery = QUEST_DEFS.map((q) => g.mastery(q.id)); out.skills = (['speed', 'precision', 'tracking'] as const).map((k) => g.level(k));
  return out;
}
