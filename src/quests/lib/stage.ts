import type { QuestCtx, QuestHandle, QuestResult } from '../../core/types';
import { C, Floats, type G, Particles, body, label, outlined, plate, sign, wrap } from './draw';
import { clamp, mulberry, outBack, rnd } from './util';

export interface View { w: number; h: number; dpr: number; /** size unit: about 0.62 on a phone, 1.2 on a laptop */ u: number }
export interface Pointer {
  /** Aim point in CSS pixels. On touch it is lifted above the finger when the game asks for it. */
  x: number; y: number; down: boolean; touch: boolean; seen: boolean;
}
export interface HudCell { value: string; label: string }

export interface Spec {
  title: string; line: string; seconds: number;
  /** Named toys at mastery 5, 10, 15 and 20. */
  toys: [string, string, string, string];
  /** Touch only: how far above the finger the reticle sits, in CSS px. */
  touchLift?: number;
  /** Touch: let the aim reach every edge, though it floats above a finger that has to stay on the glass. */
  toEdges?: boolean;
  cursor?: string;
}
export interface Env {
  readonly ctx: QuestCtx; readonly view: View; readonly ptr: Pointer;
  readonly fx: Particles; readonly floats: Floats;
  readonly still: boolean; readonly low: boolean; readonly mastery: number;
  /** Seconds of play left, and total. */
  left: number; readonly total: number;
  /** false during the intro and after time is up. */
  playing: boolean;
  shake(px: number): void;
  /** Finish before the clock does (all darts thrown). */
  endEarly(delay: number): void;
  /** Whatever `make` rolls is the same for both players of a live race: the nth call of a kind always meets the same dice. Otherwise it just runs. */
  seeded<T>(kind: string, make: () => T): T;
}
export interface Game {
  resize(v: View): void;
  /** Runs in every phase so the scene lives behind the sign. Check env.playing for rules. */
  update(dt: number, time: number): void;
  draw(g: G): void;
  hud(): { left: HudCell; right: HudCell };
  down?(x: number, y: number, touch: boolean): void;
  up?(cancelled: boolean): void;
  /** Touch only. While true, dragging anywhere steers the aim from where it is, so the finger never covers it. */
  drag?(): boolean;
  result(): QuestResult;
  /** Points so far, for a live race. May go down. */
  points(): number;
  dispose?(): void;
  /** Dev harness only: what a scripted player can see. */
  probe?(): unknown;
}

/** Aim pixels per finger pixel while dragging. */
export const DRAG = 1.3;
/** As near the rim as a fingertip comfortably gets, px. */
const RIM = 16;
/** Where a finger at x, y aims: `lift` above it, less and less toward the bottom, and slightly spread sideways. */
export function toEdges(x: number, y: number, w: number, h: number, lift: number): [number, number] {
  return [w / 2 + (x - w / 2) * (w / (w - 2 * RIM)), y - lift * clamp((h - RIM - y) / (2 * lift))];
}
/** The other way round: where to put the finger. */
export function fromEdges(x: number, y: number, w: number, h: number, lift: number): [number, number] {
  const low = h - RIM; return [w / 2 + (x - w / 2) * ((w - 2 * RIM) / w), y < low - 3 * lift ? y + lift : Math.max(y, (y + low / 2) / 1.5)];
}
/** Hooks for src/quests/dev.html. Untouched in the real game. */
export const questDebug = {
  manual: false, speed: 1, stages: 0, frames: 0,
  current: null as null | { step(sec: number, each?: (dt: number) => void): void; probe(): unknown; canvas: HTMLCanvasElement; phase(): string; frame(): void },
};

const READ = 2.1, BEAT = 0.7, OVER = 1.3;

export function mountGame(host: HTMLElement, ctx: QuestCtx, spec: Spec, make: (env: Env) => Game): QuestHandle {
  const settings = ctx.settings(), race = ctx.race;
  if (race) spec = { ...spec, seconds: race.seconds };
  const rolls: Record<string, number> = {};
  const root = document.createElement('div');
  root.style.cssText = 'position:absolute;inset:0;overflow:hidden;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = `position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;cursor:${spec.cursor ?? 'none'};`;
  root.append(canvas); host.append(root);
  const g = canvas.getContext('2d', { alpha: false })!;

  const view: View = { w: 1, h: 1, dpr: 1, u: 1 };
  const ptr: Pointer = { x: 0, y: 0, down: false, touch: false, seen: false };
  let shake = 0, phase: 'intro' | 'play' | 'over' | 'done' = 'intro', phaseT = 0, time = 0, overFor = OVER, overWord = 'Time!';
  let dead = false, paused = false, raf = 0, last = 0, lastCount = 0, lastSec = 99;

  const env: Env = {
    ctx, view, ptr, fx: new Particles(settings.quality === 'low' ? 180 : 420), floats: new Floats(),
    still: settings.reducedMotion, low: settings.quality === 'low', mastery: clamp(Math.round(ctx.mastery), 1, 20),
    left: spec.seconds, total: spec.seconds, playing: false,
    shake(px) { if (!settings.reducedMotion) shake = Math.max(shake, px); },
    endEarly(delay) { if (phase === 'play' && env.left > delay) { env.left = delay; overWord = 'Done!'; } },
    seeded(kind, make) {
      if (!race) return make();
      const n = rolls[kind] = (rolls[kind] ?? 0) + 1, was = rnd.f;
      let h = race.seed ^ Math.imul(n, 0x9e3779b1); for (const c of kind) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
      rnd.f = mulberry(h); try { return make(); } finally { rnd.f = was; }
    },
  };
  const kit = spec.toys.filter((_, i) => env.mastery >= (i + 1) * 5);

  const measure = () => {
    const w = host.clientWidth || root.clientWidth, h = host.clientHeight || root.clientHeight;
    if (w < 2 || h < 2) return false;
    // Cap at 2, and at about 6 megapixels, so a big monitor stays at 60 fps.
    const cap = env.low ? 1 : Math.max(1, Math.min(2, Math.sqrt(6e6 / (w * h))));
    const dpr = Math.min(window.devicePixelRatio || 1, cap);
    if (view.w === w && view.h === h && view.dpr === dpr) return false;
    if (ptr.seen) { ptr.x *= w / view.w; ptr.y *= h / view.h; } else { ptr.x = w / 2; ptr.y = h * 0.55; }
    view.w = w; view.h = h; view.dpr = dpr; view.u = clamp(Math.sqrt(w * h) / 1000, 0.62, 1.75);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    return true;
  };
  measure();
  const game = make(env);
  game.resize(view);

  const hush = () => { ctx.sfx.loop('blower', 0); ctx.sfx.loop('reel', 0); ctx.sfx.loop('trackTick', 0); };

  const points = () => Math.max(0, Math.round(game.points()));
  const step = (dt: number) => {
    time += dt; phaseT += dt;
    if (phase === 'intro') {
      const n = phaseT < READ ? 0 : 1 + Math.floor((phaseT - READ) / BEAT);
      if (n !== lastCount && n <= 3) { lastCount = n; ctx.sfx.play('countdown', { pitch: 1 }); }
      if (n > 3) { phase = 'play'; phaseT = 0; env.playing = true; ctx.sfx.play('go'); }
    } else if (phase === 'play') {
      env.left -= dt;
      const s = Math.ceil(env.left);
      if (s !== lastSec && s <= 5 && s > 0 && overWord === 'Time!') ctx.sfx.play('countdown', { pitch: 1.2, volume: 0.6 });
      lastSec = s;
      if (env.left <= 0) {
        env.left = 0; env.playing = false; phase = 'over'; phaseT = 0; ptr.down = false; hush(); ctx.sfx.play('drillEnd');
        race?.done(points());
      }
    } else if (phase === 'over' && phaseT > overFor) {
      phase = 'done'; hush();
      ctx.finish(game.result());
      if (dead) return;
    }
    game.update(dt, time);
    if (race && env.playing) race.tell(points());
    env.fx.update(dt); env.floats.update(dt);
    shake *= Math.exp(-9 * dt); if (shake < 0.3) shake = 0;
  };

  /** Signs grow a little on very large screens. */
  const big = () => clamp(view.u / 1.2, 1, 1.4);
  const hud = () => {
    const k = big(), W = view.w / k, h = game.hud(), w = Math.min(292, W - 112), x = (W - w) / 2, y = 10, ph = 60, cx = W / 2;
    g.save(); g.scale(k, k);
    plate(g, x, y, w, ph, 13);
    const low = env.left <= 10 && phase === 'play';
    label(g, String(Math.ceil(env.left)), cx, y + 28, sign(29), low ? C.mustard : C.white);
    label(g, 'seconds', cx, y + 47, body(13, 500), 'rgba(251,250,243,.8)');
    const dx = w * 0.335;
    for (const [c, s] of [[h.left, -1], [h.right, 1]] as const) {
      const max = w * 0.255;
      let px = 20; g.font = sign(px);
      while (px > 13 && g.measureText(c.value).width > max) g.font = sign(--px);
      label(g, c.value, cx + dx * s, y + 28, sign(px), C.white);
      label(g, c.label, cx + dx * s, y + 47, body(13, 500), 'rgba(251,250,243,.8)');
    }
    if (race) {
      const you = points(), them = race.them(), top = Math.max(you, them, 60), beside = W - x - w > 268, rx = beside ? x + w + 8 : x, rw = beside ? 252 : w, by = beside ? y + 7 : y + ph + 6;
      plate(g, rx, by, rw, 46, 11);
      for (const [i, name, n, col] of [[0, 'You', you, C.mustard], [1, race.name, them, C.white]] as const) {
        const ry = by + 14 + i * 18, bx = rx + rw * 0.42, bw = rw * 0.38;
        let px = 13; g.font = body(px, 700); while (px > 9 && g.measureText(name).width > rw * 0.36) g.font = body(--px, 700);
        label(g, name, rx + 12, ry, body(px, 700), col, 'left');
        g.fillStyle = 'rgba(8,14,34,.45)'; g.fillRect(bx, ry - 4, bw, 8);
        g.fillStyle = col; g.fillRect(bx, ry - 4, bw * clamp(n / top), 8);
        label(g, String(n), rx + rw - 12, ry, body(13, 700), col, 'right');
      }
    }
    g.restore();
  };
  const introSign = () => {
    const out = phase === 'intro' ? 0 : phase === 'play' ? clamp(phaseT / 0.25) : 1;
    if (out >= 1) return;
    const k = big(), W = view.w / k, w = Math.min(W - 28, 500), tx = w - 52, cx = W / 2;
    g.save(); g.scale(k, k);
    const lines = wrap(g, spec.line, body(18, 600), tx);
    const extra = kit.length ? wrap(g, 'Your kit: ' + kit.join(', ') + '.', body(14, 500), tx) : [];
    const h = 84 + lines.length * 25 + (extra.length ? 10 + extra.length * 19 : 0);
    const inT = env.still ? 1 : outBack(phaseT / 0.4);
    const y = Math.max(race ? 128 : 76, (view.h / k) * 0.4 - h / 2) + (phase === 'intro' ? (1 - inT) * -60 : 0) - out * 40;
    g.globalAlpha = phase === 'intro' ? clamp(phaseT / 0.15) : 1 - out;
    plate(g, cx - w / 2, y, w, h, 18);
    label(g, spec.title, cx, y + 42, sign(29), C.white);
    lines.forEach((l, i) => label(g, l, cx, y + 81 + i * 25, body(18, 600), C.white));
    extra.forEach((l, i) => label(g, l, cx, y + 89 + lines.length * 25 + i * 19, body(14, 500), C.mustard));
    if (phase === 'intro' && phaseT > READ) {
      const f = (phaseT - READ) % BEAT / BEAT, n = 3 - Math.floor((phaseT - READ) / BEAT);
      const s = env.still ? 1 : 1.35 - 0.35 * outBack(f * 2.2);
      g.globalAlpha = 1;
      if (n > 0) outlined(g, String(n), cx, y + h + 70, sign(86 * s), C.mustard, 'rgba(10,18,44,.9)', 12);
    }
    g.restore(); g.globalAlpha = 1;
  };

  const frame = () => {
    questDebug.frames++;
    g.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    g.save();
    if (shake > 0) g.translate(Math.sin(time * 71) * shake, Math.cos(time * 83) * shake);
    game.draw(g);
    g.restore();
    env.floats.draw(g, view.w, env.still);
    hud();
    if (ctx.practice && !race) {
      g.font = body(13, 600);
      const t = 'Practice: no loot', tw = g.measureText(t).width + 20;
      g.fillStyle = 'rgba(12,20,46,.55)'; g.beginPath(); g.roundRect(10, view.h - 34, tw, 24, 12); g.fill();
      label(g, t, 20, view.h - 21.5, body(13, 600), 'rgba(251,250,243,.92)', 'left');
    }
    introSign();
    if (phase === 'over' || phase === 'done') {
      const s = env.still ? 1 : outBack(phaseT / 0.35), w = 230 * s, h = 92 * s;
      plate(g, view.w / 2 - w / 2, view.h * 0.42 - h / 2, w, h, 18, C.tomato);
      label(g, overWord, view.w / 2, view.h * 0.42 + 2, sign(Math.max(1, 40 * s)), C.white);
    }
  };

  const advance = (dt: number) => {
    // Small fixed-ish steps keep the physics honest on slow frames and when the harness runs fast.
    let left = dt;
    while (left > 1e-5 && !dead && phase !== 'done') { const s = Math.min(left, 1 / 50); step(s); left -= s; }
  };
  let faults = 0;
  const fault = (e: unknown) => {
    if (faults++ < 5) console.error(e);
    for (let i = 0; i < 12; i++) g.restore(); // whatever the broken frame left open
  };
  // A race runs on the real clock, seen or not: the other one is not waiting.
  const beat = race ? setInterval(() => { const now = performance.now(); if (dead || questDebug.manual || now - last < 300) return; const dt = (now - last) / 1000; last = now; try { advance(dt); } catch (e) { fault(e); } }, 200) : 0;
  const loop = (now: number) => {
    raf = 0;
    if (dead || paused) return;
    const dt = clamp((now - last) / 1000, 0, race ? 60 : 0.1); if (now > last) last = now;
    // Book the next frame first: a fault in one frame must never strand the player here with their haul.
    raf = requestAnimationFrame(loop);
    if (questDebug.manual) return;
    try { advance(dt * questDebug.speed); } catch (e) { fault(e); }
    if (!dead) try { frame(); } catch (e) { fault(e); }
  };
  const start = () => { if (!raf && !dead && !paused) { if (!race || !last) last = performance.now(); raf = requestAnimationFrame(loop); } };

  // ---------- Input ----------
  const ac = new AbortController(), on = { signal: ac.signal } as const;
  let active = -1, fx = 0, fy = 0;
  const place = (e: PointerEvent) => {
    const b = canvas.getBoundingClientRect(), touch = e.pointerType === 'touch';
    ptr.touch = touch; ptr.seen = true;
    const x = (e.clientX - b.left) * (view.w / (b.width || 1)), y = (e.clientY - b.top) * (view.h / (b.height || 1));
    if (touch && game.drag?.()) {
      // A new touch only takes hold; moving it moves the aim, a little faster than the finger.
      if (e.type !== 'pointerdown') { ptr.x = clamp(ptr.x + (x - fx) * DRAG, 0, view.w); ptr.y = clamp(ptr.y + (y - fy) * DRAG, 0, view.h); }
    } else {
      const lift = touch ? spec.touchLift ?? 0 : 0, [ax, ay] = touch && spec.toEdges ? toEdges(x, y, view.w, view.h, lift) : [x, y - lift];
      ptr.x = clamp(ax, 0, view.w); ptr.y = clamp(ay, 0, view.h);
    }
    fx = x; fy = y;
  };
  const release = (cancelled: boolean) => {
    active = -1;
    if (!ptr.down) return;
    ptr.down = false; if (!paused && env.playing) game.up?.(cancelled);
  };
  canvas.addEventListener('pointermove', (e) => { if (!paused && (active < 0 || e.pointerId === active)) place(e); }, on);
  canvas.addEventListener('pointerdown', (e) => {
    if (paused || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault(); place(e);
    if (active < 0) { active = e.pointerId; try { canvas.setPointerCapture(e.pointerId); } catch { /* scripted pointers cannot be captured */ } }
    if (!race && phase === 'intro' && phaseT > 0.5 && phaseT < READ) phaseT = READ;
    ptr.down = e.pointerId === active;
    if (env.playing) game.down?.(ptr.x, ptr.y, ptr.touch);
  }, on);
  canvas.addEventListener('pointerup', (e) => { if (e.pointerId === active) { place(e); release(false); } }, on);
  canvas.addEventListener('pointercancel', (e) => { if (e.pointerId === active) release(true); }, on);
  canvas.addEventListener('lostpointercapture', (e) => { if (e.pointerId === active) release(true); }, on);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault(), on);
  window.addEventListener('blur', () => { release(true); hush(); }, on);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { release(true); hush(); } }, on);

  const redo = () => { if (!dead && measure()) { game.resize(view); if (paused || questDebug.manual) frame(); } };
  const ro = new ResizeObserver(redo); ro.observe(host);
  // Painted-once layers may contain lettering: repaint them when the fonts arrive.
  if (document.fonts && !(document.fonts.check(sign(20)) && document.fonts.check(body(16)))) {
    void Promise.all([document.fonts.load(sign(20)), document.fonts.load(body(16))]).then(() => { if (!dead) game.resize(view); }, () => {});
  }

  questDebug.stages++;
  const dbg = {
    canvas, phase: () => phase, probe: () => game.probe?.(), frame: () => { if (!dead) frame(); },
    step(sec: number, each?: (dt: number) => void) {
      for (let t = 0; t < sec && !dead && phase !== 'done'; t += 1 / 60) { each?.(1 / 60); if (!paused) step(1 / 60); }
    },
  };
  questDebug.current = dbg;
  frame(); start();

  return {
    setPaused(p) {
      if (race) { if (p) { release(true); hush(); } return; }
      if (dead || p === paused) return;
      paused = p;
      if (p) { cancelAnimationFrame(raf); raf = 0; release(true); hush(); } else start();
    },
    dispose() {
      if (dead) return;
      dead = true; clearInterval(beat); cancelAnimationFrame(raf); raf = 0; ac.abort(); ro.disconnect(); hush();
      game.dispose?.(); root.remove(); canvas.width = canvas.height = 0;
      questDebug.stages--; if (questDebug.current === dbg) questDebug.current = null;
    },
  };
}

/** The player's own crosshair, ringed so it reads on any scene. Doubles as the hit area. */
export function reticle(g: G, env: Env, x: number, y: number, r: number, color?: string) {
  const c = env.ctx.settings().crosshair, col = color ?? c.color;
  g.lineCap = 'round';
  for (const [w, s] of [[4.5, 'rgba(8,14,34,.45)'], [2, col]] as const) {
    g.strokeStyle = s; g.lineWidth = w;
    if (r > 0) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke(); }
    if (c.style === 'cross') {
      const a = Math.max(2, c.gap), b = a + Math.max(4, c.size);
      g.beginPath();
      g.moveTo(x - b, y); g.lineTo(x - a, y); g.moveTo(x + a, y); g.lineTo(x + b, y);
      g.moveTo(x, y - b); g.lineTo(x, y - a); g.moveTo(x, y + a); g.lineTo(x, y + b); g.stroke();
    } else if (c.style === 'circle') { g.beginPath(); g.arc(x, y, Math.max(3, c.size * 0.7), 0, Math.PI * 2); g.stroke(); }
  }
  g.fillStyle = 'rgba(8,14,34,.45)'; g.beginPath(); g.arc(x, y, 3.4, 0, Math.PI * 2); g.fill();
  g.fillStyle = col; g.beginPath(); g.arc(x, y, 2.2, 0, Math.PI * 2); g.fill();
}
