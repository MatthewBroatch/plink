/**
 * Test saves: codes to paste into Settings > Load code. A simulated casual player really plays up to each point.
 *   npx tsx scripts/saves.ts
 */
import { writeFileSync } from 'node:fs';
import { Game } from '../src/core/game';
import { exportCode, importCode, newState } from '../src/core/state';
import { GUIDE, TIPS } from '../src/content/guide';
import { ZONES } from '../src/content/meta';
import { PROFILES, Player, rngFrom } from './player';

const MOON = ZONES.find((z) => z.id === 'moon')!.ribbons;
const SAVES: { file: string; ready(g: Game): boolean }[] = [
  { file: '1-first-road-trip', ready: (g) => g.s.prestiges === 0 },
  { file: '2-trip-to-the-moon', ready: (g) => g.s.ribbonsEver < MOON && g.s.ribbonsEver + g.ribbonGain() >= MOON },
];

const g = new Game(newState(0)), p = new Player(g, PROFILES.find((x) => x.name === 'casual')!, rngFrom(4));
const go = g.prestige.bind(g);
let next = 0;
g.prestige = () => { // the moment the player decides to leave
  const want = SAVES[next];
  if (want?.ready(g)) {
    const s = structuredClone(g.s);
    // Whoever loads this knows the game: no lessons about things opened long ago. The trip card stays.
    s.seen = [...GUIDE.filter((e) => e.id !== 'trip' && e.ready(g)).map((e) => e.id), ...TIPS.map((t) => t.id)];
    s.savedAt = Date.now(); s.stats.startedAt = s.savedAt - p.t * 1000;
    const code = exportCode(s), back = new Game(importCode(code, Date.now()));
    if (back.ribbonGain() !== g.ribbonGain()) throw new Error('The code does not load back the same');
    writeFileSync(`saves/${want.file}.txt`, code);
    console.log(want.file, `${(p.t / 3600).toFixed(1)} h, ${s.zone}, ${s.ribbonsEver} ribbons + ${g.ribbonGain()}, ${code.length} characters`);
    next++;
  }
  return go();
};
while (next < SAVES.length && p.t < 30 * 3600) p.step();
if (next < SAVES.length) throw new Error(`Never got to ${SAVES[next]!.file}`);
