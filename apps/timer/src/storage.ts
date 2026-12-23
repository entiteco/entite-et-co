/** localStorage access. Every read is validated; every write may fail (private mode, quota). */
import type { Preset } from './presets.ts';
import { GAINAGE, isRecord, parsePreset, parsePresets } from './presets.ts';

const KEY = 'entite-timer:v1';
/** Left behind by the first version, which had an admin PIN. */
const LEGACY_PIN_KEY = 'entite-timer:pin';

export interface Settings {
  sound: boolean;
  voice: boolean;
  /** iOS only: play cues even when the ringer switch is on silent. */
  playOnSilent: boolean;
}

export interface LastSession {
  /** Copy of the preset as played, so later edits do not break resuming. */
  preset: Preset;
  restFirst: boolean;
  completed: boolean;
  /** Epoch milliseconds. */
  at: number;
  index: number;
  remainingMs: number;
}

export interface State {
  presets: Preset[];
  selectedId: string;
  settings: Settings;
  lastSession: LastSession | null;
}

function parseLastSession(value: unknown): LastSession | null {
  if (!isRecord(value)) return null;
  const preset = parsePreset(value.preset);
  const { at, index, remainingMs } = value;
  if (!preset || typeof at !== 'number' || !Number.isFinite(at)) return null;
  if (typeof index !== 'number' || !Number.isInteger(index)) return null;
  if (typeof remainingMs !== 'number' || !Number.isFinite(remainingMs)) return null;
  return {
    preset,
    restFirst: value.restFirst === true,
    completed: value.completed === true,
    at,
    index,
    remainingMs,
  };
}

export function loadState(): State {
  let raw: unknown = null;
  try {
    localStorage.removeItem(LEGACY_PIN_KEY);
    raw = JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    // Unreadable storage: start from the defaults.
  }
  const data = isRecord(raw) ? raw : {};
  const settings = isRecord(data.settings) ? data.settings : {};
  const presets = parsePresets(data.presets);
  if (presets.length === 0) presets.push(structuredClone(GAINAGE));

  return {
    presets,
    selectedId: typeof data.selectedId === 'string' ? data.selectedId : '',
    settings: {
      sound: settings.sound !== false,
      voice: settings.voice === true,
      playOnSilent: settings.playOnSilent === true,
    },
    lastSession: parseLastSession(data.lastSession),
  };
}

/** Returns false when the browser refused the write. */
export function saveState(state: State): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
