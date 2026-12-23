import type { ZoneId } from '../core/types';

/** One boss to a stop. It comes for whoever has done well there, and somebody small is always driving. */
export type BossId = 'binzilla' | 'grabber' | 'digger' | 'crab' | 'saucer';
export interface BossDef {
  id: BossId; zone: ZoneId; name: string;
  /** The entrance: a big name and one line under it. */
  title: string; line: string;
  /** Who turns out to be driving, for "Hold fire on the ...". */
  pilot: string;
  /** Said when it is beaten, and when it wins. */
  beaten: string; wins: string;
  /** What beating it for the first time is called in the almanac. */
  award: string;
  /** It turns up once this much tin has been earned on this trip. */
  at: number;
}
export const BOSSES: BossDef[] = [
  { id: 'binzilla', zone: 'backyard', name: 'Binzilla', title: 'Binzilla', line: 'So that is where your cans have been going.', pilot: 'raccoon', beaten: 'The raccoon has left the bin', wins: 'It has gone back for seconds', award: 'Bin There, Done That', at: 4e7 },
  { id: 'grabber', zone: 'fair', name: 'The Grabber', title: 'The Grabber', line: 'Nobody has ever won. Including the bear.', pilot: 'bear', beaten: 'Everybody wins a prize', wins: 'So close. Another coin?', award: 'Claw and Order', at: 2e9 },
  { id: 'digger', zone: 'quarry', name: 'Digantic', title: 'Digantic', line: 'It hit rock bottom and kept going.', pilot: 'mole', beaten: 'The mole has gone to ground', wins: 'You have been dug out', award: 'Can You Dig It', at: 2e11 },
  { id: 'crab', zone: 'boardwalk', name: 'Clawdius', title: 'Clawdius', line: 'Emperor of the rock pool. Taxes everyone.', pilot: 'crab', beaten: 'The empire has fallen', wins: 'It came, it saw, it pinched', award: 'Et Tu, Crustacean', at: 2e13 },
  { id: 'saucer', zone: 'moon', name: 'The Moothership', title: 'The Moothership', line: 'It is back for the rest of the herd.', pilot: 'cow', beaten: 'The cow has come home', wins: 'You have been out-moo-vered', award: 'Udder Destruction', at: 2e15 },
];
export const BOSS = Object.fromEntries(BOSSES.map((b) => [b.zone, b])) as Record<ZoneId, BossDef>;
