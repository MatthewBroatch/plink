import { Sight } from './sight';
import * as THREE from 'three';
import type { BossDef } from '../content/bosses';
import type { DrillDef, DrillResult, GoldenReward, RangeApi, RangeHandle, ZoneId } from '../core/types';
import { BOOTH_Z, boothGeometry } from './booth';
import { Fx } from './fx';
import { COIN_COLORS, PAL, canMaterials, toyMaterial } from './geo';
import { Gun } from './gun';
import { Hud, type FloatStyle } from './hud';
import { Drill, FreePlay, type Mode, type Stage } from './modes';
import { BossFight } from './boss';
import { Escape } from './escape';
import { PICKETS, Props, type Bits } from './props';
import { Syrup } from './syrup';
import type { Region } from './scoring';
import { Show } from './show';
import { Targets, soaks, type Hit, type Target } from './targets';
import { buildZone, perches, type Perch, type Zone } from './world';
import { Yard } from './yard';

const DEG = Math.PI / 180, EYE = 1.7, TILT = Math.atan2(0.4, 10);
const YAW = 48 * DEG, PITCH_UP = 34 * DEG, PITCH_DOWN = -24 * DEG;
/** Major pentatonic steps: the plinks climb two octaves, then ring on at the top. */
const SCALE = [0, 2, 4, 7, 9];
const climb = (n: number): number => { const k = n <= 10 ? n : 8 + (n % 3); return 2 ** ((12 * Math.floor(k / 5) + SCALE[k % 5]!) / 12); };

const MOVING: ReadonlySet<string> = new Set(['duck', 'balloon', 'golden', 'coin', 'local', 'foe', 'core']);
export class Range implements RangeHandle, Stage {
  readonly hud: Hud; readonly targets: Targets;
  private renderer: THREE.WebGLRenderer; private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
  private sun = new THREE.DirectionalLight(0xffffff, 3); private hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1.5); private fill = new THREE.DirectionalLight(0xffffff, 0.35);
  private wind = { value: 0 }; readonly toy = toyMaterial(this.wind); private labels = canMaterials(); private gold = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x8a5600 });
  readonly fx: Fx; private gun: Gun; readonly known: Stage['known']; private yard: Yard; private zone!: Zone; private booth: THREE.Mesh | null = null; private boothUp = 0;
  private show: { s: Show; done: () => void; t0: number } | null = null;
  private mode!: Mode; private drill: Drill | null = null; private fight: BossFight | null = null; private tremor = 0;
  /** A drill or a boss: nothing else happens until it is over. */
  private get act(): Drill | BossFight | null { return this.drill ?? this.fight; }
  private canvas = document.createElement('canvas'); private ro: ResizeObserver;
  private w = 1; private h = 1; private half10 = 6; private focal = 800; private ratio = 1; private slow = 0; private frames = 0;
  private raf = 0; private last = 0; private time = 0; private paused = false; private dead = false; private stopFx = 0; private flowFov = 0; private quietAt = 0;
  // Aim. Cursor mode works in pixels, FPS mode in angles.
  private px = 0; private py = 0; private yaw = 0; private pitch = TILT; private locked = false; private fallback = false; private lockFails = 0; private asking = false; private everLocked = false; private promised = false; private letting = false; private retry = 0;
  private held = false; private holdAt = 0; private holdTrack = false; private touch = typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches; private pointer = -1;
  /** Touch: how far the crosshair sits from the finger while it holds a balloon. */
  private offX = 0; private offY = 0; private latched = false;
  private streak = 0; private streakAt = 0; private looping = false;
  private tapT = 0; private windT = 0; private gustLeft = 0; private zoneId: ZoneId = 'backyard'; private scenery: Sight | null = null; private crew: Sight | null = null; private stand: Sight | null = null; private props: Props | null = null; private paint = new Uint8Array(PICKETS); private escape = new Escape(); private syrup!: Syrup; private guard = new Float32Array(4 * 32); private echoes: { t: number; f: () => void }[] = []; private th = 0.6;
  private golden: { t: Target | null; at: number; dur: number; dir: number; hop: number } | null = null;
  private o = new THREE.Vector3(); private d = new THREE.Vector3(); private v = new THREE.Vector3(); private v2 = new THREE.Vector3(); private e = new THREE.Euler(0, 0, 0, 'YXZ'); private q = new THREE.Quaternion();
  /** Rolling cost of our own work per frame, ms (CPU side). */
  stats = { cpu: 0, frame: 16.7, calls: 0, tris: 0 };

  constructor(private host: HTMLElement, readonly api: RangeApi) {
    const s = api.settings(), high = s.quality === 'high';
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    this.canvas.tabIndex = -1; this.canvas.setAttribute('aria-label', 'Shooting range');
    this.hud = new Hud(host, this.canvas, () => this.abortDrill());
    this.fx = new Fx(this.labels, this.gold, this.toy, high); this.targets = new Targets(this.labels, this.gold, this.toy); this.yard = new Yard(this.toy, this.labels[3]!, this.fx, () => this.quietPlink());
    this.gun = new Gun(this.toy, api.gunLook()); const y = api.yard(); this.known = { cans: y.cans, plates: y.plates, balloon: y.balloonEvery > 0, coin: y.coinTier > 0, local: y.local };
    this.syrup = new Syrup(this.hud.root, this.hud.root.querySelector('.rg-floats')!, this.gold);
    this.fill.position.set(0, 3, 10);
    this.sun.target.position.set(0, 0, -11);
    this.cam.add(this.gun.obj);
    this.scene.add(this.cam, this.sun, this.sun.target, this.hemi, this.fill, this.fx.group, this.targets.group, this.yard.group, this.escape.group, this.syrup.group);
    this.applySettings();
    this.setZone(api.zone());
    this.resize();
    this.px = this.w / 2; this.py = this.h / 2; this.hud.at(this.px, this.py);
    this.refreshHelpers();
    this.mode = new FreePlay(this);
    this.listen(true);
    this.ro = new ResizeObserver(() => { this.resize(); if (!this.paused) this.draw(); });
    this.ro.observe(host);
    this.raf = requestAnimationFrame(this.frame);
  }

  // ---------- RangeHandle ----------
  startDrill(def: DrillDef): void {
    this.endShow();
    this.leave(); this.escape.stop(); this.syrup.clear();
    this.drill = new Drill(this, def); this.mode = this.drill;
    if (this.drill.booth) {
      this.yard.focus(true);
      this.booth = new THREE.Mesh(boothGeometry(def.id, this.region()), this.toy); this.booth.castShadow = this.booth.receiveShadow = true; this.stand = new Sight(new THREE.Vector3(0, EYE, 0), [this.booth]); this.booth.position.y = -5; this.boothUp = 0;
      this.scene.add(this.booth);
    }
    if (this.fps && !this.locked) this.askLock();
  }
  startBoss(def: BossDef, level: number): void {
    this.endShow(); this.leave(); this.escape.stop(); this.syrup.clear(); this.yard.focus(true);
    this.fight = new BossFight(this, def, level); this.mode = this.fight;
    if (this.fps && !this.locked) this.askLock();
  }
  fought(won: boolean, at: THREE.Vector3): void {
    this.free(); const r = this.api.bossOver(won);
    if (!won) { this.hud.notice(`${r.title}. ${r.text}.`, 7); return; }
    this.hud.hush(); this.hud.float(at, r.title, 'gold', 3.2, -30); this.hud.float(at, r.text, 'sub', 3.2, 8);
  }
  enter(o: THREE.Object3D, on: boolean): void { if (on) this.scene.add(o); else this.scene.remove(o); }
  quake(k: number): void { if (!this.calm()) this.tremor = Math.max(this.tremor, k); }
  jolt(sec: number): void { if (!this.calm()) this.stopFx = sec; }
  abortDrill(): void { if (this.fight) { this.free(); this.api.bossOver(null); return; } if (!this.drill) return; this.free(); this.api.drillAborted(); }
  spawnGolden(seconds: number): void {
    if (this.act || this.golden) return;
    this.golden = { t: null, at: 0, dur: Math.max(2, seconds), dir: Math.random() < 0.5 ? 1 : -1, hop: 0 };
    this.api.sfx.play('golden', { volume: 0.35, pitch: 1.4 });
  }
  setZone(id: ZoneId): void {
    this.zone?.dispose(); this.zoneId = id;
    const z = (this.zone = buildZone(id, this.toy)), k = z.look;
    this.scene.add(z.group);
    this.props?.dispose(); this.escape.stop(); this.syrup.clear();
    this.props = new Props(z.props, z.near, { toy: this.toy, wind: this.wind, paint: this.paint, calm: () => this.calm(), rich: () => this.api.settings().quality === 'high', play: (n, volume, pitch, x) => this.api.sfx.play(n, { volume, pitch, pan: THREE.MathUtils.clamp(x / 8, -0.7, 0.7) }), say: (p, text, dy) => this.hud.float(p, text, 'pop', 0.95, dy) });
    this.props.layout(this.fps ? 6 : this.half10); this.scene.add(this.props.group, this.props.fx); this.props.moved = (p, r) => this.syrup.wipe(p, r); this.scenery = null; this.scene.fog = new THREE.Fog(k.fog, k.fogNear, k.fogFar);
    this.sun.color.set(k.sun); this.sun.intensity = k.sunInt; this.sun.position.set(...k.sunPos).add(this.sun.target.position);
    this.hemi.color.set(k.hemiSky); this.hemi.groundColor.set(k.hemiGround); this.hemi.intensity = k.hemiInt; this.fill.intensity = id === 'boardwalk' ? 0.9 : 0.7;
    this.fx.gravity = k.gravity;
    if (this.mode instanceof FreePlay) { this.mode.mint.moved(); this.mode.local.drop(); }
  }
  refreshHelpers(): void { this.yard.setCounts(this.api.helpers()); this.crew = null; }
  applySettings(): void {
    const s = this.api.settings(), high = s.quality === 'high';
    this.renderer.shadowMap.enabled = high; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    if (this.sun.castShadow !== high) {
      this.sun.castShadow = high;
      const c = this.sun.shadow; c.mapSize.set(2048, 2048); c.camera.left = -13; c.camera.right = 13; c.camera.top = 10; c.camera.bottom = -9; c.camera.near = 1; c.camera.far = 40; c.bias = -0.0006; c.normalBias = 0.03; c.radius = 2.5; c.camera.updateProjectionMatrix();
      this.scene.traverse((o) => { const m = (o as THREE.Mesh).material; if (m && !Array.isArray(m)) m.needsUpdate = true; });
    }
    this.ratio = Math.min(devicePixelRatio || 1, high ? 2 : 1); this.slow = 0;
    this.hud.crosshair(s.crosshair);
    if (s.aimMode === 'cursor') { this.fallback = false; this.lockFails = 0; if (this.locked) document.exitPointerLock(); }
    this.modeChanged();
    if (this.w > 1) this.resize();
  }
  introduce(...[star, title, line, done]: Parameters<RangeHandle['introduce']>): void {
    this.endShow();
    if (this.paused || this.dead || this.act) { done(); return; }
    this.letGo();
    this.show = { done, t0: performance.now(), s: new Show({ renderer: this.renderer, yard: this.scene, view: this.cam, toy: this.toy, gold: this.gold, root: this.hud.root, sfx: this.api.sfx, calm: this.calm(), star, title, line }) };
  }
  /** Back to the yard exactly as it was left. The time away counts for nobody. */
  private endShow(): void {
    const w = this.show; if (!w) return;
    this.show = null; w.s.dispose();
    const ms = performance.now() - w.t0;
    for (const t of this.targets.live) if (t.born) t.born += ms;
    this.mode.slip(ms); this.streakAt += ms; this.quietAt += ms;
    w.done();
  }
  captureMouse(on: boolean): void {
    if (this.dead || this.api.settings().aimMode !== 'fps') return;
    if (!on) { this.retry = 0; if (this.locked) { this.letting = true; document.exitPointerLock(); } return; }
    if (this.paused || this.locked) return;
    // Asked for by hand: worth another try even where it failed before.
    if (this.fallback) { this.fallback = false; this.lockFails = 0; this.modeChanged(); }
    this.askLock();
  }
  setPaused(p: boolean): void {
    if (p === this.paused || this.dead) return;
    if (p) this.endShow();
    this.paused = p; this.letGo();
    if (p) { cancelAnimationFrame(this.raf); if (this.locked) document.exitPointerLock(); } else { this.last = 0; this.resize(); this.raf = requestAnimationFrame(this.frame); }
  }
  dispose(): void {
    if (this.dead) return;
    if (this.show) { this.show.s.dispose(); this.show = null; }
    this.dead = true; cancelAnimationFrame(this.raf); this.letGo(); this.ro.disconnect(); this.listen(false);
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.booth?.geometry.dispose(); this.props?.dispose(); this.escape.dispose(); this.syrup.dispose(); this.zone.dispose(); this.yard.dispose(); this.targets.dispose(); this.fx.dispose(); this.gun.dispose();
    for (const m of this.labels) { (m as THREE.MeshLambertMaterial).map?.dispose(); m.dispose(); }
    this.toy.dispose(); this.gold.dispose(); this.sun.shadow.dispose(); this.renderer.dispose(); this.renderer.forceContextLoss(); this.hud.dispose();
  }

  // ---------- Modes ----------
  private leave(): void {
    this.letGo(); this.mode.end(); this.drill = null; this.streak = 0;
    if (this.fight) { this.fight = null; this.yard.focus(false); }
    if (this.golden?.t) { this.targets.release(this.golden.t); this.golden.t = null; }
    if (this.booth) { this.scene.remove(this.booth); this.booth.geometry.dispose(); this.booth = null; this.stand = null; this.yard.focus(false); }
  }
  private free(): void { this.leave(); this.mode = new FreePlay(this); }
  finished(r: DrillResult): void { this.free(); this.api.drillFinished(r); }
  spread(): number { return this.fps ? 4.6 : Math.min(4.9, this.half10 * 0.86); }
  region(): Region { return { x: this.fps ? 3.9 : Math.min(3.9, this.half10 * 0.91 * 0.8), y0: 1.0, y1: 3.75 }; }
  calm(): boolean { return this.api.settings().reducedMotion; }

  // ---------- Input ----------
  /** A finger cannot be captured, so touch always aims where it points. */
  private get fps(): boolean { return this.api.settings().aimMode === 'fps' && !this.fallback && !this.touch; }
  private listen(on: boolean): void {
    const c = this.canvas, f = on ? 'addEventListener' : 'removeEventListener';
    c[f]('pointerdown', this.down as EventListener); c[f]('pointermove', this.moveEv as EventListener); c[f]('pointerup', this.upEv as EventListener); c[f]('pointercancel', this.upEv as EventListener); c[f]('pointerleave', this.leaveEv as EventListener); c[f]('contextmenu', this.stopEv);
    window[f]('keydown', this.key as EventListener, true); window[f]('blur', this.letGo);
    document[f]('pointerlockchange', this.lockEv); document[f]('pointerlockerror', this.lockErr);
  }
  private stopEv = (e: Event): void => e.preventDefault();
  /** Event clock, so a click between two frames is timed when it happened. */
  private stamp(e: Event): number { const n = performance.now(); return Math.abs(n - e.timeStamp) < 500 ? e.timeStamp : n; }
  private place(e: PointerEvent): void {
    const r = this.canvas.getBoundingClientRect();
    this.px = (e.clientX - r.left) * (this.w / (r.width || 1)) + this.offX; this.py = (e.clientY - r.top) * (this.h / (r.height || 1)) + this.offY;
    this.hud.at(this.px, this.py); this.hud.showCross(true);
  }
  /** A thumb on or just below a balloon takes hold of it, and stays out of the way. A target under the thumb is shot first; holding on still grabs. */
  private latch(held: boolean): boolean {
    const b = this.probe().find((p) => soaks(p.t) && p.born && !p.down); if (!b || !this.mode.open) return false;
    const dx = this.px - b.x, dy = this.py - b.y;
    if (Math.abs(dx) > b.r + 50 || dy < -b.r - 15 || dy > b.r + 130) return false;
    if (!held) { this.aim(); if (this.targets.pick(this.o, this.d, this.pad, (t) => t !== b.t)) return false; }
    this.offX -= dx; this.offY -= dy; this.px = b.x; this.py = b.y; this.hud.at(this.px, this.py);
    return (this.latched = true);
  }
  private moveEv = (e: PointerEvent): void => {
    if (this.paused || this.show) return;
    if (this.fps) {
      // Chrome on Windows can report one absurd jump after a capture; no hand moves that far in one event.
      if (!this.locked || Math.abs(e.movementX) > 900 || Math.abs(e.movementY) > 900) return;
      const k = this.api.settings().sensitivity * DEG;
      this.yaw = THREE.MathUtils.clamp(this.yaw - e.movementX * k, -YAW, YAW); this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * k, PITCH_DOWN, PITCH_UP);
    } else if (this.pointer < 0 || e.pointerId === this.pointer) this.place(e);
  };
  private down = (e: PointerEvent): void => {
    if (this.paused || e.button !== 0 || this.held) return;
    e.preventDefault();
    // During an entrance a click only ever moves it along. It may also win back a mouse that got away.
    if (this.show) { this.show.s.skip(); if (this.fps && !this.locked) this.askLock(); return; }
    const was = this.fps; this.touch = e.pointerType === 'touch'; this.offX = this.offY = 0; this.latched = false;
    if (was !== this.fps) this.modeChanged();
    if (this.fps) { if (!this.locked) { this.askLock(); return; } } else {
      this.place(e); if (this.touch) this.latch(false);
      try { this.canvas.setPointerCapture(e.pointerId); } catch { /* scripted events have no live pointer */ }
    }
    this.pointer = e.pointerId; this.held = true; this.holdAt = this.stamp(e); this.holdTrack = false;
    this.fire(this.holdAt);
  };
  private upEv = (e: PointerEvent): void => { if (e.pointerId === this.pointer || this.fps) this.letGo(); };
  private leaveEv = (e: PointerEvent): void => { if (!this.show && !this.fps && !this.held && e.pointerType === 'mouse') this.hud.showCross(false); };
  private letGo = (): void => { this.held = false; this.pointer = -1; this.holdTrack = false; if (this.mode) this.mode.release(); if (this.looping) { this.looping = false; this.api.sfx.loop('trackTick', 0); } };
  private key = (e: KeyboardEvent): void => {
    if (this.show && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(Shift|Control|Alt|Meta|F\d+)$/.test(e.key)) { e.stopPropagation(); if (e.key === ' ') e.preventDefault(); if (!e.repeat) this.show.s.skip(); return; }
    if (e.key === 'Escape' && this.act && !this.paused) { e.stopPropagation(); this.abortDrill(); }
  };

  private askLock(): void {
    if (this.asking || this.locked) return;
    this.asking = true;
    const bad = (err: unknown): void => { this.asking = false; this.refused(err instanceof DOMException ? err.name : ''); };
    const ask = (raw: boolean): void => {
      let p: Promise<void> | undefined;
      try { p = this.canvas.requestPointerLock(raw ? { unadjustedMovement: true } : undefined) as unknown as Promise<void> | undefined; } catch (err) { bad(err); return; }
      if (!p || typeof p.then !== 'function') { this.asking = false; return; } // old browsers answer by event only
      this.promised = true;
      p.then(() => { this.asking = false; }, (err: unknown) => { if (raw && err instanceof DOMException && err.name === 'NotSupportedError') ask(false); else bad(err); });
    };
    if (typeof this.canvas.requestPointerLock !== 'function') { this.lockFails = 9; bad(null); return; }
    ask(true);
  }
  private refused(name: string): void {
    if (this.dead || this.locked) return;
    this.lockFails++;
    // After Esc browsers refuse for about a second. Only give up when it never worked here.
    if (!this.everLocked && ((name !== '' && name !== 'NotAllowedError') || this.lockFails >= 2)) {
      this.fallback = true; this.modeChanged(); this.api.pointerLockChanged(false);
      this.hud.notice('This page cannot capture the mouse. Aiming with the cursor instead.', 6);
    } else {
      this.aimNotice();
      // A drill that is waiting for the mouse asks once more when the browser's cool-down is over.
      if (this.act && !this.retry) this.retry = 1.4;
    }
  }
  private lockErr = (): void => { if (!this.promised && this.fps) { this.asking = false; this.refused(''); } };
  private lockEv = (): void => {
    const on = document.pointerLockElement === this.canvas;
    if (on === this.locked) return;
    const letting = this.letting; this.letting = false;
    this.locked = on; if (on) { this.retry = 0; this.everLocked = true; this.lockFails = 0; this.hud.notice(null); }
    this.letGo(); this.api.pointerLockChanged(on); this.modeChanged();
    // Esc or losing the window ends a drill. Letting the mouse go on purpose only holds it.
    if (!on && !letting && this.act && this.act.phase !== 'over' && !this.paused && this.fps) this.abortDrill();
  };
  private aimNotice(): void { this.hud.notice('Click to aim', 1e9); }
  private modeChanged(): void {
    if (this.fps) {
      this.canvas.style.cursor = this.locked ? 'none' : 'pointer'; this.hud.at(this.w / 2, this.h / 2); this.hud.showCross(true);
      if (!this.locked) this.aimNotice();
    } else { this.canvas.style.cursor = 'none'; this.yaw = 0; this.pitch = TILT; this.hud.at(this.px, this.py); if (this.api.settings().aimMode === 'cursor') this.hud.notice(null); }
    if (this.w > 1) this.layout();
  }

  // ---------- Aim ----------
  /** Ray through the crosshair. Uses the camera as last drawn, so parallax can never pull a shot off the crosshair. */
  private aim(): void {
    this.o.copy(this.cam.position);
    if (this.fps) this.d.set(0, 0, -1).applyQuaternion(this.q.setFromEuler(this.e.set(this.pitch, this.yaw, 0)));
    else this.d.set((this.px / this.w) * 2 - 1, 1 - (this.py / this.h) * 2, 0.5).unproject(this.cam).sub(this.o).normalize();
  }
  aimAt(z: number): THREE.Vector3 { this.aim(); return new THREE.Vector3().copy(this.d).multiplyScalar(Math.min(60, (z - this.o.z) / Math.min(-0.05, this.d.z))).add(this.o); }
  private get pad(): number { return (this.touch ? 13 : 1) / this.focal; }
  /** Extra room for a finger on anything that moves. */
  private get loose(): number { return this.touch ? 26 / this.focal : this.pad; }

  private fire(now: number): void {
    if (!this.mode.open) return;
    this.aim();
    let h = this.targets.pick(this.o, this.d, this.pad);
    if (!h && this.touch) h = this.targets.pick(this.o, this.d, this.loose, (t) => MOVING.has(t.kind));
    this.mode.shot();
    if (h && soaks(h.target)) { this.squirt(h); return; }
    this.gun.shoot(); this.hud.kick(); this.gun.muzzle(this.v);
    this.api.sfx.play('shot', { volume: 0.5 * this.gun.loud, pitch: this.gun.pitch * (0.96 + Math.random() * 0.08) });
    // Scenery comes last: whatever can be scored has already had its chance.
    const near = !h && this.targets.live.some((t) => soaks(t) && t.born && this.targets.test(t, this.o, this.d, 0.035, t.mesh.position.distanceTo(this.o)) > 0), prop = h || near || this.fight ? null : this.scenic();
    const far = h ? h.point : prop ?? this.aimAt(-15);
    if (!h && !prop && far.y < 0) far.lerp(this.o, far.y / (far.y - this.o.y));
    this.fx.cork(this.v, far);
    if (h) { if (h.target.kind === 'golden') this.gotGolden(h); else this.mode.hit(h, now); return; }
    // Grabbing at a balloon and just missing it is tracking, not a stray shot.
    if (near) { this.holdTrack = true; return; }
    if (!this.act && this.yard.poke(this.o, this.d)) return;
    // Playing with the yard is free. In a drill the shot is still a miss.
    if (prop) { this.props!.strike(this.o, this.d, this.pad); if (!this.drill) return; }
    this.mode.miss(now);
  }

  /** The scenery as triangles. Made when first needed, and again once the props have shifted for another screen. */
  private sight(): Sight { return (this.scenery ??= new Sight(new THREE.Vector3(0, EYE, 0), [this.zone.group], [this.props!.group])); }
  /** The reacting prop under the crosshair, if nothing solid stands in front of it. */
  private scenic(): THREE.Vector3 | null {
    const p = this.props!.aim(this.o, this.d, this.pad); if (!p) return null;
    this.crew ??= new Sight(new THREE.Vector3(0, EYE, 0), this.yard.solids());
    return this.sight().blocked(this.o, p) || (!this.booth && this.crew.blocked(this.o, p)) || this.stand?.blocked(this.o, p) ? null : p;
  }
  /** Tells the flying bits where the targets are, so nothing ever crosses in front of one. */
  private shield(): number {
    if (!this.props!.bits.busy && !this.syrup.flying) return 0;
    let n = 0; const e = this.cam.position, g = this.guard;
    for (const t of this.targets.live) {
      if (n >= 32) break;
      const c = t.mesh.position, s = t.shape, d = Math.max(0.1, e.z - c.z), up = s.type === 'cylinder' ? s.h / 2 : s.type === 'poly' ? 0.4 : 0, r = (s.type === 'cylinder' ? 0.36 : s.type === 'disc' ? s.r * (t.kind === 'coin' ? 2.4 : 1.05) : s.type === 'ellipsoid' ? s.ry : 0.6) * t.mesh.scale.x, j = n++ * 4;
      g[j] = (c.x - e.x) / d; g[j + 1] = (c.y + up - e.y) / d; g[j + 2] = r / d; g[j + 3] = d;
    }
    return n;
  }

  private readonly eye0 = new THREE.Vector3(0, EYE, 0);
  /** Slope of the view at its top edge, looking straight ahead. */
  private get rise(): number { return this.fps ? 0.34 : Math.tan(Math.atan(this.th * this.h / this.w) + TILT); }
  /** Is a live target inside this box of the screen? */
  private inLane = (x: number, y: number, w: number, h: number): boolean => {
    for (const t of this.targets.live) {
      const s = t.shape, p = this.v2.copy(t.mesh.position); if (s.type === 'cylinder') p.y += s.h / 2; const r = ((s.type === 'cylinder' ? 0.42 : s.type === 'disc' ? s.r * 1.6 : 0.68) * t.mesh.scale.x * this.focal) / p.distanceTo(this.cam.position) + 6; p.project(this.cam); if (p.z > 1) continue;
      const a = (p.x * 0.5 + 0.5) * this.w, b = (0.5 - p.y * 0.5) * this.h; if (a + r > x && a - r < x + w && b + r > y && b - r < y + h) return true;
    }
    return false;
  };

  /** Every click on a balloon: a jet, a slap of water, a wobble. Keep holding and the jet stays on. */
  private squirt(h: Hit): void {
    const p = h.point;
    this.holdTrack = true; this.tapT = 0.13; this.gun.shoot(); this.hud.kick();
    h.target.wob = Math.min(0.3, h.target.wob + 0.16); this.mode.tap();
    this.fx.burst(p.x, p.y, p.z, { n: 9, speed: 2.6, colors: [0xbfeaff, 0xffffff, 0x74cdf6], size: 0.75, life: 0.5, dz: 1.8, up: 1 });
    this.api.sfx.play('splash', { volume: 0.3, pitch: 1.35 + Math.random() * 0.15 });
  }

  // ---------- Stage: where things may appear ----------
  eye(): THREE.Vector3 { return this.cam.position; }
  /** Host pixels of a world point when looking straight ahead, so it means the same in both aim modes. */
  private flat(x: number, y: number, z: number): { x: number; y: number } {
    const c = Math.cos(TILT), s = Math.sin(TILT), ry = y - EYE, d = -z * c + ry * s, up = ry * c + z * s, tv = this.th / (this.w / this.h);
    return { x: (x / (d * this.th) + 1) * 0.5 * this.w, y: (1 - up / (d * tv)) * 0.5 * this.h };
  }
  /** The UI's counters sit top left: a block on a desktop, a full-width strip on a phone. */
  private get ui(): { w: number; h: number } { return this.w > 720 ? { w: 360, h: 310 } : { w: this.w, h: 118 }; }
  sky(z: number): ReturnType<Stage['sky']> {
    const d = -z, edge = d * this.th, tv = this.th / (this.w / this.h), mid = EYE + Math.tan(TILT) * d, top = mid + d * tv, ui = this.ui, X = Math.min(4.7, edge * 0.84), wide = ui.w < this.w;
    const row = wide ? 60 : ui.h + 14, y1 = Math.max(3.75, Math.min(4.9, mid + (1 - (2 * row) / this.h) * d * tv - 0.8));
    const x0 = wide ? Math.max(-X, Math.min(X - 2.4, ((2 * (ui.w + 40)) / this.w - 1) * edge + 0.5)) : -X;
    return { x0, x1: X, y0: Math.min(3.55, y1 - 0.35), y1, edge: Math.min(edge, 11), top: Math.min(top, 9) };
  }
  perches(): readonly Perch[] { return [...perches(this.zoneId), ...this.yard.perches()]; }
  /** Host pixels in the view as last drawn. */
  private shown(x: number, y: number, z: number): { x: number; y: number } { const v = new THREE.Vector3(x, y, z).project(this.cam); return { x: (v.x * 0.5 + 0.5) * this.w, y: (0.5 - v.y * 0.5) * this.h }; }
  inView(x: number, y: number, z: number, r: number): boolean {
    // A captured mouse may be looking anywhere: only what is in view now will do.
    const at = (a: number, b: number, c: number): { x: number; y: number } => this.fps ? this.shown(a, b, c) : this.flat(a, b, c), p = at(x, y, z), ui = this.ui, px = (r / -z) * (this.h / 2) / (this.th / (this.w / this.h)), m = px + 14;
    if (p.x < m || p.x > this.w - m || p.y < m || p.y > this.h * 0.9 || (p.x < ui.w + m && p.y < ui.h + m) || (p.x > this.w - 70 - m && p.y < 70 + m) || (p.x > this.w - 330 - m && p.y > this.h - 90 - m)) return false;
    // The app's prompt sign: top centre, or near the bottom of a narrow window.
    if (Math.abs(p.x - this.w / 2) < 200 + m && (this.w > 860 ? p.y < 100 + m : p.y > this.h - 160 - m)) return false;
    for (const t of this.targets.live) {
      if (t.kind === 'golden') continue;
      const c = t.mesh.position, s = t.shape, up = s.type === 'cylinder' ? s.h / 2 : 0, q = at(c.x, c.y + up, c.z), k = this.h / 2 / (this.th / (this.w / this.h)) / -c.z, hw = (s.type === 'cylinder' || s.type === 'disc' ? s.r : 0.4) * k * t.mesh.scale.x, hh = (up || hw / k) * k;
      // The balloon drifts, so it gets a wide berth.
      const gap = px + (t.kind === 'balloon' ? 70 : 9);
      if (Math.abs(q.x - p.x) < hw + gap && Math.abs(q.y - p.y) < hh + gap) return false;
    }
    const eye = this.v.set(0, EYE, 0);
    this.crew ??= new Sight(eye.clone(), this.yard.solids());
    return this.sight().clear(x, y, z, r) && this.crew.clear(x, y, z, r);
  }
  leap(from: THREE.Vector3, t: Target): void {
    const p = t.mesh.position, n = Math.min(10, this.mode instanceof FreePlay ? this.mode.mint.chain : 0);
    this.fx.beam(from, p, COIN_COLORS[t.tier], 0.035); 
    // Behind the coin, never over it.
    this.fx.star(new THREE.Vector3().copy(p).sub(this.cam.position).setLength(0.9).add(p), this.cam.position, 0.55 + n * 0.04, 0xffffff, 0.14);
    this.fx.burst(p.x, p.y, p.z, { n: 4 + n, speed: 1.6 + n * 0.12, colors: [COIN_COLORS[t.tier], 0xffffff, 0xfff0b8], size: 0.6, life: 0.45, up: 0.6, grav: 0.4 });
  }
  chased(at: THREE.Vector3, tier: 1 | 2 | 3, chain: number, caught: boolean): void {
    const pan = THREE.MathUtils.clamp(at.x / 6, -0.6, 0.6), n = Math.min(chain, 12);
    if (caught) this.fx.flip(at, tier, Math.hypot(at.x, at.z) / 10);
    if (chain < 2) { this.fx.burst(at.x, at.y, at.z, { n: 4, speed: 0.8, colors: [COIN_COLORS[tier], 0xffffff], size: 0.5, life: 0.4, up: 0.4, grav: 0.2 }); if (!caught) this.api.sfx.play('plink', { volume: 0.12, pitch: 1.2, pan }); return; }
    this.fx.burst(at.x, at.y, at.z, { n: 10 + n * 3, speed: 3.4 + n * 0.15, colors: [COIN_COLORS[tier], 0xffffff, 0xfff0b8], size: 0.9, life: 1, up: 2.2, grav: 0.6 });
    this.fx.star(at, this.cam.position, 0.7 + n * 0.05, PAL.mustard, 0.16);
    this.hud.float(at, `Chain of ${chain}`, 'pop', 1.5, 34);
    this.echo(0.12, () => this.api.sfx.play('unlock', { volume: 0.8, pitch: 1 + n * 0.06, pan }));
  }
  tailwind(seconds: number): void { if (!this.calm()) { this.fx.gust(seconds); this.gustLeft = seconds; } this.api.sfx.play('whoosh', { volume: 0.5, pitch: 0.8 }); }
  private echo(t: number, f: () => void): void { this.echoes.push({ t, f }); }

  // ---------- Stage: what a hit feels like ----------
  private juice(): number { return this.calm() ? 0.5 : 0.8 + this.api.flow() * 0.7; }
  private bump(): number { const n = performance.now(); if (n - this.streakAt > 5000) this.streak = 0; this.streakAt = n; return this.streak++; }
  kill(h: Hit, strong: boolean, text: string, style: FloatStyle = ''): void {
    const t = h.target, p = h.point, j = this.juice(), n = this.bump(), pan = THREE.MathUtils.clamp(p.x / 6, -0.6, 0.6), high = this.api.settings().quality === 'high';
    this.hud.hitmark(strong);
    this.fx.star(p, this.cam.position, (strong ? 0.62 : 0.42) * (0.85 + j * 0.2), strong ? PAL.mustard : 0xffffff);
    if (t.kind === 'can') {
      this.fx.tumble(t.mesh, t.label, h.ox, (h.oy + 1) / 2, 0.85 + this.api.flow() * 0.4);
      this.fx.burst(p.x, p.y, p.z, { n: Math.round((high ? 8 : 5) * j), speed: 2.6, colors: [this.fx.labelColor(t.label), 0xe8ecef, 0xffffff], size: 0.8, life: 0.55 });
      this.api.sfx.play('plink', { pitch: climb(n), pan });
      if (strong) this.api.sfx.play('bull', { volume: 0.5, pan });
    } else if (t.kind === 'plate') {
      const c = t.mesh.position;
      this.fx.burst(c.x, c.y, c.z, { n: Math.round((strong ? 30 : 20) * j), speed: strong ? 4.2 : 3, colors: [PAL.cobalt, PAL.white, PAL.tomato, PAL.white, PAL.mustard], size: 1.7, life: 1.1, up: 1.4 });
      this.api.sfx.play(strong ? 'bull' : 'plink', { pitch: strong ? 1 + Math.min(n, 12) * 0.02 : climb(n) * 0.8, pan });
    } else if (t.kind === 'coin') {
      const c = t.mesh.position, k = t.tier, m = Math.min(12, t.chain), up = climb(Math.min(9, t.chain - 1));
      this.fx.burst(c.x, c.y, c.z, { n: Math.round((8 + k * 3 + m * 3) * j), speed: 3 + k * 0.5, colors: [COIN_COLORS[k], 0xffffff, 0xfff0b8], size: 0.75, life: 0.8, up: 2, grav: 0.6 });
      this.api.sfx.play('pop', { pitch: 1.2 + m * 0.06, volume: 0.45, pan }); this.api.sfx.play('plink', { pitch: (0.95 + k * 0.1) * up, volume: 0.9, pan });
      this.echo(0.06, () => this.api.sfx.play('plink', { pitch: (0.95 + k * 0.1) * 1.5 * up, volume: 0.6, pan }));
    } else if (t.kind === 'cap') {
      this.fx.burst(p.x, p.y, p.z, { n: Math.round(9 * j), speed: 3, colors: [PAL.tomato, PAL.white, PAL.metal], size: 0.6, life: 0.6, dz: 1.2 });
      this.api.sfx.play('plink', { pitch: climb(n) * 1.25, pan });
    } else {
      this.fx.burst(p.x, p.y, p.z, { n: Math.round(9 * j), speed: 2.6, colors: [this.targets.color(t), PAL.wood, PAL.white], size: 0.9, life: 0.6, dz: 1 });
      this.api.sfx.play('plink', { pitch: climb(n) * 0.7, pan });
    }
    if (text) this.hud.float(p, text, style);
    if (strong && !this.calm()) this.stopFx = 0.035;
    if (t.flips) t.down = 1; else this.targets.release(t);
  }
  burst(t: Target, text: string | GoldenReward): void {
    // In the yard a full balloon gets away. In a drill it just goes pop, because the next one is due.
    const p = t.mesh.position.clone(), j = this.juice(), n = this.bump(), big = typeof text !== 'string', off = !this.drill, calm = this.calm();
    if (off) this.escape.launch(p, this.cam.position, this.targets.color(t), t.mesh.scale.x, this.fps ? 0.5 : this.th, this.rise, calm);
    if (big) {
      this.fx.burst(p.x, p.y, p.z, { n: Math.round(34 * j), speed: 7, colors: [0x74cdf6, 0xbfeaff, 0xffffff], size: 1.25, life: 1.5, up: 2.6, dz: 1.6 });
      if (!off) this.fx.burst(p.x, p.y, p.z, { n: Math.round(14 * j), speed: 8, colors: [this.targets.color(t), this.targets.color(t), 0xffffff], size: 2.6, life: 1.3, up: 1.8, grav: 0.55 });
    }
    if (!off) this.fx.burst(p.x, p.y, p.z, { n: Math.round(18 * j), speed: 5, colors: [this.targets.color(t)], size: 1.5, life: 0.7, up: 0.5 });
    this.fx.burst(p.x, p.y, p.z, { n: Math.round(20 * j), speed: 3, colors: [0xbfeaff, 0xe6f8ff], size: 0.8, life: 0.9, up: 1.5 });
    this.fx.star(p, this.cam.position, big ? 1.35 : 0.95, 0xffffff, 0.12);
    this.hud.hitmark(true);
    if (typeof text === 'string') this.hud.float(p, text, 'crit', 1); else { this.hud.hush(); this.hud.float(p, text.title, 'pop', 2.2, -36); this.hud.float(p, text.text, 'popsub', 2.2, -5); }
    this.api.sfx.play('pop', { volume: off ? 0.35 : 1, pitch: (big ? 0.8 : 0.95) + Math.min(n, 10) * 0.03 }); if (off) this.api.sfx.play('squeal', { pan: THREE.MathUtils.clamp(p.x / 8, -0.5, 0.5) }); this.api.sfx.play('splash', { volume: big ? 0.9 : 0.4, pitch: big ? 0.85 : 1 });
    if (!this.calm()) this.stopFx = 0.03;
    this.targets.release(t);
  }
  welcome(t: Target): void {
    const p = t.mesh.position, y = p.y + (t.kind === 'can' ? 0.4 : 0);
    this.fx.burst(p.x, y, p.z, { n: this.calm() ? 6 : 16, speed: 3.2, colors: [PAL.mustard, PAL.white, PAL.tomato, PAL.lift], size: 1, life: 0.9, up: 2, grav: 0.7 });
    this.fx.star(this.v.set(p.x, y, p.z), this.cam.position, 0.7, PAL.mustard, 0.14);
    this.api.sfx.play('pop', { volume: 0.55, pitch: 1.25 + Math.random() * 0.2, pan: THREE.MathUtils.clamp(p.x / 6, -0.6, 0.6) });
  }
  private fromTwig = false;
  private newGun(at: THREE.Vector3): void {
    // The first real gun gets a proper welcome.
    const first = this.fromTwig; this.gun.arrived = this.fromTwig = false;
    if (first) { this.fx.burst(at.x, at.y, at.z, { n: 40, speed: 2.6, colors: [PAL.mustard, PAL.tomato, PAL.white, PAL.lift], size: 0.4, life: 1.2, up: 1.6, grav: 0.4 }); this.api.sfx.play('golden', { volume: 0.4, pitch: 0.75 }); }
    if (this.gun.rubber) this.api.sfx.play('squeal', { volume: 0.13, pitch: 1.7 });
    this.fx.burst(at.x, at.y, at.z, { n: this.calm() ? 8 : 26, speed: 1.5, colors: this.gun.confetti, size: 0.32, life: 0.8, up: 0.9, grav: 0.35 });
    this.api.sfx.play('pop', { volume: 0.6, pitch: 1.1 }); this.api.sfx.play('bull', { volume: 0.35, pitch: 1.3 });
  }
  whiff(text = ''): void {
    this.streak = 0;
    const p = this.aimAt(this.booth ? BOOTH_Z - 0.3 : -15);
    if (p.y < 0) p.lerp(this.o, p.y / (p.y - this.o.y));
    if (p.y < 3.4 || this.booth) this.fx.burst(p.x, Math.max(0.05, p.y), p.z, { n: 5, speed: 1.3, colors: [this.booth ? PAL.white : this.zone.look.dust], size: 0.8, life: 0.4, up: 0.8 });
    // An empty fence is only there to be knocked on.
    if (!this.drill && !this.api.yard().cans) { this.fx.star(p, this.cam.position, 0.4, 0xffffff); this.api.sfx.play('plink', { volume: 0.35, pitch: 0.42 + Math.random() * 0.12 }); return; }
    this.api.sfx.play('miss', { volume: 0.5 });
    if (text) this.hud.float(this.aimAt(-9), text, 'bad', 0.7);
  }
  get bits(): Bits { return this.props!.bits; }
  sauce(at: THREE.Vector3): void { this.syrup.burst(at, this.calm(), this.api.settings().quality === 'high', this.fps ? this.th * 0.9 : this.th, this.rise, this.w, this.h, true); }
  private gotGolden(h: Hit): void {
    const r = this.api.golden(), p = h.target.mesh.position.clone();
    this.golden = null;
    this.syrup.burst(p, this.calm(), this.api.settings().quality === 'high', this.fps ? this.th * 0.9 : this.th, this.rise, this.w, this.h);
    this.fx.burst(p.x, p.y, p.z, { n: this.calm() ? 8 : 30, speed: 5.5, colors: [PAL.mustard, 0xffb53a, 0xfff6cf, 0xd97a14], size: 1.3, life: 1.3, up: 3 });
    this.fx.star(p, this.cam.position, 1.6, PAL.mustard, 0.16);
    this.targets.release(h.target);
    this.hud.hitmark(true); this.hud.float(p, r.title, 'gold', 2.2); this.hud.float(p, r.text, 'sub', 2.2, 36);
    this.api.sfx.play('golden'); this.api.sfx.play('splat'); if (!this.calm()) this.stopFx = 0.04;
  }
  private quietPlink(): void { const n = performance.now(); if (n < this.quietAt) return; this.quietAt = n + 1400; this.api.sfx.play('plink', { volume: 0.07, pitch: 0.7 + Math.random() * 0.5 }); }

  // ---------- Frame ----------
  private resize(): void {
    this.w = Math.max(1, this.host.clientWidth); this.h = Math.max(1, this.host.clientHeight);
    this.renderer.setPixelRatio(Math.max(0.7, this.ratio * (1 - this.slow * 0.15))); this.renderer.setSize(this.w, this.h, false);
    this.layout();
    if (this.fps) this.hud.at(this.w / 2, this.h / 2);
  }
  private layout(): void {
    const a = this.w / this.h, fov = THREE.MathUtils.clamp(this.api.settings().fov, 60, 120);
    let th = Math.tan((fov * DEG) / 2);
    if (this.fps) th = Math.min(th, Math.tan(42 * DEG) * a);
    else {
      // Cursor mode frames the yard: narrower on a phone so targets stay finger-sized, never letterboxed on a wide window.
      th = Math.tan((THREE.MathUtils.clamp(fov * 0.7, 45, 80) * THREE.MathUtils.clamp(a / 1.15, 0.6, 1) * DEG) / 2);
      th = Math.max(th, Math.tan(17.5 * DEG) * a);
    }
    this.th = th;
    this.baseV = 2 * Math.atan(th / a) / DEG;
    this.cam.aspect = a; this.half10 = th * 10; this.lens(0);
    this.gun.layout(th, th / a); this.yard.layout(this.fps ? 6 : this.half10); this.props?.layout(this.fps ? 6 : this.half10); this.scenery = null;
    this.pose(0);
  }
  private baseV = 50;
  private lens(extra: number): void { this.cam.fov = this.baseV - extra; this.cam.updateProjectionMatrix(); this.focal = this.h / 2 / Math.tan((this.cam.fov * DEG) / 2); }
  private pose(dt: number): void {
    if (this.fps) { this.cam.position.set(0, EYE, 0); this.cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ'); } else {
      const k = this.calm() ? 0 : 1, f = 1 - Math.exp(-dt * 7), nx = (this.px / this.w) * 2 - 1, ny = 1 - (this.py / this.h) * 2;
      this.cam.position.x += (nx * 0.22 * k - this.cam.position.x) * f; this.cam.position.y += (EYE + ny * 0.09 * k - this.cam.position.y) * (dt ? f : 1); this.cam.position.z = 0;
      this.cam.rotation.set(TILT, 0, 0, 'YXZ');
    }
    if (this.tremor > 0) { this.tremor = Math.max(0, this.tremor - dt * 1.9); const k = this.tremor ** 2 * 0.09; this.cam.position.x += Math.sin(this.time * 71) * k; this.cam.position.y += Math.sin(this.time * 89 + 1) * k; }
    this.cam.updateMatrixWorld();
  }

  private frame = (ts: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    const raw = this.last ? (ts - this.last) / 1000 : 1 / 60; this.last = ts;
    this.step(Math.min(0.1, Math.max(0, raw)), raw * 1000);
  };
  /** One frame of game and picture. Public so the harness can step it in a hidden tab. */
  step(dt: number, frameMs = dt * 1000): void {
    if (this.show) { const over = this.show.s.update(dt, this.w, this.h); if (over) this.endShow(); else { this.draw(); return; } }
    const t0 = performance.now(), calm = this.calm();
    // The breeze picks up while Tailwind lasts.
    this.gustLeft -= dt; this.time += dt; this.windT += dt * (this.gustLeft > 0 ? 2.6 : 1); this.wind.value = calm ? 0 : this.windT; this.targets.calm = calm;
    if (this.echoes.length) { for (const e of this.echoes) e.t -= dt; const due = this.echoes.filter((e) => e.t <= 0); if (due.length) { this.echoes = this.echoes.filter((e) => e.t > 0); for (const e of due) e.f(); } }
    if (this.retry > 0 && (this.retry -= dt) <= 0) { this.retry = 0; if (this.act?.waiting) this.askLock(); }
    if (this.act) this.act.waiting = this.fps && !this.locked;
    // A drill keeps the gun it started with.
    if (!this.act && this.gun.change(this.api.gunLook())) this.api.sfx.play('whoosh', { volume: 0.45, pitch: 1.25, pan: 0.3 });
    this.mode.update(dt);
    this.fly(dt);
    if (this.booth) { this.boothUp = calm ? 1 : Math.min(1, this.boothUp + dt / 0.55); const u = 1 - this.boothUp; this.booth.position.y = -5 * u * u * u + Math.sin(this.boothUp * Math.PI) * 0.12; }
    this.targets.update(dt, this.cam.position);
    const want = calm || this.act ? 0 : this.api.flow() * 1.4;
    if (Math.abs(want - this.flowFov) > 0.01) { this.flowFov += (want - this.flowFov) * (1 - Math.exp(-dt * 1.5)); this.lens(this.flowFov); }
    this.pose(dt);
    this.aim();
    // Tracking: judged on exactly the frame about to be shown.
    let wet = false;
    const b = this.targets.live.find(soaks);
    this.tapT -= dt;
    if (b && this.held && this.mode.open) {
      if (this.touch && !this.latched && performance.now() - this.holdAt > 200 && this.latch(true)) { this.holdTrack = true; this.aim(); }
      const h = this.targets.pick(this.o, this.d, this.loose, (t) => t === b);
      // A slow click on a can must not turn into a squirt: the hose needs the balloon, or a clear hold.
      if (this.holdTrack || h || performance.now() - this.holdAt > 350) {
        wet = this.holdTrack = true;
        if (h && Math.random() < dt * 40) this.fx.burst(h.point.x, h.point.y, h.point.z, { n: 2, speed: 2.4, colors: [0xbfeaff, 0xffffff], size: 0.65, life: 0.4, dz: 1.7 });
        // The hose takes out whatever a boss throws, too.
        if (this.fight) { const j = this.targets.pick(this.o, this.d, this.loose, (t) => t.kind === 'foe'); if (j) this.mode.hit(j, performance.now()); }
        this.mode.hold(dt, h?.target ?? null);
        this.looping = true; this.api.sfx.loop('trackTick', h ? 0.55 + 0.45 * b.fill : 0.2);
      }
    }
    if (!wet && this.looping) { this.looping = false; this.api.sfx.loop('trackTick', 0); this.mode.release(); }
    const near = b && b.born > 0 && (this.fight ? b.fill < 0.12 : !this.drill && this.api.teachBalloon());
    this.hud.tag(near ? 'Hold fire' : null, b?.mesh.position, b ? (0.62 * b.scale * this.focal) / b.mesh.position.distanceTo(this.o) + 16 : 0, this.cam, this.w, this.h);
    this.v2.copy(this.d).applyQuaternion(this.q.copy(this.cam.quaternion).invert());
    this.gun.update(dt, this.v2, wet, calm, this.time);
    this.gun.obj.updateMatrixWorld(true);
    this.gun.muzzle(this.v); if (this.gun.arrived) this.newGun(this.v);
    if (this.gun.snapped) { this.gun.snapped = false; this.fromTwig = true; this.api.sfx.play('snap', { volume: 0.8, pitch: 1.25 }); this.fx.burst(this.v.x, this.v.y, this.v.z, { n: 14, speed: 1.3, colors: [0x8d6242, 0xe6c795, 0x7fb24a], size: 0.26, life: 0.7, up: 0.9, grav: 0.5 }); }
    this.v2.copy(this.d).multiplyScalar(b ? b.mesh.position.distanceTo(this.o) - 0.3 : 11).add(this.o);
    this.fx.stream(wet || this.tapT > 0, this.v, this.v2, this.time, dt);
    this.stopFx -= dt;
    this.fx.update(this.stopFx > 0 ? 0 : dt);
    this.yard.update(dt, this.time, calm);
    this.props!.clear(!!this.booth && this.boothUp > 0.4); this.props!.bits.watch(this.guard, this.shield(), this.cam.position); this.props!.update(dt, this.time, this.zone.look.gravity);
    this.syrup.update(dt, () => this.sight(), this.props!.bits, this.eye0, this.fps ? this.yaw : 0, this.inLane);
    if (this.escape.update(dt, this.props!.bits)) { this.fx.star(this.escape.at, this.cam.position, 3.4, 0xffffff, 0.16); this.api.sfx.play('pop', { volume: 0.1, pitch: 2.1 }); }
    this.zone.update(this.time, calm);
    this.hud.update(dt, this.cam, this.w, this.h, calm);
    this.draw();
    this.targets.seen(performance.now());
    const s = this.stats, cost = performance.now() - t0; s.cpu += (cost - s.cpu) * 0.05; s.frame += (frameMs - s.frame) * 0.05; s.calls = this.renderer.info.render.calls; s.tris = this.renderer.info.render.triangles;
    // Too slow for two seconds running: drop resolution a notch, at most twice.
    if (++this.frames % 120 === 0 && s.frame > 23 && s.frame < 70 && this.slow < 2 && this.ratio * (1 - this.slow * 0.15) > 0.9) { this.slow++; this.resize(); }
  }
  private draw(): void { if (this.show) this.show.s.draw(); else this.renderer.render(this.scene, this.cam); }

  private fly(dt: number): void {
    const g = this.golden;
    if (!g || this.act) return;
    g.at += dt;
    const u = g.at / g.dur, X = this.half10 * 0.95 + 0.7, hops = Math.max(1, Math.round(g.dur / 1.85));
    if (u >= 1) { if (g.t) this.targets.release(g.t); this.golden = null; return; }
    const x = -g.dir * X + 2 * X * g.dir * u, a = (u * hops) % 1, y = 2.0 + 2.3 * Math.sin(a * Math.PI), z = -9.4;
    g.t ??= this.targets.spawn('golden', x, y, z, { pop: 0 });
    g.t.mesh.position.set(x, y, z);
    // The hit shape is a ball round the can, so tumbling costs nobody a fair hit.
    // It rolls about its own axis, turned so both the staves and a lid show, and pitches over at the top of each bounce.
    const roll = this.calm() ? 0 : 1, hop = Math.floor(u * hops);
    g.t.mesh.rotation.set(roll * Math.sin(a * Math.PI) * 0.5 * (hop % 2 ? -1 : 1), g.dir * 0.85, -g.dir * roll * g.at * 10.5);
    // It lands heavily: a squash, and straight out of it again.
    const low = roll * Math.max(0, 1 - Math.min(a, 1 - a) * 14); g.t.mesh.scale.set(1 + low * 0.14, 1 - low * 0.2, 1 + low * 0.14);
    if (hop !== g.hop) { g.hop = hop; this.fx.burst(x, y - 0.4, z, { n: 7, speed: 1.8, colors: [0xfff6cf, PAL.mustard, PAL.white], size: 0.8, life: 0.5, up: 0.4 }); this.api.sfx.play('plink', { volume: 0.22, pitch: 0.5, pan: x / 8 }); this.api.sfx.play('miss', { volume: 0.45, pitch: 0.7, pan: x / 8 }); }
    if (Math.random() < dt * 30) this.fx.burst(x, y, z, { n: 1, speed: 0.7, colors: [0xfff6cf, PAL.mustard], size: 0.8, life: 0.9, grav: 0.2, up: 0 });
  }

  // ---------- For the harness ----------
  /** Where each hittable target is on screen, in host pixels, with its rough pixel radius. */
  probe(): { kind: string; x: number; y: number; r: number; born: number; down: number; slot: number; t: Target }[] {
    return this.targets.live.map((t) => {
      const c = new THREE.Vector3(0, t.shape.type === 'cylinder' ? t.shape.h / 2 : t.shape.type === 'poly' ? 0.3 : 0, 0).applyMatrix4(t.mesh.matrixWorld), d = c.distanceTo(this.cam.position), s = t.shape;
      const r = (s.type === 'cylinder' || s.type === 'disc' ? s.r : s.type === 'ellipsoid' ? s.rx : 0.3) * t.mesh.scale.x; c.project(this.cam);
      return { kind: t.kind, x: (c.x * 0.5 + 0.5) * this.w, y: (0.5 - c.y * 0.5) * this.h, r: (r / d) * this.focal, born: t.born, down: t.down, slot: t.slot, t };
    });
  }
  get inBoss(): BossFight | null { return this.fight; }
  get inDrill(): string | null { return this.drill ? this.drill.phase : null; }
  get isCursor(): boolean { return !this.fps; }
}
