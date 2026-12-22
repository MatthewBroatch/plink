import type { DrillId, DrillResult, GameState, GoldenReward, HitReport, HitReward, QuestId, QuestResult, Rank, Resource, Skill, ZoneId } from './types';
import { GROWTH, HELPER, HELPERS, MILESTONES } from '../content/helpers';
import { UPGRADE, UPGRADES } from '../content/upgrades';
import { COLLECTIBLES } from '../content/collectibles';
import { DRILLS } from '../content/drills';
import { DRILL_UNLOCK, PERKS, QUEST_DEFS, SHED, TUNE, ZONES } from '../content/meta';
import { ACHIEVEMENTS, TODOS } from '../content/goals';
import { fmt } from './format';

export type GameEvent =
  | { t: 'golden' } | { t: 'achievement'; name: string; text: string }
  | { t: 'todo'; text: string; reward: string } | { t: 'level'; skill: Skill; level: number }
  | { t: 'milestone'; id: string; count: number } | { t: 'unlock'; text: string } | { t: 'zone'; id: ZoneId } | { t: 'helpers' };

export interface Mods { all: number; helper: Record<string, number>; shot: number; shotPct: number; crit: number; flowMax: number; flowHold: number; cost: number }
export interface DrillPayout { tin: number; rank: Rank; prevRank: Rank; best: boolean; prevBest: number; fresh: number; nextAt: number | null }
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
      { name: 'Achievements', x: 1 + TUNE.achievement * this.s.achievements.length },
      { name: 'Blue ribbons', x: (1 + (TUNE.ribbon + 0.005 * this.perk('interest')) * this.s.ribbonsEver) ** TUNE.ribbonSoft },
      { name: 'Word of Mouth', x: 1.35 ** this.perk('word') },
      { name: 'Location', x: this.zoneMult() },
    ];
  }

  mods(): Mods {
    if (this.cache) return this.cache;
    const m: Mods = {
      all: this.sources().reduce((x, y) => x * y.x, 1), helper: {},
      shot: (1 + 0.05 * this.level('precision')) * (1 + 0.15 * this.shed('scoreboard')),
      shotPct: TUNE.shotPctBase, crit: TUNE.critBase + 0.005 * this.level('precision'),
      flowMax: TUNE.flowMaxBase + 0.02 * this.level('tracking') + 0.25 * this.perk('momentum') + 0.1 * this.shed('stool'),
      flowHold: 1 + 0.02 * this.level('tracking') + 0.08 * this.shed('tackle'),
      cost: 0.96 ** this.perk('haggle'),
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
  tps() { return this.baseTps() * this.flowMult() * this.buff('frenzy'); }
  /** Flat pay of one average hit, before Flow. */
  rigValue(level = this.s.rig) { return (1 + level) * 2 ** Math.floor(level / 10); }
  shotValue() { const m = this.mods(); return (this.rigValue() * m.all + m.shotPct * this.baseTps()) * m.shot * this.flowMult() * this.buff('frenzy') * this.buff('hands'); }
  /** A shot's pay with no Flow and no golden-can boosts. */
  private plainShot() { return this.shotValue() / this.flowMult() / this.buff('frenzy') / this.buff('hands'); }
  rigCost() { return Math.ceil(12 * 1.25 ** this.s.rig); }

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
  helperVisible(i: number) { return i < 2 || this.owned(HELPERS[i].id) > 0 || this.owned(HELPERS[i - 1].id) > 0 || this.s.runTin >= HELPERS[i].cost * 0.5; }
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
  ribbonGain() { const n = Math.floor((this.s.runTin / TUNE.ribbonAt) ** TUNE.ribbonPow * 3); return n >= TUNE.ribbonMin ? n : 0; }
  ribbonNextAt() { return TUNE.ribbonAt * (Math.max(TUNE.ribbonMin, this.ribbonGain() + 1) / 3) ** (1 / TUNE.ribbonPow); }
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
    this.slow(dt);
    s.stats.playSec += dt;
    s.goldenIn -= dt;
    if (s.goldenIn <= 0) {
      s.goldenIn = (TUNE.goldenMin + this.rng() * (TUNE.goldenMax - TUNE.goldenMin)) * 0.94 ** this.shed('lanterns');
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
    this.s.flow = 0; this.s.buffs = [];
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
    return this.pay((r.kind === 'precision' ? 1.4 : 1) * (0.6 + 0.8 * q));
  }
  miss() { this.s.stats.shots++; this.s.flow = Math.max(0, this.s.flow - 0.02); }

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

  golden(): GoldenReward {
    const s = this.s, g = 1 + 0.3 * this.perk('gilded'), r = this.rng();
    s.stats.golden++;
    const boost = (id: string, name: string, m: number, sec: number) => {
      s.buffs = s.buffs.filter((b) => b.id !== id);
      s.buffs.push({ id, name, mult: m, left: sec, total: sec });
    };
    if (r < 0.4) { boost('frenzy', 'Tin Rush', 5, 30 * g); return { title: 'Tin Rush', text: `5x tin for ${Math.round(30 * g)} seconds` }; }
    if (r < 0.55) { boost('hands', 'Hot Hands', 10, 20 * g); return { title: 'Hot Hands', text: `Your shots pay 10x for ${Math.round(20 * g)} seconds` }; }
    if (r < 0.65) { s.tickets++; return { title: 'Free Ticket', text: 'One side-quest ticket' }; }
    const tin = Math.max(this.shotValue() * 25, this.baseTps() * TUNE.windfallSec) * g;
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
    if (!Number.isInteger(n) || n < 1 || c > this.s.tin) return false;
    this.s.tin -= c; this.s.helpers[id] = before + n; this.dirty();
    const m = MILESTONES.filter((k) => k > before && k <= before + n).pop();
    if (m) this.emit({ t: 'milestone', id, count: m });
    this.emit({ t: 'helpers' });
    return true;
  }
  buyRig(): boolean {
    const c = this.rigCost();
    if (c > this.s.tin) return false;
    this.s.tin -= c; this.s.rig++; this.dirty();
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
  zoneOpen(id: ZoneId) { return this.s.ribbonsEver >= ZONES.find((z) => z.id === id)!.ribbons; }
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
    s.tin = 0; s.runTin = 0; s.helpers = {}; s.upgrades = []; s.rig = 0; s.flow = 0; s.buffs = [];
    this.arrive();
    this.dirty();
    const z = [...ZONES].reverse().find((x) => this.zoneOpen(x.id))!;
    this.setZone(z.id);
    this.emit({ t: 'helpers' });
    return g;
  }
  private arrive() { const n = 5 * this.perk('lunch'); if (n) this.s.helpers = { kid: n, gnome: n }; }
}
