import '@fontsource/bowlby-one/latin-400.css';
import '@fontsource-variable/figtree/wght.css';
import './ui/style.css';
import type { DrillDef, GameState, QuestCtx, QuestHandle, QuestId, RangeApi } from './core/types';
import { Game } from './core/game';
import { deserialize, importCode, newState, serialize } from './core/state';
import { fmt, setNotation } from './core/format';
import { TUNE } from './content/meta';
import { TARGET } from './content/targets';
import { DRILLS } from './content/drills';
import { createSfx } from './audio/sfx';
import { createApp } from './ui/app';
import { createRange } from './range';
import { QUESTS } from './quests';
import { codeIn, dayOf, readChallenge, type RoundSpec } from './core/round';
import { countable, createCounts, refused } from './counts';
import { createLive, liveOn } from './live/client';
import { QUEST_RACE_LEVEL, QUEST_RACE_SECONDS, questOf, raceOf, roomIn } from './live/protocol';
import type { BossDef } from './content/bosses';
import { mayMoveIn, movedIn } from './site';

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
  const moved = movedIn(location.hash);
  if (moved) {
    history.replaceState(null, '', location.pathname + location.search + moved.rest);
    try {
      const there = importCode(moved.code, now), ok = mayMoveIn(got ? best.stats.seenSec : null, there.stats.seenSec);
      if (ok === 'yes' || (ok === 'ask' && confirm(`PLINK has moved, and a longer game came with you: ${fmt(there.lifeTin)} tin ever, against ${fmt(best.lifeTin)} here. Use it instead of the one here?`))) { best = there; got = true; }
    } catch { /* broken on the way: it is still at the old address */ }
  }
  if (!got) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) best.settings.reducedMotion = true;
    if (!matchMedia('(any-pointer: fine)').matches) best.settings.aimMode = 'cursor';
  }
  return best;
}

function boot(handed: unknown) {
  const game = new Game(load(handed));
  const counts = createCounts(() => game.s);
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

  // `aiming` remembers that the player was in first person, so dialogs and side quests can hand the mouse back.
  let aiming = false, lending = false, entrance = false, boss = false;
  /** In the middle of something that nothing else may interrupt. */
  const busy = () => !!(drill || quest || entrance || boss);
  function lendMouse() { if (document.pointerLockElement) { lending = true; range.captureMouse(false); } }

  // ---------- Live races ----------
  let paid = false;
  type Race = NonNullable<QuestCtx['race']>;
  /** A quest race can be settled before the player's own quest has closed. */
  let verdict: (() => void) | null = null;
  const live = createLive({
    found(kind) { if (kind === 'drill' && game.s.tickets < 1) { live.no(); return; } sfx.play('golden', { pitch: 1.2 }); app.tick(); },
    go(seed, foe, kind) {
      if (busy()) { live.stop(); return; }
      app.closeDialogs(); verdict = null;
      if (kind === 'quest') { app.closeShop(false); runQuest(questOf(seed).id, true, { seed, seconds: QUEST_RACE_SECONDS, name: foe, them: live.them, tell: live.tell, done: live.done }); app.tick(); return; }
      paid = game.enterRace(); save();
      drill = raceOf(seed, { name: foe, them: live.them, tell: live.tell }); app.focus(true); app.tick(); range.startDrill(drill);
    },
    end(r) {
      paid = false; const { tin } = game.finishRace(r.won, r.kind === 'quest'); save();
      const show = () => { app.raceResult(r, tin); app.tick(); };
      if (quest) verdict = show; else show();
    },
    again() { app.toast('They passed', 'Still looking for someone else.'); },
    missed() { app.toast('You missed a race', 'Look again whenever you’re ready.'); },
    lost(kind) { if (paid) game.refundRace(); paid = false; app.toast('The race was cut off', kind === 'quest' ? 'It doesn’t count.' : 'Your ticket is back.'); save(); },
  }, () => game.s.name);
  /** Looking goes on through all of this, but nobody is called to a race in the middle of something else. */
  function mind() {
    const at = live.now().at;
    live.hold(busy() || app.dialogOpen()); live.check();
    if (busy() && at === 'found') live.no();
  }

  const app = createApp(document.getElementById('app')!, game, sfx, {
    startDrill(d) {
      if (busy()) return;
      drill = d; app.focus(true);
      range.startDrill(d);
    },
    count: (what) => counts.send(what),
    live: () => live.now(), findRace: (room, kind) => { live.find(room, kind); mind(); }, stopRace: () => live.stop(),
    answerRace(yes) { if (!yes) { live.no(); app.tick(); return; } live.yes(); app.closeShop(); app.tick(); },
    fightBoss() { if (!busy() && game.canCallBoss()) { app.closeShop(); fight(game.bossHere()); } },
    startQuest(id, practice) {
      if (busy()) return;
      if (!practice && !game.startQuest(id)) return;
      runQuest(id, practice);
    },
    lendMouse,
    returnMouse() { if (aiming && !quest) range.captureMouse(true); },
    takeMouse() { range.captureMouse(true); },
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
    golden: () => game.golden(), balloon: () => game.balloon(), beaten: () => game.beaten(),
    bossOver(won) { const r = game.bossOver(won); boss = false; app.focus(false); app.bossOver(won); counts.look(); save(); return r; },
    yard: () => game.yard(), gunLook: () => game.gunLook(), teachBalloon: () => game.s.stats.pops < 3,
    drillFinished(r) {
      const d = drill!; drill = null; app.focus(false);
      if (d.round?.live) { live.done(r.score); app.tick(); return; } // the result comes once both are home
      if (d.round) app.roundResult(d, r, game.finishRound(r, d as DrillDef & { round: RoundSpec }, dayOf(Date.now()))); else app.drillResult(d, r, game.finishDrill(r));
      save();
    },
    drillAborted() { if (drill?.round?.live && live.now().at === 'race') { live.stop(); paid = false; app.toast('You left the race', 'It goes to the other one.'); } drill = null; app.focus(false); },
    pointerLockChanged(l) { if (l) aiming = true; else if (!lending) aiming = false; lending = false; app.locked(l); },
  };
  const range = createRange(app.range, api);

  /** Straight into the fight. The entrance comes first when it turns up by itself. */
  function fight(def: BossDef) { boss = true; app.focus(true); range.startBoss(def, game.bossLevel()); }

  function runQuest(id: QuestId, practice: boolean, race?: Race) {
    lendMouse();
    range.setPaused(true);
    const end = () => { quest?.dispose(); quest = null; app.closeQuest(); sfx.loop('blower', 0); sfx.loop('reel', 0); range.setPaused(false); };
    const host = app.openQuest(id, () => { if (race && live.now().at === 'race') { live.stop(); app.toast('You left the race', 'It goes to the other one.'); } if (!practice) game.s.tickets++; end(); if (aiming) range.captureMouse(true); if (verdict) { verdict(); verdict = null; } }); // leaving early gives the ticket back
    quest = QUESTS[id].mount(host, {
      settings: () => game.s.settings, sfx, mastery: race ? QUEST_RACE_LEVEL : game.mastery(id), practice, race,
      finish(r) {
        end();
        if (race) { if (verdict) verdict(); verdict = null; app.tick(); return; } // otherwise the result comes once both are home
        app.questResult(id, r, practice ? null : game.finishQuest(id, r)); save();
      },
    });
  }

  game.on((e) => {
    if (e.t === 'golden') {
      if (document.hidden || busy()) game.s.goldenIn = 8; // wait until the player can see it
      else range.spawnGolden(TUNE.goldenSeconds);
    }
    if (e.t === 'zone') range.setZone(e.id);
    if (e.t === 'helpers') range.refreshHelpers();
  });

  // ---------- New targets ----------
  // A target makes its entrance only in front of someone who is playing: aiming, not reading the shop or away from the desk.
  let shotAt = -1e9, movedAt = -1e9, settled = 0;
  app.range.addEventListener('pointerdown', () => { shotAt = performance.now(); }, true);
  app.range.addEventListener('pointermove', () => { movedAt = performance.now(); }, true);
  function arrivals(dt: number) {
    const star = game.nextTarget(), local = star ? null : game.nextLocal(), foe = star || local ? null : game.nextBoss(), id = star ?? local?.id ?? foe?.id, now = performance.now();
    if (!id || entrance || boss || live.now().at === 'found' || live.now().at === 'race') return;
    const here = !document.hidden && !drill && !quest && !app.dialogOpen() && !app.shopOpen()
      && (!!document.pointerLockElement || now - shotAt < 4000 || (game.s.settings.aimMode === 'cursor' && now - movedAt < 1500));
    settled = here ? settled + dt : 0;
    if (settled < (foe ? 4 : id === 'can' || local ? 2.5 : 0.8)) return;
    settled = 0; entrance = true; app.focus(true);
    const done = () => { if (!entrance) return; entrance = false; clearTimeout(late); if (star) game.openTarget(star); else if (local) game.meetLocal(local.id); if (foe) fight(foe); else app.focus(false); app.tick(); save(); };
    const late = setTimeout(done, 12_000); // never leave the player stuck behind the show
    const who = foe ?? local ?? TARGET[star!]; range.introduce(id, who.title, who.line, done);
  }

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
  counts.opened(game.s.stats.seenSec > 0 && new Date(game.s.savedAt).toDateString() !== new Date().toDateString());
  if (countable() && !refused() && game.s.settings.counts && !game.s.seen.includes('counts')) { game.s.seen.push('counts'); app.toast('Anonymous play counts', 'PLINK counts how many people play, never who. You can turn it off in Settings.', '', 12_000); }
  const gap = (Date.now() - game.s.savedAt) / 1000;
  if (gap > 30) { const r = game.away(gap); if (gap > 60) app.away(r); }

  // A friend's challenge arrives in the part of the address after #, which browsers never send to a server.
  function invited() {
    const to = roomIn(location.hash);
    if (to) { history.replaceState(null, '', location.pathname + location.search); if (liveOn()) app.invited(to.room, to.kind); return; }
    const code = codeIn(location.hash); if (!code) return;
    history.replaceState(null, '', location.pathname + location.search);
    const c = readChallenge(code);
    if (!c) { app.toast('That challenge link is broken', 'Ask your friend to copy all of it.'); return; }
    game.challenged(c); save(); counts.send('challenge-opened');
    if (!busy()) app.challenged(c.day, c.ghost); // otherwise it waits in the Drills tab
  }
  invited(); addEventListener('hashchange', invited);

  function frame() {
    requestAnimationFrame(frame); // first, so a fault in one frame cannot stop the game
    const dt = advance();
    app.frame();
    game.s.stats.seenSec += Math.min(dt, 1);
    if ((uiIn -= dt) <= 0) { uiIn = 0.1; mind(); app.tick(); arrivals(0.1); counts.look(); }
    if ((saveIn -= dt) <= 0) { saveIn = 10; save(); }
  }
  requestAnimationFrame(frame);
  setInterval(() => { if (document.hidden) { advance(); mind(); document.title = live.now().at === 'found' ? 'Race found! · PLINK' : `${fmt(game.s.tin)} tin · PLINK`; } }, 1000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); quest?.setPaused(true); } else { document.title = 'PLINK'; quest?.setPaused(false); } });
  addEventListener('pagehide', save);
  addEventListener('storage', (e) => {
    if (e.key !== KEY || !saving || !e.newValue) return;
    saving = false; // the newest tab owns the save
    app.toast('Open in another tab', 'This one has stopped saving. Reload it to take over.');
  });
  addEventListener('keydown', (e) => {
    if (busy() || app.dialogOpen() || e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA/.test((e.target as HTMLElement).tagName)) return;
    if (e.repeat) return;
    const k = e.key.toLowerCase();
    if (k === 'f' && live.now().at === 'found') { live.yes(); app.closeShop(); app.tick(); return; }
    if (k === 'b') return app.quickBuy();
    if (k === 'f') return app.usePrompt();
    if (k === 'e') return app.shopOpen() ? app.closeShop() : app.canShop() ? app.openShop() : range.captureMouse(true);
    if (e.key === 'Escape') return app.closeShop();
    const t = (['yard', 'shop', 'drills', 'quests', 'shed', 'trip', 'almanac'] as const)[+e.key - 1];
    if (t && app.tabOpen(t)) app.openShop(t);
  });
  addEventListener('keyup', (e) => { if (e.key.toLowerCase() === 'b') app.quickDone(); });
  hot?.snapshot(() => ({ save: serialize(Object.assign(game.s, { savedAt: Date.now() })) }));

  if (import.meta.env.DEV) Object.assign(window, { plink: { game, app, range, DRILLS, live } });
}
if (hot?.ready) hot.ready(boot); else boot(hot?.data);
