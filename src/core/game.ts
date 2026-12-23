import type { DrillDef, DrillId, DrillResult, GameState, GoldenReward, YardPlan, HitReport, HitReward, QuestId, QuestResult, Rank, Resource, Skill, ZoneId } from './types';
import { GROWTH, HELPER, HELPERS, MILESTONES } from '../content/helpers';
import { UPGRADE, UPGRADES } from '../content/upgrades';
import { COLLECTIBLES } from '../content/collectibles';
import { DRILLS } from '../content/drills';
import { DRILL_UNLOCK, PERKS, QUEST_DEFS, SHED, TUNE, ZONES } from '../content/meta';
import { ACHIEVEMENTS, TODOS } from '../content/goals';
import { BOSS, BOSSES, type BossDef } from '../content/bosses';
import { LOCAL, type LocalDef, type LocalId } from '../content/locals';
import { TARGET, TARGETS, TARGET_CURVE, TARGET_STEPS, type TargetId } from '../content/targets';
import { GUN_COST, GUN_GROWTH, GUN_LOOKS, gunLook, gunValue } from '../content/gun';
import { fmt } from './format';
import { goodTrace, type Challenge, type RoundSpec } from './round';

export type GameEvent =
  | { t: 'golden' } | { t: 'achievement'; name: string; text: string }
  | { t: 'todo'; text: string; reward: string } | { t: 'level'; skill: Skill; level: number }
  | { t: 'target'; id: TargetId; level: number; brings: string } | { t: 'gun'; name: string }
  | { t: 'milestone'; id: string; count: number } | { t: 'unlock'; text: string } | { t: 'zone'; id: ZoneId } | { t: 'helpers' };

export interface Mods { all: number; helper: Record<string, number>; shot: number; shotPct: number; crit: number; flowMax: number; flowHold: number; streak: number; cost: number }
export interface DrillPayout { tin: number; rank: Rank; prevRank: Rank; best: boolean; prevBest: number; fresh: number; nextAt: number | null }
/** `won` is null when there was no ghost to beat. */
export interface RoundPayout { score: number; rank: Rank; nextAt: number | null; tin: number; ticket: boolean; best: boolean; prevBest: number; tries: number; won: boolean | null }
export interface QuestPayout { tin: number; res: Resource; amount: number; xp: number; levelBefore: number; levelAfter: number; newFinds: string[] }
export interface AwayReport { seconds: number; counted: number; tin: number; res: Partial<Record<Resource, number>> }

const cleanLevel = (x: number) => Math.floor(x + 1e-9);
export const skillLevel = (xp: number) => cleanLevel((xp / 12) ** (1 / 1.9));
export const skillXpAt = (lvl: number) => 12 * lvl ** 1.9;
export const masteryLevel = (xp: number) => Math.min(20, 1 + cleanLevel((xp / 35) ** 0.6));
export const masteryXpAt = (lvl: number) => 35 * (lvl - 1) ** (1 / 0.6);

/** All rules, no DOM. Time comes in through tick(); chance comes in through rng. */
export class Game {
  private cache: Mods | null = null;
  private listeners = new Set<(e: GameEvent) => void>();
  private sinceHit = 99;
  private checkIn = 0;
  private autoIn = 1;

  constructor(public s: GameState, private rng: () => number = Math.random) {}

  on(f: (e: GameEvent) => void) { this.listeners.add(f); return () => this.listeners.delete(f); }
  private emit(e: GameEvent) { for (const f of this.listeners) f(e); }
  private dirty() { this.cache = null; }

  // ---------- Reading ----------
  owned(id: string) { return this.s.helpers[id] ?? 0; }
  level(k: Skill) { return skillLevel(this.s.xp[k]); }
  mastery(q: QuestId) { return masteryLevel(this.s.quests[q].xp); }
  rankPoints() { let n = 0; for (const d of Object.values(this.s.drills)) n += d!.rank; return n; }
  collected() { return Object.keys(this.s.found).length; }
  shed(id: string) { return this.s.shed[id] ?? 0; }
  perk(id: string) { return this.s.perks[id] ?? 0; }
  zoneMult() { return ZONES.find((z) => z.id === this.s.zone)!.mult; }

  /** Named multipliers on all tin, for the "where does it come from" panel. */
  sources(): { name: string; x: number }[] {
    const masteries = QUEST_DEFS.reduce((n, q) => n + this.mastery(q.id) - 1, 0);
    return [
      { name: 'Drill ranks', x: 1 + TUNE.rankPoint * this.rankPoints() },
      { name: 'Collectibles', x: 1 + (TUNE.collectible + 0.005 * this.shed('shelf')) * this.collected() },
      { name: 'Side-quest mastery', x: 1 + TUNE.masteryPoint * masteries },
      { name: 'Compost Heap', x: 1 + 0.08 * this.shed('compost') },
      { name: 'Yard targets', x: 1 + TUNE.targetAll * this.targetLevels() },
      { name: 'Achievements', x: 1 + TUNE.achievement * this.s.achievements.length },
      { name: 'Blue ribbons', x: (1 + (TUNE.ribbon + 0.005 * this.perk('interest')) * this.s.ribbonsEver) ** TUNE.ribbonSoft },
      { name: 'Boss trophies', x: 1 + TUNE.bossTrophy * this.trophies() },
      { name: 'Word of Mouth', x: 1.35 ** this.perk('word') },
      { name: 'Location', x: this.zoneMult() },
    ];
  }

  mods(): Mods {
    if (this.cache) return this.cache;
    const p = this.level('precision'), aim = Math.min(p, TUNE.precisionSoft) + Math.max(0, p - TUNE.precisionSoft) * 0.25;
    const m: Mods = {
      all: this.sources().reduce((x, y) => x * y.x, 1), helper: {},
      shot: (1 + 0.05 * aim) * (1 + 0.15 * this.shed('scoreboard')),
      shotPct: TUNE.shotPctBase, crit: TUNE.critBase + 0.005 * aim,
      flowMax: TUNE.flowMaxBase + 0.02 * this.level('tracking') + 0.25 * this.perk('momentum') + 0.1 * this.shed('stool'),
      flowHold: 1 + 0.02 * this.level('tracking') + 0.08 * this.shed('tackle'),
      streak: 0, cost: 0.96 ** this.perk('haggle'),
    };
    const helpers = (1 + 0.03 * this.level('speed')) * (1 + 0.1 * this.shed('smokehouse'));
    for (const h of HELPERS) m.helper[h.id] = helpers * 2 ** MILESTONES.filter((k) => this.owned(h.id) >= k).length;
    for (const id of this.s.upgrades) {
      const fx = UPGRADE[id]?.fx;
      if (!fx) continue;
      if (fx.t === 'helper') m.helper[fx.id] *= fx.x;
      else if (fx.t === 'all') m.all *= fx.x;
      else if (fx.t === 'shot') m.shot *= fx.x;
      else m[fx.t] += fx.add;
    }
    m.crit = Math.min(0.6, m.crit);
    return (this.cache = m);
  }

  helperRate(id: string) { const m = this.mods(); return HELPER[id].rate * m.helper[id] * m.all; }
  /** Tin per second with no Flow and no timed boosts. */
  baseTps() { let t = 0; for (const h of HELPERS) { const n = this.owned(h.id); if (n) t += n * this.helperRate(h.id); } return t; }
  flowMult() { return 1 + this.s.flow * (this.mods().flowMax - 1); }
  buff(id: string) { return this.s.buffs.reduce((x, b) => (b.id === id ? x * b.mult : x), 1); }
  /** Timed boosts on all tin. */
  private rush() { return this.buff('frenzy') * this.buff('tailwind') * this.buff('champ') * this.buff('quester'); }
  tps() { return this.baseTps() * this.flowMult() * this.rush(); }
  /** Flat pay of one average hit, before Flow. */
  rigValue(level = this.s.rig) { return gunValue(level); }
  shotValue() { const m = this.mods(); return (this.rigValue() * m.all + m.shotPct * this.baseTps()) * m.shot * this.flowMult() * this.rush() * this.buff('hands'); }
  /** A shot's pay with no Flow and no golden-can boosts. */
  private plainShot() { return this.shotValue() / this.flowMult() / this.rush() / this.buff('hands'); }
  // ---------- Yard targets ----------
  target(id: TargetId) { return this.s.targets[id] ?? 0; }
  private stepsOf(id: TargetId) { const l = this.target(id); return TARGET_STEPS.filter((n) => l >= n).length; }
  /** What a target pays now, as a multiple of its first level. */
  targetMult(id: TargetId, level = this.target(id)) { return 1 + TARGET[id].top * (1 - TARGET_CURVE ** Math.max(0, level - 1)); }
  /** Levels bought across all targets. */
  targetLevels() { return TARGETS.reduce((n, d) => n + Math.max(0, this.target(d.id) - 1), 0); }
  targetCost(id: TargetId) { const d = TARGET[id], l = this.target(id); return Math.ceil(d.cost * d.growth ** Math.max(0, l - 1)); }
  /** A target that has been earned but has not made its entrance. The app opens it when the player is there to see it. */
  nextTarget(): TargetId | null { const d = TARGETS.find((t) => !this.target(t.id)); return d && this.s.lifeTin >= d.open ? d.id : null; }
  /** Those that have turned up, and the one coming next. */
  targetVisible(i: number) { return i === 0 || this.target(TARGETS[i - 1]!.id) > 0; }
  /** The next level that brings more than pay, and what it brings. */
  targetNext(id: TargetId): { at: number; brings: string } | null {
    const i = this.stepsOf(id), at = TARGET_STEPS[i];
    return at ? { at, brings: TARGET[id].steps[i]! } : null;
  }
  yard(): YardPlan {
    const open = (id: TargetId) => this.target(id) > 0, coin = this.stepsOf('coin');
    return {
      cans: open('can') ? 4 + this.stepsOf('can') : 0, plates: open('plate') ? 2 + this.stepsOf('plate') : 0,
      balloonEvery: open('balloon') ? TUNE.balloonEvery * [1, 0.8, 0.6, 0.45, 0.35][this.stepsOf('balloon')]! : 0,
      coinTier: open('coin') ? Math.min(3, 1 + coin) as 1 | 2 | 3 : 0, coinEvery: TUNE.coinEvery * (coin >= 4 ? 0.5 : 1),
      coinSeconds: TUNE.coinSeconds + (coin >= 3 ? 1 : 0), coinShot: TUNE.coinShot,
      local: this.localMet() ? LOCAL[this.s.zone]!.id : null, localEvery: TUNE.localEvery,
    };
  }
  gunLook() { return gunLook(this.s.rig); }
  gunName() { return GUN_LOOKS[this.gunLook()]!.name; }
  gunNext() { return GUN_LOOKS[this.gunLook() + 1] ?? null; }
  rigCost() { return Math.ceil(GUN_COST * GUN_GROWTH ** this.s.rig); }

  helperCost(id: string, n = 1) {
    const c = HELPER[id].cost * this.mods().cost * GROWTH ** this.owned(id);
    return Math.ceil(c * (GROWTH ** n - 1) / (GROWTH - 1));
  }
  maxBuy(id: string) {
    const c = HELPER[id].cost * this.mods().cost * GROWTH ** this.owned(id);
    let n = Math.floor(Math.log(this.s.tin * (GROWTH - 1) / c + 1) / Math.log(GROWTH));
    while (n > 0 && this.helperCost(id, n) > this.s.tin) n--;
    while (Number.isFinite(n) && this.helperCost(id, n + 1) <= this.s.tin) n++;
    return Math.max(0, n);
  }
  nextMilestone(id: string) { return MILESTONES.find((m) => m > this.owned(id)) ?? null; }
  /** Helpers come after the bullseyes: first you learn to shoot, then others do it for you. */
  helpersOpen() { return this.target('plate') > 0 || this.s.prestiges > 0 || HELPERS.some((h) => this.owned(h.id) > 0); }
  helperVisible(i: number) { return this.helpersOpen() && (i < 1 || this.owned(HELPERS[i].id) > 0 || this.owned(HELPERS[i - 1].id) > 0 || this.s.runTin >= HELPERS[i].cost * 0.5); }
  openUpgrades() { return UPGRADES.filter((u) => !this.s.upgrades.includes(u.id) && u.show(this.s)); }
  drillOpen(id: DrillId) { return this.s.lifeTin >= DRILL_UNLOCK[id] || !!this.s.drills[id]; }
  questOpen(id: QuestId) { return this.s.lifeTin >= QUEST_DEFS.find((q) => q.id === id)!.unlock || this.s.quests[id].plays > 0; }
  ticketMax() { return TUNE.ticketMax + this.perk('season'); }
  ticketEvery() { return TUNE.ticketEvery * 0.92 ** this.shed('booth'); }
  shedCost(id: string): Partial<Record<Resource, number>> {
    const d = SHED.find((x) => x.id === id)!, k = d.growth ** this.shed(id);
    return Object.fromEntries(Object.entries(d.cost).map(([r, c]) => [r, Math.ceil(c! * k)]));
  }
  canShed(id: string) {
    return this.shed(id) < SHED.find((x) => x.id === id)!.max && Object.entries(this.shedCost(id)).every(([r, c]) => this.s.res[r as Resource] >= c!);
  }
  perkCost(id: string) { const d = PERKS.find((x) => x.id === id)!; return Math.ceil(d.cost * d.growth ** this.perk(id)); }
  /** Ribbons a road trip would give now. */
  ribbonGain() { const n = Math.floor((this.s.runTin / TUNE.ribbonAt) ** TUNE.ribbonPow * 3 * this.bossRibbons()); return n >= TUNE.ribbonMin ? n : 0; }
  ribbonNextAt() { return TUNE.ribbonAt * (Math.max(TUNE.ribbonMin, this.ribbonGain() + 1) / 3 / this.bossRibbons()) ** (1 / TUNE.ribbonPow); }
  awayCap() { return (TUNE.awayHours + this.shed('patch') + 3 * this.perk('owl')) * 3600; }
  awayRate() { return Math.min(1, TUNE.awayRate + 0.05 * this.shed('nightshift') + 0.003 * this.level('tracking')); }
  /** Resource per hour earned without playing. Starts at mastery 5. */
  trickle(q: QuestId) { const m = this.mastery(q); return m >= 5 ? m * 0.8 : 0; }

  // ---------- Time ----------
  private earn(t: number) { this.s.tin += t; this.s.runTin += t; this.s.lifeTin += t; }

  private slow(dt: number, res?: AwayReport['res']) {
    const s = this.s;
    if (s.tickets < this.ticketMax()) {
      s.ticketT += dt;
      const every = this.ticketEvery();
      while (s.ticketT >= every && s.tickets < this.ticketMax()) { s.ticketT -= every; s.tickets++; }
    }
    if (s.tickets >= this.ticketMax()) s.ticketT = 0;
    for (const d of Object.values(s.drills)) d!.fresh = Math.min(1, d!.fresh + TUNE.freshPerMin * dt / 60);
    for (const q of QUEST_DEFS) {
      const g = this.trickle(q.id) * dt / 3600;
      if (g) { s.res[q.res] += g; if (res) res[q.res] = (res[q.res] ?? 0) + g; }
    }
  }

  tick(dt: number) {
    const s = this.s;
    this.earn(this.tps() * dt);
    this.sinceHit += dt;
    if (this.sinceHit > TUNE.flowGrace && s.flow > 0) s.flow = Math.max(0, s.flow - dt / (TUNE.flowDrain * this.mods().flowHold));
    for (const b of s.buffs) b.left -= dt;
    if (s.buffs.some((b) => b.left <= 0)) s.buffs = s.buffs.filter((b) => b.left > 0);
    if (s.boss.rest > 0) s.boss.rest = Math.max(0, s.boss.rest - dt);
    this.slow(dt);
    s.stats.playSec += dt;
    if (this.target('golden')) s.goldenIn -= dt;
    if (s.goldenIn <= 0) {
      s.goldenIn = (TUNE.goldenMin + this.rng() * (TUNE.goldenMax - TUNE.goldenMin)) * 0.94 ** this.shed('lanterns') * (1 - 0.1 * this.stepsOf('golden'));
      this.emit({ t: 'golden' });
    }
    if ((this.autoIn -= dt) <= 0) { this.autoIn = 1; this.automate(); }
    if ((this.checkIn -= dt) <= 0) { this.checkIn = 0.5; this.checkGoals(); }
  }

  /** Time away: reduced pay up to a cap; slow clocks run in full. */
  away(seconds: number): AwayReport {
    const counted = Math.min(seconds, this.awayCap());
    const r: AwayReport = { seconds, counted, tin: this.baseTps() * counted * this.awayRate(), res: {} };
    this.earn(r.tin);
    this.slow(seconds, r.res);
    // What was won in a race waits for the player to come back. Everything else has blown over.
    this.s.flow = 0; this.s.buffs = this.prizes();
    this.s.boss.rest = Math.max(0, this.s.boss.rest - seconds);
    return r;
  }

  private automate() {
    if (this.perk('list')) for (const u of this.openUpgrades()) if (u.cost <= this.s.tin * 0.5) this.buyUpgrade(u.id);
    if (this.perk('errands')) {
      let best = '', bestV = 0;
      HELPERS.forEach((h, i) => {
        if (!this.helperVisible(i)) return;
        const c = this.helperCost(h.id), v = this.helperRate(h.id) / c;
        if (c <= this.s.tin * 0.5 && v > bestV) { bestV = v; best = h.id; }
      });
      if (best) this.buyHelper(best, 1);
    }
  }

  private checkGoals() {
    const s = this.s;
    s.stats.bestTps = Math.max(s.stats.bestTps, this.tps());
    for (const a of ACHIEVEMENTS) if (!s.achievements.includes(a.id) && a.done(this)) {
      s.achievements.push(a.id); this.dirty();
      this.emit({ t: 'achievement', name: a.name, text: a.text });
    }
    const td = TODOS[s.todo];
    if (td?.done(this)) {
      s.todo++;
      if (td.tin) this.earn(td.tin);
      if (td.tickets) s.tickets += td.tickets;
      this.emit({ t: 'todo', text: td.text, reward: td.tin ? `+${fmt(td.tin)} tin` : `+${td.tickets} ${td.tickets === 1 ? 'ticket' : 'tickets'}` });
    }
  }

  // ---------- Shooting ----------
  private train(k: Skill, xp: number) {
    const before = this.level(k);
    this.s.xp[k] += xp;
    const after = this.level(k);
    if (after > before) { this.dirty(); this.emit({ t: 'level', skill: k, level: after }); }
  }
  private pay(k: number): HitReward {
    const crit = this.rng() < this.mods().crit;
    const tin = this.shotValue() * k * (crit ? TUNE.critMult : 1);
    this.earn(tin);
    return { tin, crit, text: '+' + fmt(tin) };
  }
  hit(r: HitReport): HitReward {
    const q = Math.max(0, Math.min(1, r.quality || 0)), st = this.s.stats;
    st.shots++; st.hits++;
    if (r.kind === 'precision' && q >= 0.85) st.bulls++;
    this.sinceHit = 0;
    this.s.flow = Math.min(1, this.s.flow + TUNE.flowPerHit * (0.6 + 0.8 * q));
    this.train(r.kind, 0.6 + 0.8 * q);
    this.streak++; this.points = Math.min(1e4, this.points + 1 + q);
    const lv = (r.target ? this.targetMult(r.target) : 1) * this.streakMult();
    if (r.coin) { st.coins++; return this.pay(TUNE.coinPay[r.coin] * lv); }
    return this.pay(lv * (r.kind === 'precision' ? 1.4 : 1) * (0.6 + 0.8 * q));
  }
  miss() { this.s.stats.shots++; this.streak = 0; this.points = 0; this.s.flow = Math.max(0, this.s.flow - 0.02); }

  /** Points and hits in a row without a miss. Not saved: a streak belongs to one sitting. */
  private points = 0;
  streak = 0;
  streakMult() { return 1 + Math.min(this.mods().streak, this.points * TUNE.streakPoint); }
  private trackAcc = 0;
  track(dt: number, onTarget: boolean): HitReward | null {
    if (!onTarget) return null;
    this.s.stats.trackSec += dt;
    this.sinceHit = 0;
    this.s.flow = Math.min(1, this.s.flow + dt * TUNE.flowPerHit * 1.6);
    this.trackAcc += dt;
    if (this.trackAcc < 0.2) return null;
    this.trackAcc = Math.min(0.2, this.trackAcc - 0.2);
    this.train('tracking', 0.4);
    return this.pay(0.4);
  }

  private boost(id: string, name: string, mult: number, sec: number) {
    this.s.buffs = this.s.buffs.filter((b) => b.id !== id);
    this.s.buffs.push({ id, name, mult, left: sec, total: sec });
  }
  /** A burst balloon: Flow to the top, a payout, and a short lift on everything. */
  balloon(): GoldenReward {
    const s = this.s, tin = this.shotValue() * TUNE.balloonHits * this.targetMult('balloon');
    s.stats.pops++; s.stats.hits++; s.stats.shots++; s.flow = 1; this.sinceHit = 0;
    this.earn(tin); this.train('tracking', 3);
    this.boost('tailwind', 'Tailwind', TUNE.tailwind, TUNE.tailwindSec);
    return { title: `+${fmt(tin)}`, text: `Tailwind: ${TUNE.tailwind}x tin for ${TUNE.tailwindSec} seconds` };
  }
  /** Has this stop's own enemy made its entrance? */
  localMet() { const l = LOCAL[this.s.zone]; return !!l && this.s.seen.includes(`local-${l.id}`); }
  /** The one still to be introduced here, once there are cans to come back to. */
  nextLocal(): LocalDef | null { const l = LOCAL[this.s.zone]; return l && this.target('can') && !this.localMet() ? l : null; }
  meetLocal(id: LocalId) { if (!this.s.seen.includes(`local-${id}`)) this.s.seen.push(`local-${id}`); }
  beaten(): GoldenReward {
    const s = this.s, l = LOCAL[s.zone]; if (!l) return { title: '', text: '' };
    const tin = Math.max(this.shotValue() * TUNE.localHits, this.baseTps() * TUNE.localSec);
    s.stats.locals++; if (!s.seen.includes(`beat-${l.id}`)) s.seen.push(`beat-${l.id}`);
    this.earn(tin);
    return { title: `+${fmt(tin)}`, text: l.beaten };
  }
  // ---------- Bosses ----------
  /** Different bosses beaten at least once. */
  trophies() { return BOSSES.filter((b) => this.s.boss.beaten[b.id]).length; }
  /** What this trip's wins do to its ribbons. */
  bossRibbons() { return 1 + TUNE.bossRibbons * Math.min(TUNE.bossWins, this.s.boss.run); }
  bossHere(): BossDef { return BOSS[this.s.zone]; }
  /** Has it a reason to come? Enough tin made here, and cans to come for. */
  bossDue() { return this.target('can') > 0 && this.s.runTin >= this.bossHere().at; }
  /** How hard it fights: one harder with every stop, and with every win on this trip. */
  bossLevel() { return this.s.boss.run + ZONES.findIndex((z) => z.id === this.s.zone); }
  /** The one that turns up by itself now. */
  nextBoss(): BossDef | null { return this.bossDue() && this.s.boss.rest <= 0 ? this.bossHere() : null; }
  /** One that got away can be called back without waiting. */
  canCallBoss() { return this.bossDue() && (this.s.boss.lost || this.s.boss.rest <= 0); }
  /** null: the player walked off, which costs nothing. */
  bossOver(won: boolean | null): GoldenReward {
    const s = this.s, b = this.bossHere();
    s.boss.lost = !won; s.boss.rest = won ? TUNE.bossRest : TUNE.bossSulk;
    if (won === null) return { title: `${b.name} got bored`, text: 'It will be back' };
    if (!won) {
      const took = Math.floor(Math.min(s.tin * TUNE.bossTakes, this.baseTps() * TUNE.bossTakesSec));
      s.boss.losses++; s.flow = 0; s.tin -= took; s.boss.loot += took;
      return { title: `${b.name} wins`, text: took >= 1 ? `It made off with ${fmt(took)} tin. Beat it to get it back` : b.wins };
    }
    const back = s.boss.loot; s.tin += back; s.boss.loot = 0;
    const tin = Math.max(this.baseTps() * TUNE.bossSec, this.plainShot() * TUNE.bossHits);
    s.boss.run++; s.boss.beaten[b.id] = (s.boss.beaten[b.id] ?? 0) + 1;
    this.earn(tin); this.dirty();
    return { title: `+${fmt(tin)}`, text: back >= 1 ? `And your ${fmt(back)} back` : b.beaten };
  }
  golden(): GoldenReward {
    const s = this.s, up = this.targetMult('golden'), g = (1 + 0.3 * this.perk('gilded')) * Math.min(TUNE.goldenLong, 1 + 0.16 * Math.max(0, this.target('golden') - 1)), r = this.rng();
    s.stats.golden++;
    if (r < 0.4) { this.boost('frenzy', 'Tin Rush', TUNE.rushMult, TUNE.rushSec * g); return { title: 'Tin Rush', text: `${TUNE.rushMult}x tin for ${Math.round(TUNE.rushSec * g)} seconds` }; }
    if (r < 0.55) { this.boost('hands', 'Hot Hands', TUNE.handsMult, TUNE.handsSec * g); return { title: 'Hot Hands', text: `Your shots pay ${TUNE.handsMult}x for ${Math.round(TUNE.handsSec * g)} seconds` }; }
    if (r < 0.65) { s.tickets++; return { title: 'Free Ticket', text: 'One side-quest ticket' }; }
    const tin = Math.max(this.shotValue() * 25, this.baseTps() * TUNE.windfallSec) * g * up;
    this.earn(tin);
    return { title: 'Windfall', text: `+${fmt(tin)} tin` };
  }

  finishDrill(r: DrillResult): DrillPayout {
    const s = this.s, def = DRILLS.find((d) => d.id === r.id)!;
    const score = Number.isFinite(r.score) ? r.score : 0;
    const rank = def.thresholds.filter((t) => score >= t).length as Rank;
    const d = (s.drills[r.id] ??= { best: 0, rank: 0, plays: 0, fresh: 1, history: [], bestReaction: null });
    const out: DrillPayout = {
      tin: Math.max(this.baseTps() * (TUNE.drillSec + TUNE.drillRankSec * rank), this.plainShot() * (10 + 12 * rank)) * d.fresh * (1 + 0.3 * this.perk('practice')),
      rank, prevRank: d.rank, best: score > d.best, prevBest: d.best, fresh: d.fresh, nextAt: (def.thresholds as number[])[rank] ?? null,
    };
    this.earn(out.tin);
    d.plays++; d.fresh *= TUNE.freshHit;
    d.best = Math.max(d.best, score); d.rank = Math.max(d.rank, rank) as Rank;
    d.history.push(Math.round(score)); if (d.history.length > 30) d.history.shift();
    if (r.reactionMs !== null && r.hits >= 5) d.bestReaction = Math.min(d.bestReaction ?? Infinity, Math.round(r.reactionMs));
    this.dirty();
    return out;
  }

  // ---------- The round of the day ----------
  /** Played as often as they like; the best counts, and the first finish each day pays. */
  finishRound(r: DrillResult, def: DrillDef & { round: RoundSpec }, today: number): RoundPayout {
    const s = this.s, d = s.daily, { day, ghost } = def.round, score = Number.isFinite(r.score) ? Math.max(0, Math.round(r.score)) : 0, trace = goodTrace(r.trace) ? r.trace : null;
    const rank = def.thresholds.filter((t) => score >= t).length as Rank, out: RoundPayout = { score, rank, nextAt: (def.thresholds as number[])[rank] ?? null, tin: 0, ticket: false, best: false, prevBest: 0, tries: 0, won: ghost && !ghost.self ? score > ghost.trace.at(-1)! : null };
    if (day === today) {
      if (d.day !== day) {
        Object.assign(d, { day, best: 0, trace: [], tries: 0 }); d.days++;
        out.tin = Math.max(this.baseTps() * (TUNE.dailySec + TUNE.dailyRankSec * rank), this.plainShot() * (15 + 10 * rank)); out.ticket = true;
        this.earn(out.tin); s.tickets++;
      }
      out.prevBest = d.best; out.tries = ++d.tries; out.best = score > d.best || !d.trace.length;
      if (out.best && trace) { d.best = score; d.trace = trace; }
    }
    if (out.won && s.rival && !s.rival.beaten && s.rival.day === day && ghost!.name === s.rival.name && ghost!.trace.at(-1) === s.rival.trace.at(-1)) { s.rival.beaten = true; d.wins++; }
    this.dirty();
    return out;
  }
  /** A live race costs a ticket at the starting line, never for looking. */
  enterRace(): boolean { if (this.s.tickets < 1) return false; this.s.tickets--; return true; }
  /** Boosts won against another person: they last through time away and road trips. */
  private prizes() { return this.s.buffs.filter((b) => b.id === 'champ' || b.id === 'quester'); }
  /** The race never got its result, through no fault of the player's. */
  refundRace() { this.s.tickets++; }
  /** Every win adds an hour to what is left. null is a dead heat: the ticket comes back, if there was one. */
  finishRace(won: boolean | null, quest = false): { tin: number } {
    const s = this.s, book = quest ? s.liveQuests : s.live, id = quest ? 'quester' : 'champ'; book.races++; let tin = 0;
    if (won) { book.wins++; const left = s.buffs.find((b) => b.id === id)?.left ?? 0; this.boost(id, quest ? 'Quest winner' : 'Race winner', quest ? TUNE.questerMult : TUNE.champMult, left + TUNE.champSec); }
    else if (won === null && !quest) s.tickets++;
    else { tin = Math.max(this.baseTps() * TUNE.secondSec, this.plainShot() * 15); this.earn(tin); }
    this.dirty();
    return { tin };
  }
  /** A challenge has arrived by link. The same one again keeps what is known about it. */
  challenged(c: Challenge) {
    const r = this.s.rival;
    if (r && r.day === c.day && r.name === c.ghost.name && r.trace.join() === c.ghost.trace.join()) return;
    this.s.rival = { day: c.day, name: c.ghost.name, trace: c.ghost.trace, beaten: false };
  }

  // ---------- Side quests ----------
  /** Spends a ticket. false = none left; play it as practice. */
  startQuest(id: QuestId): boolean {
    if (!this.questOpen(id) || this.s.tickets < 1) return false;
    this.s.tickets--;
    return true;
  }
  finishQuest(id: QuestId, r: QuestResult): QuestPayout {
    const s = this.s, def = QUEST_DEFS.find((q) => q.id === id)!, q = s.quests[id];
    const score = Math.max(0, Math.min(100, r.score || 0)), before = this.mastery(id);
    const out: QuestPayout = {
      tin: Math.max(this.baseTps() * TUNE.questSec, this.plainShot() * 60) * score / 100,
      res: def.res, amount: Math.round((4 + score * 0.25) * (1 + 0.08 * (before - 1))),
      xp: Math.round(score), levelBefore: before, levelAfter: before, newFinds: [],
    };
    this.earn(out.tin);
    s.res[def.res] += out.amount;
    q.plays++; q.xp += score; q.best = Math.max(q.best, Math.round(score));
    for (const f of r.found) {
      if (!COLLECTIBLES.some((c) => c.id === f)) continue;
      if (!s.found[f]) out.newFinds.push(f);
      s.found[f] = (s.found[f] ?? 0) + 1;
    }
    this.train(def.skill, score * 1.2);
    out.levelAfter = this.mastery(id);
    this.dirty();
    return out;
  }

  // ---------- Buying ----------
  buyHelper(id: string, n: number): boolean {
    const c = this.helperCost(id, n), before = this.owned(id);
    if (!Number.isInteger(n) || n < 1 || c > this.s.tin || !this.helpersOpen()) return false;
    this.s.tin -= c; this.s.helpers[id] = before + n; this.dirty();
    const m = MILESTONES.filter((k) => k > before && k <= before + n).pop();
    if (m) this.emit({ t: 'milestone', id, count: m });
    this.emit({ t: 'helpers' });
    return true;
  }
  /** The buy that pays for itself soonest, counting the wait. Drives the quick-buy key. */
  suggest(): { kind: 'helper' | 'upgrade' | 'rig' | 'target'; id: string; name: string; cost: number } {
    const tps = Math.max(0.5, this.tps()), base = this.baseTps(), shot = this.shotValue();
    let best = { kind: 'rig' as 'helper' | 'upgrade' | 'rig' | 'target', id: '', name: 'Popgun', cost: this.rigCost() }, bestT = Infinity;
    const offer = (o: typeof best, gain: number) => {
      const t = Math.max(0, o.cost - this.s.tin) / tps + o.cost / Math.max(1e-9, gain);
      if (t < bestT) { bestT = t; best = o; }
    };
    const m = this.mods();
    for (const d of TARGETS) {
      const l = this.target(d.id), o = { kind: 'target' as const, id: d.id, name: d.name, cost: this.targetCost(d.id) };
      if (!l) break;
      offer(o, (base + shot) * TUNE.targetAll / (1 + TUNE.targetAll * this.targetLevels()) + shot * (this.targetMult(d.id, l + 1) - this.targetMult(d.id, l)) * { can: 0.8, plate: 0.5, balloon: TUNE.balloonHits / TUNE.balloonEvery, golden: 0.15, coin: 0.5 }[d.id]);
    }
    offer({ kind: 'rig', id: '', name: 'Popgun', cost: this.rigCost() }, (this.rigValue(this.s.rig + 1) - this.rigValue()) * m.all * m.shot);
    HELPERS.forEach((h, i) => {
      if (!this.helperVisible(i)) return;
      const n = this.owned(h.id), r = this.helperRate(h.id);
      offer({ kind: 'helper', id: h.id, name: h.name, cost: this.helperCost(h.id) }, r + (this.nextMilestone(h.id) === n + 1 ? n * r : 0));
    });
    for (const u of this.openUpgrades()) {
      const f = u.fx;
      offer({ kind: 'upgrade', id: u.id, name: u.name, cost: u.cost }, f.t === 'helper' ? this.owned(f.id) * this.helperRate(f.id) * (f.x - 1) : f.t === 'all' ? (base + shot) * (f.x - 1) : f.t === 'shot' ? shot * (f.x - 1) : f.t === 'streak' ? shot * f.add * 0.5 : shot * 0.5 + base * 0.05);
    }
    return best;
  }
  /** Something in the shop or the yard is within reach. */
  canAfford(): boolean {
    const t = this.s.tin;
    return t >= this.rigCost() || HELPERS.some((h, i) => this.helperVisible(i) && t >= this.helperCost(h.id)) || this.openUpgrades().some((u) => t >= u.cost) || TARGETS.some((d) => this.target(d.id) > 0 && t >= this.targetCost(d.id));
  }
  /** The quick-buy key. Needs the Quick Hands perk. */
  buySuggested(): boolean {
    if (!this.perk('quick')) return false;
    const o = this.suggest();
    return o.kind === 'rig' ? this.buyRig() : o.kind === 'target' ? this.buyTarget(o.id as TargetId) : o.kind === 'helper' ? this.buyHelper(o.id, 1) : this.buyUpgrade(o.id);
  }
  buyRig(): boolean {
    const c = this.rigCost();
    if (c > this.s.tin) return false;
    this.s.tin -= c; this.s.rig++; this.dirty();
    const look = GUN_LOOKS.find((l) => l.at === this.s.rig);
    if (look) this.emit({ t: 'gun', name: look.name });
    return true;
  }
  /** The entrance is over: it is in the yard from now on, for good. */
  openTarget(id: TargetId): boolean {
    if (this.nextTarget() !== id) return false;
    this.s.targets[id] = 1; this.dirty();
    if (id === 'golden') this.s.goldenIn = 6; // show it off soon
    this.emit({ t: 'target', id, level: 1, brings: '' });
    return true;
  }
  buyTarget(id: TargetId): boolean {
    const i = TARGETS.findIndex((t) => t.id === id);
    if (i < 0 || !this.target(id)) return false;
    const c = this.targetCost(id);
    if (c > this.s.tin) return false;
    this.s.tin -= c;
    const level = this.s.targets[id] = this.target(id) + 1; this.dirty();
    const step = TARGET_STEPS.indexOf(level);
    if (step >= 0) this.emit({ t: 'target', id, level, brings: TARGETS[i]!.steps[step]! });
    return true;
  }
  buyUpgrade(id: string): boolean {
    const u = UPGRADE[id];
    if (!u || this.s.upgrades.includes(id) || !u.show(this.s) || u.cost > this.s.tin) return false;
    this.s.tin -= u.cost; this.s.upgrades.push(id); this.dirty();
    return true;
  }
  buyShed(id: string): boolean {
    if (!this.canShed(id)) return false;
    for (const [r, c] of Object.entries(this.shedCost(id))) this.s.res[r as Resource] -= c!;
    this.s.shed[id] = this.shed(id) + 1; this.dirty();
    return true;
  }
  buyPerk(id: string): boolean {
    const d = PERKS.find((x) => x.id === id)!, c = this.perkCost(id);
    if (this.perk(id) >= d.max || c > this.s.ribbons) return false;
    this.s.ribbons -= c; this.s.perks[id] = this.perk(id) + 1; this.dirty();
    return true;
  }
  zoneOpen(id: ZoneId) { const i = ZONES.findIndex((z) => z.id === id); return i < this.s.stops || this.s.ribbonsEver >= ZONES[i]!.ribbons; }
  setZone(id: ZoneId): boolean {
    if (!this.zoneOpen(id)) return false;
    this.s.zone = id; this.dirty(); this.emit({ t: 'zone', id });
    return true;
  }

  /** Road trip. Keeps skills, ranks, quests, shed, collectibles, achievements. Moves to the best open location. */
  prestige(): number {
    const g = this.ribbonGain(), s = this.s;
    if (g < 1) return 0;
    s.ribbons += g; s.ribbonsEver += g; s.prestiges++;
    s.tin = 0; s.runTin = 0; s.helpers = {}; s.upgrades = []; s.rig = 0; s.flow = 0; s.buffs = this.prizes();
    Object.assign(s.boss, { run: 0, rest: 0, lost: false, loot: 0 });
    for (const k of Object.keys(s.targets)) s.targets[k] = Math.min(1, s.targets[k]!); // the toys stay, their levels do not
    this.arrive();
    this.dirty();
    const z = [...ZONES].reverse().find((x) => this.zoneOpen(x.id))!;
    this.setZone(z.id);
    this.emit({ t: 'helpers' });
    return g;
  }
  private arrive() { const n = 5 * this.perk('lunch'); if (n) this.s.helpers = { kid: n, gnome: n }; }
}
