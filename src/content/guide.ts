import type { Game } from '../core/game';
import type { DrillId, QuestId } from '../core/types';
import { DRILLS } from './drills';
import { TARGETS } from './targets';
import { DRILL_UNLOCK, QUEST_DEFS, SHED } from './meta';
import { fmt } from '../core/format';

/** One card per new thing. It waits on screen until the player opens it, so nobody has to notice a toast mid-aim. */
export interface GuideEntry {
  id: string;
  go: { t: 'drill'; id: DrillId } | { t: 'quest'; id: QuestId } | { t: 'tab'; id: 'shed' | 'trip' };
  title: string; kind: string; lines(g: Game): string[]; gain: string; button: string;
  ready(g: Game): boolean;
  /** Already used, so no introduction needed. */
  done(g: Game): boolean;
}

const DRILL_TEXT: Record<DrillId, string[]> = {
  sixpack: ['Drills are short timed tests of one skill. This one is speed: three cans are always up, and every hit brings another.', 'Your score earns a rank, from Rust up to Deadeye.'],
  caps: ['This one is precision. Bottle caps are tiny and come one at a time.', 'A miss costs points, so be sure before you fire.'],
  balloon: ['This one is tracking. Hold fire and stay on the balloon while it dodges.', 'Only time on target scores.'],
  quickdraw: ['One target, after a wait you cannot predict. Fire the moment you see it.', 'Fire early and you lose points.'],
  ducks: ['Three rows of wooden ducks, at three speeds.', 'Change rows between hits for a bonus.'],
  fullyard: ['Forty-five seconds of everything at once: cans, caps, balloons.', 'This is the exam. Warm up first.'],
};
const QUEST_TEXT: Record<QuestId, string[]> = {
  fishing: ['Side quests are a change of scene, and a different kind of aim. Cast just ahead of a shadow, then hold to reel and keep the ring on the fish. Ease off when it bolts, or the line snaps.', 'A go costs one ticket. A new ticket prints every few minutes, and practice is always free.'],
  leaves: ['Steer the blower and herd the leaves onto the tarp.', 'Stay off the flower beds, and let the cat sleep.'],
  fireflies: ['Click fireflies while they are lit. The same colour in a row makes a chain.', 'Leave the wasps alone.'],
  darts: ['Your hand sways. Hold to steady it, let go to throw at whatever they call.', 'Hold too long and you run out of breath.'],
};
const QUEST_GAIN: Record<QuestId, string> = {
  fishing: 'Fish build things in the Shed that you never lose.', leaves: 'Mulch for the Shed, and odd things hidden in the piles.',
  fireflies: 'Glow for the Shed, and rarer lights as you improve.', darts: 'Chalk for the Shed, and trophies from behind the bar.',
};

const drill = (id: DrillId): GuideEntry => {
  const d = DRILLS.find((x) => x.id === id)!;
  return {
    id: `drill-${id}`, go: { t: 'drill', id }, title: d.name, kind: 'New drill', lines: () => DRILL_TEXT[id], button: 'Start the drill',
    gain: id === 'sixpack' ? 'Every rank raises all tin by 6%, for good. The run pays too.' : 'Five more ranks to win: up to 30% more tin, for good.',
    ready: (g) => g.drillOpen(id), done: (g) => !!g.s.drills[id],
  };
};
const quest = (id: QuestId): GuideEntry => ({
  id: `quest-${id}`, go: { t: 'quest', id }, title: QUEST_DEFS.find((q) => q.id === id)!.name, kind: 'New side quest', lines: () => QUEST_TEXT[id], gain: QUEST_GAIN[id], button: 'Use a ticket',
  ready: (g) => g.questOpen(id), done: (g) => g.s.quests[id].plays > 0,
});

/** In the order they should be explained when several wait at once. */
export const GUIDE: GuideEntry[] = [
  drill('sixpack'), quest('fishing'),
  {
    id: 'shed', go: { t: 'tab', id: 'shed' }, title: 'The Shed', kind: 'Something to build', button: 'Open the Shed',
    lines: () => ['You have enough to build something. The Shed turns fish, mulch, glow and chalk into upgrades.', 'Each side quest brings home a different one.'],
    gain: 'Whatever you build here is yours for good, even after a road trip.',
    ready: (g) => SHED.some((d) => g.canShed(d.id)), done: (g) => Object.keys(g.s.shed).length > 0,
  },
  {
    id: 'trip', go: { t: 'tab', id: 'trip' }, title: 'A road trip', kind: 'Ready to go', button: 'Look at the trip',
    lines: (g) => [`You could pack up now and win ${fmt(g.ribbonGain())} blue ribbons. You would start again somewhere better, without your tin, helpers or upgrades.`, 'You keep your aim, ranks, Shed and finds. Wait longer and you win more ribbons.'],
    gain: 'Ribbons raise all tin for good, and buy perks.',
    ready: (g) => g.ribbonGain() > 0, done: (g) => g.s.prestiges > 0,
  },
  ...(['caps', 'balloon', 'quickdraw', 'ducks', 'fullyard'] as const).map(drill),
  ...(['leaves', 'fireflies', 'darts'] as const).map(quest),
];
export const waiting = (g: Game) => GUIDE.filter((e) => !g.s.seen.includes(e.id) && e.ready(g) && !e.done(g));

/** What opens next, with progress on a log scale: tin grows by multiples, so a plain bar would sit near empty and then jump. */
export function nextUp(g: Game): { name: string; have: number; need: number; at: number } | null {
  const gates = [
    ...TARGETS.filter((t, i) => i > 0 && !g.target(t.id)).map((t) => ({ name: 'a new enemy', need: t.open, have: g.s.lifeTin })),
    ...DRILLS.filter((d) => !g.drillOpen(d.id)).map((d) => ({ name: d.name, need: DRILL_UNLOCK[d.id], have: g.s.lifeTin })),
    ...QUEST_DEFS.filter((q) => !g.questOpen(q.id)).map((q) => ({ name: q.name, need: q.unlock, have: g.s.lifeTin })),
    ...(g.s.prestiges === 0 && g.ribbonGain() === 0 ? [{ name: 'Road trip', need: g.ribbonNextAt(), have: g.s.runTin }] : []),
  ].sort((a, b) => a.need - b.need);
  const n = gates[0];
  if (!n) return null;
  const from = Math.max(1, ...[...TARGETS.map((t) => t.open), ...Object.values(DRILL_UNLOCK), ...QUEST_DEFS.map((q) => q.unlock)].filter((x) => x < n.need));
  return { ...n, at: gateProgress(n.have, n.need, from) };
}
export const gateProgress = (have: number, need: number, from = 1) => Math.max(0, Math.min(1, Math.log(Math.max(have, from) / from) / Math.log(need / from)));

/** One-line lessons shown once, in passing. They never stop play. */
/** Playing with a captured mouse, so keys are the way to the shop. Never on a phone. */
const fps = (g: Game) => g.s.settings.aimMode === 'fps' && !(typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches);
export const TIPS: { id: string; when(g: Game): boolean; text(g: Game): string }[] = [
  { id: 'tip-shop', when: (g) => g.s.tin >= g.rigCost() && g.s.rig === 0 && !g.s.prestiges, text: (g) => fps(g) ? 'You can afford something better than a twig. Press E for the shop.' : 'You can afford something better than a twig. It is in the shop.' },
  { id: 'tip-helpers', when: (g) => g.helpersOpen() && g.owned('kid') === 0 && !g.s.prestiges, text: () => 'The kid next door saw that and wants a job. Look under Helpers in the shop.' },
  { id: 'tip-flow', when: (g) => g.s.stats.hits >= 40 && g.s.stats.hits < 400, text: () => 'That is Flow. Keep hitting things and it multiplies all your tin.' },
  { id: 'tip-plate', when: (g) => g.target('plate') > 0 && g.s.stats.bulls < 5, text: () => 'Bullseyes hang on the washing line. The middle pays best.' },
  { id: 'tip-balloon', when: (g) => g.target('balloon') > 0 && g.s.stats.pops < 1, text: () => 'When the balloon drifts in, hold fire on it until it bursts.' },
  { id: 'tip-golden', when: (g) => g.target('golden') > 0 && g.s.stats.golden < 1, text: () => 'A golden barrel is on its way. Do not let it roll past.' },
  { id: 'tip-coins', when: (g) => g.target('coin') > 0 && g.s.stats.coins < 1, text: () => 'Keep hitting the coin. It jumps each time, and every shot costs it time.' },
  { id: 'tip-hold', when: (g) => g.perk('hold') > 0, text: (g) => fps(g) ? 'Shopping Spree: hold B and it keeps buying.' : 'Shopping Spree: hold the buy button and it keeps buying.' },
  { id: 'tip-quick', when: (g) => g.perk('quick') > 0, text: (g) => fps(g) ? 'Quick Hands: press B to buy the best thing you can afford.' : 'Quick Hands: the button by the shop buys the best thing you can afford.' },
];
