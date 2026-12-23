/** Synthesised cues through the Web Audio API: no audio file to load, works offline. */
import type { SegmentKind } from './engine.ts';

interface Note {
  frequency: number;
  /** Seconds after the cue starts. */
  at: number;
  duration: number;
}

const PHASE_CUES: Record<SegmentKind, Note[]> = {
  prepare: [{ frequency: 660, at: 0, duration: 0.15 }],
  // Rising: go.
  work: [
    { frequency: 784, at: 0, duration: 0.12 },
    { frequency: 1568, at: 0.13, duration: 0.4 },
  ],
  // Falling: release.
  rest: [
    { frequency: 784, at: 0, duration: 0.16 },
    { frequency: 392, at: 0.17, duration: 0.4 },
  ],
  cooldown: [
    { frequency: 659, at: 0, duration: 0.18 },
    { frequency: 523, at: 0.19, duration: 0.18 },
    { frequency: 392, at: 0.38, duration: 0.5 },
  ],
};

const DONE_CUE: Note[] = [
  { frequency: 523, at: 0, duration: 0.15 },
  { frequency: 659, at: 0.16, duration: 0.15 },
  { frequency: 784, at: 0.32, duration: 0.15 },
  { frequency: 1047, at: 0.48, duration: 0.7 },
];

/** A cue that could not start within this delay is dropped instead of playing late. */
const MAX_LATENCY_MS = 400;

interface AudioSessionNavigator extends Navigator {
  audioSession?: { type: string };
}

const audioSession = (navigator as AudioSessionNavigator).audioSession;

export const playOnSilentSupported = audioSession !== undefined;

export function setPlayOnSilent(enabled: boolean): void {
  if (audioSession) audioSession.type = enabled ? 'playback' : 'auto';
}

export class Cues {
  enabled = true;
  private context: AudioContext | null = null;

  /**
   * Must be called synchronously inside a tap handler: iOS Safari only starts audio there.
   * Safe to call on every tap, which also recovers from an interruption (phone call, lock).
   */
  unlock(): void {
    if (!('AudioContext' in window)) return;
    this.context ??= new AudioContext({ latencyHint: 'interactive' });
    const context = this.context;
    if (context.state === 'running') return;
    void context.resume().catch(() => {});
    const source = context.createBufferSource();
    source.buffer = context.createBuffer(1, 1, context.sampleRate);
    source.connect(context.destination);
    source.start();
  }

  count(value: number): void {
    this.play([{ frequency: value === 1 ? 1175 : 988, at: 0, duration: 0.1 }]);
  }

  phase(kind: SegmentKind): void {
    this.play(PHASE_CUES[kind]);
  }

  done(): void {
    this.play(DONE_CUE);
  }

  private play(notes: Note[]): void {
    const context = this.context;
    if (!this.enabled || !context) return;
    if (context.state === 'running') {
      this.schedule(context, notes);
      return;
    }
    // Notes scheduled on a suspended context would all burst out when it resumes.
    const requestedAt = performance.now();
    void context.resume().then(
      () => {
        if (performance.now() - requestedAt < MAX_LATENCY_MS) this.schedule(context, notes);
      },
      () => {},
    );
  }

  private schedule(context: AudioContext, notes: Note[]): void {
    for (const note of notes) {
      const start = context.currentTime + 0.01 + note.at;
      const end = start + note.duration;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'triangle';
      oscillator.frequency.value = note.frequency;
      // Fast attack for crispness, exponential tail to avoid clicks.
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.9, start + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start);
      oscillator.stop(end + 0.02);
    }
  }
}
