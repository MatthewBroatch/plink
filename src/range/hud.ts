import * as THREE from 'three';
import type { DrillDef, Settings } from '../core/types';
import { RANK_NAMES } from '../core/types';

const CSS = `
.rg-root{position:absolute;inset:0;overflow:hidden;pointer-events:none;font-family:'Figtree Variable',Figtree,system-ui,sans-serif;color:#fbfaf3;user-select:none;-webkit-user-select:none}
.rg-root canvas{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:auto;touch-action:none;outline:none}
.rg-num{font-family:'Bowlby One','Arial Black',sans-serif;font-weight:400;font-variant-numeric:tabular-nums}
.rg-x{position:absolute;left:0;top:0;width:0;height:0;will-change:transform}
.rg-x svg{position:absolute;left:-60px;top:-60px;width:120px;height:120px;overflow:visible}
.rg-hm{opacity:0}
.rg-f{position:absolute;left:0;top:0;white-space:nowrap;will-change:transform,opacity;font-size:20px;color:#fbfaf3;text-shadow:0 2px 0 #12295f,0 0 3px #12295f,1px 0 0 #12295f,-1px 0 0 #12295f;visibility:hidden}
.rg-f.crit{color:#f7b92b;font-size:28px}.rg-f.bad{color:#ffb3a6;font-size:16px}.rg-f.gold{color:#f7b92b;font-size:38px}.rg-f.sub{font-size:20px}.rg-f.pop{color:#f7b92b;font-size:30px}.rg-f.popsub{font-size:17px}
.rg-tag{position:absolute;left:0;top:0;white-space:nowrap;will-change:transform;background:#fbfaf3;color:#12295f;font-weight:700;font-size:16px;line-height:1;border-radius:7px;padding:8px 12px;box-shadow:0 0 0 2px #1b3f8f,0 3px 0 2px #12295f;visibility:hidden}
.rg-tag:before{content:'';position:absolute;left:50%;top:-8px;width:12px;height:12px;margin-left:-6px;background:#fbfaf3;border:solid #1b3f8f;border-width:2px 0 0 2px;transform:rotate(45deg);box-sizing:border-box}
.rg-hud{position:absolute;top:12px;left:50%;transform:translateX(-50%);background:#1b3f8f;border-radius:10px;padding:8px 14px 9px;box-shadow:0 3px 0 #12295f,0 6px 14px rgba(18,41,95,.28);display:none;width:min(430px,calc(100% - 24px));box-sizing:border-box}
.rg-hud:before{content:'';position:absolute;inset:3px;border:1.5px solid #fbfaf3;border-radius:7px;pointer-events:none}
.rg-row{display:grid;grid-template-columns:1fr 1.5fr 1fr 1fr auto;align-items:center;gap:8px}
.rg-c{text-align:center;line-height:1.05}.rg-c b{display:block;font-size:19px}.rg-c.big b{font-size:26px;color:#f7b92b}.rg-c span{font-size:12px;font-weight:600;opacity:.85}
.rg-low b{color:#ff9b8b}
.rg-stop{pointer-events:auto;font:600 13px 'Figtree Variable',Figtree,system-ui,sans-serif;color:#fbfaf3;background:#e23d28;border:0;border-radius:6px;padding:8px 10px;min-height:32px;cursor:pointer;box-shadow:0 2px 0 #9c2415}
.rg-stop:focus-visible{outline:2px solid #fbfaf3;outline-offset:2px}
.rg-bar{position:relative;height:7px;border-radius:4px;background:#12295f;margin:7px 4px 0;overflow:hidden}
.rg-bar i{position:absolute;inset:0;background:#f7b92b;transform-origin:0 50%;transform:scaleX(0)}
.rg-next{display:flex;justify-content:space-between;font-size:12px;font-weight:600;margin:4px 4px 0}
.rg-race{display:none;grid-template-columns:minmax(0,88px) 1fr 58px;gap:4px 8px;align-items:center;margin:7px 4px 0;font-size:13px;font-weight:700}
.rg-race span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rg-race b{text-align:right;font-size:14px}.rg-race .rg-bar{margin:0;height:9px}.rg-race .rg-them i{background:#c9d6f3}
.rg-race em{grid-column:1/-1;font-style:normal;text-align:center;font-size:14px;color:#f7b92b}.rg-race em.rg-behind{color:#ffb3a6}
.rg-fight{padding:9px 14px 10px}.rg-fight .rg-row{grid-template-columns:1fr auto auto auto;gap:10px}.rg-fight .rg-who{font-size:19px;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rg-hearts{display:flex;gap:3px}.rg-hearts svg{width:17px;height:16px;display:block}.rg-hearts path{fill:#e23d28;stroke:#fbfaf3;stroke-width:1.5}.rg-hearts .rg-gone path{fill:#12295f;stroke:rgba(251,250,243,.45)}
.rg-secs{font-size:19px;min-width:28px;text-align:right}.rg-secs.rg-hurry{color:#ff9b8b}
.rg-three{display:grid;grid-template-columns:1fr 1fr 1fr;gap:5px;margin:8px 2px 0}.rg-three .rg-bar{margin:0;height:11px;border-radius:5px}.rg-three i{background:#e23d28}
.rg-order{text-align:center;font-size:14px;font-weight:700;margin-top:6px;color:#f7b92b;min-height:17px}
.rg-splat{position:absolute;pointer-events:none;overflow:visible}
@media (max-width:520px){.rg-fight .rg-who{font-size:16px}.rg-fight .rg-who.rg-long{font-size:13px}.rg-hearts svg{width:14px;height:13px}.rg-secs{font-size:16px;min-width:24px}.rg-fight .rg-row{gap:7px}}
.rg-big{position:absolute;left:0;right:0;top:40%;transform:translateY(-50%);text-align:center;font-size:clamp(64px,17vmin,150px);line-height:1;text-shadow:0 5px 0 #12295f,0 0 6px #12295f;display:none}
.rg-big small:not(:empty){background:rgb(18 41 95/.82);border-radius:9px;padding:6px 15px 7px;width:fit-content;max-width:calc(100% - 32px);margin-inline:auto}.rg-big small{display:block;box-sizing:border-box;font-family:'Figtree Variable',Figtree,system-ui,sans-serif;font-weight:700;font-size:18px;margin-top:14px;text-shadow:0 1px 0 #12295f,0 0 5px #12295f;padding:0 20px}
.rg-note{position:absolute;left:50%;bottom:18px;transform:translateX(-50%);background:#fbfaf3;color:#12295f;font-weight:600;font-size:14px;border-radius:8px;padding:9px 14px;box-shadow:0 3px 0 rgba(18,41,95,.35);max-width:calc(100% - 32px);box-sizing:border-box;text-align:center;display:none}
.rg-chase{position:absolute;left:0;top:0;width:0;height:0;will-change:transform;visibility:hidden}
.rg-chase svg{position:absolute;left:-60px;top:-60px;width:120px;height:120px;overflow:visible}
.rg-chase b{position:absolute;top:0;transform:translateY(-50%);font-size:24px;line-height:1;color:#f7b92b;text-shadow:0 2px 0 #12295f,0 0 3px #12295f,1px 0 0 #12295f,-1px 0 0 #12295f}
.rg-hold{position:absolute;width:56px;height:56px;left:-28px;top:-28px;overflow:visible}
@media (max-width:520px){.rg-row{gap:4px}.rg-c b{font-size:16px}.rg-c.big b{font-size:21px}.rg-hud{padding:8px 10px}}
`;
const el = (cls: string, parent: HTMLElement, html = ''): HTMLDivElement => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; parent.append(d); return d; };

export type FloatStyle = '' | 'crit' | 'bad' | 'gold' | 'sub' | 'pop' | 'popsub';
/** What a boss fight shows: `bars` is what is left of each of its three stages. */
export interface FightPlate { name: string; hearts: number; of: number; left: number; bars: readonly number[]; line: string }
export interface Chase { p: THREE.Vector3; r: number; /** 0..1 */ left: number; chain: number }
interface Float { el: HTMLDivElement; p: THREE.Vector3; t: number; dur: number; dy: number; on: boolean; w: number; min: number }

/** All the DOM on top of the canvas: crosshair, hitmarker, floating rewards, drill plate, countdown, notices. */
export class Hud {
  readonly root: HTMLDivElement;
  private x: HTMLDivElement; private xg!: SVGGElement; private hm!: SVGGElement; private ring!: SVGCircleElement;
  private plate: HTMLDivElement; private big: HTMLDivElement; private note: HTMLDivElement; private bar: HTMLElement; private nextL: HTMLElement; private nextR: HTMLElement;
  private cells: Record<'time' | 'score' | 'acc' | 'streak', HTMLElement>; private streakLabel: HTMLElement; private timeCell: HTMLElement;
  private raceEl: HTMLDivElement;
  private fightEl: HTMLDivElement; private fightB: HTMLElement[]; private hearts = -1;
  private tagEl: HTMLDivElement; private tagW = 0;
  private chaseEl: HTMLDivElement; private chaseC: SVGCircleElement[] = []; private chaseB!: HTMLElement; private hunt: Chase | null = null; private lag = 1; private chaseR = 0; private bump = 0;
  private floats: Float[] = []; private fi = 0; private v = new THREE.Vector3(); private last = new Map<HTMLElement, string>();
  private hmAnim: Animation | null = null; private kickAnim: Animation | null = null; private bigAnim: Animation | null = null; private noteT = 0; private ringV = -1;

  constructor(host: HTMLElement, canvas: HTMLCanvasElement, onStop: () => void) {
    this.root = el('rg-root', host);
    const st = document.createElement('style'); st.textContent = CSS; this.root.append(st, canvas);
    const layer = el('rg-floats', this.root);
    for (let i = 0; i < 18; i++) { const e = el('rg-f rg-num', layer); this.floats.push({ el: e, p: new THREE.Vector3(), t: 0, dur: 0.8, dy: 0, on: false, w: 0, min: 34 }); }
    // The ring drains clockwise. A pale tail lags behind it, so the bite each shot takes is easy to see.
    this.chaseEl = el('rg-chase', this.root, `<svg viewBox="-60 -60 120 120" fill="none"><circle stroke="#12295f" stroke-width="9"/>${['#fbfaf3', '#f7b92b'].map((c) => `<circle stroke="${c}" stroke-width="5" pathLength="100" transform="rotate(-90)"/>`).join('')}</svg><b class="rg-num"></b>`);
    this.chaseC = [...this.chaseEl.querySelectorAll('circle')]; this.chaseB = this.chaseEl.querySelector('b')!;
    this.tagEl = el('rg-tag', this.root); this.x = el('rg-x', this.root);
    this.plate = el('rg-hud', this.root, `<div class="rg-row"><div class="rg-c rg-t"><b class="rg-num"></b><span>seconds</span></div><div class="rg-c big"><b class="rg-num"></b><span>score</span></div><div class="rg-c"><b class="rg-num"></b><span>accuracy</span></div><div class="rg-c"><b class="rg-num"></b><span class="rg-sl">streak</span></div><button class="rg-stop" type="button">Stop</button></div><div class="rg-bar"><i></i></div><div class="rg-next"><span></span><span></span></div>`);
    const b = this.plate.querySelectorAll<HTMLElement>('b'), n = this.plate.querySelectorAll<HTMLElement>('.rg-next span');
    this.cells = { time: b[0]!, score: b[1]!, acc: b[2]!, streak: b[3]! };
    this.timeCell = this.plate.querySelector<HTMLElement>('.rg-t')!; this.streakLabel = this.plate.querySelector<HTMLElement>('.rg-sl')!; this.bar = this.plate.querySelector<HTMLElement>('i')!; this.nextL = n[0]!; this.nextR = n[1]!;
    this.raceEl = el('rg-race', this.plate, '<span>You</span><div class="rg-bar"><i></i></div><b class="rg-num"></b><span></span><div class="rg-bar rg-them"><i></i></div><b class="rg-num"></b><em></em>');
    this.plate.querySelector('button')!.addEventListener('click', onStop);
    this.fightEl = el('rg-hud rg-fight', this.root, '<div class="rg-row"><div class="rg-who rg-num"></div><div class="rg-hearts"></div><div class="rg-secs rg-num"></div><button class="rg-stop" type="button">Run</button></div><div class="rg-three"><div class="rg-bar"><i></i></div><div class="rg-bar"><i></i></div><div class="rg-bar"><i></i></div></div><div class="rg-order"></div>');
    this.fightB = [...this.fightEl.querySelectorAll<HTMLElement>('i')]; this.fightEl.querySelector('button')!.addEventListener('click', onStop);
    this.big = el('rg-big rg-num', this.root); this.note = el('rg-note', this.root); this.note.setAttribute('role', 'status');
  }
  private text(e: HTMLElement, s: string): void { if (this.last.get(e) !== s) { this.last.set(e, s); e.textContent = s; } }

  // ---------- Boss fights ----------
  boss(f: FightPlate | null): void {
    this.fightEl.style.display = f ? 'block' : 'none'; if (!f) { this.hearts = -1; return; }
    const q = (c: string): HTMLElement => this.fightEl.querySelector<HTMLElement>(c)!, secs = q('.rg-secs');
    this.text(q('.rg-who'), f.name); q('.rg-who').classList.toggle('rg-long', f.name.length > 11); this.text(secs, String(Math.ceil(f.left))); secs.classList.toggle('rg-hurry', f.left <= 10); this.text(q('.rg-order'), f.line);
    f.bars.forEach((v, i) => { this.fightB[i]!.style.transform = `scaleX(${v.toFixed(3)})`; });
    if (f.hearts !== this.hearts) {
      const row = q('.rg-hearts'); this.hearts = f.hearts; row.setAttribute('role', 'img'); row.setAttribute('aria-label', `${f.hearts} of ${f.of} hearts left`);
      row.innerHTML = Array.from({ length: f.of }, (_, i) => `<svg viewBox="0 0 20 18" class="${i < f.hearts ? '' : 'rg-gone'}"><path d="M10 16.6C3 11.4 1.2 8.6 1.2 5.7A4.4 4.4 0 0 1 10 4.3a4.4 4.4 0 0 1 8.8 1.4c0 2.9-1.8 5.7-8.8 10.9z"/></svg>`).join('');
    }
  }
  /** Something has just hit the player in the face. It slides off. */
  splat(color: string, calm: boolean): void {
    const e = el('rg-splat', this.root), n = 15, size = 34 + Math.random() * 14, pts: string[] = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, b = ((i + 0.5) / n) * Math.PI * 2, r = 34 + Math.random() * 15; pts.push(`${i ? 'Q' : 'M'}${i ? `${(50 + Math.cos(a - Math.PI / n) * 20).toFixed(1)} ${(50 + Math.sin(a - Math.PI / n) * 20).toFixed(1)} ` : ''}${(50 + Math.cos(b) * r).toFixed(1)} ${(50 + Math.sin(b) * r).toFixed(1)}`); }
    e.style.cssText = `left:${12 + Math.random() * 45}%;top:${22 + Math.random() * 28}%;width:${size}vmin;height:${size}vmin`;
    e.innerHTML = `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow:visible"><path d="${pts.join('')}Z" fill="${color}" stroke="#12295f" stroke-width="2" stroke-linejoin="round"/><circle cx="50" cy="50" r="25" fill="${color}"/><ellipse cx="42" cy="40" rx="9" ry="5" fill="#fff" opacity=".45"/></svg>`;
    e.animate(calm ? [{ opacity: 0.8 }, { opacity: 0 }] : [{ opacity: 0.95, transform: 'scale(.3)' }, { opacity: 0.95, transform: 'scale(1.08)', offset: 0.1 }, { opacity: 0.9, transform: 'scale(1)', offset: 0.3 }, { opacity: 0, transform: 'translateY(16vh) scale(.95,1.2)' }], { duration: calm ? 500 : 1100, easing: 'ease-out' }).onfinish = () => e.remove(); setTimeout(() => e.remove(), 1500);
  }

  // ---------- Crosshair ----------
  crosshair(c: Settings['crosshair']): void {
    const s = c.size, g = c.gap, col = /^[#\w(),.%\s-]+$/.test(c.color) ? c.color : '#fff';
    const lines = (a: number, b: number): string => `M0 ${-a}V${-b}M0 ${a}V${b}M${-a} 0H${-b}M${a} 0H${b}`;
    const diag = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => `M${x! * 9} ${y! * 9}L${x! * 17} ${y! * 17}`).join('');
    const shape = c.style === 'dot' ? `<circle r="${Math.max(1.5, s * 0.35)}" fill="${col}" stroke="#10204a" stroke-width="1.5"/>`
      : c.style === 'circle' ? `<circle r="${s + g}" fill="none" stroke="#10204a" stroke-width="4"/><circle r="${s + g}" fill="none" stroke="${col}" stroke-width="2"/><circle r="1.6" fill="${col}" stroke="#10204a" stroke-width="1"/>`
      : `<path d="${lines(g, g + s)}" stroke="#10204a" stroke-width="5" stroke-linecap="round"/><path d="${lines(g, g + s)}" stroke="${col}" stroke-width="2.4" stroke-linecap="round"/><circle r="1.5" fill="${col}" stroke="#10204a" stroke-width="1"/>`;
    this.x.innerHTML = `<svg viewBox="-60 -60 120 120" fill="none"><g class="rg-kick">${shape}</g><g class="rg-hm"><path d="${diag}" stroke="#10204a" stroke-width="6" stroke-linecap="round"/><path class="rg-hc" d="${diag}" stroke="#fff" stroke-width="3" stroke-linecap="round"/></g><circle class="rg-ring" r="26" stroke="#f7b92b" stroke-width="5" stroke-linecap="round" pathLength="100" stroke-dasharray="0 100" transform="rotate(-90)" opacity="0"/></svg>`;
    this.xg = this.x.querySelector('.rg-kick')!; this.hm = this.x.querySelector('.rg-hm')!; this.ring = this.x.querySelector('.rg-ring')!; this.ringV = -1;
  }
  at(x: number, y: number): void { this.x.style.transform = `translate3d(${x}px,${y}px,0)`; }
  showCross(on: boolean): void { this.x.style.visibility = on ? 'visible' : 'hidden'; }
  kick(): void { this.kickAnim?.cancel(); this.kickAnim = this.xg.animate([{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 110, easing: 'ease-out' }); }
  hitmark(strong: boolean): void {
    this.hm.querySelector('.rg-hc')!.setAttribute('stroke', strong ? '#f7b92b' : '#fff');
    this.hmAnim?.cancel();
    this.hmAnim = this.hm.animate([{ opacity: 1, transform: `scale(${strong ? 1.45 : 1.15})` }, { opacity: 1, transform: 'scale(1)', offset: 0.35 }, { opacity: 0, transform: 'scale(.9)' }], { duration: strong ? 260 : 190, easing: 'ease-out' });
  }
  /** Fill of the ring round the crosshair while holding a balloon. 0 hides it. */
  hold(v: number): void {
    const k = Math.round(v * 100);
    if (k === this.ringV) return;
    this.ringV = k; this.ring.setAttribute('opacity', k ? '1' : '0'); this.ring.setAttribute('stroke-dasharray', `${k} 100`);
  }

  // ---------- Floating numbers ----------
  float(p: THREE.Vector3, text: string, style: FloatStyle = '', dur = 0.8, dy = 0): void {
    const f = this.floats[this.fi]!; this.fi = (this.fi + 1) % this.floats.length;
    f.p.copy(p); f.t = 0; f.dur = dur; f.dy = dy; f.on = true; f.min = style === 'popsub' ? 66 : 34;
    f.el.className = `rg-f rg-num ${style}`; f.el.textContent = text; f.w = f.el.offsetWidth; f.el.style.visibility = 'visible';
  }
  /** Clears the running text, so a big moment is not read through old numbers. */
  hush(): void { for (const f of this.floats) if (f.on) f.t = Math.max(f.t, 0.9); }
  update(dt: number, cam: THREE.PerspectiveCamera, w: number, h: number, calm: boolean): void {
    for (const f of this.floats) {
      if (!f.on) continue;
      f.t += dt / f.dur;
      const v = this.v.copy(f.p).project(cam);
      if (f.t >= 1 || v.z > 1) { f.on = false; f.el.style.visibility = 'hidden'; continue; }
      const pop = calm ? 1 : f.t < 0.12 ? 0.6 + f.t * 4.6 : Math.max(1, 1.15 - (f.t - 0.12));
      const x = Math.max(f.w / 2 + 6, Math.min(w - f.w / 2 - 6, (v.x * 0.5 + 0.5) * w)), y = Math.max(f.min, (0.5 - v.y * 0.5) * h - 30 + f.dy - (calm ? 0 : (1 - (1 - f.t) ** 2) * 42));
      f.el.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%) scale(${pop.toFixed(3)})`;
      f.el.style.opacity = f.t > 0.6 ? ((1 - f.t) / 0.4).toFixed(2) : '1';
    }
    this.ringAt(dt, cam, w, h, calm);
    if (this.noteT > 0 && (this.noteT -= dt) <= 0) this.note.style.display = 'none';
  }

  /** The coin being chased: a ring with its time left and the count so far. null hides it. */
  chase(c: Chase | null): void {
    if (c && (!this.hunt || c.chain > this.hunt.chain)) this.bump = 1;
    if (c && !c.chain && !this.hunt) this.lag = c.left;
    this.hunt = c; if (!c) this.chaseEl.style.visibility = 'hidden';
  }
  private ringAt(dt: number, cam: THREE.PerspectiveCamera, w: number, h: number, calm: boolean): void {
    const c = this.hunt; if (!c) return;
    const f = h / 2 / Math.tan((cam.fov * Math.PI) / 360), R = Math.round(Math.max(15, (c.r / c.p.distanceTo(cam.position)) * f + 9)), v = this.v.copy(c.p).project(cam), x = (v.x * 0.5 + 0.5) * w, y = (0.5 - v.y * 0.5) * h, left = Math.max(0, c.left);
    this.lag = Math.max(left, this.lag - dt * Math.max(0.12, (this.lag - left) * 5)); this.bump = Math.max(0, this.bump - dt * 6);
    if (R !== this.chaseR) { this.chaseR = R; for (const k of this.chaseC) k.setAttribute('r', String(R)); }
    this.chaseC[1]!.setAttribute('stroke-dasharray', `${(this.lag * 100).toFixed(1)} 200`); this.chaseC[2]!.setAttribute('stroke-dasharray', `${(left * 100).toFixed(1)} 200`); this.chaseC[2]!.setAttribute('stroke', left < 0.28 ? '#e23d28' : '#f7b92b');
    this.text(this.chaseB, c.chain ? `x${c.chain}` : ''); this.chaseB.style.fontSize = `${Math.min(40, 22 + c.chain * 2)}px`;
    if (x > w - 90) { this.chaseB.style.left = 'auto'; this.chaseB.style.right = `${R + 9}px`; } else { this.chaseB.style.right = 'auto'; this.chaseB.style.left = `${R + 9}px`; }
    this.chaseEl.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) scale(${calm ? 1 : (1 + this.bump * 0.5).toFixed(3)})`; this.chaseEl.style.visibility = v.z < 1 ? 'visible' : 'hidden';
  }

  /** Small sign pinned under something in the scene. `gap` is how far below it hangs, in pixels. null hides it. */
  tag(text: string | null, p?: THREE.Vector3, gap = 0, cam?: THREE.PerspectiveCamera, w = 0, h = 0): void {
    const e = this.tagEl;
    if (!text || !p || !cam) { if (this.tagW) { this.tagW = 0; e.style.visibility = 'hidden'; } return; }
    if (e.textContent !== text) e.textContent = text;
    this.tagW ||= e.offsetWidth;
    const v = this.v.copy(p).project(cam);
    e.style.visibility = v.z < 1 && Math.abs(v.x) < 1.05 ? 'visible' : 'hidden';
    e.style.transform = `translate(${Math.max(8, Math.min(w - this.tagW - 8, (v.x * 0.5 + 0.5) * w - this.tagW / 2)).toFixed(1)}px,${((0.5 - v.y * 0.5) * h + gap).toFixed(1)}px)`;
  }

  // ---------- Drill plate ----------
  drill(d: { def: DrillDef; left: number; score: number; acc: number | null; streak: string; streakLabel: string } | null): void {
    this.plate.style.display = d ? 'block' : 'none';
    if (!d) return;
    this.text(this.cells.time, d.left >= 10 ? String(Math.ceil(d.left)) : Math.max(0, d.left).toFixed(1));
    this.timeCell.classList.toggle('rg-low', d.left < 5);
    this.text(this.cells.score, d.score.toLocaleString('en-US')); this.text(this.cells.acc, d.acc === null ? '–' : `${Math.round(d.acc * 100)}%`);
    this.text(this.cells.streak, d.streak); this.text(this.streakLabel, d.streakLabel);
    const th = d.def.thresholds, r = th.filter((t) => d.score >= t).length, lo = r ? th[r - 1]! : 0, hi = th[r];
    this.bar.style.transform = `scaleX(${hi === undefined ? 1 : ((d.score - lo) / (hi - lo)).toFixed(3)})`;
    this.text(this.nextL, `${d.def.name}: ${RANK_NAMES[r as 0]}`); this.text(this.nextR, hi === undefined ? 'Top rank' : `${RANK_NAMES[(r + 1) as 1]} at ${hi.toLocaleString('en-US')}`);
  }
  /** Two bars, you against whoever sent the challenge at this same second. */
  race(r: { name: string; you: number; them: number; end: number } | null): void {
    this.raceEl.style.display = r ? 'grid' : 'none'; if (!r) return;
    const name = this.raceEl.querySelectorAll<HTMLElement>('span')[1]!, bars = this.raceEl.querySelectorAll<HTMLElement>('i'), n = this.raceEl.querySelectorAll<HTMLElement>('b'), say = this.raceEl.querySelector<HTMLElement>('em')!, d = r.you - r.them;
    this.text(name, r.name); this.text(n[0]!, r.you.toLocaleString('en-US')); this.text(n[1]!, r.them.toLocaleString('en-US'));
    bars[0]!.style.transform = `scaleX(${(r.you / r.end).toFixed(3)})`; bars[1]!.style.transform = `scaleX(${(r.them / r.end).toFixed(3)})`;
    this.text(say, d ? `${Math.abs(d).toLocaleString('en-US')} ${d > 0 ? 'ahead' : 'behind'}` : 'Level'); say.classList.toggle('rg-behind', d < 0);
  }
  banner(text: string | null, sub = '', calm = false): void {
    this.big.style.display = text === null ? 'none' : 'block';
    if (text === null) return;
    this.big.textContent = text; this.big.style.fontSize = text.length > 10 ? 'clamp(38px,10.5vmin,92px)' : '';
    if (sub) { const s = document.createElement('small'); s.textContent = sub; this.big.append(s); }
    this.bigAnim?.cancel();
    if (!calm) this.bigAnim = this.big.animate([{ transform: 'translateY(-50%) scale(1.5)', opacity: 0.2 }, { transform: 'translateY(-50%) scale(1)', opacity: 1 }], { duration: 170, easing: 'cubic-bezier(.2,1.4,.5,1)' });
  }
  notice(text: string | null, seconds = 4): void { this.note.style.display = text ? 'block' : 'none'; this.note.textContent = text ?? ''; this.noteT = text ? seconds : 0; }
  dispose(): void { this.root.remove(); }
}
