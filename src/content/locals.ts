import type { ZoneId } from '../core/types';

/** Every road trip stop has one enemy of its own. It turns up by itself now and then, and takes several hits. */
export type LocalId = 'hotdog' | 'boulder' | 'gull' | 'gnome';
export interface LocalDef {
  id: LocalId; zone: ZoneId; name: string;
  /** The entrance: a big name and one line under it. */
  title: string; line: string;
  /** Said when it is beaten, under what it paid. */
  beaten: string;
  /** What beating it for the first time is called in the almanac. */
  award: string;
}
export const LOCALS: LocalDef[] = [
  { id: 'hotdog', zone: 'fair', name: 'Hot Dog', title: 'The Runaway Hot Dog', line: 'Nobody ordered this.', beaten: 'Hold the onions', award: 'Bun Voyage' },
  { id: 'boulder', zone: 'quarry', name: 'Boulder', title: 'The Boulder', line: 'Break it and you get two. Then it gets worse.', beaten: 'Now it is gravel', award: 'Taken for Granite' },
  { id: 'gull', zone: 'boardwalk', name: 'Seagull', title: 'The Seagull', line: 'That was your coin. Now it is his.', beaten: 'Dropped the lot', award: 'Gull and Void' },
  { id: 'gnome', zone: 'moon', name: 'Space Gnome', title: 'The Space Gnome', line: 'One small step. No brakes.', beaten: 'He has left orbit', award: 'Gnome Sweet Gnome' },
];
export const LOCAL: Partial<Record<ZoneId, LocalDef>> = Object.fromEntries(LOCALS.map((l) => [l.zone, l]));
