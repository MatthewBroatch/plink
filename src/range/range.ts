import * as THREE from 'three';
import type { DrillDef, DrillResult, RangeApi, RangeHandle, ZoneId } from '../core/types';
import { BOOTH_Z, boothGeometry } from './booth';
import { Fx } from './fx';
import { PAL, canMaterials, toyMaterial } from './geo';
import { Gun } from './gun';
import { Hud, type FloatStyle } from './hud';
import { Drill, FreePlay, type Mode, type Stage } from './modes';
import type { Region } from './scoring';
import { Targets, type Hit, type Target } from './targets';
import { buildZone, type Zone } from './world';
import { Yard } from './yard';

const DEG = Math.PI / 180, EYE = 1.7, TILT = Math.atan2(0.4, 10);
const YAW = 48 * DEG, PITCH_UP = 34 * DEG, PITCH_DOWN = -24 * DEG;
/** Major pentatonic steps: the plinks climb two octaves, then ring on at the top. */
const SCALE = [0, 2, 4, 7, 9];
const climb = (n: number): number => { const k = n <= 10 ? n : 8 + (n % 3); return 2 ** ((12 * Math.floor(k / 5) + SCALE[k % 5]!) / 12); };

export class Range implements RangeHandle, Stage {
  readonly hud: Hud; readonly targets: Targets;
  private renderer: THREE.WebGLRenderer; private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
  private sun = new THREE.DirectionalLight(0xffffff, 3); private hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1.5); private fill = new THREE.DirectionalLight(0xffffff, 0.35);
  private wind = { value: 0 }; private toy = toyMaterial(this.wind); private labels = canMaterials(); private gold = new THREE.MeshLambertMaterial({ color: 0xffc62e, emissive: 0x9a6200 });
  private fx: Fx; private gun = new Gun(this.toy); private yard: Yard; private zone!: Zone; private booth: THREE.Mesh | null = null; private boothUp = 0;
  private mode!: Mode; private drill: Drill | null = null;
  private canvas = document.createElement('canvas'); private ro: ResizeObserver;
  private w = 1; private h = 1; private half10 = 6; private focal = 800; private ratio = 1; private slow = 0; private frames = 0;
  private raf = 0; private last = 0; private time = 0; private paused = false; private dead = false; private stopFx = 0; private flowFov = 0; private quietAt = 0;
  // Aim. Cursor mode works in pixels, FPS mode in angles.
  private px = 0; private py = 0; private yaw = 0; private pitch = TILT; private locked = false; private fallback = false; private lockFails = 0; private asking = false; private everLocked = false; private promised = false;
  private held = false; private holdAt = 0; private holdTrack = false; private touch = false; private pointer = -1;
  private streak = 0; private streakAt = 0; private looping = false;
  private golden: { t: Target | null; at: number; dur: number; dir: number } | null = null;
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
    this.fill.position.set(0, 3, 10);
    this.sun.target.position.set(0, 0, -11);
    this.cam.add(this.gun.obj);
    this.scene.add(this.cam, this.sun, this.sun.target, this.hemi, this.fill, this.fx.group, this.targets.group, this.yard.group);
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
    this.leave();
    this.drill = new Drill(this, def); this.mode = this.drill;
    if (this.drill.booth) {
      this.yard.focus(true);
      this.booth = new THREE.Mesh(boothGeometry(def.id, this.region()), this.toy); this.booth.castShadow = this.booth.receiveShadow = true; this.booth.position.y = -5; this.boothUp = 0;
      this.scene.add(this.booth);
    }
    if (this.fps && !this.locked) this.askLock();
  }
  abortDrill(): void { if (!this.drill) return; this.free(); this.api.drillAborted(); }
  spawnGolden(seconds: number): void {
    if (this.drill || this.golden) return;
    this.golden = { t: null, at: 0, dur: Math.max(2, seconds), dir: Math.random() < 0.5 ? 1 : -1 };
    this.api.sfx.play('golden', { volume: 0.35, pitch: 1.4 });
  }
  setZone(id: ZoneId): void {
    this.zone?.dispose();
    const z = (this.zone = buildZone(id, this.toy)), k = z.look;
    this.scene.add(z.group); this.scene.fog = new THREE.Fog(k.fog, k.fogNear, k.fogFar);
    this.sun.color.set(k.sun); this.sun.intensity = k.sunInt; this.sun.position.set(...k.sunPos).add(this.sun.target.position);
    this.hemi.color.set(k.hemiSky); this.hemi.groundColor.set(k.hemiGround); this.hemi.intensity = k.hemiInt; this.fill.intensity = id === 'boardwalk' ? 0.9 : 0.7;
    this.fx.gravity = k.gravity;
  }
  refreshHelpers(): void { this.yard.setCounts(this.api.helpers()); }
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
  setPaused(p: boolean): void {
    if (p === this.paused || this.dead) return;
    this.paused = p; this.letGo();
    if (p) { cancelAnimationFrame(this.raf); if (this.locked) document.exitPointerLock(); } else { this.last = 0; this.resize(); this.raf = requestAnimationFrame(this.frame); }
  }
  dispose(): void {
    if (this.dead) return;
    this.dead = true; cancelAnimationFrame(this.raf); this.letGo(); this.ro.disconnect(); this.listen(false);
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.booth?.geometry.dispose(); this.zone.dispose(); this.yard.dispose(); this.targets.dispose(); this.fx.dispose(); this.gun.dispose();
    for (const m of this.labels) { (m as THREE.MeshLambertMaterial).map?.dispose(); m.dispose(); }
    this.toy.dispose(); this.gold.dispose(); this.sun.shadow.dispose(); this.renderer.dispose(); this.renderer.forceContextLoss(); this.hud.dispose();
  }

  // ---------- Modes ----------
  private leave(): void {
    this.letGo(); this.mode.end(); this.drill = null; this.streak = 0;
    if (this.golden?.t) { this.targets.release(this.golden.t); this.golden.t = null; }
    if (this.booth) { this.scene.remove(this.booth); this.booth.geometry.dispose(); this.booth = null; this.yard.focus(false); }
  }
  private free(): void { this.leave(); this.mode = new FreePlay(this); }
  finished(r: DrillResult): void { this.free(); this.api.drillFinished(r); }
  spread(): number { return this.fps ? 4.6 : Math.min(4.9, this.half10 * 0.86); }
  region(): Region { return { x: this.fps ? 3.9 : Math.min(3.9, this.half10 * 0.91 * 0.8), y0: 1.0, y1: 3.75 }; }
  calm(): boolean { return this.api.settings().reducedMotion; }

  // ---------- Input ----------
  private get fps(): boolean { return this.api.settings().aimMode === 'fps' && !this.fallback; }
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
    this.px = (e.clientX - r.left) * (this.w / (r.width || 1)); this.py = (e.clientY - r.top) * (this.h / (r.height || 1));
    this.hud.at(this.px, this.py); this.hud.showCross(true);
  }
  private moveEv = (e: PointerEvent): void => {
    if (this.paused) return;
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
    this.touch = e.pointerType === 'touch';
    if (this.fps) { if (!this.locked) { this.askLock(); return; } } else {
      this.place(e);
      try { this.canvas.setPointerCapture(e.pointerId); } catch { /* scripted events have no live pointer */ }
    }
    this.pointer = e.pointerId; this.held = true; this.holdAt = this.stamp(e); this.holdTrack = false;
    this.fire(this.holdAt);
  };
  private upEv = (e: PointerEvent): void => { if (e.pointerId === this.pointer || this.fps) this.letGo(); };
  private leaveEv = (e: PointerEvent): void => { if (!this.fps && !this.held && e.pointerType === 'mouse') this.hud.showCross(false); };
  private letGo = (): void => { this.held = false; this.pointer = -1; this.holdTrack = false; if (this.mode) this.mode.release(); if (this.looping) { this.looping = false; this.api.sfx.loop('trackTick', 0); } };
  private key = (e: KeyboardEvent): void => { if (e.key === 'Escape' && this.drill && !this.paused) { e.stopPropagation(); this.abortDrill(); } };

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
    } else this.hud.notice('Click again to capture the mouse', 3);
  }
  private lockErr = (): void => { if (!this.promised && this.fps) { this.asking = false; this.refused(''); } };
  private lockEv = (): void => {
    const on = document.pointerLockElement === this.canvas;
    if (on === this.locked) return;
    this.locked = on; if (on) { this.everLocked = true; this.lockFails = 0; this.hud.notice(null); }
    this.letGo(); this.api.pointerLockChanged(on); this.modeChanged();
    if (!on && this.drill && this.drill.phase !== 'over' && !this.paused && this.fps) this.abortDrill();
  };
  private modeChanged(): void {
    if (this.fps) {
      this.canvas.style.cursor = this.locked ? 'none' : 'pointer'; this.hud.at(this.w / 2, this.h / 2); this.hud.showCross(true);
      if (!this.locked) this.hud.notice('Click to aim. Esc lets the mouse go.', 1e9);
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

  private fire(now: number): void {
    if (!this.mode.open) return;
    this.aim();
    const h = this.targets.pick(this.o, this.d, this.pad);
    if (h?.target.kind === 'balloon') { this.holdTrack = true; return; }
    this.gun.shoot(); this.hud.kick(); this.gun.muzzle(this.v);
    this.api.sfx.play('shot', { volume: 0.5, pitch: 0.96 + Math.random() * 0.08 });
    const far = h ? h.point : this.aimAt(-15);
    if (!h && far.y < 0) far.lerp(this.o, far.y / (far.y - this.o.y));
    this.fx.cork(this.v, far);
    if (h) { if (h.target.kind === 'golden') this.gotGolden(h); else this.mode.hit(h, now); return; }
    // Grabbing at a balloon and just missing it is tracking, not a stray shot.
    if (this.targets.live.some((t) => t.kind === 'balloon' && t.born && this.targets.test(t, this.o, this.d, 0.035, t.mesh.position.distanceTo(this.o)) > 0)) { this.holdTrack = true; return; }
    if (!this.drill && this.yard.poke(this.o, this.d)) return;
    this.mode.miss(now);
  }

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
  burst(t: Target, text: string): void {
    const p = t.mesh.position, j = this.juice(), n = this.bump();
    this.fx.burst(p.x, p.y, p.z, { n: Math.round(18 * j), speed: 5, colors: [this.targets.color(t)], size: 1.5, life: 0.7, up: 0.5 });
    this.fx.burst(p.x, p.y, p.z, { n: Math.round(20 * j), speed: 3, colors: [0xbfeaff, 0xe6f8ff], size: 0.8, life: 0.9, up: 1.5 });
    this.fx.star(p, this.cam.position, 0.95, 0xffffff, 0.12);
    this.hud.hitmark(true); this.hud.float(p, text, 'crit', 1);
    this.api.sfx.play('pop', { pitch: 0.95 + Math.min(n, 10) * 0.03 }); this.api.sfx.play('splash', { volume: 0.4 });
    if (!this.calm()) this.stopFx = 0.03;
    this.targets.release(t);
  }
  whiff(text = ''): void {
    this.streak = 0;
    const p = this.aimAt(this.booth ? BOOTH_Z - 0.3 : -15);
    if (p.y < 0) p.lerp(this.o, p.y / (p.y - this.o.y));
    if (p.y < 3.4 || this.booth) this.fx.burst(p.x, Math.max(0.05, p.y), p.z, { n: 5, speed: 1.3, colors: [this.booth ? PAL.white : this.zone.look.dust], size: 0.8, life: 0.4, up: 0.8 });
    this.api.sfx.play('miss', { volume: 0.5 });
    if (text) this.hud.float(this.aimAt(-9), text, 'bad', 0.7);
  }
  private gotGolden(h: Hit): void {
    const r = this.api.golden(), p = h.target.mesh.position.clone();
    this.golden = null;
    this.fx.tumble(h.target.mesh, -1, h.ox, 0.4, 1.1);
    this.fx.burst(p.x, p.y, p.z, { n: 44, speed: 5.5, colors: [PAL.mustard, 0xffe27a, 0xfff6cf, 0xffc62e], size: 1.4, life: 1.5, up: 3 });
    this.fx.star(p, this.cam.position, 1.6, PAL.mustard, 0.16);
    this.targets.release(h.target);
    this.hud.hitmark(true); this.hud.float(p, r.title, 'gold', 2.2); this.hud.float(p, r.text, 'sub', 2.2, 36);
    this.api.sfx.play('golden'); if (!this.calm()) this.stopFx = 0.04;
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
    this.baseV = 2 * Math.atan(th / a) / DEG;
    this.cam.aspect = a; this.half10 = th * 10; this.lens(0);
    this.gun.layout(th, th / a); this.yard.layout(this.fps ? 6 : this.half10);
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
    this.cam.updateMatrixWorld();
  }

  private frame = (ts: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    const raw = this.last ? (ts - this.last) / 1000 : 1 / 60; this.last = ts;
    this.step(Math.min(0.1, Math.max(0, raw)), raw * 1000);
  };
  /** One frame of game and picture. Public so the harness can step it in a hidden tab. */
  step(dt: number, frameMs = dt * 1000): void {
    const t0 = performance.now(), calm = this.calm();
    this.time += dt; this.wind.value = calm ? 0 : this.time;
    if (this.drill) this.drill.waiting = this.fps && !this.locked;
    this.mode.update(dt);
    this.fly(dt);
    if (this.booth) { this.boothUp = calm ? 1 : Math.min(1, this.boothUp + dt / 0.55); const u = 1 - this.boothUp; this.booth.position.y = -5 * u * u * u + Math.sin(this.boothUp * Math.PI) * 0.12; }
    this.targets.update(dt, this.cam.position);
    const want = calm || this.drill ? 0 : this.api.flow() * 1.4;
    if (Math.abs(want - this.flowFov) > 0.01) { this.flowFov += (want - this.flowFov) * (1 - Math.exp(-dt * 1.5)); this.lens(this.flowFov); }
    this.pose(dt);
    this.aim();
    // Tracking: judged on exactly the frame about to be shown.
    let wet = false;
    if (this.held && this.mode.open && (this.holdTrack || performance.now() - this.holdAt > 160) && this.targets.live.some((t) => t.kind === 'balloon')) {
      const h = this.targets.pick(this.o, this.d, this.pad, (t) => t.kind === 'balloon');
      wet = true; this.holdTrack = true;
      if (h && Math.random() < dt * 26) this.fx.burst(h.point.x, h.point.y, h.point.z, { n: 2, speed: 2.2, colors: [0xbfeaff, 0xffffff], size: 0.55, life: 0.35, dz: 1.5 });
      this.mode.hold(dt, h?.target ?? null);
      this.looping = true; this.api.sfx.loop('trackTick', h ? 0.75 : 0.2);
    } else if (this.looping) { this.looping = false; this.api.sfx.loop('trackTick', 0); this.mode.release(); }
    this.v2.copy(this.d).applyQuaternion(this.q.copy(this.cam.quaternion).invert());
    this.gun.update(dt, this.v2, wet, calm, this.time);
    this.gun.obj.updateMatrixWorld(true);
    this.gun.muzzle(this.v); this.v2.copy(this.d).multiplyScalar(wet ? 11 : 9).add(this.o);
    this.fx.stream(wet, this.v, this.v2, this.time, dt);
    this.stopFx -= dt;
    this.fx.update(this.stopFx > 0 ? 0 : dt);
    this.yard.update(dt, this.time, calm);
    this.zone.update(this.time, calm);
    this.hud.update(dt, this.cam, this.w, this.h, calm);
    this.draw();
    this.targets.seen(performance.now());
    const s = this.stats, cost = performance.now() - t0; s.cpu += (cost - s.cpu) * 0.05; s.frame += (frameMs - s.frame) * 0.05; s.calls = this.renderer.info.render.calls; s.tris = this.renderer.info.render.triangles;
    // Too slow for two seconds running: drop resolution a notch, at most twice.
    if (++this.frames % 120 === 0 && s.frame > 23 && s.frame < 70 && this.slow < 2 && this.ratio * (1 - this.slow * 0.15) > 0.9) { this.slow++; this.resize(); }
  }
  private draw(): void { this.renderer.render(this.scene, this.cam); }

  private fly(dt: number): void {
    const g = this.golden;
    if (!g || this.drill) return;
    g.at += dt;
    const u = g.at / g.dur, X = this.half10 * 0.95 + 0.7, hops = Math.max(1, Math.round(g.dur / 3.2));
    if (u >= 1) { if (g.t) this.targets.release(g.t); this.golden = null; return; }
    const x = -g.dir * X + 2 * X * g.dir * u, a = (u * hops) % 1, y = 2.0 + 2.3 * Math.sin(a * Math.PI), z = -9.4;
    g.t ??= this.targets.spawn('golden', x, y, z, { pop: 0 });
    g.t.mesh.position.set(x, y, z);
    // The hit shape is a ball round the can, so tumbling costs nobody a fair hit.
    if (!this.calm()) { g.t.mesh.rotation.x = g.at * 5; g.t.mesh.rotation.z = g.at * 3; }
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
  get inDrill(): string | null { return this.drill ? this.drill.phase : null; }
  get isCursor(): boolean { return !this.fps; }
}
