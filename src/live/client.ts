import { LIVE_V, QUEST_V, RACE_LIMIT, READY_SECONDS, type RaceKind, type ToClient, type ToServer } from './protocol';

/** Where the matchmaking server is. Empty: no live races, and nothing about them is shown. */
export const LIVE_URL: string = 'wss://plink-live.plink-live.workers.dev/live';
const url = (): string => (import.meta.env.DEV ? 'ws://localhost:8787/live' : LIVE_URL);
export const liveOn = (): boolean => url() !== '' && typeof WebSocket === 'function';

export type LiveNow =
  | { at: 'off'; kind: RaceKind }
  | { at: 'queue'; kind: RaceKind; room: string | null; since: number; online: boolean }
  | { at: 'found'; kind: RaceKind; room: string | null; seed: number; foe: string; till: number; yes: boolean }
  | { at: 'race'; kind: RaceKind; room: string | null; seed: number; foe: string; till: number; home: boolean };
export interface LiveEvents {
  found(kind: RaceKind): void; go(seed: number, foe: string, kind: RaceKind): void;
  end(r: { you: number; them: number; won: boolean | null; left: boolean; foe: string; room: string | null; kind: RaceKind }): void;
  /** Back to looking, because the other one passed. */
  again(): void;
  /** Took too long to answer. */
  missed(): void;
  /** The line went dead in the middle of a race. */
  lost(kind: RaceKind): void;
}

/** One connection, open only while looking for a race or in one. Looking carries on through dropped connections. */
export function createLive(on: LiveEvents, name: () => string) {
  let ws: WebSocket | null = null, now: LiveNow = { at: 'off', kind: 'drill' }, held = false, tries = 0, retry = 0, beat = 0, heard = 0, told = 0, toldAt = 0, final: number | null = null;
  let from = 0, to = 0, toAt = 0;
  const say = (m: ToServer): void => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
  const hang = (): void => { clearTimeout(retry); clearInterval(beat); const w = ws; ws = null; if (w) { w.onopen = w.onmessage = w.onclose = null; w.close(); } };
  const off = (): void => { hang(); now = { at: 'off', kind: now.kind }; };
  function open(): void {
    hang(); let w: WebSocket;
    try { w = new WebSocket(url()); } catch { return again(); }
    ws = w; heard = Date.now();
    w.onopen = () => {
      if (now.at !== 'queue') return;
      tries = 0; now.online = true; say({ t: 'find', v: now.kind === 'quest' ? QUEST_V : LIVE_V, room: now.room, name: now.room ? name() : '' }); if (held) say({ t: 'hold', on: true });
      beat = window.setInterval(() => { if (Date.now() - heard > 50_000) w.close(); else if (w.readyState === 1) w.send('ping'); }, 20_000);
    };
    w.onmessage = (e) => { heard = Date.now(); if (e.data === 'pong') return; try { hear(JSON.parse(String(e.data)) as ToClient); } catch (x) { console.error(x); } };
    w.onclose = () => dropped();
  }
  /** Tries again, a little later each time. */
  function again(): void { if (now.at === 'queue') { now.online = false; clearTimeout(retry); retry = window.setTimeout(open, Math.min(20_000, 1000 * 2 ** tries++) * (0.7 + Math.random() * 0.6)); } }
  function dropped(): void {
    clearInterval(beat); ws = null;
    if (now.at === 'race') { off(); on.lost(now.kind); } else if (now.at === 'found') { now = { at: 'queue', kind: now.kind, room: now.room, since: Date.now(), online: false }; again(); } else again();
  }
  function hear(m: ToClient): void {
    if (m.t === 'found' && now.at === 'queue') { now = { at: 'found', kind: now.kind, room: now.room, seed: m.seed, foe: m.foe, till: Date.now() + READY_SECONDS * 1000, yes: false }; on.found(now.kind); }
    else if (m.t === 'again' && now.at === 'found') { now = { at: 'queue', kind: now.kind, room: now.room, since: Date.now(), online: true }; if (held) say({ t: 'hold', on: true }); on.again(); }
    else if (m.t === 'missed') { const was = now.at; off(); if (was === 'race') on.lost(now.kind); else on.missed(); }
    else if (m.t === 'go' && now.at === 'found') { now = { ...now, at: 'race', till: Date.now() + (RACE_LIMIT + 5) * 1000, home: false }; from = to = toAt = told = toldAt = 0; final = null; on.go(now.seed, now.foe, now.kind); }
    else if (m.t === 'them') { from = them(); to = m.n; toAt = performance.now(); }
    else if (m.t === 'end' && now.at === 'race') { const { foe, room, kind } = now; off(); on.end({ you: m.you, them: m.them, won: m.won, left: m.left, foe, room, kind }); }
  }
  /** Their score comes once a second. The bar slides to it. */
  function them(): number { return toAt ? Math.round(from + (to - from) * Math.min(1, (performance.now() - toAt) / 900)) : 0; }
  return {
    now: (): LiveNow => now, them,
    find(room: string | null, kind: RaceKind = 'drill'): void { if ((now.at !== 'off' && now.at !== 'queue') || (now.at === 'queue' && now.room === room && now.kind === kind)) return; tries = 0; now = { at: 'queue', kind, room, since: Date.now(), online: false }; open(); },
    stop(): void { say({ t: 'stop' }); off(); },
    /** Busy with something else: do not call me. Being called and then turning busy counts as a pass. */
    hold(x: boolean): void { if (x === held) return; held = x; if (now.at === 'queue') say({ t: 'hold', on: x }); },
    yes(): void { if (now.at === 'found' && !now.yes) { now.yes = true; say({ t: 'yes' }); } },
    no(): void { if (now.at === 'found') { say({ t: 'no' }); off(); } },
    tell(n: number): void { const t = performance.now(); if (now.at !== 'race' || final !== null || n === told || t - toldAt < 900) return; told = n; toldAt = t; say({ t: 'score', n }); },
    done(n: number): void { if (now.at !== 'race' || final !== null) return; final = n; now.home = true; say({ t: 'done', n }); },
    /** Call about once a second: nobody is left staring at a race that will never end. */
    check(): void { if (now.at === 'race' && Date.now() > now.till) { off(); on.lost(now.kind); } },
  };
}
export type LiveClient = ReturnType<typeof createLive>;
