import { cleanName } from '../core/round';
import { RACE_LIMIT, READY_SECONDS, handle, isRoom, type ToClient, type ToServer } from './protocol';

/**
 * The rules of the matchmaking server, with no Cloudflare in them, so the tests can run it. Everything it knows about a player
 * lives on their connection and is gone when they leave: nothing is ever written down.
 */
export interface Player {
  id: string; at: 'idle' | 'queue' | 'found' | 'ready' | 'race' | 'done';
  v: number; room: string | null; name: string; hold: boolean; since: number;
  foe: string | null; until: number; score: number; /** Set when the other one has hung up: what they had, and whether they had crossed the line. */ last: { score: number; home: boolean } | null; msgs: number; msgsAt: number;
}
export interface Seat { get(): Player; set(p: Player): void; tell(m: ToClient): void; kick(why: string): void }

export const newPlayer = (id: string): Player => ({ id, at: 'idle', v: 0, room: null, name: '', hold: false, since: 0, foe: null, until: 0, score: 0, last: null, msgs: 0, msgsAt: 0 });
const MAX_SCORE = 200_000, MAX_MSGS = 60;

export class Arcade {
  constructor(private seats: () => Seat[], private now: () => number = Date.now, private random: () => number = Math.random) {}

  private put(s: Seat, p: Partial<Player>): Player { const n = { ...s.get(), ...p }; s.set(n); return n; }
  private foeOf(p: Player): Seat | null { return p.foe ? this.seats().find((s) => { const f = s.get(); return f.id === p.foe && f.foe === p.id; }) ?? null : null; }

  on(seat: Seat, raw: unknown): void {
    const now = this.now(); let p = seat.get();
    if (now - p.msgsAt > 10_000) p = this.put(seat, { msgsAt: now, msgs: 0 });
    p = this.put(seat, { msgs: p.msgs + 1 });
    if (p.msgs > MAX_MSGS) { seat.kick('too many messages'); return this.left(seat); }
    let m: ToServer;
    try { if (typeof raw !== 'string' || raw.length > 300) throw 0; m = JSON.parse(raw) as ToServer; if (!m || typeof m !== 'object') throw 0; } catch { seat.kick('not understood'); return this.left(seat); }
    const live = p.at === 'race' || p.at === 'done';
    if (m.t === 'find') {
      if (live || p.at === 'found' || p.at === 'ready' || !Number.isInteger(m.v)) return;
      const room = isRoom(m.room) ? m.room : null;
      this.put(seat, { at: 'queue', v: m.v, room, name: (room && typeof m.name === 'string' && cleanName(m.name)) || handle(this.random()), hold: false, since: now, foe: null, score: 0, last: null });
      seat.tell({ t: 'looking' }); this.pair();
    } else if (m.t === 'hold') {
      if (p.at === 'queue') { this.put(seat, { hold: m.on === true }); this.pair(); }
    } else if (m.t === 'stop') {
      this.left(seat);
    } else if (m.t === 'no') {
      if (p.at === 'found' || p.at === 'ready') this.left(seat);
    } else if (m.t === 'yes') {
      if (p.at !== 'found') return;
      this.put(seat, { at: 'ready' });
      const foe = this.foeOf(p); if (foe?.get().at !== 'ready') return;
      const until = now + RACE_LIMIT * 1000;
      for (const s of [seat, foe]) { this.put(s, { at: 'race', until, score: 0, last: null }); s.tell({ t: 'go' }); }
    } else if (m.t === 'score' || m.t === 'done') {
      if (p.at !== 'race' || !Number.isFinite(m.n)) return;
      const n = Math.round(Math.min(MAX_SCORE, Math.max(0, m.n)));
      this.put(seat, { score: n, at: m.t === 'done' ? 'done' : 'race' });
      this.foeOf(p)?.tell({ t: 'them', n });
      if (m.t === 'done') this.settle(seat);
    }
  }

  /** Someone hung up, stopped looking, or gave up. Whoever they were with is looked after. */
  left(seat: Seat): void {
    const p = seat.get(), foe = this.foeOf(p);
    this.put(seat, { at: 'idle', foe: null, hold: false });
    if (!foe) return;
    const f = foe.get();
    if (f.at === 'found' || f.at === 'ready') { this.put(foe, { at: 'queue', foe: null }); foe.tell({ t: 'again' }); this.pair(); }
    else { this.put(foe, { foe: null, last: { score: p.score, home: p.at === 'done' } }); this.settle(foe); } // still a race for whoever stays
  }

  /** Calls the result when both are home, or when the one who is home has nobody left to wait for. */
  private settle(seat: Seat): void {
    const p = seat.get(); if (p.at !== 'done') return;
    const foe = this.foeOf(p);
    if (!foe) {
      const last = p.last ?? { score: 0, home: false }; this.put(seat, { at: 'idle', foe: null });
      seat.tell({ t: 'end', you: p.score, them: last.score, won: !last.home || p.score > last.score ? true : p.score === last.score ? null : false, left: !last.home }); return;
    }
    const f = foe.get(); if (f.at !== 'done') return;
    for (const [s, a, b] of [[seat, p, f], [foe, f, p]] as const) { this.put(s, { at: 'idle', foe: null }); s.tell({ t: 'end', you: a.score, them: b.score, won: a.score === b.score ? null : a.score > b.score, left: false }); }
  }

  /** Longest wait first. Friends only ever meet the one with the same invite. */
  private pair(): void {
    const free = this.seats().filter((s) => { const p = s.get(); return p.at === 'queue' && !p.hold; }).sort((a, b) => a.get().since - b.get().since), waiting = new Map<string, Seat>();
    for (const b of free) {
      const q = b.get(), key = `${q.v}/${q.room ?? ''}`, a = waiting.get(key);
      if (!a) { waiting.set(key, b); continue; }
      waiting.delete(key);
      const p = a.get(), seed = Math.floor(this.random() * 2 ** 31), until = this.now() + READY_SECONDS * 1000;
      this.put(a, { at: 'found', foe: q.id, until }); this.put(b, { at: 'found', foe: p.id, until });
      a.tell({ t: 'found', seed, foe: q.name }); b.tell({ t: 'found', seed, foe: p.name });
    }
  }

  /** Deals with whoever ran out of time. Returns when to look again, or null when nobody is on the clock. */
  tick(): number | null {
    const now = this.now();
    for (const s of this.seats()) {
      const p = s.get();
      if (p.until > now) continue;
      if (p.at === 'found' || p.at === 'race') { this.left(s); s.tell({ t: 'missed' }); }
    }
    const next = this.seats().map((s) => s.get()).filter((p) => ['found', 'ready', 'race'].includes(p.at)).map((p) => p.until);
    return next.length ? Math.min(...next) : null;
  }
}
