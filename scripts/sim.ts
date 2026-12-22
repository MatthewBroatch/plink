/**
 * Plays the real rules with simulated people, in parallel, and reports the median over seeds.
 *   npm run sim                     all profiles, 5 seeds, 16 h
 *   npm run sim -- --hours 100      the long curve
 *   npm run sim -- --profile casual --seeds 9 --trips
 */
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { PROFILES, SOURCES, simulate, type Result } from './player';
import { time } from '../src/core/format';

const arg = (name: string, d: string) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1]! : d; };
const self = fileURLToPath(import.meta.url);

function child(profile: string, hours: number, seed: number): Promise<Result> {
  return new Promise((done, fail) => {
    const c = spawn(process.execPath, ['--import', 'tsx', self, '--one', profile, '--hours', String(hours), '--seed', String(seed)], { stdio: ['ignore', 'pipe', 'inherit'] });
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
  console.log(`active / idle earnings from the same state: ${['0.5', '3', '10'].map((h) => `${h} h ${x(median(rs.map((r) => r.ratio[h])))}x`).join(', ')}`);
  const share = SOURCES.map((k) => `${k} ${x(100 * median(rs.map((r) => r.split[k] / SOURCES.reduce((a, s) => a + r.split[s], 0))), 0)}%`);
  console.log(`income, first 10 h: ${share.join(' | ')}`);
  const secs = rs[0]!.todos.map((d) => ({ text: d.text, s: median(rs.map((r) => r.todos.find((q) => q.text === d.text)?.secs)), at: median(rs.map((r) => r.todos.find((q) => q.text === d.text)?.at)) })).filter((d) => Number.isFinite(d.s));
  const off = secs.filter((d) => d.s < 20 || d.s > 90);
  console.log(`to-do: reached ${x(median(rs.map((r) => r.todo)), 0)} | tin rewards ${secs.length - off.length}/${secs.length} worth 20-90 s${off.length ? ' | outside: ' + off.map((d) => `"${d.text}" ${x(d.s, 0)}s at ${t(d.at)}`).join('; ') : ''}`);
  console.log(`ranks ${x(median(rs.map((r) => r.ranks)), 0)} | finds ${x(median(rs.map((r) => r.found)), 0)} | mastery ${[0, 1, 2, 3].map((i) => x(median(rs.map((r) => r.mastery[i])), 0)).join('/')} | skills ${[0, 1, 2].map((i) => x(median(rs.map((r) => r.skills[i])), 0)).join('/')}`);
  console.log('curve: ' + rs[0]!.curve.map((c, i) => `${c.h} h: 1e${x(median(rs.map((r) => r.curve[i]?.life)))} tin, ${x(median(rs.map((r) => r.curve[i]?.ribbons)), 0)} ribbons, ${x(median(rs.map((r) => r.curve[i]?.trips)), 0)} trips`).join('\n       '));
  if (process.argv.includes('--todos')) for (const d of rs[0]!.todos) { const all = rs.map((r) => r.todos.find((q) => q.text === d.text)); console.log(`   ${t(median(all.map((q) => q?.at))).padStart(8)}  ${x(median(all.map((q) => q?.secs)), 0).padStart(4)} s  ${d.text}`); }
  if (trips) for (const q of rs[0]!.trips.slice(0, 30)) console.log(`   ${t(q.at).padStart(8)}  +${q.gain} = ${q.ever} (${q.zone}), rebuild ${q.rebuild === null ? '-' : t(q.rebuild)}`);
}

async function main() {
  const hours = +arg('hours', '16');
  const one = arg('one', '');
  if (one) { process.stdout.write(JSON.stringify(simulate(PROFILES.find((p) => p.name === one)!, hours, +arg('seed', '1')))); return; }
  const only = arg('profile', ''), seeds = +arg('seeds', '5');
  const who = PROFILES.filter((p) => !only || p.name === only);
  const started = Date.now();
  const all = await pool(who.flatMap((p) => Array.from({ length: seeds }, (_, i) => () => child(p.name, hours, i + 1))), Math.max(1, availableParallelism() - 1));
  for (const p of who) report(all.filter((r) => r.profile === p.name), process.argv.includes('--trips'));
  console.log(`\n${((Date.now() - started) / 1000).toFixed(0)} s`);
}
main();
