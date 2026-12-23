/** Harness: the range with a mock core, plus a bot that plays with scripted pointer events. Not part of the build. */
import '@fontsource/bowlby-one';
import '@fontsource-variable/figtree';
import { DoubleSide, MeshBasicMaterial } from 'three';
import { DRILLS } from '../content/drills';
import type { DrillResult, RangeApi, Settings, YardPlan, ZoneId } from '../core/types';
import { AIMERS, landed, moveTime, type Aimer } from './aimModel';
import { Range } from './range';
import type { Star } from './show';
import { GUN_LOOKS } from '../content/gun';
import { TARGETS } from '../content/targets';
import { BOSSES } from '../content/bosses';
import { LOCAL, LOCALS } from '../content/locals';

const settings: Settings = { master: 0.7, aimMode: 'cursor', sensitivity: 0.05, fov: 90, crosshair: { style: 'cross', color: '#ffffff', size: 9, gap: 4 }, reducedMotion: false, quality: 'high', notation: 'suffix', showFps: false, counts: false };
const IDS = ['kid', 'gnome', 'sprinkler', 'tennis', 'scarecrow', 'grandma', 'crow', 'vane', 'tractor', 'satellite'];
const helpers: Record<string, number> = {};
let zone: ZoneId = 'backyard', flow = 0.4, tacc = 0, teach = true, look = 0;
/** What the core would allow. `NEW` is a fresh yard, `FULL` the most it can hold. */
const NEW: YardPlan = { cans: 4, plates: 0, balloonEvery: 0, coinTier: 0, coinEvery: 6.5, coinSeconds: 5, coinShot: 0.35, local: null, localEvery: 1e9 }, OLD: YardPlan = { ...NEW, plates: 2, balloonEvery: 25 }, FULL: YardPlan = { ...NEW, cans: 8, plates: 6, balloonEvery: 8.75, coinTier: 3, coinEvery: 3.25 };
const plan: YardPlan = { ...OLD }, kinds: Record<string, number> = {};
const count = { hit: 0, miss: 0, track: 0, golden: 0, balloon: 0, beaten: 0, coin: [0, 0, 0, 0], abort: 0, lock: '' };
const results: DrillResult[] = [], fights: (boolean | null)[] = [];
const host = document.getElementById('host')!, bar = document.getElementById('bar')!, log = document.createElement('div'); log.id = 'log';
let ac: AudioContext | null = null;
const beep = (f: number, v: number): void => { if (!ac) return; const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; g.gain.setValueAtTime(v * 0.1, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.12); o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.13); };
const pay = (k: number): { tin: number; crit: boolean; text: string } => { const crit = Math.random() < 0.06; return { tin: k, crit, text: crit ? `+${(k * 5).toFixed(1)}!` : `+${k.toFixed(1)}` }; };
const api: RangeApi = {
  settings: () => settings, zone: () => zone, helpers: () => helpers, flow: () => flow,
  sfx: { play: (n, o) => beep((n === 'plink' ? 700 : n === 'bull' ? 1200 : n === 'miss' ? 140 : 300) * (o?.pitch ?? 1), o?.volume ?? 1), loop: () => {} },
  hit: (r) => { const n = r.target ?? 'none'; kinds[n] = (kinds[n] ?? 0) + 1; if (r.coin) { count.coin[r.coin]!++; const w = pay([0, 6, 12, 25][r.coin]!); count.hit++; return w; } count.hit++; flow = Math.min(1, flow + 0.02); return pay(1 + r.quality); }, miss: () => { count.miss++; },
  track: (dt, on) => { if (!on) return null; count.track += dt; tacc += dt; if (tacc < 0.2) return null; tacc -= 0.2; return pay(0.4); },
  golden: () => { count.golden++; return { title: 'Tin Rush', text: '5x tin for 30 seconds' }; },
  balloon: () => { count.balloon++; teach = false; flow = 1; return { title: '+128K', text: 'Tailwind: 2x tin for 12 seconds' }; }, beaten: () => { count.beaten++; return { title: '+42.0K', text: LOCAL[zone]!.beaten }; }, bossOver: (won) => { fights.push(won); say(`boss ${won}`); return { title: won ? '+42.0M' : 'The boss wins', text: won ? 'And your 2.10M back' : 'It made off with 2.10M tin. Beat it to get it back' }; }, yard: () => plan, gunLook: () => look, teachBalloon: () => teach,
  drillFinished: (r) => { results.push(r); say(JSON.stringify(r)); }, drillAborted: () => { count.abort++; say('aborted'); }, pointerLockChanged: (l) => { count.lock += l ? '1' : '0'; },
};
const say = (s: string): void => { log.textContent = s; };
const range = new Range(host, api);

const group = (name: string, items: [string, () => void][]): void => { const b = document.createElement('b'); b.textContent = name; bar.append(b); for (const [t, f] of items) { const e = document.createElement('button'); e.textContent = t; e.onclick = () => { ac ??= new AudioContext(); f(); }; bar.append(e); } };
const setHelpers = (n: number): void => { for (const i of IDS) helpers[i] = n; range.refreshHelpers(); };
const setZone = (z: ZoneId): void => { zone = z; range.setZone(z); };
const free = (): any => (range as any).mode;
const arrive = (): void => { const v = free().visitor; if (v && !v.t) v.arrive(); };
const coin = (t: 1 | 2 | 3): any => free().mint?.start(t) ?? null;
let dones = 0, lvl = 0;
const show = (id: Star): void => { const t = [...TARGETS, ...LOCALS, ...BOSSES].find((x) => x.id === id)!; range.introduce(id, t.title, t.line, () => { dones++; }); };
const set = (p: Partial<Settings>): void => { Object.assign(settings, p); range.applySettings(); };
group('Drill', DRILLS.map((d) => [d.name, () => range.startDrill(d)]));
group('Zone', (['backyard', 'fair', 'quarry', 'boardwalk', 'moon'] as const).map((z) => [z, () => setZone(z)]));
group('Coins', ([0, 1, 2, 3] as const).map((n) => [String(n), () => { plan.coinTier = n; }]));
group('Yard', [['new', () => { Object.assign(plan, NEW); }], ['bullseyes', () => { plan.plates = 2; }], ['balloons', () => { plan.balloonEvery = 25; }], ['full', () => { Object.assign(plan, FULL); }]]);
group('Gun', GUN_LOOKS.map((g, i) => [g.name, () => { look = i; }]));
group('Now', [['balloon', () => arrive()], ['copper', () => coin(1)], ['silver', () => coin(2)], ['gold', () => coin(3)], ['teach', () => { teach = !teach; }], ['enemy', () => { plan.local = LOCAL[zone]?.id ?? null; if (plan.local) { range.step(0); free().local.arrive(plan.local); } }], ['grab', () => range.captureMouse(true)], ['let go', () => range.captureMouse(false)]]);
group('Boss', BOSSES.map((b, i) => [b.name, () => { setZone(b.zone); range.startBoss(b, lvl); }])); group('Boss level', [0, 2, 5].map((n) => [String(n), () => { lvl = n; }]));
group('Entrance', [...TARGETS, ...LOCALS, ...BOSSES].map((t) => [t.name, () => show(t.id as Star)]));
group('Helpers', [0, 1, 3, 12, 50].map((n) => [String(n), () => setHelpers(n)]));
group('Set', [['cursor', () => set({ aimMode: 'cursor' })], ['fps', () => set({ aimMode: 'fps' })], ['high', () => set({ quality: 'high' })], ['low', () => set({ quality: 'low' })], ['calm', () => set({ reducedMotion: !settings.reducedMotion })], ['golden', () => range.spawnGolden(8)], ['pause', () => range.setPaused(true)], ['resume', () => range.setPaused(false)]]);
bar.append(log);
setInterval(() => { flow = Math.max(0, flow - 0.01); }, 200);

// ---------- Bot ----------
const cv = host.querySelector('canvas')!;
const send = (type: string, x: number, y: number, more: PointerEventInit = {}): void => { const r = cv.getBoundingClientRect(), R = range as unknown as { w: number; h: number }; // x, y as drawn; the canvas may be stretched until a resize lands
  cv.dispatchEvent(new PointerEvent(type, { clientX: r.left + (x * r.width) / R.w, clientY: r.top + (y * r.height) / R.h, button: type === 'pointermove' ? -1 : 0, buttons: 1, pointerId: 1, pointerType: 'mouse', bubbles: true, cancelable: true, ...more })); };
let lastTick = 0, bx = 300, by = 300, busy = 0, holding = false, bot = 0, aimer: Aimer = AIMERS[1]!, target: ReturnType<Range['probe']>[number] | null = null, seenRow = -1, holdFrom = 0;
/** Plays like `aimer`: same timing model as aimModel.ts, but through the real input path. */
const play = (): void => {
  if (!bot) return;
  if (!ticker) bot = requestAnimationFrame(play);
  const now = performance.now(), d = range.inDrill, tick = lastTick; lastTick = now;
  if (d && d !== 'run') { target = null; if (holding) { holding = false; send('pointerup', bx, by); } return; }
  const all = range.probe().filter((p) => p.born && p.down === 0 && p.x > 20 && p.x < host.clientWidth - 20), balloon = all.find((p) => p.kind === 'balloon');
  if (holding) {
    if (!balloon || now - holdFrom > (all.length === 1 ? 1e9 : 3000)) { holding = false; send('pointerup', bx, by); target = null; return; }
    const k = 1 - Math.exp(-(now - tick) / 1000 / (aimer.lag * 0.6)), n = aimer.noise * balloon.r * 1.1;
    bx += (balloon.x - bx) * k + (Math.random() - 0.5) * n; by += (balloon.y - by) * k + (Math.random() - 0.5) * n; send('pointermove', bx, by); return;
  }
  if (!target) {
    const near = all.filter((p) => p.kind !== 'golden').sort((a, b) => Math.hypot(a.x - bx, a.y - by) - Math.hypot(b.x - bx, b.y - by)), rows = near.filter((p) => p.kind === 'duck' && p.slot !== seenRow);
    target = (range.inDrill && rows.length && near.every((p) => p.kind === 'duck') ? rows[0] : near[0]) ?? null;
    if (!target) return;
    const fresh = now - target.born < 60;
    busy = now + 1000 * ((fresh ? aimer.react : 0) + moveTime(aimer, Math.hypot(target.x - bx, target.y - by), target.r * 2) + aimer.dwell);
    return;
  }
  if (now < busy) return;
  const t = range.probe().find((p) => p.t === target!.t && p.down === 0);
  target = null;
  if (!t) return;
  const a = Math.random() * 6.3, ok = landed(aimer, t.kind === 'cap' ? 0.22 : t.kind === 'can' ? 0.52 : 0.6), off = ok ? Math.random() * 0.6 * t.r : t.r * (t.kind === 'can' ? 2.9 : 1.6);
  bx = t.x + Math.cos(a) * off; by = t.y + Math.sin(a) * off; seenRow = t.slot; send('pointermove', bx, by); send('pointerdown', bx, by);
  if (t.kind === 'balloon') { holding = true; holdFrom = now; } else send('pointerup', bx, by);
};
/** Time full frames including the GPU: a 1-pixel read back waits for it. */
const bench = (n = 120): { avg: number; p95: number } => {
  const gl = cv.getContext('webgl2')!, px = new Uint8Array(4), t: number[] = [];
  for (let i = 0; i < n; i++) { const a = performance.now(); range.step(1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); t.push(performance.now() - a); }
  t.sort((a, b) => a - b); return { avg: +(t.reduce((a, b) => a + b, 0) / n).toFixed(2), p95: +t[Math.floor(n * 0.95)]!.toFixed(2) };
};
/** Draws each live target alone in white and compares every pixel with the hit test. Counts pixels where they disagree. */
const silhouette = (): Record<string, unknown>[] => {
  const R = range as any, gl = cv.getContext('webgl2')!, out: Record<string, unknown>[] = [], white = new MeshBasicMaterial({ color: 0xffffff, fog: false, side: DoubleSide }), bg = R.scene.fog;
  range.step(0); range.step(0);
  const kids = R.scene.children.map((c: any) => [c, c.visible] as const), mesh = R.targets.live.map((t: any) => [t.mesh, t.mesh.visible] as const);
  for (const [c] of kids) c.visible = c === R.targets.group; R.scene.overrideMaterial = white; R.scene.fog = null;
  for (const p of range.probe()) {
    if (p.down || !p.born || p.kind === 'golden') continue;
    for (const [m] of mesh) m.visible = m === p.t.mesh;
    R.renderer.render(R.scene, R.cam);
    const s = Math.ceil(p.r * 2.2), dpr = cv.width / R.w, x0 = Math.round(p.x - s), y0 = Math.round(p.y - s), px = new Uint8Array(cv.width * cv.height * 4);
    gl.readPixels(0, 0, cv.width, cv.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let seenNoHit = 0, hitNoSee = 0, area = 0, far = 0;
    for (let y = y0; y < y0 + 2 * s; y++) for (let x = x0; x < x0 + 2 * s; x++) {
      if (x < 0 || y < 0 || x >= R.w || y >= R.h) continue;
      const at = (Math.floor(cv.height - (y + 0.5) * dpr) * cv.width + Math.floor((x + 0.5) * dpr)) * 4;
      R.px = x + 0.5; R.py = y + 0.5; R.aim();
      const see = px[at]! > 127, hit = R.targets.pick(R.o, R.d, 1 / R.focal, (t: unknown) => t === p.t) !== null;
      if (see) area++; if (see && !hit) seenNoHit++; if (hit && !see) { hitNoSee++; R.aim(); if (!R.targets.pick(R.o, R.d, -1.2 / R.focal, (t: unknown) => t === p.t)) continue; far++; }
    }
    out.push({ kind: p.kind, r: Math.round(p.r), area, seenNoHit, hitNoSee, hitFarFromEdge: far });
  }
  for (const [c, v] of kids) c.visible = v; for (const [m, v] of mesh) m.visible = v; R.scene.overrideMaterial = null; R.scene.fog = bg; white.dispose();
  return out;
};
/** Coins: how much of each one can be seen past the scenery (1 = all of it), and where they turned up. */
const coinSight = (n = 40): Record<string, unknown> => {
  const R = range as any, gl = cv.getContext('webgl2')!, m = new MeshBasicMaterial({ color: 0xff00ff, fog: false, side: DoubleSide, depthWrite: false }), low: unknown[] = [], spots = new Set<string>(); let sum = 0, seen = 0, none = 0;
  for (let i = 0; i < n; i++) {
    range.step(1 / 30); const c = coin(((i % 3) + 1) as 1 | 2 | 3);
    if (!c) { none++; range.step(0.1); continue; }
    c.pop = 0; range.step(0.001); range.step(0.001);
    const p = range.probe().find((q) => q.t === c)!, old = c.mesh.material, s = Math.ceil(p.r) + 2, dpr = cv.width / R.w, w = Math.ceil(2 * s * dpr), px = new Uint8Array(w * w * 4);
    c.mesh.material = m; c.spin.visible = c.glint.visible = false; R.renderer.render(R.scene, R.cam);
    gl.readPixels(Math.floor((p.x - s) * dpr), Math.floor(cv.height - (p.y + s) * dpr), w, w, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let k = 0; for (let q = 0; q < px.length; q += 4) if (px[q]! > 200 && px[q + 1]! < 60 && px[q + 2]! > 200) k++;
    c.mesh.material = old; c.spin.visible = c.glint.visible = true;
    const f = k / (Math.PI * (p.r * dpr) ** 2); sum += f; seen++; spots.add(`${Math.round(p.x)},${Math.round(p.y)}`);
    if (f < 0.85) low.push({ f: +f.toFixed(2), tier: c.tier, x: Math.round(p.x), y: Math.round(p.y), at: c.mesh.position.toArray().map((v: number) => +v.toFixed(1)) });
    free().mint.drop();
  }
  m.dispose(); return { seen, none, mean: +(sum / Math.max(1, seen)).toFixed(3), spots: spots.size, low };
};
/** Coin clicks: centre, 90% of the way out, and 40% past the edge. */
const coinClicks = (n = 30): Record<string, string> => {
  const o: Record<string, string> = {};
  for (const t of [1, 2, 3] as const) for (const [name, f] of [['centre', 0], ['edge', 0.9], ['beside', 1.4]] as const) {
    let ok = 0, all = 0;
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 6; k++) range.step(1 / 30);
      const c = coin(t); if (!c) { for (let k = 0; k < 12; k++) range.step(1 / 20); continue; }
      for (let k = 0; k < 5 + (i % 9); k++) range.step(1 / 30);
      const p = range.probe().find((q) => q.t === c); if (!p) continue;
      const a = Math.random() * 6.3, x = p.x + Math.cos(a) * (f > 1 ? p.r * f + 1.5 : p.r * f), y = p.y + Math.sin(a) * (f > 1 ? p.r * f + 1.5 : p.r * f), was = count.coin[t]!;
      send('pointermove', x, y); send('pointerdown', x, y); send('pointerup', x, y); all++;
      if ((count.coin[t] === was + 1) === f < 1) ok++;
      free().mint.drop();
    }
    o[`${t} ${name}`] = `${ok}/${all}`;
  }
  return o;
};
/** The balloon's whole life: tap, graze, wide miss, leak, hold to burst. */
const balloonTest = (): Record<string, unknown> => {
  const o: Record<string, unknown> = {}, R = range as any, run = (s: number): void => { for (let i = 0; i < s * 60; i++) range.step(1 / 60); }, get = (): any => range.probe().find((p) => p.kind === 'balloon'), c0 = { ...count };
  arrive(); run(3.2); let p = get();
  const at = (f: number): void => { p = get(); send('pointermove', p.x + p.r * f, p.y); send('pointerdown', p.x + p.r * f, p.y); send('pointerup', p.x + p.r * f, p.y); };
  at(0); range.step(1 / 60); range.step(1 / 60); o.tap = { fill: +p.t.held.toFixed(2), wobble: +p.t.wob.toFixed(2), jet: R.fx.jet.visible, hits: count.hit - c0.hit, misses: count.miss - c0.miss }; run(0.3);
  let was = p.t.held; at(1.4); o.graze = { filled: p.t.held > was, misses: count.miss - c0.miss }; run(0.1);
  was = p.t.held; const h0 = count.hit, m0 = count.miss; at(2.6); o.wide = { filled: p.t.held > was, scored: count.hit - h0 + count.miss - m0 };
  p = get(); send('pointermove', p.x, p.y); send('pointerdown', p.x, p.y); let held = 0; const t0 = count.track;
  const follow = (s: number): void => { for (let i = 0; i < s * 60 && get(); i++) { p = get(); send('pointermove', p.x, p.y); range.step(1 / 60); held++; } };
  follow(0.8); o.at08 = +(get()?.t.held ?? -1).toFixed(2); send('pointerup', p.x, p.y); run(1); o.afterLeak = +(get()?.t.held ?? -1).toFixed(2); p = get(); send('pointerdown', p.x, p.y); follow(3); send('pointerup', p.x, p.y);
  o.burst = { calls: count.balloon - c0.balloon, heldSec: +(held / 60).toFixed(2), tracked: +(count.track - t0).toFixed(2), wind: R.fx.windLeft > 0 }; return o;
};
/** Each gun drawn alone: share of the view, nearest pixel to the crosshair, and how far the muzzle point is from the gun's own pixels. */
const gunStats = (ax = 0.5, ay = 0.45): unknown[] => {
  const R = range as any, gl = cv.getContext('webgl2')!, W = cv.width, H = cv.height, px = new Uint8Array(W * H * 4), out: unknown[] = [];
  R.px = R.w * ax; R.py = R.h * ay; let base = 0;
  for (let i = 0; i < GUN_LOOKS.length; i++) {
    look = i; R.gun.change(i); for (let k = 0; k < 120; k++) R.step(1 / 60);
    const kids = R.scene.children.filter((c: any) => c !== R.cam && !c.isLight), vis = kids.map((c: any) => c.visible); kids.forEach((c: any) => { c.visible = false; });
    R.renderer.render(R.scene, R.cam); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); kids.forEach((c: any, k: number) => { c.visible = vis[k]; });
    const tip = R.gun.muzzle(R.v.clone()).project(R.cam), tx = (tip.x * 0.5 + 0.5) * W, ty = (tip.y * 0.5 + 0.5) * H, cx = R.isCursor ? ax * W : W / 2, cy = R.isCursor ? (1 - ay) * H : H / 2;
    let n = 0, near = 1e9, tipGap = 1e9;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = (y * W + x) * 4; if (px[o]! + px[o + 1]! + px[o + 2]! < 12) continue; n++; near = Math.min(near, Math.hypot(x - cx, y - cy)); tipGap = Math.min(tipGap, Math.hypot(x - tx, y - ty)); }
    if (!i) base = n;
    out.push({ gun: GUN_LOOKS[i]!.name, view: +((100 * n) / (W * H)).toFixed(2), vsFirst: +(n / base).toFixed(2), clear: Math.round((near / W) * R.w), tipGap: +tipGap.toFixed(1), tip: [Math.round((tx / W) * R.w), Math.round((1 - ty / H) * R.h)] });
  }
  look = 0; return out;
};
/** Chases played by `aimer`: how long they get, and whether every jump is on screen, new, and a fair flick away. */
const chases = (n: number, who: number, tier: 1 | 2 | 3): Record<string, unknown> => {
  const R = range as any, a = AIMERS[who]!, len: number[] = [], jumps: number[] = [], bad: unknown[] = []; let air = 0;
  for (let i = 0; i < n; i++) {
    free().mint.drop(); for (let k = 0; k < 60; k++) range.step(1 / 30);
    if (!coin(tier)) { bad.push('no start'); continue; }
    let best = 0, last: any = null, lp: any = null, guard = 0, x = R.w / 2, y = R.h / 2;
    while ((free().mint.t || free().mint.hopping) && guard++ < 60) {
      while (free().mint.hopping && guard++ < 60) range.step(1 / 60);
      const c = free().mint.t; if (!c) break;
      range.step(1 / 60); const p = range.probe().find((q) => q.t === c); if (!p) break;
      const v = c.mesh.position.clone().sub(R.cam.position).normalize();
      if (last && c.mesh.position.distanceTo(lp) > 0.01) { const deg = (Math.acos(Math.min(1, v.dot(last))) * 180) / Math.PI; jumps.push(deg); if (deg < 3 || deg > 35.5) bad.push(+deg.toFixed(1)); }
      if (p.x < 10 || p.y < 10 || p.x > R.w - 10 || p.y > R.h * 0.92 || (R.w > 720 && p.x < 360 && p.y < 310) || (p.x > R.w - 330 && p.y > R.h - 86)) bad.push([p.x | 0, p.y | 0]);
      if (c.mesh.position.z === -9.8) air++;
      last = v; lp = c.mesh.position.clone();
      let wait = a.react + moveTime(a, Math.hypot(p.x - x, p.y - y), p.r * 2) + a.dwell; while (wait > 0 && free().mint.t) { range.step(1 / 60); wait -= 1 / 60; }
      if (!free().mint.t) break;
      const ok = landed(a, 0.3), q = range.probe().find((z) => z.t === c)!; x = q.x + (ok ? 0 : q.r * 1.7); y = q.y;
      send('pointermove', x, y); send('pointerdown', x, y); send('pointerup', x, y); if (free().mint.hopping || !free().mint.t) best = free().mint.chain;
    }
    len.push(best);
  }
  jumps.sort((p, q) => p - q); len.sort((p, q) => p - q);
  return { mean: +(len.reduce((p, q) => p + q, 0) / len.length).toFixed(2), max: len.at(-1), zero: len.filter((k) => !k).length, jumps: jumps.length, jumpDeg: [0, 0.5, 1].map((f) => +(jumps[Math.floor(f * (jumps.length - 1))] ?? 0).toFixed(1)), air, bad };
};
/** Shoots every prop in the zone twice through the real input path. In free play neither `hit` nor `miss` may move. */
const propShots = (): Record<string, unknown> => {
  const R = range as any, o: Record<string, unknown> = {}, w = R.cam.position.clone();
  for (const p of R.props.all) {
    if (p.near && !R.props.low.visible) continue;
    const n = o[p.kind] = (o[p.kind] ?? { seen: 0, hidden: 0, struck: 0, scored: 0 }) as Record<string, number>;
    w.copy(p.at).project(R.cam); let x = (w.x * 0.5 + 0.5) * R.w; const y = (0.5 - w.y * 0.5) * R.h; if (p.kind === 'cloth') x += 5;
    if (x < 2 || y < 2 || x > R.w - 2 || y > R.h - 2) { n.hidden!++; continue; }
    const c = count.hit + count.miss, was = p.kind === 'cloth' ? p.holes : p.t;
    send('pointermove', x, y); send('pointerdown', x, y); send('pointerup', x, y);
    if ((p.kind === 'cloth' ? p.holes : p.t) === was) { n.hidden!++; continue; }
    n.seen!++; n.struck!++; send('pointerdown', x, y); send('pointerup', x, y); n.scored! += count.hit + count.miss - c;
  }
  return o;
};
const failed: unknown[] = [];
/** Real pointer clicks: dead centre, near the edge, and just outside. */
const clicks = (): Record<string, string> => {
  const o: Record<string, string> = {};
  for (const [name, f] of [['centre', 0], ['edge', 0.85], ['outside', 1.45]] as const) {
    let ok = 0, n = 0;
    for (let k = 0; k < 60; k++) {
      for (let i = 0; i < 20; i++) range.step(1 / 30);
      const all = range.probe().filter((p) => p.born && !p.down && p.kind !== 'balloon' && p.kind !== 'golden' && p.kind !== 'coin' && p.x > 40 && p.x < host.clientWidth - 40), p = all[k % (all.length || 1)];
      if (!p) continue;
      const x = p.x + p.r * f * (k % 2 ? 1 : -1), a = { ...count };
      if (f > 1 && range.probe().some((q) => q.t !== p.t && Math.hypot(q.x - x, q.y - p.y) < q.r * 2.4)) continue;
      send('pointermove', x, p.y); send('pointerdown', x, p.y); send('pointerup', x, p.y); n++;
      if (f > 1 ? count.hit === a.hit : count.hit === a.hit + 1) ok++; else failed.push({ name, kind: p.kind, x, y: p.y, r: p.r, d: count.hit - a.hit, near: range.probe().filter((q) => Math.hypot(q.x - x, q.y - p.y) < q.r * 3).map((q) => [q.kind, q.x | 0, q.y | 0, q.r | 0]) });
    }
    o[name] = `${ok}/${n}`;
  }
  return o;
};
/** Drive frames by timer when the pane throttles animation frames. */
let ticker = 0;
const drive = (on: boolean): void => { clearInterval(ticker); ticker = 0; range.setPaused(false); if (on) { cancelAnimationFrame((range as unknown as { raf: number }).raf); let last = performance.now(); ticker = window.setInterval(() => { const n = performance.now(), d = (n - last) / 1000; last = n; range.step(Math.min(0.1, d)); if (bot) play(); }, 8); } };
/** Fights a whole boss through real clicks. `react` is the seconds between shots, `off` how far they stray in radii, `soak` the share of the time the hose is on the driver. */
const fight = (i: number, level: number, react = 0.75, off = 0.75, soak = 0.7): Record<string, unknown> => {
  const b = BOSSES[i]!; if (zone !== b.zone) setZone(b.zone); fights.length = 0; range.startBoss(b, level); let next = 0, t = 0, down = false, hearts = 5, left = 0; const stages: number[] = [], h0 = count.hit;
  while (!fights.length && t < 130) {
    range.step(1 / 60); t += 1 / 60; const f = range.inBoss; if (!f) break; hearts = f.hearts; left = f.left; if (stages.length <= f.stage && f.phase === 'run') stages.push(+t.toFixed(1));
    const live = range.probe().filter((p) => p.born && !p.down), core = live.find((p) => p.kind === 'core'), foes = live.filter((p) => p.kind === 'foe').sort((p, q) => q.r - p.r);
    if (core) { const on = Math.sin(t * 5) * 0.5 + 0.5 < soak, aim = foes[0] && foes[0].r > core.r * 1.4 ? foes[0] : core, x = aim.x + (on ? 0 : aim.r * 2.2); send('pointermove', x, aim.y); if (!down) { send('pointerdown', x, aim.y); down = true; } continue; }
    if (down) { send('pointerup', 0, 0); down = false; }
    if ((next -= 1 / 60) > 0 || !foes[0]) continue;
    next = react * (0.7 + Math.random() * 0.6); const a = Math.random() * 6.3, d = foes[0].r * off * Math.random() * 1.6, x = foes[0].x + Math.cos(a) * d, y = foes[0].y + Math.sin(a) * d; send('pointermove', x, y); send('pointerdown', x, y); send('pointerup', x, y);
  }
  if (down) send('pointerup', 0, 0); return { boss: b.id, level, won: fights[0], hearts, left: +left.toFixed(1), stages, t: +t.toFixed(1), hits: count.hit - h0 };
};
Object.assign(window, { dev: { fight, fights, propShots, show, chases, dones: () => dones, failed, gunStats, coinSight, coinClicks, balloonTest, arrive, coin, setTier: (n: 0 | 1 | 2 | 3) => { plan.coinTier = n; }, plan, NEW, OLD, FULL, kinds, setLook: (i: number) => { look = i; }, setTeach: (b: boolean) => { teach = b; }, bench, silhouette, clicks, drive, range, api, settings, count, results, send, set, setZone, setHelpers, drills: DRILLS, AIMERS, host,
  bot: (n: number | null) => { cancelAnimationFrame(bot); bot = 0; target = null; if (n !== null) { aimer = AIMERS[n]!; bot = requestAnimationFrame(play); } } } });
