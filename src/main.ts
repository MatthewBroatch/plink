import '@fontsource/bowlby-one/latin-400.css';
import '@fontsource-variable/figtree/wght.css';
import './ui/style.css';
import type { DrillDef, GameState, QuestHandle, QuestId, RangeApi } from './core/types';
import { Game } from './core/game';
import { deserialize, importCode, newState, serialize } from './core/state';
import { fmt, setNotation } from './core/format';
import { TUNE } from './content/meta';
import { DRILLS } from './content/drills';
import { createSfx } from './audio/sfx';
import { createApp } from './ui/app';
import { createRange } from './range';
import { QUESTS } from './quests';

const KEY = 'plink.save';
type Hot = { ready?: (f: (d: unknown) => void) => void; data?: unknown; snapshot(f: () => unknown): void };
const hot = (window as unknown as { claude?: { hot?: Hot } }).claude?.hot;

function load(handed: unknown): GameState {
  const now = Date.now();
  let best = newState(now), got = false;
  const consider = (json: string) => {
    try { const s = deserialize(json, now); if (!got || s.savedAt > best.savedAt) { best = s; got = true; } } catch { /* unreadable: keep looking */ }
  };
  const h = (handed as { save?: unknown } | null | undefined)?.save;
  if (typeof h === 'string') consider(h);
  try { const l = localStorage.getItem(KEY); if (l) consider(l); } catch { /* storage blocked */ }
  if (!got && matchMedia('(prefers-reduced-motion: reduce)').matches) best.settings.reducedMotion = true;
  return best;
}

function boot(handed: unknown) {
  const game = new Game(load(handed));
  const sfx = createSfx(() => game.s.settings.master);
  for (const t of ['pointerdown', 'keydown']) addEventListener(t, () => sfx.resume(), { capture: true });
  setNotation(game.s.settings.notation);

  let drill: DrillDef | null = null, quest: QuestHandle | null = null, saving = true;
  const save = () => {
    if (!saving) return;
    game.s.savedAt = Date.now();
    try { localStorage.setItem(KEY, serialize(game.s)); } catch { /* storage blocked: the save code still works */ }
  };
  const restart = () => { saving = false; location.reload(); };

  const app = createApp(document.getElementById('app')!, game, sfx, {
    startDrill(d) {
      if (drill || quest) return;
      drill = d; app.focus(true);
      range.startDrill(d);
    },
    startQuest(id, practice) {
      if (drill || quest) return;
      if (!practice && !game.startQuest(id)) return;
      runQuest(id, practice);
    },
    settingsChanged() { setNotation(game.s.settings.notation); range.applySettings(); save(); },
    importSave(code) {
      const s = importCode(code, Date.now());
      game.s = s; save(); restart();
    },
    wipe() { saving = false; try { localStorage.removeItem(KEY); } catch { /* nothing stored */ } hot?.snapshot(() => null); location.reload(); },
  });

  const api: RangeApi = {
    settings: () => game.s.settings, sfx, zone: () => game.s.zone, helpers: () => game.s.helpers, flow: () => game.s.flow,
    hit: (r) => game.hit(r), miss: () => game.miss(), track: (dt, on) => game.track(dt, on),
    golden() { return game.golden(); },
    drillFinished(r) { const d = drill!; drill = null; app.focus(false); app.drillResult(d, r, game.finishDrill(r)); save(); },
    drillAborted() { drill = null; app.focus(false); },
    pointerLockChanged: (l) => app.locked(l),
  };
  const range = createRange(app.range, api);

  function runQuest(id: QuestId, practice: boolean) {
    if (document.pointerLockElement) document.exitPointerLock();
    range.setPaused(true);
    const end = () => { quest?.dispose(); quest = null; app.closeQuest(); sfx.loop('blower', 0); sfx.loop('reel', 0); range.setPaused(false); };
    const host = app.openQuest(id, () => { if (!practice) game.s.tickets++; end(); }); // leaving early gives the ticket back
    quest = QUESTS[id].mount(host, {
      settings: () => game.s.settings, sfx, mastery: game.mastery(id), practice,
      finish(r) { end(); app.questResult(id, r, practice ? null : game.finishQuest(id, r)); save(); },
    });
  }

  game.on((e) => {
    if (e.t === 'golden') {
      if (document.hidden || drill || quest) game.s.goldenIn = 8; // wait until the player can see it
      else range.spawnGolden(TUNE.goldenSeconds);
    }
    if (e.t === 'zone') range.setZone(e.id);
    if (e.t === 'helpers') range.refreshHelpers();
  });

  // ---------- Time ----------
  let last = Date.now(), uiIn = 0, saveIn = 10;
  function advance() {
    const now = Date.now();
    let dt = Math.max(0, (now - last) / 1000);
    last = now;
    if (dt > 120) { app.away(game.away(dt)); return 0; }
    const all = dt;
    while (dt > 0) { const step = Math.min(dt, 0.5); game.tick(step); dt -= step; }
    return all;
  }
  const gap = (Date.now() - game.s.savedAt) / 1000;
  if (gap > 30) { const r = game.away(gap); if (gap > 60) app.away(r); }

  function frame() {
    const dt = advance();
    app.frame();
    if ((uiIn -= dt) <= 0) { uiIn = 0.1; app.tick(); }
    if ((saveIn -= dt) <= 0) { saveIn = 10; save(); }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  setInterval(() => { if (document.hidden) { advance(); document.title = `${fmt(game.s.tin)} tin · PLINK`; } }, 1000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); quest?.setPaused(true); } else { document.title = 'PLINK'; quest?.setPaused(false); } });
  addEventListener('pagehide', save);
  addEventListener('storage', (e) => {
    if (e.key !== KEY || !saving || !e.newValue) return;
    saving = false; // the newest tab owns the save
    app.toast('Open in another tab', 'This one has stopped saving. Reload it to take over.');
  });
  addEventListener('keydown', (e) => {
    if (drill || quest || app.dialogOpen() || e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA/.test((e.target as HTMLElement).tagName)) return;
    const t = (['shop', 'drills', 'quests', 'shed', 'trip', 'almanac'] as const)[+e.key - 1];
    if (t) app.show(t);
  });
  hot?.snapshot(() => ({ save: serialize(Object.assign(game.s, { savedAt: Date.now() })) }));

  if (import.meta.env.DEV) Object.assign(window, { plink: { game, app, range, DRILLS } });
}
if (hot?.ready) hot.ready(boot); else boot(hot?.data);
