import { BOSSES } from './bosses';
import { LOCALS } from './locals';
import type { Game } from '../core/game';
import { HELPERS } from './helpers';
import { fmt } from '../core/format';
import { QUEST_DEFS } from './meta';

/** The to-do list on the fridge: the tutorial, then a guide to the next good thing. */
export interface Todo { text: string; done(g: Game): boolean; /** Not shown until this holds. */ ready?(g: Game): boolean; at?(g: Game): [number, number]; tin?: number; tickets?: number }
const own = (id: string, n: number) => ({ done: (g: Game) => g.owned(id) >= n, at: (g: Game): [number, number] => [g.owned(id), n] });
const rank = (n: number) => ({ done: (g: Game) => g.rankPoints() >= n, at: (g: Game): [number, number] => [g.rankPoints(), n] });

export const TODOS: Todo[] = [
  { text: 'Shoot 10 cans off the fence', done: (g) => g.s.stats.hits >= 10, at: (g) => [g.s.stats.hits, 10], tin: 15 },
  { text: 'Swap your twig for a popgun', done: (g) => g.s.rig >= 1, at: (g) => [g.s.rig, 1], tin: 20 },
  { text: 'Hit 3 bullseyes in the middle', ready: (g) => g.target('plate') > 0, done: (g) => g.s.stats.bulls >= 3, at: (g) => [g.s.stats.bulls, 3], tin: 200 },
  { text: 'Hire the kid next door', ready: (g) => g.helpersOpen(), ...own('kid', 1), tin: 150 },
  { text: 'Hire 5 kids', ...own('kid', 5), tin: 200 },
  { text: 'Buy any upgrade from the shop', done: (g) => g.s.upgrades.length > 0, tin: 400 },
  { text: 'Hire a garden gnome', ...own('gnome', 1), tin: 250 },
  { text: 'Run your first drill: Six Pack', ready: (g) => g.drillOpen('sixpack'), done: (g) => !!g.s.drills.sixpack, tin: 2000 },
  { text: 'Burst the balloon: hold fire on it', ready: (g) => g.target('balloon') > 0, done: (g) => g.s.stats.pops >= 1, tin: 4000 },
  { text: 'Hire 10 gnomes for a doubled output', ...own('gnome', 10), tin: 5000 },
  { text: 'Bring any target to level 4', done: (g) => Object.values(g.s.targets).some((n) => n >= 4), at: (g) => [Math.max(...Object.values(g.s.targets)), 4], tin: 9000 },
  { text: 'Hire 5 tennis ball machines', ...own('tennis', 5), tin: 54000 },
  { text: 'Go fishing', ready: (g) => g.questOpen('fishing'), done: (g) => g.s.quests.fishing.plays > 0, tickets: 1 },
  { text: 'Build something in the Shed', ready: (g) => Object.values(g.s.quests).some((q) => q.plays > 0), done: (g) => Object.keys(g.s.shed).length > 0, tin: 480000 },
  { text: 'Reach 4 rank points across your drills', ...rank(4), tin: 8.8e6 },
  { text: 'Hit coins 5 times', ready: (g) => g.target('coin') > 0, done: (g) => g.s.stats.coins >= 5, at: (g) => [g.s.stats.coins, 5], tin: 2_200_000 },
  { text: 'Clear the garden with the leaf blower', ready: (g) => g.questOpen('leaves'), done: (g) => g.s.quests.leaves.plays > 0, tickets: 1 },
  { text: 'Hire 10 scarecrows', ...own('scarecrow', 10), tin: 1.6e7 },
  { text: 'Catch fireflies', ready: (g) => g.questOpen('fireflies'), done: (g) => g.s.quests.fireflies.plays > 0, tickets: 1 },
  { text: 'Reach 8 rank points', ...rank(8), tin: 1.3e8 },
  { text: 'Shoot the golden barrel', ready: (g) => g.target('golden') > 0, done: (g) => g.s.stats.golden > 0, tin: 1.3e8 },
  { text: 'Throw some darts', ready: (g) => g.questOpen('darts'), done: (g) => g.s.quests.darts.plays > 0, tickets: 1 },
  { text: 'Reach 12 rank points', ...rank(12), tickets: 2 },
  { text: 'Hire 35 grandmas', ...own('grandma', 35), tin: 2.5e9 },
  { text: 'Find 12 different collectibles', done: (g) => g.collected() >= 12, at: (g) => [g.collected(), 12], tin: 2.5e9 },
  { text: 'Beat the boss of the backyard', ready: (g) => g.bossDue() || g.trophies() > 0 || g.s.prestiges > 0, done: (g) => g.trophies() > 0 || g.s.prestiges > 0, tickets: 2 },
  { text: 'Take your first road trip', ready: (g) => g.ribbonGain() > 0, done: (g) => g.s.prestiges >= 1, tickets: 2 },
  { text: 'Buy a perk with your ribbons', done: (g) => Object.keys(g.s.perks).length > 0, tickets: 1 },
  { text: 'Take the show to the Old Quarry', done: (g) => g.s.zone === 'quarry', tickets: 2 },
  { text: 'Launch a backyard satellite', ...own('satellite', 1), tickets: 2 },
  { text: 'Plink on the Moon', done: (g) => g.s.zone === 'moon', tickets: 3 },
  { text: 'Win Gold in any drill', done: (g) => Object.values(g.s.drills).some((d) => d!.rank >= 4), tickets: 3 },
  { text: 'Earn Deadeye in any drill', done: (g) => Object.values(g.s.drills).some((d) => d!.rank === 5), tickets: 3 },
];

export interface Achievement { id: string; name: string; text: string; done(g: Game): boolean }
const n = (id: string, name: string, text: string, done: (g: Game) => boolean): Achievement => ({ id, name, text, done });
export const ACHIEVEMENTS: Achievement[] = [
  ...([[100, 'Warming Up'], [1000, 'Tin Ear'], [5000, 'Fence Menace'], [25000, 'Scrap Magnate'], [100000, 'Extinction Event']] as const)
    .map(([k, t]) => n(`hits${k}`, t, `Hit ${k.toLocaleString('en')} targets`, (g) => g.s.stats.hits >= k)),
  ...([[50, 'On the Nose'], [500, 'Bully'], [5000, 'Centre of Attention']] as const)
    .map(([k, t]) => n(`bulls${k}`, t, `Hit ${k.toLocaleString('en')} bullseyes dead centre`, (g) => g.s.stats.bulls >= k)),
  ...([[60, 'Steady Now'], [1200, 'Glued'], [7200, 'Shadow']] as const)
    .map(([k, t]) => n(`track${k}`, t, `Stay on moving targets for ${k / 60} minutes in total`, (g) => g.s.stats.trackSec >= k)),
  ...([[1, 'Glint'], [25, 'Gold Fever'], [200, 'Midas Trigger']] as const)
    .map(([k, t]) => n(`gold${k}`, t, `Shoot ${k} golden ${k === 1 ? 'barrel' : 'barrels'}`, (g) => g.s.stats.golden >= k)),
  ...([[10, 'Bucket List'], [100, 'Under Pressure'], [500, 'High Water Mark']] as const)
    .map(([k, t]) => n(`pops${k}`, t, `Burst ${k} balloons`, (g) => g.s.stats.pops >= k)),
  ...LOCALS.map((l) => n(`beat-${l.id}`, l.award, `Beat ${l.title.replace('The', 'the')}`, (g) => g.s.seen.includes(`beat-${l.id}`))),
  ...([[25, 'Local Hero'], [250, 'Banned from Every Stop']] as const)
    .map(([k, t]) => n(`locals${k}`, t, `Beat ${k} enemies on the road`, (g) => g.s.stats.locals >= k)),
  ...([[1, 'Punctual'], [7, 'Part of the Furniture'], [30, 'Set Your Watch by Them']] as const)
    .map(([k, t]) => n(`daily${k}`, t, `Play today’s round on ${k} ${k === 1 ? 'day' : 'different days'}`, (g) => g.s.daily.days >= k)),
  ...([[1, 'Fair and Square'], [10, 'Do You Practise?'], [50, 'Local Legend']] as const)
    .map(([k, t]) => n(`live${k}`, t, `Win ${k} live ${k === 1 ? 'race' : 'races'}`, (g) => g.s.live.wins >= k)),
  ...([[1, 'Jack of All Trades'], [10, 'Good at Everything'], [50, 'Insufferable']] as const)
    .map(([k, t]) => n(`liveq${k}`, t, `Win ${k} live quest ${k === 1 ? 'race' : 'races'}`, (g) => g.s.liveQuests.wins >= k)),
  ...BOSSES.map((b) => n(`boss-${b.id}`, b.award, `Beat ${b.title.replace(/^The/, 'the')}`, (g) => !!g.s.boss.beaten[b.id])),
  ...([[10, 'Head Hunter'], [50, 'Final Boss']] as const)
    .map(([k, t]) => n(`bosses${k}`, t, `Beat ${k} bosses`, (g) => Object.values(g.s.boss.beaten).reduce((a, x) => a + x, 0) >= k)),
  n('boss-run', 'Clean Sweep', 'Beat five bosses on one road trip', (g) => g.s.boss.run >= 5),
  n('rival', 'No Hard Feelings', 'Beat a friend’s challenge', (g) => g.s.daily.wins >= 1),
  ...([[25, 'Finders Keepers'], [500, 'Coin Collector'], [3000, 'Mint Condition']] as const)
    .map(([k, t]) => n(`coins${k}`, t, `Hit coins ${k.toLocaleString('en')} times`, (g) => g.s.stats.coins >= k)),
  ...([[1e4, 'Pocket Change'], [1e6, 'Tin Millionaire'], [1e9, 'Tin Billionaire'], [1e12, 'Tin Tycoon'], [1e15, 'Tin Pan Galaxy'], [1e18, 'Heat Death by Can']] as const)
    .map(([k, t]) => n(`tin${k}`, t, `Earn ${fmt(k)} tin in total`, (g) => g.s.lifeTin >= k)),
  ...HELPERS.map((h) => n(`fifty-${h.id}`, `${h.name}: Fifty`, `Have 50 ${h.plural.toLowerCase()}`, (g) => g.owned(h.id) >= 50)),
  ...([[3, 'Bronze Age'], [10, 'Marksman'], [20, 'Sharpshooter'], [30, 'Perfect Ten, Three Times']] as const)
    .map(([k, t]) => n(`rank${k}`, t, `Reach ${k} rank points`, (g) => g.rankPoints() >= k)),
  n('react', 'Before You Knew It', 'React in under 220 ms, on median, in Quick Draw', (g) => (g.s.drills.quickdraw?.bestReaction ?? 9999) < 220),
  n('flow', 'In the Zone', 'Fill the Flow meter', (g) => g.s.flow >= 0.995),
  ...QUEST_DEFS.map((q) => n(`q-${q.id}`, `${q.name}: Regular`, `Reach mastery 10 in ${q.name}`, (g) => g.mastery(q.id) >= 10)),
  ...QUEST_DEFS.map((q) => n(`q90-${q.id}`, `${q.name}: Show-off`, `Score 90 in ${q.name}`, (g) => g.s.quests[q.id].best >= 90)),
  ...([[5, 'Shoebox'], [15, 'Display Cabinet'], [30, 'Small Museum']] as const)
    .map(([k, t]) => n(`found${k}`, t, `Find ${k} different collectibles`, (g) => g.collected() >= k)),
  ...([[1, 'On the Road'], [5, 'Regulars at the Services'], [20, 'No Fixed Address']] as const)
    .map(([k, t]) => n(`trip${k}`, t, `Take ${k} road ${k === 1 ? 'trip' : 'trips'}`, (g) => g.s.prestiges >= k)),
];
