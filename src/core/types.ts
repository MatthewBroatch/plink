/**
 * Contracts between the core, the 3D range, the side quests and the UI.
 * Owned by the Head of Engineering. Ask before changing it: everyone builds against this file.
 */

import type { BossDef, BossId } from '../content/bosses';
import type { LocalId } from '../content/locals';
import type { RoundSpec } from './round';

// ---------- Vocabulary ----------
export type Skill = 'speed' | 'precision' | 'tracking';
export type ZoneId = 'backyard' | 'fair' | 'quarry' | 'boardwalk' | 'moon';
export type QuestId = 'fishing' | 'leaves' | 'fireflies' | 'darts';
/** Persistent second-tier resources, one per side quest. */
export type Resource = 'fish' | 'mulch' | 'glow' | 'chalk';
/** 0 Rust, 1 Tin, 2 Bronze, 3 Silver, 4 Gold, 5 Deadeye. */
export type Rank = 0 | 1 | 2 | 3 | 4 | 5;
export const RANK_NAMES = ['Rust', 'Tin', 'Bronze', 'Silver', 'Gold', 'Deadeye'] as const;

export type SfxName =
  | 'shot' | 'plink' | 'bull' | 'miss' | 'trackTick' | 'pop' | 'golden' | 'countdown' | 'go'
  | 'drillEnd' | 'rankUp' | 'buy' | 'deny' | 'click' | 'unlock' | 'ribbon'
  | 'splash' | 'reel' | 'catch' | 'snap' | 'blower' | 'rustle' | 'firefly' | 'dart' | 'whoosh'
  | 'squawk' | 'yelp' | 'glass' | 'poof' | 'deflate' | 'cloth' | 'squeal' | 'splat'
  | 'bossIn' | 'bossHit' | 'bossHorn' | 'bossWhip' | 'bossReveal' | 'bossFall' | 'bossSmash' | 'bossRise' | 'bossStab' | 'bossTitle' | 'bossOut';
export interface Sfx {
  /** pitch: 1 = normal. Raise it with combo for the "climbing plinks" feel. */
  play(name: SfxName, opts?: { pitch?: number; volume?: number; pan?: number }): void;
  /** Sustained sounds (blower, reel). level 0 stops it. Safe to call every frame. */
  loop(name: 'blower' | 'reel' | 'trackTick', level: number): void;
}

export interface Settings {
  master: number;           // 0..1
  /** cursor: the crosshair follows the mouse. fps: pointer lock, mouse turns the camera. */
  aimMode: 'cursor' | 'fps';
  /** FPS mode only: degrees turned per 1000 mouse counts, divided by 1000. Default 0.05 deg/count. */
  sensitivity: number;
  fov: number;              // horizontal degrees, default 90
  crosshair: { style: 'dot' | 'cross' | 'circle'; color: string; size: number; gap: number };
  reducedMotion: boolean;
  quality: 'high' | 'low';
  notation: 'suffix' | 'scientific';
  showFps: boolean;
  /** Take part in the anonymous play counts (src/counts.ts). */
  counts: boolean;
}

// ---------- 3D range ----------
export type DrillId = 'sixpack' | 'caps' | 'balloon' | 'quickdraw' | 'ducks' | 'fullyard';
export interface DrillDef {
  id: DrillId;
  name: string;
  blurb: string;
  skill: Skill | 'all';
  seconds: number;
  /** Score needed for ranks 1..5. A skilled player lands around rank 4. Rank 5 is a real flex. */
  thresholds: [number, number, number, number, number];
  /** Set while it is played as the round of the day: same targets for everyone, a twist, and perhaps a ghost to race. */
  round?: RoundSpec;
}
export interface DrillResult {
  id: DrillId;
  score: number;
  /** 0..1. For tracking drills: share of time on target. */
  accuracy: number;
  hits: number;
  shots: number;
  /** Median time from target spawn to hit, ms. null when it makes no sense. */
  reactionMs: number | null;
  bestStreak: number;
  /** Rounds only: the score every TRACE_STEP seconds. */
  trace?: number[];
}
export interface HitReport {
  /** Which skill this target trains. */
  kind: Skill;
  /** 0..1. 1 = dead centre, or instant for speed targets. */
  quality: number;
  reactionMs?: number;
  /** Free play only: what was hit, so its level can raise the pay. */
  target?: 'can' | 'plate' | 'coin';
  /** Set when the target was a coin: 1 copper, 2 silver, 3 gold. Pays a multiple. */
  coin?: 1 | 2 | 3;
}
export interface HitReward { tin: number; crit: boolean; /** ready-to-draw, e.g. "+1.24K" */ text: string }
export interface GoldenReward { title: string; text: string }

export interface YardPlan {
  /** 0 only in a brand-new game, before the cans have made their entrance. */
  cans: number;
  /** Bullseyes up at once. 0 = not opened yet. */
  plates: number;
  /** Average seconds between balloons. 0 = not opened yet. */
  balloonEvery: number;
  /** Best coin the yard holds: 0 none, 1 copper, 2 silver, 3 gold. */
  coinTier: 0 | 1 | 2 | 3;
  /** Average seconds between coins. */
  coinEvery: number;
  /** A coin's whole life in seconds, across all its jumps, and what every shot fired takes off it. */
  coinSeconds: number; coinShot: number;
  /** The enemy that belongs to this stop, once it has made its entrance, and the average seconds between its visits. */
  local: LocalId | null; localEvery: number;
}

/** What the core gives the range. The range never imports the game. */
export interface RangeApi {
  settings(): Readonly<Settings>;
  sfx: Sfx;
  zone(): ZoneId;
  /** Owned count per helper id, so the yard can show them. */
  helpers(): Readonly<Record<string, number>>;
  /** 0..1 fill of the Flow meter, for juice (FOV punch, streaks, colour). */
  flow(): number;
  hit(r: HitReport): HitReward;
  miss(): void;
  /** Call each frame a tracking target exists and the player is firing. Returns a reward about 5x/s while on target. */
  track(dt: number, onTarget: boolean): HitReward | null;
  golden(): GoldenReward;
  /** A free-play balloon burst. Pays out and starts the Tailwind boost; draw title and text like a golden can, smaller. */
  balloon(): GoldenReward;
  /** The enemy of this stop has taken its last hit. Pays out; draw title and text like a burst balloon. */
  beaten(): GoldenReward;
  /** The boss is down, or it has won, or (null) the player walked off. Pays out a win; draw title and text either way. */
  bossOver(won: boolean | null): GoldenReward;
  /** What free play should hold right now. Read it often: the player opens and levels targets mid-play. */
  yard(): Readonly<YardPlan>;
  /** Index into GUN_LOOKS (src/content/gun.ts). Goes up with the popgun's level, and back to 0 after a road trip. */
  gunLook(): number;
  /** true while the player still needs telling: label the balloon in the scene ("Hold fire"). */
  teachBalloon(): boolean;
  drillFinished(r: DrillResult): void;
  drillAborted(): void;
  /** FPS mode: tells the UI whether the pointer is captured. */
  pointerLockChanged(locked: boolean): void;
}
export interface RangeHandle {
  /** Countdown, run, then api.drillFinished. The range draws the in-drill HUD in its own host. */
  startDrill(def: DrillDef): void;
  abortDrill(): void;
  /** A golden can crosses the yard for `seconds`. In a drill, ignore the call. */
  spawnGolden(seconds: number): void;
  setZone(id: ZoneId): void;
  refreshHelpers(): void;
  applySettings(): void;
  /** Clears the yard for a fight, then api.bossOver. `level` is how many have been beaten this trip: 0 is the kindest. */
  startBoss(def: BossDef, level: number): void;
  /** The boss-fight entrance of a new target, over the whole stage. Calls `done` once, when play can go on. */
  introduce(target: 'can' | 'plate' | 'balloon' | 'golden' | 'coin' | LocalId | BossId, title: string, line: string, done: () => void): void;
  /** FPS mode: capture or release the mouse. capture must be called from a click or key press. No effect in cursor mode. */
  captureMouse(on: boolean): void;
  /** true while a side quest or full-screen panel covers it: stop rendering and input. */
  setPaused(paused: boolean): void;
  dispose(): void;
}
export type CreateRange = (host: HTMLElement, api: RangeApi) => RangeHandle;

// ---------- Side quests ----------
export interface CollectibleDef {
  id: string; quest: QuestId; name: string; blurb: string;
  rarity: 'common' | 'uncommon' | 'rare' | 'legendary';
  /** Mastery level needed before it can drop. */
  minLevel: number;
}
export interface QuestResult {
  /** Normalised performance, 0..100. 50 = decent first-timer, 85+ = excellent. */
  score: number;
  /** One line for the result card, e.g. "7 fish, biggest 4.2 kg". */
  headline: string;
  /** Two to four label/value pairs for the result card. */
  stats: { label: string; value: string }[];
  /** Collectible ids found this run, repeats allowed. */
  found: string[];
}
export interface QuestCtx {
  settings(): Readonly<Settings>;
  sfx: Sfx;
  /** 1..20. Better toys and richer spawns as it rises. */
  mastery: number;
  /** true when played without a ticket: same game, no loot. Show it quietly. */
  practice: boolean;
  /** Set in a live race: everything the player meets comes from the seed, no skipping, and the real clock counts. `them` is the other one's score so far. */
  race?: { seed: number; seconds: number; name: string; them(): number; tell(points: number): void; done(points: number): void };
  finish(r: QuestResult): void;
}
export interface QuestHandle { setPaused(p: boolean): void; dispose(): void }
export interface QuestModule {
  id: QuestId;
  /** Fill `host` (positioned, full stage). Resize with ResizeObserver. */
  mount(host: HTMLElement, ctx: QuestCtx): QuestHandle;
}

// ---------- Saved state ----------
export interface GameState {
  v: 1;
  tin: number; runTin: number; lifeTin: number;
  helpers: Record<string, number>;
  upgrades: string[];
  rig: number;
  /** 2 = yard levels are the big kind. Saves without it count in small ones. */
  yard: number;
  /** Level of each yard target. 0 or missing = not opened. */
  targets: Record<string, number>;
  xp: Record<Skill, number>;
  flow: number;
  drills: Partial<Record<DrillId, { best: number; rank: Rank; plays: number; fresh: number; history: number[]; bestReaction: number | null }>>;
  quests: Record<QuestId, { xp: number; plays: number; best: number }>;
  res: Record<Resource, number>;
  shed: Record<string, number>;
  found: Record<string, number>;
  tickets: number; ticketT: number;
  ribbons: number; ribbonsEver: number; perks: Record<string, number>; prestiges: number;
  zone: ZoneId;
  buffs: { id: string; name: string; mult: number; left: number; total: number }[];
  goldenIn: number;
  todo: number;
  achievements: string[];
  /** Guide entries the player has opened. */
  seen: string[];
  stats: { shots: number; hits: number; bulls: number; trackSec: number; golden: number; pops: number; coins: number; /** Enemies of the road trip stops beaten. */ locals: number; playSec: number; /** Time with the game on screen. */ seenSec: number; bestTps: number; startedAt: number };
  /** The latest round of the day played: best score, how it grew, and how many goes. `days` counts days with a round, `wins` friends beaten. */
  daily: { day: number; best: number; trace: number[]; tries: number; days: number; wins: number };
  /** Live races finished and won. */
  live: { races: number; wins: number };
  /** The same, on side quests. */
  liveQuests: { races: number; wins: number };
  /** Bosses: times each was beaten, fights lost, wins on this trip, and seconds until the next may come. `lost` stays true until it is beaten. */
  boss: { beaten: Record<string, number>; losses: number; run: number; rest: number; lost: boolean; /** Tin it made off with. Beating it gets this back. */ loot: number };
  /** How many stops were already open when the ribbon gates were raised. They stay open. */
  stops: number;
  /** The last challenge that arrived by link, so it can be raced again. */
  rival: { day: number; name: string; trace: number[]; beaten: boolean } | null;
  /** What friends see on a challenge. Goes nowhere but into the links the player sends. */
  name: string;
  settings: Settings;
  savedAt: number;
}
