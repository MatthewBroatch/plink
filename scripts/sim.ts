/**
 * Plays the real rules with simulated people, in parallel, and reports the median over seeds.
 *   npm run sim                     all profiles, 5 seeds, 16 h
 *   npm run sim -- --hours 100      the long curve
 *   npm run sim -- --profile casual --seeds 9 --trips
 *   npm run sim -- --first          the first run, minute by minute
 *   npm run sim -- --quick          players who buy with B, against the one who shops
 */
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { PROFILES, SOURCES, SPEND, YARD_SOURCES, simulate, type Quick, type Result } from './player';
import { GUN_LOOKS } from '../src/content/gun';
import { time } from '../src/core/format';

const arg = (name: string, d: string) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1]! : d; };
const self = fileURLToPath(import.meta.url);

function child(profile: string, hours: number, seed: number, quick: Quick = false): Promise<Result> {
  return new Promise((done, fail) => {
    const c = spawn(process.execPath, ['--import', 'tsx', self, '--one', profile, '--hours', String(hours), '--seed', String(seed), ...(quick ? ['--mode', quick] : [])], { stdio: ['ignore', 'pipe', 'inherit'] });
    let text = '';
    c.stdout.on('data', (d) => (text += d));
    c.on('close', (code) => (code ? fail(new Error(`${profile} seed ${seed} failed`)) : done(JSON.parse(text))));
  });
}

async function pool<T>(jobs: (() => Promise<T>)[], n: number): Promise<T[]> {
  const out: T[] = []; let next = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (next < jobs.length) { const i = next++; out[i] = await jobs[i]!(); } }));
  return out;
}

const median = (xs: (number | undefined | null)[]) => {
  const a = xs.map((x) => x ?? Infinity).sort((p, q) => p - q), m = a.length >> 1;
  return a.length % 2 ? a[m]! : (a[m - 1]! + a[m]!) / 2;
};
const t = (s: number) => (Number.isFinite(s) ? time(s) : 'never');
const x = (n: number, d = 1) => (Number.isFinite(n) ? n.toFixed(d) : '-');

function report(rs: Result[], trips: boolean) {
  const mark = (n: string) => median(rs.map((r) => r.marks[n]));
  const at = (n: number) => median(rs.map((r) => r.trips[n]?.at));
  console.log(`\n=== ${rs[0]!.profile}: median of ${rs.length} seeds, ${rs[0]!.hours} h`);
  console.log(`first helper ${t(mark('helper'))} | first upgrade ${t(mark('upgrade'))} | first drill opens ${t(mark('drill'))} | fishing ${t(mark('fishing'))} | leaves ${t(mark('leaves'))} | fireflies ${t(mark('fireflies'))} | darts ${t(mark('darts'))}`);
  console.log(`longest wait to buy: ${t(median(rs.map((r) => r.gap1)))} in hour 1 (at ${t(median(rs.map((r) => r.gap1At)))}), ${t(median(rs.map((r) => r.gap3)))} in hours 1-3 (at ${t(median(rs.map((r) => r.gap3At)))})`);
  console.log(`first ribbon ${t(mark('ribbon1'))} (with the ribbonMin patch ${t(mark('ribbonMin'))}) | first trip ${t(at(0))} with ${x(median(rs.map((r) => r.trips[0]?.gain)), 0)} ribbons`);
  // Trips that happen inside the first ten hours.
  const n = median(rs.map((r) => r.trips.filter((q) => q.at <= 36000).length));
  const lens: number[] = [], rebuild: string[] = [];
  for (let i = 1; i < Math.floor(n); i++) {
    lens.push(median(rs.map((r) => (r.trips[i] ? r.trips[i]!.at - r.trips[i - 1]!.at : undefined))));
    rebuild.push(x(median(rs.map((r) => r.trips[i - 1]?.rebuild)) / 60, 0));
  }
  console.log(`trips by 10 h: ${x(n, 0)} | later trip lengths (min) ${lens.map((l) => x(l / 60, 0)).join(' ')} | rebuild to the old rate (min) ${rebuild.join(' ')}`);
  // How long it takes to get back to the old rate, against how long the run before took. Below 1 is faster.
  const faster = rs.flatMap((r) => r.trips.slice(0, -1).filter((q) => q.at <= 36000 && q.rebuild !== null).map((q) => q.rebuild! / (q.at - (r.trips[r.trips.indexOf(q) - 1]?.at ?? 0))));
  console.log(`rebuild takes ${x(median(faster), 2)} of the run that set the rate (median)`);
  console.log(`locations: fair on trip ${x(median(rs.map((r) => r.trips.findIndex((q) => q.zone !== 'backyard') + 1)), 0)} | quarry ${t(mark('open:quarry'))} | boardwalk ${t(mark('open:boardwalk'))} | moon ${t(mark('open:moon'))}`);
  console.log(`bosses: first due ${t(mark('boss:backyard'))}, first beaten ${t(mark('trophy'))} | on a trip, minutes until due: ${['fair', 'quarry', 'boardwalk', 'moon'].map((z) => `${z} ${x(median(rs.map((r) => (r.marks[`boss:${z}`]! - r.marks[`zone:${z}`]!) / 60)), 0)}`).join(', ')}`);
  console.log(`active / idle earnings from the same state: ${['0.5', '3', '10'].map((h) => `${h} h ${x(median(rs.map((r) => r.ratio[h])))}x`).join(', ')}`);
  const pct = (f: (r: Result) => number) => `${x(100 * median(rs.map(f)), 0)}%`;
  const of = (split: (r: Result) => Result['split'], keys: typeof SOURCES) => keys.map((k) => `${k} ${pct((r) => split(r)[k] / Math.max(1e-9, keys.reduce((a, q) => a + split(r)[q], 0)))}`).join(' | ');
  console.log(`income, first run:  ${of((r) => r.first, SOURCES)}`);
  console.log(`  yard targets:     ${of((r) => r.first, YARD_SOURCES)}`);
  console.log(`income, first 10 h: ${of((r) => r.split, SOURCES)}`);
  console.log(`  yard targets:     ${of((r) => r.split, YARD_SOURCES)}`);
  console.log(`spent, first run:   ${SPEND.map((k) => `${k} ${pct((r) => r.spendFirst[k])}`).join(' | ')}`);
  console.log(`spent, first 10 h:  ${SPEND.map((k) => `${k} ${pct((r) => r.spend[k])}`).join(' | ')}`);
  console.log(`levels in the first run: ${['15', '30', '60'].map((m) => `${m}m ${Object.keys(rs[0]!.levels[m] ?? {}).map((k) => `${k} ${x(median(rs.map((r) => r.levels[m]?.[k])), 0)}`).join(' ')}`).join(' | ')}`);
  console.log(`longest first-run stretch without a level: ${Object.keys(rs[0]!.ignored).map((k) => `${k} ${t(median(rs.map((r) => r.ignored[k])))}`).join(' | ')}`);
  console.log(`first 15 min: ${median(rs.map((r) => r.yard15))} yard levels, longest stretch without a yard or helper buy ${t(median(rs.map((r) => r.dry15)))} | hit streak adds ${(100 * median(rs.map((r) => r.streak))).toFixed(0)}% once owned`);
  console.log(`to-do hidden for ${t(median(rs.map((r) => r.blank)))} of the first run, while it waits for what it asks`);
  console.log(`unlocks under 45 s apart (seed 1): ${rs[0]!.crowded.map((c) => `${c.a} then ${c.b} ${c.gap}s`).join('; ') || 'none'}`);
  console.log(`popgun looks: ${GUN_LOOKS.slice(1).map((l, i) => `${l.name} (${l.at}) ${t(mark(`gun:${i + 1}`))}`).join(' | ')}`);
  const early = [...new Set(rs.flatMap((r) => r.early.map((e) => e.text)))].map((text) => ({ text, n: rs.filter((r) => r.early.some((e) => e.text === text)).length, wait: median(rs.flatMap((r) => r.early.filter((e) => e.text === text).map((e) => e.wait))) }));
  console.log(`to-dos asked before they were on offer: ${early.filter((e) => e.n * 2 > rs.length).map((e) => `"${e.text}" for ${t(e.wait)}`).join('; ') || 'none'}`);
  const secs = rs[0]!.todos.map((d) => ({ text: d.text, s: median(rs.map((r) => r.todos.find((q) => q.text === d.text)?.secs)), at: median(rs.map((r) => r.todos.find((q) => q.text === d.text)?.at)) })).filter((d) => Number.isFinite(d.s));
  const off = secs.filter((d) => d.s < 20 || d.s > 90);
  console.log(`to-do: reached ${x(median(rs.map((r) => r.todo)), 0)} | tin rewards ${secs.length - off.length}/${secs.length} worth 20-90 s${off.length ? ' | outside: ' + off.map((d) => `"${d.text}" ${x(d.s, 0)}s at ${t(d.at)}`).join('; ') : ''}`);
  console.log(`ranks ${x(median(rs.map((r) => r.ranks)), 0)} | finds ${x(median(rs.map((r) => r.found)), 0)} | mastery ${[0, 1, 2, 3].map((i) => x(median(rs.map((r) => r.mastery[i])), 0)).join('/')} | skills ${[0, 1, 2].map((i) => x(median(rs.map((r) => r.skills[i])), 0)).join('/')}`);
  console.log('curve: ' + rs[0]!.curve.map((c, i) => `${c.h} h: 1e${x(median(rs.map((r) => r.curve[i]?.life)))} tin, ${x(median(rs.map((r) => r.curve[i]?.ribbons)), 0)} ribbons, ${x(median(rs.map((r) => r.curve[i]?.trips)), 0)} trips`).join('\n       '));
  if (process.argv.includes('--first')) timeline(rs);
  if (process.argv.includes('--todos')) for (const d of rs[0]!.todos) { const all = rs.map((r) => r.todos.find((q) => q.text === d.text)); console.log(`   ${t(median(all.map((q) => q?.at))).padStart(8)}  ${x(median(all.map((q) => q?.secs)), 0).padStart(4)} s  ${d.text}`); }
  if (trips) for (const q of rs[0]!.trips.slice(0, 30)) console.log(`   ${t(q.at).padStart(8)}  +${q.gain} = ${q.ever} (${q.zone}), rebuild ${q.rebuild === null ? '-' : t(q.rebuild)}`);
}

/** The new things of a first run, in the order a casual player should meet them. */
const NEW: [string, string][] = [
  ['target:can', 'Cans arrive'], ['popgun', 'First popgun level'], ['target:plate', 'Bullseyes arrive'], ['helper', 'First kid hired'], ['drill', 'Six Pack on offer'], ['drilled', 'First drill run'],
  ['gnome', 'First garden gnome'], ['upgrade', 'First upgrade'], ['target:balloon', 'Balloon arrives'], ['pop', 'First balloon burst'], ['target:golden', 'Golden barrel arrives'],
  ['barrelShot', 'First barrel shot'], ['fishing', 'Fishing on offer'], ['quested', 'First side quest'], ['target:coin', 'Coins arrive'], ['coinShot', 'First coin shot'],
  ['l3:can', 'Cans level 3'], ['l3:plate', 'Bullseyes level 3'], ['l3:balloon', 'Balloon level 3'], ['l3:golden', 'Barrel level 3'], ['l3:coin', 'Coins level 3'],
  ['gun:1', 'Popgun look 1'], ['gun:2', 'Popgun look 2'], ['gun:3', 'Popgun look 3'], ['ribbon1', 'First ribbon on offer'], ['zone:fair', 'First road trip'],
];
function timeline(rs: Result[]) {
  const rows = NEW.map(([k, name]) => ({ name, at: median(rs.map((r) => r.marks[k])) })).sort((a, b) => a.at - b.at);
  console.log('first run:');
  for (const r of rows) console.log(`  ${t(r.at).padStart(8)}  ${r.name}`);
}

/** The B-key player against the one who shops: how much longer each thing takes. */
function compare(shop: Result[], b: Result[], how: string) {
  console.log(`\n=== ${shop[0]!.profile}: B key ${how} against shopping, median of ${b.length} seeds (time taken, 1.00 = the same)`);
  const row = (name: string, f: (r: Result) => number | undefined) => {
    const s = median(shop.map(f)), q = median(b.map(f));
    console.log(`  ${name.padEnd(16)} shop ${t(s).padStart(8)}   B ${t(q).padStart(8)}   ${x(q / s, 2)}`);
  };
  for (const m of ['tennis', 'scarecrow', 'grandma', 'crow']) row(`first ${m}`, (r) => r.marks[m]);
  row('first trip', (r) => r.trips[0]?.at); row('trip 3', (r) => r.trips[2]?.at); row('trip 6', (r) => r.trips[5]?.at);
  row('Old Quarry', (r) => r.marks['open:quarry']); row('Boardwalk', (r) => r.marks['open:boardwalk']);
  console.log(`  longest stretch B did nothing while a good buy was affordable: ${t(median(b.map((r) => r.stuck)))} (worst seed ${t(Math.max(...b.map((r) => r.stuck)))})`);
}

async function main() {
  const hours = +arg('hours', '16');
  const one = arg('one', '');
  const quick = process.argv.includes('--quick'), mode = (arg('mode', '') || false) as Quick;
  if (one) { process.stdout.write(JSON.stringify(simulate(PROFILES.find((p) => p.name === one)!, hours, +arg('seed', '1'), 10, mode))); return; }
  const only = arg('profile', ''), seeds = +arg('seeds', '5');
  const who = PROFILES.filter((p) => !only || p.name === only);
  const started = Date.now();
  if (quick) {
    const modes: Quick[] = [false, 'perk', 'start'];
    const rs = await pool(who.flatMap((p) => Array.from({ length: seeds }, (_, i) => modes.map((m) => () => child(p.name, hours, i + 1, m))).flat()), Math.max(1, availableParallelism() - 2));
    for (const p of who) {
      const of = (k: number) => rs.filter((r, i) => r.profile === p.name && i % 3 === k);
      compare(of(0), of(1), 'once Quick Hands is bought');
      compare(of(0), of(2), 'from the first second');
    }
    console.log(`\n${((Date.now() - started) / 1000).toFixed(0)} s`);
    return;
  }
  const all = await pool(who.flatMap((p) => Array.from({ length: seeds }, (_, i) => () => child(p.name, hours, i + 1))), Math.max(1, availableParallelism() - 2));
  for (const p of who) report(all.filter((r) => r.profile === p.name), process.argv.includes('--trips'));
  console.log(`\n${((Date.now() - started) / 1000).toFixed(0)} s`);
}
main();
