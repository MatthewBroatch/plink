import type { Sfx, SfxName } from '../core/types';
import type { BossCue, Score } from './band';
import { createBoss } from './boss';

type Opts = { pitch?: number; volume?: number; pan?: number };
/** Everything is synthesised. Call resume() from a user gesture. */
export function createSfx(volume: () => number): Sfx & { resume(): void } {
  let ctx: AudioContext | null = null, out: GainNode, noise: AudioBuffer, boss: Score;
  const last: Partial<Record<SfxName, number>> = {};
  const loops: Record<string, { g: GainNode; f: BiquadFilterNode; o?: OscillatorNode }> = {};

  function init() {
    try { ctx = new AudioContext(); } catch { return; }
    out = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 5;
    out.connect(comp).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    boss = createBoss(ctx, out, noise);
  }

  function env(at: number, vol: number, attack: number, decay: number, pan: number) {
    const g = ctx!.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
    if (pan) { const p = ctx!.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p).connect(out); } else g.connect(out);
    return g;
  }
  function tone(o: Opts, f: number, to: number, dur: number, vol: number, type: OscillatorType = 'sine', delay = 0) {
    const t = ctx!.currentTime + delay, p = o.pitch ?? 1, osc = ctx!.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f * p, t);
    if (to !== f) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to * p), t + dur);
    osc.connect(env(t, vol * (o.volume ?? 1), 0.002, dur, o.pan ?? 0));
    osc.start(t); osc.stop(t + dur + 0.05);
  }
  function hiss(o: Opts, f: number, q: number, dur: number, vol: number, type: BiquadFilterType = 'bandpass', delay = 0, to = f) {
    const t = ctx!.currentTime + delay, s = ctx!.createBufferSource(), fl = ctx!.createBiquadFilter();
    s.buffer = noise; fl.type = type; fl.Q.value = q;
    fl.frequency.setValueAtTime(f * (o.pitch ?? 1), t);
    if (to !== f) fl.frequency.exponentialRampToValueAtTime(to, t + dur);
    s.connect(fl).connect(env(t, vol * (o.volume ?? 1), 0.002, dur, o.pan ?? 0));
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  /** A let-go balloon: a pinched, fluttering squeal that wanders, sinks and fades as it flies away. */
  function squeal(o: Opts, dur: number) {
    const t = ctx!.currentTime, p = o.pitch ?? 1, osc = ctx!.createOscillator(), fl = ctx!.createBiquadFilter(), g = ctx!.createGain();
    const flutter = ctx!.createOscillator(), depth = ctx!.createGain();
    osc.type = 'sawtooth'; fl.type = 'bandpass'; fl.Q.value = 2.5;
    [900, 1500, 1150, 1750, 1250, 1500, 950, 1100, 620, 380].forEach((f, i, a) => {
      const at = t + (i / (a.length - 1)) * dur, x = f * p * (0.94 + Math.random() * 0.12);
      if (i) { osc.frequency.linearRampToValueAtTime(x, at); fl.frequency.linearRampToValueAtTime(x * 1.6, at); }
      else { osc.frequency.setValueAtTime(x, at); fl.frequency.setValueAtTime(x * 1.6, at); }
    });
    flutter.frequency.setValueAtTime(34, t); flutter.frequency.linearRampToValueAtTime(15, t + dur);
    depth.gain.value = 70; flutter.connect(depth).connect(osc.frequency);
    const v = 0.36 * (o.volume ?? 1);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.03);
    g.gain.setValueAtTime(v, t + dur * 0.4); g.gain.exponentialRampToValueAtTime(v * 0.12, t + dur * 0.95); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    const pan = ctx!.createStereoPanner(); pan.pan.value = Math.max(-1, Math.min(1, o.pan ?? 0));
    osc.connect(fl).connect(g).connect(pan).connect(out);
    osc.start(t); flutter.start(t); osc.stop(t + dur + 0.05); flutter.stop(t + dur + 0.05);
    hiss({ ...o, pitch: 1 }, 3200, 0.7, dur * 0.7, 0.05);
  }
  /** Inharmonic partials of a struck can. */
  const can = (o: Opts, f: number, vol: number, dur: number) => {
    tone(o, f, f * 0.995, dur, vol, 'sine'); tone(o, f * 2.76, f * 2.74, dur * 0.6, vol * 0.5, 'sine');
    tone(o, f * 5.4, f * 5.38, dur * 0.35, vol * 0.28, 'sine'); hiss(o, 5200, 1.5, 0.03, vol * 0.9);
  };
  const arp = (o: Opts, fs: number[], gap: number, dur: number, vol: number, type: OscillatorType = 'triangle') =>
    fs.forEach((f, i) => tone(o, f, f, dur, vol, type, i * gap));

  const bank: Record<Exclude<SfxName, BossCue>, (o: Opts) => void> = {
    shot: (o) => { tone(o, 320, 90, 0.07, 0.16, 'triangle'); hiss(o, 1800, 0.8, 0.05, 0.14); },
    plink: (o) => can(o, 880 * (0.98 + Math.random() * 0.04), 0.2, 0.26),
    bull: (o) => { can(o, 1175, 0.18, 0.4); tone(o, 587, 587, 0.35, 0.12, 'triangle'); },
    miss: (o) => { tone(o, 150, 85, 0.09, 0.13, 'triangle'); hiss(o, 500, 0.7, 0.06, 0.06); },
    trackTick: (o) => tone(o, 1250, 1300, 0.04, 0.05, 'triangle'),
    pop: (o) => { tone(o, 420, 1100, 0.05, 0.2, 'sine'); hiss(o, 2500, 0.6, 0.06, 0.25); },
    golden: (o) => arp(o, [1047, 1319, 1568, 2093, 2637], 0.055, 0.4, 0.13),
    countdown: (o) => tone(o, 523, 523, 0.13, 0.2, 'triangle'),
    go: (o) => { tone(o, 1047, 1047, 0.35, 0.2, 'triangle'); tone(o, 1568, 1568, 0.35, 0.1, 'triangle'); },
    drillEnd: (o) => arp(o, [784, 659, 784, 1047], 0.09, 0.3, 0.15),
    rankUp: (o) => arp(o, [523, 659, 784, 1047, 1319, 1568], 0.075, 0.5, 0.15),
    buy: (o) => { can(o, 660, 0.1, 0.12); tone(o, 990, 990, 0.1, 0.08, 'triangle', 0.05); },
    deny: (o) => tone(o, 190, 160, 0.12, 0.12, 'triangle'),
    click: (o) => tone(o, 700, 500, 0.03, 0.08, 'triangle'),
    unlock: (o) => arp(o, [659, 880, 1109], 0.09, 0.35, 0.13),
    ribbon: (o) => arp(o, [392, 523, 659, 784, 1047, 1319, 1568, 2093], 0.09, 0.7, 0.14),
    splash: (o) => { hiss(o, 900, 0.6, 0.35, 0.35, 'bandpass', 0, 2600); tone(o, 260, 90, 0.16, 0.18); },
    reel: (o) => hiss(o, 3200, 6, 0.025, 0.14),
    catch: (o) => { hiss(o, 1300, 0.6, 0.3, 0.25); arp(o, [587, 784, 1175], 0.08, 0.35, 0.14); },
    snap: (o) => { hiss(o, 3800, 0.8, 0.05, 0.4); tone(o, 700, 120, 0.22, 0.18, 'sawtooth'); },
    blower: (o) => hiss(o, 500, 0.5, 0.3, 0.15),
    rustle: (o) => hiss(o, 4200, 0.7, 0.09, 0.06),
    firefly: (o) => { tone(o, 1319, 1340, 0.32, 0.12); tone(o, 2637, 2660, 0.18, 0.05); },
    dart: (o) => { tone(o, 190, 70, 0.08, 0.32, 'triangle'); hiss(o, 1400, 1, 0.03, 0.22); },
    whoosh: (o) => hiss(o, 500, 0.9, 0.2, 0.16, 'bandpass', 0, 2200),
    glass: (o) => {
      hiss(o, 5200, 0.7, 0.09, 0.4, 'highpass');
      for (let i = 0; i < 9; i++) { const f = 2100 + Math.random() * 3600; tone(o, f, f * 0.99, 0.12 + Math.random() * 0.2, 0.07, 'sine', i * 0.035 + Math.random() * 0.03); }
    },
    poof: (o) => { hiss(o, 900, 0.5, 0.35, 0.4, 'lowpass', 0, 200); tone(o, 210, 60, 0.18, 0.25); hiss(o, 3000, 0.6, 0.3, 0.08, 'bandpass', 0.05); },
    deflate: (o) => {
      tone(o, 760, 980, 0.09, 0.14, 'triangle'); hiss(o, 2600, 0.8, 1.1, 0.12, 'bandpass', 0.06, 700);
      for (let i = 0; i < 9; i++) tone(o, 520 - i * 38, 400 - i * 32, 0.1, 0.11 - i * 0.006, 'sawtooth', 0.1 + i * 0.105);
    },
    squeal: (o) => squeal(o, 1.8),
    /** A gull with an opinion: three rasps, each lower. */
    squawk: (o) => { for (const [i, f] of [1150, 1000, 820].entries()) { tone(o, f * 0.8, f * 1.15, 0.05, 0.16, 'sawtooth', i * 0.15); tone(o, f * 1.15, f * 0.7, 0.1, 0.16, 'sawtooth', i * 0.15 + 0.045); hiss(o, f * 2.2, 3, 0.1, 0.16, 'bandpass', i * 0.15 + 0.02); } },
    /** A sausage in distress. */
    yelp: (o) => { tone(o, 420, 1250, 0.09, 0.2, 'triangle'); tone(o, 1250, 560, 0.17, 0.2, 'triangle', 0.085); tone(o, 840, 1120, 0.16, 0.05, 'square', 0.085); },
    splat: (o) => {
      tone(o, 170, 48, 0.28, 0.5); hiss(o, 1100, 0.7, 0.3, 0.55, 'lowpass', 0, 240);
      for (let i = 0; i < 7; i++) { const f = 240 + Math.random() * 260; tone(o, f, f * 2.1, 0.07, 0.13 - i * 0.012, 'sine', 0.16 + i * 0.09 + Math.random() * 0.04); }
    },
    cloth: (o) => { tone(o, 240, 100, 0.12, 0.3, 'triangle'); hiss(o, 1700, 0.7, 0.13, 0.45); },
  };

  return {
    resume() { if (!ctx) init(); if (ctx?.state === 'suspended') void ctx.resume().catch(() => {}); },
    play(name, o = {}) {
      if (!ctx || ctx.state !== 'running') return;
      const v = volume();
      if (v <= 0 || document.hidden) return;
      const t = ctx.currentTime;
      if (t - (last[name] ?? -1) < 0.018) return; // stacked copies only clip
      last[name] = t;
      out.gain.value = v;
      if (name in boss) boss[name as BossCue](o); else bank[name as Exclude<SfxName, BossCue>](o);
    },
    loop(name, level) {
      if (!ctx || ctx.state !== 'running') return;
      let l = loops[name];
      if (!l) {
        if (level <= 0) return;
        const g = ctx.createGain(), f = ctx.createBiquadFilter(), s = ctx.createBufferSource();
        g.gain.value = 0; s.buffer = noise; s.loop = true;
        f.type = 'bandpass'; f.Q.value = name === 'blower' ? 0.8 : 5; f.frequency.value = name === 'blower' ? 420 : 2400;
        s.connect(f).connect(g).connect(out); s.start();
        l = loops[name] = { g, f };
        if (name === 'blower') { const o = ctx.createOscillator(), og = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = 92; og.gain.value = 0.12; o.connect(og).connect(g); o.start(); l.o = o; }
      }
      out.gain.value = volume();
      const x = Math.max(0, Math.min(1, level)), top = name === 'blower' ? 0.28 : name === 'reel' ? 0.12 : 0.05;
      l.g.gain.setTargetAtTime(x * top, ctx.currentTime, 0.05);
      l.f.frequency.setTargetAtTime((name === 'blower' ? 380 : 2000) * (1 + x * 0.7), ctx.currentTime, 0.08);
      l.o?.frequency.setTargetAtTime(80 + 50 * x, ctx.currentTime, 0.1);
    },
  };
}
