import type { DrillId, QuestId, Resource, Skill, ZoneId } from '../core/types';

export const SKILLS: { id: Skill; name: string; effect: string }[] = [
  { id: 'speed', name: 'Speed', effect: 'Helpers earn 3% more per level' },
  { id: 'precision', name: 'Precision', effect: 'Shots pay more, and crit more often' },
  { id: 'tracking', name: 'Tracking', effect: 'Flow climbs higher and drains slower; better pay while away' },
];

export const DRILL_UNLOCK: Record<DrillId, number> = { sixpack: 70_000, caps: 1.5e7, balloon: 5e7, quickdraw: 1.4e8, ducks: 2.5e8, fullyard: 1.5e9 };

export interface QuestDef { id: QuestId; name: string; blurb: string; unlock: number; res: Resource; skill: Skill; keeper: string }
export const QUEST_DEFS: QuestDef[] = [
  { id: 'fishing', name: 'Gone Fishing', blurb: 'Lead the cast, then keep the line on a fish that objects.', unlock: 2.3e6, res: 'fish', skill: 'tracking', keeper: 'Fish traps' },
  { id: 'leaves', name: 'Leaf Blower', blurb: 'Herd the whole garden onto one tarp. Mind the cat.', unlock: 3e7, res: 'mulch', skill: 'tracking', keeper: 'A rake on a timer' },
  { id: 'fireflies', name: 'Firefly Night', blurb: 'Catch them while they are lit. Not the wasps.', unlock: 9e7, res: 'glow', skill: 'speed', keeper: 'Open jars' },
  { id: 'darts', name: 'Pub Darts', blurb: 'Hold your breath. Hit what they call.', unlock: 5e8, res: 'chalk', skill: 'precision', keeper: 'A league team' },
];
export const RES_NAMES: Record<Resource, string> = { fish: 'Fish', mulch: 'Mulch', glow: 'Glow', chalk: 'Chalk' };

export interface ShedDef { id: string; name: string; per: string; max: number; cost: Partial<Record<Resource, number>>; growth: number }
export const SHED: ShedDef[] = [
  { id: 'smokehouse', name: 'Smokehouse', per: 'Helpers earn 10% more', max: 25, cost: { fish: 12 }, growth: 1.28 },
  { id: 'tackle', name: 'Tackle Box', per: 'Flow drains 8% slower', max: 10, cost: { fish: 20 }, growth: 1.45 },
  { id: 'compost', name: 'Compost Heap', per: 'All tin up 8%', max: 25, cost: { mulch: 12 }, growth: 1.28 },
  { id: 'patch', name: 'Vegetable Patch', per: 'Helpers work 1 more hour while you are away', max: 8, cost: { mulch: 20 }, growth: 1.5 },
  { id: 'lanterns', name: 'Jar Lanterns', per: 'Golden barrels come 6% sooner', max: 5, cost: { glow: 15 }, growth: 1.4 },
  { id: 'nightshift', name: 'Night Shift', per: 'Away pay up 5 points', max: 8, cost: { glow: 20 }, growth: 1.5 },
  { id: 'scoreboard', name: 'Scoreboard', per: 'Your shots pay 15% more', max: 8, cost: { chalk: 12 }, growth: 1.28 },
  { id: 'stool', name: 'Bar Stool', per: 'Flow climbs 0.1x higher', max: 4, cost: { chalk: 20 }, growth: 1.45 },
  { id: 'booth', name: 'Ticket Booth', per: 'Tickets print 8% faster', max: 8, cost: { fish: 25, mulch: 25 }, growth: 1.5 },
  { id: 'shelf', name: 'Trophy Shelf', per: 'Each collectible is worth 0.5 points more', max: 6, cost: { glow: 30, chalk: 30 }, growth: 1.7 },
];

export interface PerkDef { /** Only offered once this one is owned. */ after?: string; id: string; name: string; per: string; max: number; cost: number; growth: number }
export const PERKS: PerkDef[] = [
  { id: 'quick', name: 'Quick Hands', per: 'Press B, or the new button, to buy the best thing you can afford without leaving the yard', max: 1, cost: 2, growth: 1 },
  { id: 'hold', after: 'quick', name: 'Shopping Spree', per: 'Hold down B, or the button for a gun, target or helper, and it keeps buying', max: 1, cost: 4, growth: 1 },
  { id: 'word', name: 'Word of Mouth', per: 'All tin up 35%', max: 12, cost: 3, growth: 3 },
  { id: 'lunch', name: 'Packed Lunch', per: 'Arrive with 5 more kids and gnomes', max: 5, cost: 2, growth: 2 },
  { id: 'errands', name: 'Errand Boy', per: 'Buys the best-value helper for you, once a second', max: 1, cost: 3, growth: 1 },
  { id: 'list', name: 'Shopping List', per: 'Buys upgrades for you when they are cheap', max: 1, cost: 5, growth: 1 },
  { id: 'haggle', name: 'Haggling', per: 'Helpers cost 4% less', max: 10, cost: 2, growth: 1.7 },
  { id: 'momentum', name: 'Momentum', per: 'Flow climbs 0.25x higher', max: 3, cost: 2, growth: 2 },
  { id: 'practice', name: 'Sharp Practice', per: 'Drills pay 30% more', max: 6, cost: 2, growth: 1.8 },
  { id: 'gilded', name: 'Gilded', per: 'Golden barrels pay 30% more', max: 3, cost: 3, growth: 1.8 },
  { id: 'season', name: 'Season Pass', per: 'Hold one more ticket', max: 3, cost: 4, growth: 3 },
  { id: 'owl', name: 'Night Owl', per: 'Helpers work 3 more hours while you are away', max: 4, cost: 3, growth: 2.2 },
  { id: 'interest', name: 'Rosette Wall', per: 'Each ribbon is worth 0.5 points more', max: 10, cost: 5, growth: 1.9 },
];

export interface ZoneDef { id: ZoneId; name: string; blurb: string; ribbons: number; mult: number }
export const ZONES: ZoneDef[] = [
  { id: 'backyard', name: 'The Backyard', blurb: 'Where it all began. The fence has seen things.', ribbons: 0, mult: 2 },
  { id: 'fair', name: 'County Fair', blurb: 'They took your picture off the wall of banned players.', ribbons: 3, mult: 4 },
  { id: 'quarry', name: 'Old Quarry', blurb: 'Excellent echo.', ribbons: 100, mult: 8 },
  { id: 'boardwalk', name: 'The Boardwalk', blurb: 'Salt air. Bigger ducks.', ribbons: 1_500, mult: 16 },
  { id: 'moon', name: 'The Moon', blurb: 'One sixth gravity, six times the hang time.', ribbons: 8_000, mult: 32 },
];

/**
 * Side-quest and collection values.
 *
 * Why ribbons cannot run away. A trip pays about tin^ribbonPow (0.22). Tin earned in a run of set length grows about
 * multiplier^(1/(1-a)), where a is how much income gains per tin spent: about 0.7 while new helpers are still arriving
 * (so ^3.3), about 0.1 once only milestones are left (^1.1). The ribbon multiplier is at most ribbons^ribbonSoft (0.55),
 * plus Word of Mouth, ribbons^(ln 1.35 / ln 3 = 0.27), until it is capped. So one trip's haul grows as
 * ribbons^(0.82 * 3.3 * 0.22 = 0.6) early and ribbons^(0.55 * 1.1 * 0.22 = 0.13) late. Both are under 1, so each trip
 * adds less relative to what you hold. Keep ribbonPow * (ribbonSoft + 0.27) * 3.3 below 1 when changing these.
 */
export const TUNE = {
  shotPctBase: 0.003, critBase: 0.03, critMult: 3,
  flowMaxBase: 1.3, flowGrace: 2.5, flowDrain: 14, flowPerHit: 0.035,
  rankPoint: 0.06, collectible: 0.02, achievement: 0.01, masteryPoint: 0.01, ribbon: 0.05,
  ticketEvery: 480, ticketMax: 3, freshHit: 0.6, freshPerMin: 0.08,
  goldenMin: 420, goldenMax: 780, goldenSeconds: 5.5,
  awayHours: 4, awayRate: 0.5,
  ribbonAt: 4e10, ribbonPow: 0.22, ribbonSoft: 0.55,
  /** Fewest ribbons a road trip is offered for. */
  ribbonMin: 5,
  /** Golden barrel boosts, and the most its levels can lengthen them. */
  rushMult: 2.5, rushSec: 10, handsMult: 4, handsSec: 8, goldenLong: 1.5,
  /** Precision levels past this count for a quarter: still worth having, without running away. */
  precisionSoft: 999,
  /** What each point of a hit streak adds. A hit is worth 1 to 2 points, by speed or precision. */
  streakPoint: 0.015,
  /** Each target level past the first lifts all tin, helpers included. */
  targetAll: 0.025,
  /** Each hit on a coin pays this many times a normal hit, by tier. */
  coinPay: [0, 2.9, 8, 20],
  /** Seconds a coin has in all, and what each shot takes off that, hit or miss. */
  coinSeconds: 7, coinShot: 0.35,
  /** Average seconds between balloons and coins, before their levels. */
  balloonEvery: 50, coinEvery: 45,
  /** A burst balloon pays this many hits, then lifts all tin for a while. */
  balloonHits: 5, tailwind: 1.25, tailwindSec: 5,
  /** Seconds between visits of a stop's own enemy, and what beating it pays: hits, or seconds of helpers, whichever is more. */
  localEvery: 55, localHits: 12, localSec: 8,
  /** The first round of the day pays a ticket and this many seconds of helpers, with more for each rank. */
  dailySec: 40, dailyRankSec: 20,
  /** Winning a live race: this much on all tin. Quest races have a boost of their own, and the two multiply. Every win adds an hour. Coming second pays seconds of helpers. */
  champMult: 2, questerMult: 1.5, champSec: 3600, secondSec: 60,
  /** Beating a boss: seconds of helpers (or hits, if more), and this much on the ribbons of the trip for each win, up to a number of wins. */
  bossSec: 400, bossHits: 150, bossRibbons: 0.1, bossWins: 5,
  /** Each boss beaten at least once lifts all tin for good. */
  bossTrophy: 0.2,
  /** Seconds before the next one after a win, and after a defeat, when it can also be called back at once. */
  bossRest: 900, bossSulk: 420,
  /** A boss that wins takes tin: seconds of helpers, but never more than this share of what is there. Beating it gets it all back. */
  bossTakesSec: 90, bossTakes: 0.1,
  windfallSec: 15, questSec: 240, drillSec: 12, drillRankSec: 22,
};
