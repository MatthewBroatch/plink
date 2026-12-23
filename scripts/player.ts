/**
 * The simulated player: a person, not an optimiser. They look at the shop now and then, misjudge value a bit,
 * stop shooting to run drills and side quests, find collectibles by rarity, and get better with practice.
 * In the yard they also go for the coins and the balloons that drift through.
 * Everything random comes from one seed. The rules are the real ones in src/core.
 */
import { Game } from '../src/core/game';
import { newState } from '../src/core/state';
import { HELPERS } from '../src/content/helpers';
import { TARGETS, TARGET_STEPS, type TargetId } from '../src/content/targets';
import { GUN_LOOKS } from '../src/content/gun';
import { reveal } from '../src/content/reveal';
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
  /** Share of shots that hit nothing. A miss ends a hit streak. */
  miss: number;
  /** Side-quest score, first try and practised. */
  quest: [number, number];
  /** Chance they go for a balloon at all, and the share of the time their crosshair stays on it. */
  balloon: [go: number, onTarget: number];
  /** Chance they go for a coin at all, and the chance one click lands: copper, silver, gold. */
  coin: [go: number, copper: number, silver: number, gold: number];
  /** Chance to beat a trip's first boss. Each one after it is harder. */
  boss: number;
}
export const PROFILES: Profile[] = [
  { name: 'idler', active: 0.06, hps: 1.0, quality: 0.5, shop: 150, drillEvery: 900, questDelay: 600, golden: 0.15, aim: [0.3, 1.2], miss: 0.2, quest: [35, 50], balloon: [0.5, 0.55], coin: [0.45, 0.6, 0.45, 0.3], boss: 0.4 },
  { name: 'casual', active: 0.35, hps: 1.3, quality: 0.6, shop: 30, drillEvery: 240, questDelay: 90, golden: 0.55, aim: [0.6, 2.3], miss: 0.15, quest: [45, 68], balloon: [0.85, 0.7], coin: [0.8, 0.75, 0.6, 0.45], boss: 0.7 },
  { name: 'sharp', active: 0.75, hps: 2.0, quality: 0.8, shop: 15, drillEvery: 140, questDelay: 30, golden: 0.9, aim: [2.0, 3.5], miss: 0.05, quest: [70, 90], balloon: [0.95, 0.9], coin: [0.95, 0.92, 0.85, 0.72], boss: 0.97 },
];

export function rngFrom(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * The free yard, as `src/range/modes.ts` runs it: how long arrivals stay and the coin mix by tier. How often they
 * come is `g.yard()`, spread by the factors here.
 */
export const YARD = {
  balloonFirst: 2, balloonSpread: [0.8, 1.2], balloonStays: 12, burst: 1.6, balloonRest: 8,
  coinFirst: 1, coinSpread: [0.8, 1.2], coinMax: [0, 1, 2, 2], mix: [[], [1], [0.6, 0.4], [0.5, 0.35, 0.15]],
  /**
   * A small target that jumps takes longer to line up, in normal shots. Set so that a 7 s coin gives about the hits
   * the range measured: 3.6 for an average player, a little over 5 for the best.
   */
  coinTime: [1.5, 1.8, 2.2],
  /** Seconds of aiming before a new target makes its entrance (the cans wait longer), and how long the show takes. */
  // (the app waits 0.8 s and 2.5 s; the loop runs in whole seconds)
  settle: 1, settleFirst: 3, entrance: 4,
};
/**
 * Coin pay in first-level hits, per second of active free play, for someone who goes for them. A coin jumps when hit,
 * so it is shot at until its life runs out; every shot takes `shot` seconds off it on top of the time it takes.
 */
const coinRate = (p: Profile, tier: number, every: number, life: number, shot: number) =>
  tier ? p.coin[0] * YARD.mix[tier]!.reduce((n, share, i) => n + share * life / (YARD.coinTime[i]! / p.hps + shot) * p.coin[(i + 1) as 1 | 2 | 3] * TUNE.coinPay[i + 1]!, 0) / every : 0;

/** Median 30 s scores at aim levels 0..4, printed by `npx tsx src/range/aimModel.ts`. */
const SCORES: Record<DrillId, number[]> = {
  sixpack: [2920, 4340, 5820, 7500, 10080], caps: [1700, 3100, 4710, 6410, 8710], quickdraw: [390, 1530, 2680, 3720, 4720],
  balloon: [2800, 4560, 5790, 6810, 7570], ducks: [2910, 4470, 6040, 7780, 10550], fullyard: [5670, 7400, 9150, 11030, 13810],
};

/** Where tin comes from. `flow` is what Flow adds to the helpers. The yard targets carry what their buffs add. */
export type Source = 'helpers' | 'flow' | 'cans' | 'plates' | 'balloons' | 'golden' | 'coins' | 'locals' | 'bosses' | 'drills' | 'quests' | 'todos';
export const SOURCES: Source[] = ['helpers', 'flow', 'cans', 'plates', 'balloons', 'golden', 'coins', 'locals', 'bosses', 'drills', 'quests', 'todos'];
export const YARD_SOURCES: Source[] = ['cans', 'plates', 'balloons', 'golden', 'coins', 'locals'];
/** What tin is spent on in the shop and the yard. */
export type Spend = 'helpers' | 'popgun' | 'upgrades' | TargetId;
export const SPEND: Spend[] = ['helpers', 'popgun', 'upgrades', 'can', 'plate', 'balloon', 'golden', 'coin'];
/** 'start': the B key from the first second. 'perk': once Quick Hands is bought, as in the game. */
export type Quick = false | 'start' | 'perk';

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
  /** Quick-buy only: longest stretch (s) where B did nothing while a good buy was affordable. */
  stuck: number;
  /** Tin by source up to the first road trip. */
  first: Record<Source, number>;
  /** Share of the tin spent, by kind: up to the first road trip, and over the first `splitHours`. */
  spendFirst: Record<Spend, number>; spend: Record<Spend, number>;
  /** Target levels and popgun level at 15, 30 and 60 minutes of the first run. */
  levels: Record<string, Record<string, number>>;
  /** Longest stretch (s) of the first run without buying a level of an open target. */
  ignored: Record<string, number>;
  /** To-dos that came up before the thing was on offer, and for how long (s). */
  early: { text: string; wait: number }[];
  /** log10 lifetime tin, ribbons, trips, at a few hours. */
  curve: { h: number; life: number; ribbons: number; trips: number }[];
  ranks: number; found: number; mastery: number[]; skills: number[];
  pops: number; coins: number;
  /** First 15 minutes: yard levels bought, and the longest stretch (s) with no yard or helper purchase. */
  yard15: number; dry15: number;
  /** Unlocks in the first run that came less than 45 s after the one before. */
  crowded: { a: string; b: string; gap: number }[];
  /** What the hit streak added to the average hit, once owned. */
  streak: number;
  /** Seconds of the first run with the to-do hidden, waiting for what it asks. */
  blank: number;
  /** Lifetime tin at the end of each of the first 30 minutes: what the unlock thresholds are read off. */
  tinAt: number[];
}

interface Hooks { earn(src: Source, tin: number): void }

/** One person at one Game. `step` is one second of played time. */
/** Opening the panel, reading it, buying and getting back to the yard. */
const SHOP_SECONDS = 3;

export class Player {
  /** Leave once a trip would add this share of the ribbons already earned. */
  static leaveAt = 0.6;
  t = 0;
  private acc = 0;
  private cycle = 0; private cycleOn = 0; private cycleLen = 120;
  private shopAt = 3; private drillAt = 100; private questAt = 0; private goldenAt = -1;
  private busy = 0; private busyShooting = false; private questing: QuestId | null = null; private fighting = false;
  private drillPlays = 0; private kind = 0;
  private localIn = 4; private balloonIn = YARD.balloonFirst; private balloonLeft = 0; private balloonMine = false; private held = 0;
  private coinIn = YARD.coinFirst; private coins: { tier: 1 | 2 | 3; left: number; mine: boolean }[] = [];
  /** Buys with the B key and nothing else (the Shed and perks still by hand). */
  quick: Quick = false;
  private bAt = 3;
  spent = Object.fromEntries(SPEND.map((k) => [k, 0])) as Record<Spend, number>;
  /** Seconds left with the shop panel open over the yard. */
  private shopping = 0;
  /** Every yard or helper purchase, in seconds. */
  buys: { at: number; yard: boolean }[] = [];
  /** What the hit streak added, summed over hits taken once it was owned. */
  streakSum = 0; streakHits = 0;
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
  /** Only shots earn until the helpers come, so a new player keeps at it until then. */
  private shooting() { return this.t < 180 || !this.g.helpersOpen() || this.cycle < this.cycleOn; }
  private get state(): GameState { return this.g.s; }

  /** Credit a payout to its source, splitting off what Tailwind and the golden boosts added. */
  private book(src: Source, pay: () => number) {
    const g = this.g, tail = g.buff('tailwind'), gold = g.buff('frenzy') * g.buff('hands'), tin = pay();
    this.hooks.earn('balloons', tin - tin / tail);
    this.hooks.earn('golden', tin / tail - tin / tail / gold);
    this.hooks.earn(src, tin / tail / gold);
  }

  /** `n` shots' worth of clicking. Bullseyes, coins and the rest only turn up in the free yard. */
  private shoot(n: number, yard: boolean, skill: Skill | 'all' = 'all') {
    const g = this.g, quality = () => Math.min(1, Math.max(0, this.p.quality + (this.rng() - 0.5) * 0.4));
    for (this.acc += n; this.acc >= 1; this.acc--) {
      const i = yard ? this.coins.findIndex((c) => c.mine) : -1;
      if (i >= 0) {
        const c = this.coins[i]!;
        this.acc -= YARD.coinTime[c.tier - 1]! - 1;
        // Hit or miss, the shot costs the coin some of its life. A hit makes it jump, so it stays in play.
        c.left -= g.yard().coinShot;
        if (this.rng() < this.p.coin[c.tier]!) this.book('coins', () => g.hit({ kind: 'precision', quality: quality(), target: 'coin', coin: c.tier }).tin);
        else g.miss();
        if (c.left <= 0) this.coins.splice(i, 1);
        continue;
      }
      // Cans, and bullseyes once they are open, in the yard; a drill trains whatever it is about.
      const mix = g.yard().plates ? (['speed', 'speed', 'precision'] as const) : (['speed'] as const);
      const k: Skill = skill === 'all' ? mix[this.kind++ % mix.length]! : skill;
      const target = !yard ? undefined : k === 'precision' ? 'plate' as const : 'can' as const;
      if (this.rng() < this.p.miss) { g.miss(); continue; }
      // Where on a bullseye it lands spreads wider: now and then dead centre.
      const q = k === 'precision' && yard ? Math.min(1, Math.max(0, this.p.quality + (this.rng() - 0.5))) : quality();
      this.book(!yard ? 'drills' : k === 'precision' ? 'plates' : 'cans', () => g.hit({ kind: k, quality: q, target }).tin);
      if (g.mods().streak > 0) { this.streakSum += g.streakMult() - 1; this.streakHits++; }
    }
  }

  /** What drifts through the yard, whether or not anyone is looking. */
  private yard() {
    const g = this.g, rng = this.rng, between = ([lo, hi]: number[]) => lo! + rng() * (hi! - lo!);
    if (this.balloonLeft > 0) this.balloonLeft--;
    const plan = g.yard();
    if (!plan.balloonEvery) this.balloonIn = YARD.balloonFirst;
    else if (--this.balloonIn <= 0) {
      this.balloonIn = plan.balloonEvery * between(YARD.balloonSpread); this.balloonLeft = YARD.balloonStays;
      this.balloonMine = rng() < this.p.balloon[0]; this.held = 0;
    }
    for (const c of this.coins) c.left--;
    this.coins = this.coins.filter((c) => c.left > 0);
    // The stop's own enemy. Its hits pay like cans and are already counted there; this is what beating it adds.
    if (!plan.local) this.localIn = 4;
    else if (--this.localIn <= 0) {
      this.localIn = plan.localEvery * between([0.8, 1.2]) + 6;
      if (rng() < this.p.active * 0.9) this.book('locals', () => { const from = g.s.lifeTin; g.beaten(); return g.s.lifeTin - from; });
    }
    const tier = plan.coinTier;
    if (!tier) this.coinIn = YARD.coinFirst;
    else if (--this.coinIn <= 0) {
      this.coinIn = plan.coinEvery * between(YARD.coinSpread);
      let r = rng(), t = 0;
      while (t < tier - 1 && (r -= YARD.mix[tier]![t]!) >= 0) t++;
      if (this.coins.length < YARD.coinMax[tier]!) this.coins.push({ tier: (t + 1) as 1 | 2 | 3, left: plan.coinSeconds, mine: rng() < this.p.coin[0] });
    }
  }

  /** One second of holding fire on the balloon. The first is partly spent getting there. */
  private holdBalloon() {
    const g = this.g, ticks = Math.round(10 * this.p.balloon[1] * (this.held ? 1 : 0.5));
    for (let i = 0; i < ticks; i++) this.book('balloons', () => g.track(0.1, true)?.tin ?? 0);
    this.held += ticks / 10;
    if (this.held < YARD.burst) return;
    this.balloonLeft = 0;
    this.balloonIn = Math.max(this.balloonIn, Math.min(YARD.balloonRest, g.yard().balloonEvery * 0.32));
    this.book('balloons', () => { const from = g.s.lifeTin; g.balloon(); return g.s.lifeTin - from; });
  }

  private settled = 0; private show = 0;
  /** A target that has been earned waits for someone aiming at the yard; while it makes its entrance nobody shoots. */
  private entrance() {
    const g = this.g, id = g.nextTarget(), local = id ? null : g.nextLocal();
    if (!id && !local) return false;
    if (this.show) {
      if (--this.show === 0) { if (id) g.openTarget(id); else g.meetLocal(local!.id); }
      return true;
    }
    if (++this.settled >= (id === 'can' ? YARD.settleFirst : YARD.settle)) { this.settled = 0; this.show = YARD.entrance; }
    return this.show > 0;
  }

  step() {
    const g = this.g, s = this.state, p = this.p;
    this.t++;
    if (++this.cycle >= this.cycleLen) this.newCycle();

    const base = g.baseTps(), flow = g.flowMult(), tail = g.buff('tailwind'), before = s.lifeTin, todo = s.todo;
    g.tick(1);
    let passive = s.lifeTin - before;
    for (let i = todo; i < s.todo; i++) { const r = TODOS[i]!.tin ?? 0; passive -= r; this.hooks.earn('todos', r); }
    this.hooks.earn('helpers', base);
    this.hooks.earn('flow', base * (flow - 1));
    this.hooks.earn('balloons', passive - passive / tail);
    this.hooks.earn('golden', Math.max(0, passive / tail - base * flow));

    if (this.busy > 0) {
      this.busy--;
      if (this.busyShooting) this.shoot(p.hps * 1.1, false);
      if (this.busy === 0 && this.questing) this.endQuest();
      if (this.busy === 0 && this.fighting) {
        this.fighting = false; const from = s.lifeTin;
        g.bossOver(this.rng() < p.boss * 0.92 ** g.bossLevel()); this.hooks.earn('bosses', s.lifeTin - from);
      }
      if (this.goldenAt >= 0 && this.t >= this.goldenAt) { this.goldenAt = -1; s.goldenIn = 8; }
      return;
    }
    this.yard();
    if (this.shopping > 0) this.shopping--;
    else if (this.shooting() && !g.nextTarget() && g.nextBoss() && p.active > 0) { this.fighting = true; this.busy = 45; this.busyShooting = false; }
    else if (this.shooting() && !this.entrance()) {
      if (this.balloonLeft > 0 && this.balloonMine) this.holdBalloon(); else if (g.yard().cans) this.shoot(p.hps, true);
    }
    if (this.goldenAt >= 0 && this.t >= this.goldenAt) {
      this.goldenAt = -1;
      if (this.rng() < p.golden) { const b = s.lifeTin; g.golden(); this.hooks.earn('golden', s.lifeTin - b); }
    }
    if (this.quick && (this.quick === 'start' || g.perk('quick')) && this.t >= this.bAt) { this.pressB(); this.bAt = this.t + 2 + this.rng() * 4; }
    if (this.t >= this.shopAt) {
      const had = s.tin;
      this.shop();
      // The panel is opened to buy something: looking costs nothing that matters.
      if (s.tin < had && !(this.quick && g.perk('quick'))) this.shopping = SHOP_SECONDS;
      this.shopAt = this.t + this.jitter(this.t < 90 ? 6 : this.t < 600 ? Math.min(p.shop, 20) : p.shop);
    }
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
    this.shoot(d.seconds * this.p.hps * 1.1, false, d.skill);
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
  /** Pay of an ordinary hit, without Flow or boosts. */
  private perHit() { const g = this.g; return g.shotValue() / g.flowMult() / g.buff('frenzy') / g.buff('tailwind') / g.buff('hands'); }
  /** First-level hits a second this person gets out of the yard, by target, averaged over all their time. */
  private hits() {
    const g = this.g, p = this.p, y = g.yard(), a = p.active;
    const can = a * p.hps * g.targetMult('can') * (y.plates ? 2 / 3 : 1);
    const plate = y.plates ? a * p.hps * 1.4 * g.targetMult('plate') / 3 : 0;
    const coin = a * coinRate(p, y.coinTier, y.coinEvery, y.coinSeconds, y.coinShot) * g.targetMult('coin');
    const balloon = y.balloonEvery ? a * p.balloon[0] * TUNE.balloonHits * g.targetMult('balloon') / y.balloonEvery : 0;
    return can + plate + coin + balloon;
  }
  /** What a hit streak adds to the average hit, as a share, if it could add up to `cap`. A miss ends the streak. */
  private streakGain(cap: number) { return Math.min(cap, (1 + this.p.quality) * (1 - this.p.miss) / this.p.miss * TUNE.streakPoint); }
  /** What Tailwind adds to everything, as a share. */
  private tail() {
    const every = this.g.yard().balloonEvery;
    return every ? (TUNE.tailwind - 1) * this.p.active * this.p.balloon[0] * Math.min(1, TUNE.tailwindSec / every) : 0;
  }
  /** What golden barrels are worth a second, from what each outcome in Game.golden pays. */
  private golden(base: number, shots: number) {
    const g = this.g, level = g.target('golden');
    if (!level) return 0;
    const every = (TUNE.goldenMin + TUNE.goldenMax) / 2 * 0.94 ** g.shed('lanterns') * (1 - 0.1 * TARGET_STEPS.filter((n) => level >= n).length);
    const long = (1 + 0.3 * g.perk('gilded')) * Math.min(TUNE.goldenLong, 1 + 0.16 * (level - 1));
    const rush = 0.4 * (TUNE.rushMult - 1) * (base + shots) * TUNE.rushSec * long, hands = 0.15 * (TUNE.handsMult - 1) * shots * TUNE.handsSec * long;
    const windfall = 0.35 * Math.max(25 * this.perHit() * 1.2, TUNE.windfallSec * base) * long * g.targetMult('golden');
    return this.p.golden * (rush + hands + windfall) / every;
  }
  /** Tin a second as this person would reckon it. */
  private income() {
    const base = this.g.baseTps(), shots = this.hits() * this.perHit() * (1 + this.streakGain(this.g.mods().streak));
    return (base + shots) * (1 + this.tail()) + this.golden(base, shots);
  }
  /** What one more level of an open target adds a second: its own pay, and the lift on all tin. */
  private levelGain(id: TargetId) {
    const t = this.state.targets, had = t[id]!, before = this.income(), lift = TUNE.targetAll / (1 + TUNE.targetAll * this.g.targetLevels());
    t[id] = had + 1;
    const after = this.income() * (1 + lift);
    t[id] = had;
    return after - before;
  }

  private buy(kind: Spend, f: () => boolean) {
    const tin = this.state.tin;
    if (!f()) return false;
    this.spent[kind] += tin - this.state.tin;
    if (kind !== 'upgrades') this.buys.push({ at: this.t, yard: kind !== 'helpers' });
    return true;
  }
  /** The B key, pressed while shooting. */
  private pressB() {
    const g = this.g, had = g.perk('quick');
    this.state.perks.quick = 1;
    for (let k = 0; k < 8; k++) {
      const o = g.suggest();
      const kind: Spend = o.kind === 'rig' ? 'popgun' : o.kind === 'helper' ? 'helpers' : o.kind === 'upgrade' ? 'upgrades' : o.id as TargetId;
      if (!this.buy(kind, () => g.buySuggested())) break;
      this.bought = true;
    }
    if (!had) delete this.state.perks.quick;
  }

  private shop() {
    const g = this.g, s = this.state;
    for (const d of SHED) while (g.buyShed(d.id)) this.bought = true;
    if (this.quick && (this.quick === 'start' || g.perk('quick'))) return this.maybeLeave();
    // How wrong this person is about each thing today.
    const hunch: Record<string, number> = {}, err = (k: string) => (hunch[k] ??= Math.exp((this.rng() - 0.5) * 1.4));
    for (let k = 0; k < 40; k++) {
      // The fridge list is the tutorial: people do what it says.
      const text = TODOS[s.todo]?.text ?? '';
      const wanted = /kid/i.test(text) ? 'kid' : /popgun/.test(text) ? 'rig' : /gnome/i.test(text) ? 'gnome' : /tennis/.test(text) ? 'tennis' : /scarecrow/i.test(text) ? 'scarecrow' : /grandma/i.test(text) ? 'grandma' : /satellite/.test(text) ? 'satellite'
        : /level 5/.test(text) ? [...TARGETS].sort((a, b) => g.target(b.id) - g.target(a.id))[0]!.id : '';
      let act: (() => boolean) | null = null, best = Infinity, price = 0, kind = 'helpers' as Spend;
      const base = g.baseTps(), had = Math.max(0.1, this.income()), mods = g.mods(), hits = this.hits(), tail = 1 + this.tail();
      // A helper also feeds the share of helper income that every hit takes.
      const feeds = (1 + hits * mods.shotPct * mods.shot) * tail;
      const consider = (of: Spend, id: string, cost: number, gain: number, buy: () => boolean) => {
        if (!(gain > 0)) return;
        // Payback time, plus how long they would have to wait for it.
        const score = (cost / gain + 2 * Math.max(0, cost - s.tin) / had) * err(id) * (id === wanted ? 0.3 : 1);
        if (score < best) { best = score; act = buy; price = cost; kind = of; }
      };
      HELPERS.forEach((h, i) => {
        if (!g.helperVisible(i)) return;
        const next = g.nextMilestone(h.id), n = next !== null && next - g.owned(h.id) <= 8 ? next - g.owned(h.id) : 1;
        const jump = n > 1 || next === g.owned(h.id) + 1 ? (g.owned(h.id) + n) * g.helperRate(h.id) : 0;
        consider('helpers', h.id, g.helperCost(h.id, n), (n * g.helperRate(h.id) + jump) * feeds, () => g.buyHelper(h.id, n));
        if (n > 1) consider('helpers', h.id, g.helperCost(h.id), g.helperRate(h.id) * feeds, () => g.buyHelper(h.id, 1));
      });
      consider('popgun', 'rig', g.rigCost(), (g.rigValue(s.rig + 1) - g.rigValue()) * mods.all * mods.shot * Math.max(hits, 0.05) * tail, () => g.buyRig());
      TARGETS.forEach((d, i) => {
        const level = g.target(d.id);
        if (!level) return;
        // A level that brings something new is worth more to a person than its numbers.
        consider(d.id, d.id, g.targetCost(d.id), this.levelGain(d.id) * (TARGET_STEPS.includes(level + 1) ? 1.5 : 1), () => g.buyTarget(d.id));
      });
      for (const u of g.openUpgrades()) {
        const f = u.fx;
        const v = f.t === 'helper' ? g.owned(f.id) * g.helperRate(f.id) * (f.x - 1) * feeds
          : f.t === 'all' ? had * (f.x - 1)
          : f.t === 'shot' ? hits * this.perHit() * (f.x - 1) * tail
          : f.t === 'shotPct' ? f.add * base * mods.shot * hits * tail
          : f.t === 'crit' ? 2 * f.add * hits * this.perHit()
          : f.t === 'streak' ? hits * this.perHit() * (this.streakGain(mods.streak + f.add) - this.streakGain(mods.streak)) * tail : 0.05 * had * (0.3 + this.p.active);
        // People like upgrades more than the numbers say.
        consider('upgrades', u.id, u.cost * 0.6, v, () => g.buyUpgrade(u.id));
      }
      if (!act || price * (kind === 'upgrades' ? 1 / 0.6 : 1) > s.tin) break;
      const upgrades = s.upgrades.length;
      if (!this.buy(kind, act as () => boolean)) break;
      if (s.upgrades.length > upgrades || this.income() - had > had * 0.01) this.bought = true;
      else this.gained += this.income() - had;
    }
    // Several small buys that add up to something count too.
    if (this.gained > this.income() * 0.02) { this.bought = true; this.gained = 0; }
    this.maybeLeave();
  }
  private gained = 0;
  private runStart = 0;

  /** Would a careful person see something worth having right now: affordable, and at least 2% more income? */
  goodBuy(): boolean {
    const g = this.g, s = this.state, need = this.income() * 0.02;
    return HELPERS.some((h, i) => g.helperVisible(i) && g.helperCost(h.id) <= s.tin && g.helperRate(h.id) * (g.nextMilestone(h.id) === g.owned(h.id) + 1 ? g.owned(h.id) + 1 : 1) >= need)
      || g.openUpgrades().some((u) => u.cost <= s.tin && (u.fx.t === 'all' || (u.fx.t === 'helper' && g.owned(u.fx.id) * g.helperRate(u.fx.id) * (u.fx.x - 1) >= need)));
  }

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

const RATIO_AT = [0.5, 1, 2, 3, 5, 7, 10];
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

/** Whether what a to-do asks for can be had yet. The game keeps a to-do hidden until its `ready` holds. */
function offered(g: Game, td: (typeof TODOS)[number]): boolean {
  const text = td.text, helper = HELPERS.findIndex((h) => new RegExp(`Hire .*${h.id}`, 'i').test(text));
  if (td.ready && !td.ready(g)) return false;
  if (helper >= 0) return g.helperVisible(helper);
  if (/drill|rank points|Gold in|Deadeye/.test(text)) return g.drillOpen('sixpack');
  if (/fishing|collectibles/.test(text)) return g.questOpen('fishing');
  if (/leaf blower/.test(text)) return g.questOpen('leaves');
  if (/fireflies/.test(text)) return g.questOpen('fireflies');
  if (/darts/.test(text)) return g.questOpen('darts');
  if (/Shed/.test(text)) return reveal(g).shed;
  if (/upgrade/.test(text)) return g.openUpgrades().length > 0 || g.s.upgrades.length > 0;
  if (/road trip/.test(text)) return reveal(g).trip;
  return true;
}

export function simulate(p: Profile, hours: number, seed: number, splitHours = 10, quick: Quick = false): Result {
  const rng = rngFrom(seed), g = new Game(newState(0), rng);
  const zero = () => Object.fromEntries(SOURCES.map((k) => [k, 0])) as Record<Source, number>;
  const marks: Record<string, number> = {}, split = zero(), first = zero();
  const spendZero = () => Object.fromEntries(SPEND.map((k) => [k, 0])) as Record<Spend, number>;
  const recent: number[] = []; let thisSecond = 0;
  const out: Result = { profile: p.name, seed, hours, marks, trips: [], gap1: 0, gap3: 0, gap1At: 0, gap3At: 0, split, todos: [], todo: 0, ratio: {}, stuck: 0, first, spendFirst: spendZero(), spend: spendZero(), levels: {}, ignored: {}, early: [], curve: [], pops: 0, coins: 0, ranks: 0, found: 0, mastery: [], skills: [], yard15: 0, dry15: 0, crowded: [], streak: 0, tinAt: [], blank: 0 };
  const who = new Player(g, p, rng, { earn: (src, tin) => { if (who.t <= splitHours * 3600) split[src] += tin; if (!out.trips.length) first[src] += tin; if (src !== 'todos') thisSecond += tin; } });
  const mark = (n: string) => { marks[n] ??= who.t; };
  who.quick = quick;
  let idleB = 0;
  g.on((e) => {
    if (e.t === 'todo') {
      const td = TODOS[g.s.todo - 1]!;
      const window = recent.slice(-240), rate = window.reduce((a, b) => a + b, 0) / Math.max(1, window.length);
      out.todos.push({ text: td.text, at: who.t, secs: td.tin ? td.tin / Math.max(0.01, rate) : null });
    }
  });
  let asked: { text: string; at: number } | null = null;
  const lastLevel: Record<string, { level: number; at: number }> = {};
  const shares = (sp: Record<Spend, number>) => { const all = SPEND.reduce((n, k) => n + sp[k], 0) || 1; return Object.fromEntries(SPEND.map((k) => [k, sp[k] / all])) as Record<Spend, number>; };
  who.onTrip = ({ gain, tps }) => { if (!out.trips.length) out.spendFirst = shares(who.spent); out.trips.push({ at: who.t, gain, ever: g.s.ribbonsEver, zone: g.s.zone, tps, rebuild: null }); mark(`zone:${g.s.zone}`); };

  let lastBuy = 0;
  const end = hours * 3600;
  while (who.t < end) {
    thisSecond = 0; who.bought = false;
    who.step();
    recent.push(thisSecond); if (recent.length > 600) recent.splice(0, 300);
    const t = who.t, s = g.s;
    if (t <= 1800 && t % 60 === 0) out.tinAt.push(Math.round(s.lifeTin));
    if (who.bought) {
      const gap = t - lastBuy;
      if (lastBuy < 3600) { if (gap > out.gap1) { out.gap1 = gap; out.gap1At = lastBuy; } }
      else if (lastBuy < 3 * 3600 && gap > out.gap3) { out.gap3 = gap; out.gap3At = lastBuy; }
      lastBuy = t;
    }
    for (const d of TARGETS) {
      const level = g.target(d.id);
      if (!level) continue;
      mark(`target:${d.id}`);
      if (level >= 2) mark(`l2:${d.id}`);
      if (level >= 3) mark(`l3:${d.id}`);
      if (out.trips.length) continue;
      const was = (lastLevel[d.id] ??= { level, at: t });
      if (level > was.level || t === 3600) { out.ignored[d.id] = Math.max(out.ignored[d.id] ?? 0, t - was.at); was.level = level; if (t !== 3600) was.at = t; }
    }
    const tier = g.yard().coinTier;
    if (tier) mark(`coin${tier}`);
    if (s.rig) mark('popgun');
    GUN_LOOKS.forEach((l, i) => { if (s.rig >= l.at) mark(`gun:${i}`); });
    if (s.stats.pops) mark('pop');
    if (g.bossDue()) mark(`boss:${s.zone}`);
    if (g.trophies()) mark('trophy');
    if (s.stats.golden) mark('barrelShot');
    if (s.stats.coins) mark('coinShot');
    if (Object.keys(s.drills).length) mark('drilled');
    if (Object.values(s.quests).some((q) => q.plays)) mark('quested');
    if (!out.trips.length && (t === 900 || t === 1800 || t === 3600)) out.levels[t / 60] = { popgun: s.rig, ...s.targets };
    if (t === splitHours * 3600) out.spend = shares(who.spent);
    const td = TODOS[s.todo], now = td?.text;
    if (asked && asked.text !== now) asked = null;
    if (td?.ready && !td.ready(g) && !out.trips.length) out.blank++;
    else if (td && now && !out.early.some((e) => e.text === now)) {
      const ok = offered(g, td);
      if (!ok) asked ??= { text: now, at: t };
      else if (asked) { out.early.push({ text: now, wait: t - asked.at }); asked = null; }
    }
    if (quick && t % 5 === 0) {
      idleB = who.bought || !who.goodBuy() ? 0 : idleB + 5;
      out.stuck = Math.max(out.stuck, idleB);
    }
    if (Object.keys(s.helpers).length) mark('helper');
    if (g.helpersOpen()) mark('helpersOpen');
    if (s.upgrades.length) mark('upgrade');
    for (const d of DRILLS) if (marks[`drill:${d.id}`] === undefined && g.drillOpen(d.id)) mark(`drill:${d.id}`);
    if (marks['drill:sixpack'] !== undefined) marks['drill'] ??= marks['drill:sixpack']!;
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
  const early = who.buys.filter((b) => b.at <= 900);
  out.yard15 = early.filter((b) => b.yard).length;
  for (let i = 1; i < early.length; i++) out.dry15 = Math.max(out.dry15, early[i]!.at - early[i - 1]!.at);
  if (early.length) out.dry15 = Math.max(out.dry15, 900 - early[early.length - 1]!.at);
  const firstTrip = out.trips[0]?.at ?? Infinity;
  const unlocks = Object.entries(marks).filter(([k, at]) => at < firstTrip && (/^(target|drill):/.test(k) || k === 'helpersOpen' || QUEST_DEFS.some((q) => q.id === k))).sort((a, b) => a[1] - b[1]);
  for (let i = 1; i < unlocks.length; i++) {
    const [b, at] = unlocks[i]!, [a, was] = unlocks[i - 1]!;
    if (at - was < 45) out.crowded.push({ a, b, gap: at - was });
  }
  out.streak = who.streakHits ? who.streakSum / who.streakHits : 0;
  out.pops = g.s.stats.pops; out.coins = g.s.stats.coins;
  out.todo = g.s.todo; out.ranks = g.rankPoints(); out.found = g.collected();
  out.mastery = QUEST_DEFS.map((q) => g.mastery(q.id)); out.skills = (['speed', 'precision', 'tracking'] as const).map((k) => g.level(k));
  return out;
}
