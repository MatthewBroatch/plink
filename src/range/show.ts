import * as THREE from 'three';
import { BOSSES, type BossId } from '../content/bosses';
import type { LocalId } from '../content/locals';
import type { Sfx } from '../core/types';
import { Builder, CAN_H, PAL, PLATE_R, balloonGeometry, barrelGeometry, canGeometry, canMaterial, coinGeometry, plateGeometry } from './geo';
import { bossGeometry } from './bossart';
import { localGeometries, localGeometry } from './local';

export type Star = 'can' | 'plate' | 'balloon' | 'golden' | 'coin' | LocalId | BossId;
const BOSS_IDS: ReadonlySet<string> = new Set(BOSSES.map((b) => b.id));
/** Seconds: the yard whips away, the hero appears, the title lands, the line follows, the way back starts. */
const WHIP = 1.02, CUT = 1.24, SLAM = 2.2, LINE = 2.5, OUT = 3.8, FLASH = 0.1, SKIP = 0.8;
const HERO: Record<Star, { a: number; b: number; ray: number; burst: string; chips: number[] }> = {
  can: { a: 0x1b3f8f, b: 0x2d59bd, ray: 0xfbfaf3, burst: '#e23d28', chips: [PAL.tomato, PAL.white, 0xd5dade, PAL.mustard] },
  plate: { a: 0xb32c1a, b: 0xe23d28, ray: 0xffe0b0, burst: '#1b3f8f', chips: [PAL.cobalt, PAL.white, PAL.tomato, PAL.mustard] },
  balloon: { a: 0x2d59bd, b: 0x4b86dc, ray: 0xffffff, burst: '#e23d28', chips: [PAL.pink, PAL.white, 0xbfeaff, PAL.mustard] },
  golden: { a: 0x12295f, b: 0x1b3f8f, ray: 0xf7b92b, burst: '#e23d28', chips: [PAL.mustard, 0xffe27a, 0xfff6cf, PAL.white] },
  coin: { a: 0x246b57, b: 0x2f8a6e, ray: 0xffe9a8, burst: '#1b3f8f', chips: [0xe0803c, 0xffcb30, PAL.white, 0xffd9a8] },
  hotdog: { a: 0x5f3576, b: 0x7d4a98, ray: 0xffd98a, burst: '#e23d28', chips: [0xd8301c, PAL.mustard, 0xe0a24e, PAL.white] },
  boulder: { a: 0x80501f, b: 0xa0692e, ray: 0xffe3ae, burst: '#1b3f8f', chips: [0x8790a3, 0xaab2c2, 0x666f82, 0xc9cfdb] },
  gull: { a: 0x17607a, b: 0x2482a0, ray: 0xffffff, burst: '#e23d28', chips: [PAL.white, PAL.white, 0x9fb0c4, 0xffcb30] },
  gnome: { a: 0x0d1330, b: 0x1d2a5e, ray: 0x9fb8ff, burst: '#e23d28', chips: [PAL.white, 0xbfe3f5, PAL.mustard, PAL.tomato] },
  binzilla: { a: 0x5a1220, b: 0x8a1d2a, ray: 0xffd27a, burst: '#1b3f8f', chips: [0x3f8a4a, 0xf6d743, PAL.white, 0xd8422f] },
  grabber: { a: 0x2b1656, b: 0x47268a, ray: 0xffa6d0, burst: '#e23d28', chips: [0xe9577b, 0x4b86dc, PAL.mustard, 0x7fd0b0] },
  digger: { a: 0x3a2418, b: 0x66402a, ray: 0xffc46a, burst: '#e23d28', chips: [0xf2b01e, 0x8790a3, 0x5a626d, PAL.white] },
  crab: { a: 0x0f3d52, b: 0x18627d, ray: 0xffe6a8, burst: '#e23d28', chips: [0xe0492e, 0xffcb30, PAL.white, 0xf4a36a] },
  saucer: { a: 0x07231e, b: 0x0f4a3c, ray: 0x8dffb8, burst: '#1b3f8f', chips: [PAL.white, 0x1d2333, 0xf2a3ad, PAL.mustard] },
};
/** Every new enemy is announced in a higher key than the last. */
const KEY: Record<Star, number> = { can: 1, plate: 2 ** (2 / 12), balloon: 2 ** (3 / 12), golden: 2 ** (5 / 12), coin: 2 ** (7 / 12), hotdog: 2 ** (3 / 12), boulder: 1, gull: 2 ** (5 / 12), gnome: 2 ** (7 / 12),
  // Bosses go down, not up.
  binzilla: 2 ** (-3 / 12), grabber: 2 ** (-2 / 12), digger: 2 ** (-4 / 12), crab: 2 ** (-2 / 12), saucer: 2 ** (-1 / 12) };
/** Seconds from the hero's cut to the moment it hits the ground, or the glass. */
const LANDS: Partial<Record<Star, number>> = { can: 0.4, golden: 0.6, boulder: 0.4, binzilla: 0.4, grabber: 0.4, digger: 0.4, crab: 0.4, saucer: 0.4 };
/** Falls out of the sky and leaves a hole. */
const drop = (s: Star): boolean => s === 'can' || s === 'boulder' || BOSS_IDS.has(s);
const DUST = [0x8f98ad, 0xa4adc0, 0x9aa3b6, 0x737c90];
const CSS = `
.rg-show>.rg-x,.rg-show>.rg-chase,.rg-show>.rg-tag,.rg-show>.rg-note,.rg-show>.rg-floats{display:none!important}
.rg-boss{position:absolute;inset:0;overflow:hidden;font-family:'Bowlby One','Arial Black',sans-serif;color:#fbfaf3;contain:strict}
.rg-boss>*{position:absolute;will-change:transform,opacity}
.rg-dim{inset:0;background:radial-gradient(ellipse at center,rgba(18,41,95,.45),rgba(12,26,64,.88))}
.rg-band{left:-10%;right:-10%;background:#e23d28;display:grid;place-items:center;white-space:nowrap;line-height:1;box-shadow:0 0 0 .05em #12295f}
.rg-band:before{content:'';position:absolute;inset:.09em 0;border:solid #fbfaf3;border-width:.035em 0}
.rg-tape{left:-30%;right:-30%;background:repeating-linear-gradient(115deg,#f7b92b 0 34px,#12295f 34px 68px)}
.rg-title{left:0;right:0;text-align:center;line-height:1.02;white-space:nowrap}
.rg-title span,.rg-band span{display:block;text-shadow:.02em .02em 0 #12295f,-.02em .02em 0 #12295f,.02em -.02em 0 #12295f,-.02em -.02em 0 #12295f,0 .045em 0 #12295f,0 .085em 0 #12295f}
.rg-pow{left:50%;overflow:visible}
.rg-line{left:50%;background:#fbfaf3;color:#12295f;font-family:'Figtree Variable',Figtree,system-ui,sans-serif;font-weight:700;line-height:1.25;text-align:center;padding:.5em 1em .55em;border-radius:.5em;box-shadow:inset 0 0 0 3px #fbfaf3,inset 0 0 0 5px #1b3f8f,0 4px 0 #12295f;max-width:calc(100% - 32px);width:max-content;box-sizing:border-box;text-wrap:balance}
.rg-white{inset:0;background:#fffdf4}
`;
const ease = (u: number): number => 1 - (1 - u) ** 3, unit = (u: number): number => Math.max(0, Math.min(1, u));
/** Fast in, a little past the mark, and back. */
const slam = (u: number): number => { const v = unit(u) - 1; return 1 + v * v * (2.4 * v + 1.4); };
const mix = THREE.MathUtils.lerp;

/** Fan of light around the hero. Alternate wedges, fading outwards when `glow`. */
function fan(n: number, r: number, a: number, b: number | null): THREE.BufferGeometry {
  const p: number[] = [], c: number[] = [], A = new THREE.Color(a), B = new THREE.Color(b ?? a);
  for (let i = 0; i < n * 2; i++) {
    if (b === null && i % 2) continue;
    const k = i % 2 ? B : A, u = (i / (n * 2)) * Math.PI * 2, w = ((i + 1) / (n * 2)) * Math.PI * 2, lift = b === null ? 1 : 1.25, rim = b === null ? 0 : 1;
    p.push(0, 0, 0, Math.cos(u) * r, Math.sin(u) * r, 0, Math.cos(w) * r, Math.sin(w) * r, 0);
    c.push(k.r * lift, k.g * lift, k.b * lift, b === null ? 0.5 : 1); for (let j = 0; j < 2; j++) c.push(k.r, k.g, k.b, rim);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 4)); return g;
}
const GRASS = [0x5f9f3b, 0x6fb344, 0x67a83f, 0x477f2f], SAND = [0xd3a566, 0xe2bd82, 0xdcae72, 0xc58f52];
/** The ground, whole or with a crater in it. */
function lawn(hole: boolean, top = GRASS): THREE.BufferGeometry {
  const b = new Builder(), rings = [0, 1.25, 1.62, 2.05, 2.7, 4, 7, 26], high = [-0.62, -0.55, -0.1, 0.42, 0.06, 0, 0, 0], n = 26, col = [0x6b4a30, 0x7a5638, 0x8d6644, 0x9b7450, top[0]!, top[1]!, top[2]!];
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < n; k++) {
    const at = (r: number, y: number, j: number): number[] => { const a = (j / n) * Math.PI * 2, m = r > 1 && r < 4 ? 1 + 0.1 * Math.sin(j % n * 2.4) : 1; return [Math.cos(a) * r * m, y * (r > 1 && r < 4 ? 1 + 0.35 * Math.sin(j % n * 1.7) : 1), Math.sin(a) * r * m]; };
    const p = at(rings[i]!, high[i]!, k), q = at(rings[i + 1]!, high[i + 1]!, k), s = at(rings[i + 1]!, high[i + 1]!, k + 1), t = at(rings[i]!, high[i]!, k + 1), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(i ? [...p, ...s, ...q, ...p, ...t, ...s] : [...p, ...s, ...q], 3)); b.add(g, hole ? col[i]! : i < 2 ? top[3]! : i < 5 ? top[0]! : col[i]!, 0, 0, 0, { jitter: 0.07 });
  }
  return b.build();
}

/**
 * The boss-fight entrance of a tin can (or worse). Owns its own little stage, camera and lettering; the yard stands still behind it.
 * Everything is a function of the clock, so it looks the same at any frame rate. Nothing flashes more than three times a second.
 */
export class Show {
  t = 0;
  private scene = new THREE.Scene(); private cam: THREE.PerspectiveCamera; private own: { dispose(): void }[] = [];
  private back: THREE.Mesh; private rays: THREE.Mesh; private hero = new THREE.Group(); private body: THREE.Mesh; private ground: THREE.Mesh | null = null; private dent: THREE.BufferGeometry | null = null; private label: THREE.Texture | null = null; private wings: THREE.BufferGeometry[] = [];
  private box: HTMLDivElement; private el: Record<'dim' | 'tapeA' | 'tapeB' | 'band' | 'pow' | 'title' | 'line' | 'white', HTMLElement>;
  private chips: THREE.InstancedMesh; private bits: { p: THREE.Vector3; v: THREE.Vector3; life: number; s: number; w: number }[] = [];
  private w = 0; private h = 0; private shake = 0; private leaving = -1; private cue = 0; private start: { q: THREE.Euler; fov: number }; private rest = 1;
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private v = new THREE.Vector3(); private s = new THREE.Vector3();

  private get word(): string { return BOSS_IDS.has(this.o.star) ? 'BOSS FIGHT' : 'NEW ENEMY'; }
  constructor(private o: { renderer: THREE.WebGLRenderer; yard: THREE.Scene; view: THREE.PerspectiveCamera; toy: THREE.Material; gold: THREE.Material; root: HTMLElement; sfx: Sfx; calm: boolean; star: Star; title: string; line: string }) {
    const k = HERO[o.star], keep = <T extends { dispose(): void }>(x: T): T => { this.own.push(x); return x; };
    this.cam = new THREE.PerspectiveCamera().copy(o.view, false); this.start = { q: new THREE.Euler().setFromQuaternion(o.view.quaternion, 'YXZ'), fov: o.view.fov };
    // ---------- Stage ----------
    const flat = keep(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, depthWrite: false })), glow = keep(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, fog: false, depthWrite: false }));
    this.back = new THREE.Mesh(keep(fan(14, 70, k.a, k.b)), flat); this.back.position.z = -16; this.back.renderOrder = -3;
    this.rays = new THREE.Mesh(keep(fan(9, 42, k.ray, null)), glow); this.rays.position.z = -27; this.rays.renderOrder = -2;
    const sun = new THREE.DirectionalLight(0xffe3ae, 3.1), rim = new THREE.DirectionalLight(0xa9ccff, 1.7);
    sun.position.set(-2.2, -4.2, 6); rim.position.set(4, 5, 2);
    this.scene.background = new THREE.Color(k.a);
    this.scene.add(this.back, this.rays, sun, rim, new THREE.HemisphereLight(0x8fb0ff, 0xffe9bd, 1.35), this.hero);
    this.body = this.build(keep); this.hero.add(this.body);
    const drops = drop(o.star), soil = o.star === 'boulder' || o.star === 'digger' || o.star === 'crab' ? SAND : o.star === 'saucer' ? DUST : GRASS;
    if (drops || o.star === 'golden') { this.ground = new THREE.Mesh(keep(lawn(false, soil)), o.toy); this.ground.position.y = -1.65; this.ground.scale.y = 0.0001; this.scene.add(this.ground); if (drops) this.dent = keep(lawn(true, soil)); }
    this.chips = keep(new THREE.InstancedMesh(keep(new THREE.TetrahedronGeometry(0.16, 0)), keep(new THREE.MeshBasicMaterial({ fog: false })), 110)); this.chips.frustumCulled = false; this.scene.add(this.chips);
    const c = new THREE.Color(); for (let i = 0; i < 110; i++) { this.bits.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, s: 1, w: 0 }); this.chips.setMatrixAt(i, this.m4.makeScale(0, 0, 0)); this.chips.setColorAt(i, c.set(k.chips[i % k.chips.length]!)); }
    // ---------- Lettering ----------
    this.box = document.createElement('div'); this.box.className = 'rg-boss'; this.box.setAttribute('role', 'status');
    const st = document.createElement('style'); st.textContent = CSS; this.box.append(st);
    const put = (cls: string): HTMLDivElement => { const d = document.createElement('div'); d.className = cls; d.style.opacity = '0'; this.box.append(d); return d; };
    const dim = put('rg-dim'), tapeA = put('rg-tape'), tapeB = put('rg-tape'), band = put('rg-band'), pow = put('rg-pow'), title = put('rg-title'), line = put('rg-line'), white = put('rg-white');
    const sp = document.createElement('span'); sp.textContent = this.word; band.append(sp); line.textContent = o.line;
    const pts = Array.from({ length: 44 }, (_, i) => { const a = (i / 44) * Math.PI * 2, r = i % 2 ? 37 : 47 + 3 * Math.sin(i * 2.7); return `${(50 + Math.cos(a) * r).toFixed(1)},${(50 + Math.sin(a) * r).toFixed(1)}`; }).join(' ');
    pow.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" width="100%" height="100%" style="overflow:visible"><polygon points="${pts}" fill="${k.burst}" stroke="#fbfaf3" stroke-width="5" vector-effect="non-scaling-stroke"/></svg>`;
    this.el = { dim, tapeA, tapeB, band, pow, title, line, white };
    o.root.classList.add('rg-show'); o.root.append(this.box);
    // The new lights need new shaders. Building them now hides the wait in the freeze.
    o.renderer.compile(this.scene, this.cam);
    o.sfx.play('bossIn');
  }

  private build(keep: <T extends { dispose(): void }>(x: T) => T): THREE.Mesh {
    const m = (g: THREE.BufferGeometry, mat: THREE.Material, s: number): THREE.Mesh => { const x = new THREE.Mesh(keep(g), mat); x.scale.setScalar(s); this.rest = s; return x; };
    switch (this.o.star) {
      case 'can': { const mat = canMaterial(0, 3); this.label = keep(mat.map!); keep(mat); return m(canGeometry().translate(0, -CAN_H / 2, 0), mat, 5); }
      case 'plate': return m(plateGeometry(false), this.o.toy, 1.75 / PLATE_R);
      case 'balloon': return m(balloonGeometry(0.5, 0.6), keep(new THREE.MeshLambertMaterial({ vertexColors: true, color: PAL.pink, emissive: PAL.pink, emissiveIntensity: 0.2 })), 2.8);
      case 'golden': return m(barrelGeometry(), this.o.gold, 4.7);
      case 'coin': return m(coinGeometry(1), keep(new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x4a2a10 })), 10.5);
      case 'gull': { const all = localGeometries(); all.forEach(keep); this.wings = [all[2]!, all[4]!]; return m(all[2]!, this.o.toy, 2.5); }
      case 'binzilla': case 'grabber': case 'digger': case 'crab': case 'saucer': return m(bossGeometry(this.o.star), this.o.toy, 1);
      default: return m(localGeometry(this.o.star), this.o.toy, this.o.star === 'hotdog' ? 3.2 : this.o.star === 'boulder' ? 3.1 : 2.55);
    }
  }

  /** false while it is too early to skip. */
  skip(): boolean { if (this.t < SKIP || this.leaving >= 0) return false; this.leaving = 0; this.o.sfx.play('bossOut'); return true; }

  // ---------- Layout ----------
  private size(w: number, h: number): void {
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    const g = document.createElement('canvas').getContext('2d')!, ems = (s: string): number => { g.font = "100px 'Bowlby One','Arial Black',sans-serif"; return g.measureText(s).width / 100; };
    const { band, tapeA, tapeB, title, line, pow } = this.el;
    const big = Math.min((w * 0.9) / ems(this.word), h * 0.27), bh = big * 1.55, th = Math.max(14, big * 0.2), mid = h * 0.47;
    band.style.cssText += `;font-size:${big}px;height:${bh}px;top:${mid - bh / 2}px`;
    for (const [e, y] of [[tapeA, mid - bh / 2 - th * 1.5], [tapeB, mid + bh / 2 + th * 0.5]] as const) e.style.cssText += `;height:${th}px;top:${y}px`;
    // One line or two, whichever lets the letters be bigger.
    const words = this.o.title.split(' '), room = w * 0.84; let best = [this.o.title], f = Math.min(room / ems(this.o.title), h * 0.17);
    for (let i = 1; i < words.length; i++) { const two = [words.slice(0, i).join(' '), words.slice(i).join(' ')], k = Math.min(room / Math.max(ems(two[0]!), ems(two[1]!)), h * 0.105); if (k > f) { f = k; best = two; } }
    title.replaceChildren(...best.map((s) => { const e = document.createElement('span'); e.textContent = s; return e; }));
    const wide = Math.max(...best.map(ems)) * f, tall = best.length * f * 1.02, ty = h * 0.7;
    title.style.fontSize = `${f}px`; title.style.top = `${ty - tall / 2}px`;
    pow.style.width = `${wide * 1.4 + f}px`; pow.style.height = `${tall * 1.9}px`; pow.style.top = `${ty - tall * 0.95}px`;
    line.style.fontSize = `${Math.max(16, Math.min(30, h * 0.032, w * 0.05))}px`; line.style.top = `${Math.min(h - 90, ty + tall * 0.95 + 8)}px`;
  }

  // ---------- Clock ----------
  private due(at: number): boolean { return this.t >= at; }
  /** Runs each cue once, in order. */
  private cues(list: readonly (readonly [number, () => void])[]): void { while (this.cue < list.length && this.due(list[this.cue]![0])) list[this.cue++]![1](); }
  private hit(power: number): void { if (!this.o.calm) this.shake = Math.max(this.shake, power); }
  private spray(x: number, y: number, z: number, n: number, speed: number, up = 1): void {
    for (const b of this.bits) { if (n <= 0) return; if (b.life > 0) continue; n--; const a = Math.random() * 6.283, u = Math.random() * 2 - 1, r = Math.sqrt(1 - u * u), k = speed * (0.4 + Math.random() * 0.8); b.p.set(x, y, z); b.v.set(Math.cos(a) * r * k, u * k + up, Math.sin(a) * r * k * 0.7 + 1); b.life = 0.7 + Math.random() * 0.7; b.s = 0.6 + Math.random() * 1.1; b.w = (Math.random() - 0.5) * 16; }
  }
  private script(): (readonly [number, () => void])[] {
    const { sfx, star, calm } = this.o, pitch = KEY[star], lands = calm ? undefined : LANDS[star], stab = (volume: number, up: number) => () => sfx.play('bossStab', { volume, pitch: pitch * 2 ** (up / 12) });
    const list: (readonly [number, () => void])[] = [[0.14, () => { sfx.play('bossHit', { pitch }); this.hit(0.6); }], [0.3, () => sfx.play('bossHorn', { pitch })], [0.7, () => { if (this.label) this.o.renderer.initTexture(this.label); }], [WHIP - 0.06, () => sfx.play('bossWhip', { pitch })], [SLAM + 0.07 - 0.8, () => sfx.play('bossRise', { pitch, volume: lands ? 0.8 : 1 })]];
    // Something that falls is heard when it lands. Anything else is simply there.
    if (lands) list.push([CUT + lands - 0.4, () => sfx.play('bossFall', { pitch })], [CUT + lands, () => { sfx.play('bossSmash', { pitch }); this.hit(1); }]); else list.push([CUT, () => sfx.play('bossReveal', { pitch })]);
    // Two chords up to the name, tucked in after the dust where there is any.
    if (drop(star) && lands) list.push([SLAM + 0.07 - 0.32, stab(0.8, 0)], [SLAM + 0.07 - 0.16, stab(1, 2)]); else if (lands) list.push([SLAM + 0.07 - 0.16, stab(1, 2)]); else list.push([SLAM + 0.07 - 0.48, stab(0.78, 0)], [SLAM + 0.07 - 0.24, stab(1, 2)]);
    if (!calm) {
      const plink = (v: number, p: number) => () => sfx.play('plink', { volume: v, pitch: p }), at = (s: number, f: () => void): void => { list.push([CUT + s, f]); };
      if (star === 'can') { at(0.05, () => sfx.play('whoosh', { volume: 0.9, pitch: 2.2 })); at(LANDS.can!, () => { plink(1.6, 0.3)(); this.spray(0, -1.5, 0.4, 46, 6, 4); }); at(0.55, plink(0.5, 0.32)); }
      if (star === 'boulder') { at(0.05, () => sfx.play('whoosh', { volume: 1, pitch: 1.2 })); at(LANDS.boulder!, () => { sfx.play('poof', { volume: 1.2, pitch: 0.5 }); this.spray(0, -1.5, 0.4, 60, 7, 4); }); }
      if (BOSS_IDS.has(star)) { at(0.05, () => sfx.play('whoosh', { volume: 1.2, pitch: 0.7 })); at(LANDS.binzilla!, () => { sfx.play('poof', { volume: 1.6, pitch: 0.35 }); sfx.play('dart', { volume: 1.4, pitch: 0.4 }); this.spray(0, -1.5, 0.4, 80, 8, 4.5); }); at(0.62, () => { sfx.play('squawk', { volume: 1.6, pitch: 0.35 }); this.hit(0.5); }); }
      if (star === 'hotdog') { at(0.02, () => { sfx.play('yelp', { volume: 1.5 }); sfx.play('whoosh', { volume: 1, pitch: 1.4 }); }); at(0.4, () => { sfx.play('yelp', { volume: 1.5, pitch: 1.25 }); sfx.play('whoosh', { volume: 1, pitch: 1.8 }); }); at(0.72, () => { sfx.play('cloth', { volume: 1.4, pitch: 1.7 }); this.spray(0.6, -1.2, 0.6, 22, 4, 2); }); }
      if (star === 'gull') { at(0.04, () => sfx.play('whoosh', { volume: 1, pitch: 0.7 })); at(0.3, () => { sfx.play('squawk', { volume: 1.8 }); this.spray(0, 0, 3, 24, 5, 1); }); at(0.86, () => sfx.play('squawk', { volume: 1.2, pitch: 1.2 })); }
      if (star === 'gnome') { at(0.02, () => sfx.play('whoosh', { volume: 1, pitch: 0.4 })); for (let i = 0; i < 4; i++) at(0.12 + i * 0.2, () => sfx.play('firefly', { volume: 1.6, pitch: 0.6 + (i % 2) * 0.2 })); }
      if (star === 'plate') for (let i = 0; i < 10; i++) at(0.02 + 0.8 * (i / 10) ** 1.5, () => { sfx.play('trackTick', { volume: 2.4, pitch: 1.3 - i * 0.05 }); if (i % 3 === 0) sfx.play('whoosh', { volume: 0.4, pitch: 1.6 - i * 0.08 }); });
      if (star === 'plate') at(0.84, () => { sfx.play('bull', { volume: 1.2, pitch: 0.5 }); });
      if (star === 'balloon') for (const [i, s] of [0.02, 0.26, 0.5].entries()) at(s, () => { sfx.play('blower', { volume: 2.2, pitch: 1 + i * 0.35 }); sfx.play('whoosh', { volume: 0.8, pitch: 0.6 + i * 0.25 }); });
      if (star === 'golden') { for (let i = 0; i < 4; i++) at(0.04 + i * 0.13, () => sfx.play('miss', { volume: 1.2 + i * 0.4, pitch: 0.6 + i * 0.05 })); at(LANDS.golden!, plink(1.2, 0.35)); at(0.86, () => { sfx.play('dart', { volume: 1, pitch: 0.6 }); this.spray(0, -1.4, 0.4, 24, 4, 3); }); }
      if (star === 'coin') for (let i = 1; i < BOUNCE.length - 1; i++) at(i * 0.12, () => { plink(1, 0.9 + i * 0.16)(); this.hit(0.18); const b = this.body.position; this.spray(b.x, b.y, b.z, 7, 3.5, 0.5); });
    }
    list.push([SLAM + 0.07, () => { sfx.play('bossTitle', { pitch }); this.hit(1); if (!calm) this.spray(0, -0.6, 1.2, 60, 7, 2.5); }]);
    list.push([LINE, () => sfx.play('click', { volume: 1.4, pitch: 0.7 })], [OUT - 0.18, () => sfx.play('whoosh', { volume: 1, pitch: 1 })]);
    return list.sort((a, b) => a[0] - b[0]);
  }
  private plan: (readonly [number, () => void])[] | null = null;

  /** One frame. true when it is over and the yard may move again. */
  update(dt: number, w: number, h: number): boolean {
    this.size(w, h); this.t += dt; this.plan ??= this.script();
    if (this.t >= OUT && this.leaving < 0) this.leaving = 0;
    if (this.leaving < 0) this.cues(this.plan); else this.leaving += dt;
    const { calm } = this.o, t = this.t, { dim, tapeA, tapeB, band, pow, title, line, white } = this.el, on = (e: HTMLElement, k: number, tf = ''): void => { e.style.opacity = k <= 0 ? '0' : k.toFixed(3); e.style.transform = tf; };
    this.shake = Math.max(0, this.shake - dt * 2.6); const j = this.shake ** 2, jx = j * Math.sin(t * 83) * 0.02, jy = j * Math.sin(t * 97 + 1) * 0.02, sx = jx * w, sy = jy * h;
    const hero = t >= CUT, away = unit((t - WHIP) / (CUT - WHIP));
    // ---------- NEW ENEMY ----------
    if (calm) {
      const k = Math.min(unit(t / 0.25), unit((CUT - t) / 0.2));
      on(dim, hero ? 0 : unit(t / 0.25)); for (const e of [band, tapeA, tapeB]) on(e, k);
      // A plain cross-fade between the two pictures, by way of deep blue.
      const gone = unit(1 - Math.abs(t - CUT) / 0.2); on(white, this.leaving >= 0 ? unit(this.leaving / 0.2) : gone); white.style.background = '#12295f';
    } else {
      const come = slam(t / 0.16), out = away * away, tilt = -5, x = (1 - come) * -115 + out * 130, live = t < CUT ? 1 : 0, throb = 1 + 0.035 * Math.max(0, Math.sin((t - 0.3) * Math.PI * 2 / 0.64)) * (t > 0.3 ? 1 : 0);
      on(dim, live * unit(t / 0.12)); on(band, live, `translate(${sx}px,${sy}px) rotate(${tilt}deg) translateX(${x}%) scale(${throb})`);
      const roll = ((t * 260) % 68) / Math.sin((115 * Math.PI) / 180);
      on(tapeA, live, `translate(${sx}px,${sy}px) rotate(${tilt}deg) translateX(${(1 - slam((t - 0.05) / 0.18)) * 110 - out * 130}%) translateX(${-roll}px)`); on(tapeB, live, `translate(${sx}px,${sy}px) rotate(${tilt}deg) translateX(${(slam((t - 0.05) / 0.18) - 1) * 110 + out * 130}%) translateX(${roll - 68}px)`);
      on(white, this.leaving >= 0 ? unit(this.leaving / FLASH) * 0.92 : 0);
    }
    // ---------- Title and line ----------
    const a = (t - SLAM) / 0.13, b = (t - SLAM - 0.05) / 0.16, c = (t - LINE) / 0.2;
    if (calm) { on(pow, unit(a / 2), 'translateX(-50%)'); on(title, unit(a / 2)); on(line, unit(c), 'translateX(-50%)'); } else {
      const drift = 1 + 0.03 * unit((t - SLAM) / 1.6);
      on(pow, b > 0 ? 1 : 0, `translate(-50%,0) translate(${sx}px,${sy}px) scale(${(slam(b) * drift).toFixed(3)}) rotate(-2deg)`);
      on(title, unit(a * 3), `translate(${sx * 1.6}px,${sy * 1.6}px) rotate(-3deg) scale(${(a < 1 ? 4.2 - 3.2 * unit(a) ** 2 : drift).toFixed(3)})`);
      on(line, unit(c * 2), `translate(-50%,${((1 - slam(c)) * 60).toFixed(1)}px)`);
    }
    // ---------- Picture ----------
    const cam = this.cam; cam.aspect = w / h;
    if (!hero) {
      // The yard, frozen. A slow creep in, then the view is thrown at the sky.
      cam.fov = this.start.fov * (calm ? 1 : 1 - 0.07 * ease(unit(t / WHIP))); cam.rotation.set(this.start.q.x + (calm ? 0 : away ** 3 * 0.9) + jy, this.start.q.y + jx, 0, 'YXZ'); cam.position.copy(this.o.view.position);
    } else {
      const s = t - CUT, half = Math.tan((20 * Math.PI) / 180), D = Math.max(9, 2.35 / (half * cam.aspect)), k = calm ? 1 : ease(unit(s / 0.32)), push = calm ? 0 : unit(s / 2.6) * 0.7, low = this.ground ? 0.55 : -1.1;
      cam.fov = 40; cam.position.set((calm ? 0 : Math.sin(s * 0.7) * 0.35) + jx * 14, low + jy * 14, D - push); cam.up.set(0, 1, 0); cam.lookAt(0, -0.1 * D, 0); cam.rotateX((1 - k) * 0.75);
      this.act(s, D); this.back.rotation.z = calm ? 0.1 : s * 0.12; this.rays.rotation.z = calm ? 0 : -s * 0.3;
      const c2 = this.hero.position; this.rays.position.x = c2.x * 0.5;
    }
    cam.updateProjectionMatrix(); cam.updateMatrixWorld(); this.fly(dt);
    return this.leaving >= (calm ? 0.2 : FLASH);
  }

  // ---------- How each one arrives ----------
  private act(s: number, D: number): void {
    const { star, calm } = this.o, b = this.body, r = this.rest, after = Math.max(0, s - (SLAM - CUT)), sway = Math.sin(after * 1.8) * 0.12;
    b.scale.setScalar(r);
    if (drop(star)) {
      // Drops out of the sky and stays exactly where it lands.
      const f = calm ? 1 : unit(s / 0.4), hit = calm ? 1 : unit((s - 0.4) / 0.12), sq = calm ? 0 : s > 0.4 ? Math.exp(-(s - 0.4) * 9) * Math.cos((s - 0.4) * 26) * 0.28 : -0.1;
      b.position.set(0, mix(11, 0, f * f) - 0.28 * hit, 0); b.scale.set(r * (1 + sq * 0.6), r * (1 - sq), r * (1 + sq * 0.6));
      if (star === 'boulder') { b.position.y -= 0.15; b.rotation.set(calm ? 0 : (1 - f) * 5, 0.3 + after * 0.15, 0); } else if (BOSS_IDS.has(star)) {
        // It lands, looks up, and leans in to have a good look at you.
        const up = calm ? 1 : ease(unit((s - 0.6) / 0.3)); b.position.y += 0.12; b.position.z = up * 0.9; b.rotation.set(mix(0.35, -0.06, up), sway * 1.4, calm ? 0 : Math.sin(after * 2.6) * 0.04);
      } else b.rotation.set(0, -Math.PI / 2 - 0.35 + (calm ? 0.25 : (1 - f) * -4 + after * 0.32), calm ? 0.05 : 0.07 * hit);
      if (hit > 0) { this.ground!.geometry = this.dent!; this.ground!.scale.y = calm ? 1 : Math.max(0.01, slam(hit)); }
    } else if (star === 'hotdog') {
      // Straight past your nose, out of the picture, and back in to skid to a stop. It has not stopped shaking since.
      const tw = Math.tan((20 * Math.PI) / 180) * D * this.cam.aspect, u = calm ? 1 : unit(s / 0.34), v = calm ? 1 : unit((s - 0.4) / 0.46), k = 1 - (1 - v) ** 3, back = s >= 0.4 || calm, lean = calm ? 0 : Math.sin(unit((v - 0.35) / 0.65) * Math.PI) * 0.5;
      const near = 0.55, wide = (tw + 2.4) * (back ? 1 : near); b.position.set(back ? mix(-wide, 0, k) : mix(wide, -wide, u), back ? 0 : -0.3, back ? 0 : D * (1 - near));
      const fear = calm ? 0 : Math.sin(after * 60) * 0.018; b.rotation.set(0, back ? -0.45 + sway : Math.PI + 0.2, lean + fear); b.position.x += fear * 1.5;
    } else if (star === 'gull') {
      // Out of the sun, into your face, and off again to hover there with your money.
      const u = calm ? 1 : unit(s / 0.42), v = calm ? 1 : ease(unit((s - 0.42) / 0.42)), z = v > 0 ? mix(D - 3.6, 0, v) : mix(-50, D - 3.6, u ** 1.7), y = v > 0 ? mix(-0.2, 0.15, v) + Math.sin(v * Math.PI) * 0.8 : mix(9, -0.2, u);
      this.body.geometry = this.wings[calm ? 0 : Math.floor(s / (v < 1 ? 0.06 : 0.12)) % 2]!; b.position.set(v > 0 ? 0 : (1 - u) * 6, y + (calm ? 0 : Math.sin(after * 6) * 0.1), z); b.rotation.set(0, v > 0 ? mix(-1.35, -0.65, v) + sway : -1.35, calm ? 0 : (1 - v) * -0.3);
    } else if (star === 'gnome') {
      // In no hurry whatever. He floats up feet first, and comes the right way round just as his name lands on him.
      const u = calm ? 1 : unit(s / 0.96), k = ease(u); b.position.set((1 - k) * -1.6, mix(-0.62 * D, -0.05, k) + (calm ? 0 : Math.sin(after * 1.6) * 0.14), 0); b.rotation.set((1 - k) * 0.5, 0.1 + (1 - k) * 2.4 + sway, calm ? 0 : (1 - k) * Math.PI * 1.15 + Math.sin(after * 2.4) * 0.09);
    } else if (star === 'plate') {
      // Spins in on its edge like a tossed coin, slows, and turns to face you. Smugly.
      const u = calm ? 1 : unit(s / 0.86), k = ease(u); b.position.set(0, (1 - k) * 0.6, mix(-46, 0, k));
      b.rotation.set((1 - k) * 0.6, (1 - (1 - (1 - u) ** 2.2)) * Math.PI * 14 + (calm ? 0.3 : sway * 2.4), calm ? 0 : Math.sin(after * 2.3) * 0.09);
    } else if (star === 'balloon') {
      // Three breaths, each bigger, until there is nothing else in the picture. Then it settles back.
      const fill = Math.sin(Math.atan(Math.tan((20 * Math.PI) / 180) * Math.hypot(1, this.cam.aspect))), z = 0.3 * D, huge = ((D - 0.6 - z) * Math.min(0.96, fill * 1.12)) / 0.5, steps = [0.35, 1, 2, huge / r];
      const i = Math.min(2, Math.floor(s / 0.24)), g = mix(steps[i]!, steps[i + 1]!, slam((s - i * 0.24) / 0.2)), back = calm ? 1 : slam((s - (SLAM - CUT) + 0.1) / 0.26), wob = calm ? 0 : Math.exp(-after * 3) * Math.sin(after * 22) * 0.16;
      const k = r * mix(calm ? 1 : g, 1, back); b.scale.set(k * (1 + wob), k * (1 - wob), k * (1 + wob)); b.position.set(0, calm ? 0.25 : 0.25 * back + Math.sin(after * 2) * 0.12 * back, mix(z * unit(s / 0.6), 0, back)); b.rotation.set(0, 0.2, calm ? 0 : sway * 0.7);
    } else if (star === 'golden') {
      // Comes bowling out of the distance, meets the glass, and rolls back into its place.
      const u = calm ? 1 : unit(s / 0.6), v = calm ? 1 : unit((s - 0.6) / 0.34), z = v > 0 ? mix(D - 2.6, 0, ease(v)) : mix(-60, D - 2.6, u ** 1.5), y = v > 0 ? mix(0.25, -0.28, v) + Math.sin(v * Math.PI) * 1.2 : -0.28 + Math.abs(Math.sin(u * Math.PI * 2.5)) * 1.1 * u;
      b.rotation.order = 'YXZ'; b.position.set(0, y, z); this.ground!.scale.y = 0.0001;
      // Side on while it rolls at you; turned to show a lid once it has stopped.
      b.rotation.set(0, mix(Math.PI / 2, 0.75, ease(v)), calm ? 0.3 : -(z < 0 || !v ? (z + 60) * 0.75 : 0) - after * 0.8 + (v > 0 ? (1 - ease(v)) * 4 : 0));
    } else {
      // Off every wall there is, then up on its edge, spinning down.
      const tv = Math.tan((20 * Math.PI) / 180) * D * 0.8, tw = tv * this.cam.aspect, last = BOUNCE.length - 1, i = Math.min(last - 1, Math.floor(s / 0.12)), u = unit((s - i * 0.12) / (i === last - 1 ? 0.2 : 0.12)), p = BOUNCE[i]!, n = BOUNCE[i + 1]!, k = i === last - 1 ? ease(u) : u, size = calm ? 1 : i === last - 1 ? mix(0.42, 1, slam(u)) : 0.42;
      if (calm) b.position.set(0, 0.2, 0); else b.position.set(mix(p[0], n[0], k) * tw, mix(p[1], n[1], k) * tv - (i === last - 1 ? 0.13 * D * (1 - k) : 0.13 * D) + (i === last - 1 ? 0.2 * k : 0), 0);
      b.scale.setScalar(r * size); b.rotation.set(0.12, calm ? 0.45 : s < 0.84 ? s * 30 : 25.2 + 9 * (1 - Math.exp(-(s - 0.84) * 2.2)), 0);
    }
  }
  private fly(dt: number): void {
    for (let i = 0; i < this.bits.length; i++) {
      const b = this.bits[i]!; if (b.life <= 0) continue;
      b.life -= dt; b.v.y -= 9 * dt; b.p.addScaledVector(b.v, dt); const k = b.life <= 0 ? 0 : b.s * Math.min(1, b.life * 3);
      this.chips.setMatrixAt(i, this.m4.compose(this.v.copy(b.p), this.q.setFromEuler(this.e.set(b.life * b.w, b.life * b.w * 0.7, i)), this.s.setScalar(k)));
    }
    this.chips.instanceMatrix.needsUpdate = true;
  }
  draw(): void { this.o.renderer.render(this.t < CUT ? this.o.yard : this.scene, this.cam); }
  dispose(): void {
    this.o.root.classList.remove('rg-show');
    if (this.o.calm) this.box.remove(); else {
      // The flash fades over the living yard.
      for (const e of Object.values(this.el)) if (e !== this.el.white) e.remove();
      const box = this.box; this.el.white.style.opacity = '0'; this.el.white.animate([{ opacity: 0.92 }, { opacity: 0 }], { duration: 320, easing: 'ease-out' }).onfinish = () => box.remove(); setTimeout(() => box.remove(), 600);
    }
    for (const o of this.own) o.dispose();
  }
}
/** Where the coin meets the edges of the picture, -1..1, ending in the middle. */
const BOUNCE: readonly (readonly [number, number])[] = [[-1.5, 0.9], [-0.35, -0.95], [0.95, 0.35], [0.1, 0.98], [-0.95, -0.2], [0.55, -0.95], [0.9, 0.7], [0, 0]];
