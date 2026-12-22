/**
 * Contracts between the core, the 3D range, the side quests and the UI.
 * Owned by the Head of Engineering. Ask before changing it: everyone builds against this file.
 */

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
  | 'splash' | 'reel' | 'catch' | 'snap' | 'blower' | 'rustle' | 'firefly' | 'dart' | 'whoosh';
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
}
export interface HitReport {
  /** Which skill this target trains. */
  kind: Skill;
  /** 0..1. 1 = dead centre, or instant for speed targets. */
  quality: number;
  reactionMs?: number;
}
export interface HitReward { tin: number; crit: boolean; /** ready-to-draw, e.g. "+1.24K" */ text: string }
export interface GoldenReward { title: string; text: string }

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
  stats: { shots: number; hits: number; bulls: number; trackSec: number; golden: number; playSec: number; bestTps: number; startedAt: number };
  settings: Settings;
  savedAt: number;
}
