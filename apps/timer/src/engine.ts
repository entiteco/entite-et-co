/**
 * Workout engine: pure logic, no DOM.
 * Time is derived from a wall-clock deadline rather than counted ticks, so throttled
 * or suspended timers (background tab, locked phone) never make the workout drift.
 */
import type { Preset } from './presets.ts';

export type SegmentKind = 'prepare' | 'work' | 'rest' | 'cooldown';

export interface Segment {
  kind: SegmentKind;
  label: string;
  seconds: number;
  /** 1-based round, or 0 outside rounds (prepare, cooldown, rest between sessions). */
  round: number;
}

export function buildTimeline(preset: Preset, restFirst = false): Segment[] {
  const timeline: Segment[] = [];

  if (restFirst && preset.sessionRest > 0) {
    timeline.push({
      kind: 'rest',
      label: 'Repos entre séances',
      seconds: preset.sessionRest,
      round: 0,
    });
  } else if (preset.prepare > 0) {
    timeline.push({ kind: 'prepare', label: 'Préparation', seconds: preset.prepare, round: 0 });
  }

  for (let round = 1; round <= preset.rounds; round++) {
    for (const block of preset.blocks) timeline.push({ ...block, round });
  }
  // A rest that leads to nothing but the cooldown or the end is dead time.
  while (timeline.at(-1)?.kind === 'rest') timeline.pop();

  if (preset.cooldown > 0) {
    timeline.push({
      kind: 'cooldown',
      label: 'Retour au calme',
      seconds: preset.cooldown,
      round: 0,
    });
  }
  return timeline;
}

export function totalSeconds(timeline: Segment[]): number {
  return timeline.reduce((sum, segment) => sum + segment.seconds, 0);
}

export function formatTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return minutes === 0
    ? String(seconds)
    : `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

/** Always minutes and seconds, unlike the bare seconds of the big countdown. */
export function formatTotal(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function formatRounds(rounds: number): string {
  return `${rounds} ${rounds > 1 ? 'tours' : 'tour'}`;
}

export function summarize(preset: Preset): string {
  const total = totalSeconds(buildTimeline(preset));
  return `${formatRounds(preset.rounds)} · ${formatTotal(total)} au total`;
}

export type Status = 'idle' | 'running' | 'paused' | 'done';

export type EngineEvent =
  /** A segment has just begun. */
  | { type: 'phase'; segment: Segment }
  /** One of the last five seconds of the current segment. */
  | { type: 'count'; value: number }
  | { type: 'done' };

const COUNTDOWN_FROM = 5;

export class Engine {
  status: Status = 'idle';
  timeline: Segment[] = [];
  index = 0;

  private endsAt = 0;
  private pausedMs = 0;
  private lastSecond = 0;
  private readonly now: () => number;
  private readonly emit: (event: EngineEvent) => void;

  constructor(emit: (event: EngineEvent) => void, now: () => number = Date.now) {
    this.emit = emit;
    this.now = now;
  }

  get segment(): Segment | undefined {
    return this.timeline[this.index];
  }

  get next(): Segment | undefined {
    return this.timeline[this.index + 1];
  }

  get remainingMs(): number {
    return this.status === 'running' ? Math.max(0, this.endsAt - this.now()) : this.pausedMs;
  }

  /** Seconds as displayed: 30 for the whole first second, 1 for the last one. */
  get remainingSeconds(): number {
    return Math.ceil(this.remainingMs / 1000);
  }

  start(timeline: Segment[]): void {
    this.timeline = timeline;
    this.status = 'running';
    this.enter(0);
  }

  /** Loads an interrupted session, paused where it was left. */
  restore(timeline: Segment[], index: number, remainingMs: number): boolean {
    const segment = timeline[index];
    if (!segment) return false;
    this.timeline = timeline;
    this.index = index;
    this.pausedMs = Math.min(Math.max(remainingMs, 1), segment.seconds * 1000);
    this.lastSecond = this.remainingSecondsOf(this.pausedMs);
    this.status = 'paused';
    return true;
  }

  /** Returns whether the session is paused: it may just have ended instead. */
  pause(): boolean {
    this.tick();
    if (this.status === 'running') {
      this.pausedMs = this.remainingMs;
      this.status = 'paused';
    }
    return this.status === 'paused';
  }

  resume(): void {
    if (this.status !== 'paused') return;
    this.endsAt = this.now() + this.pausedMs;
    this.status = 'running';
  }

  /** Moves to the next block. A paused session stays paused. */
  skip(): void {
    if (this.status !== 'running' && this.status !== 'paused') return;
    this.enter(this.index + 1);
  }

  /** Back to the first block of the current round (or of the current prepare / cooldown). */
  restartRound(): void {
    const round = this.segment?.round;
    if (round === undefined) return;
    const first = round === 0 ? this.index : this.timeline.findIndex((s) => s.round === round);
    this.status = 'running';
    this.enter(first);
  }

  stop(): void {
    this.status = 'idle';
  }

  /** To be called often; exact cadence does not matter. */
  tick(): void {
    if (this.status !== 'running') return;

    const now = this.now();
    if (now >= this.endsAt) {
      let index = this.index;
      let endsAt = this.endsAt;
      // Several blocks may have elapsed if the page was suspended.
      while (now >= endsAt) {
        index += 1;
        const segment = this.timeline[index];
        if (!segment) return this.finish();
        endsAt += segment.seconds * 1000;
      }
      this.enter(index, endsAt);
      return;
    }

    const second = this.remainingSeconds;
    if (second === this.lastSecond) return;
    this.lastSecond = second;
    if (second >= 1 && second <= COUNTDOWN_FROM) this.emit({ type: 'count', value: second });
  }

  private enter(index: number, endsAt?: number): void {
    const segment = this.timeline[index];
    if (!segment) return this.finish();
    this.index = index;
    this.endsAt = endsAt ?? this.now() + segment.seconds * 1000;
    this.pausedMs = segment.seconds * 1000;
    // The transition cue covers the first displayed second.
    this.lastSecond = this.remainingSecondsOf(this.endsAt - this.now());
    this.emit({ type: 'phase', segment });
  }

  private finish(): void {
    this.status = 'done';
    this.pausedMs = 0;
    this.emit({ type: 'done' });
  }

  private remainingSecondsOf(ms: number): number {
    return Math.ceil(ms / 1000);
  }
}
