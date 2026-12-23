/** Preset model, defaults, and validation of anything read from storage or an imported file. */

export type BlockKind = 'work' | 'rest';

export interface Block {
  kind: BlockKind;
  label: string;
  seconds: number;
}

export interface Preset {
  id: string;
  name: string;
  /** Countdown before the first block, in seconds. 0 disables it. */
  prepare: number;
  rounds: number;
  /** Blocks played in order, once per round. */
  blocks: Block[];
  /** 0 disables it. */
  cooldown: number;
  /** Rest offered at the end before starting the session again. 0 hides the option. */
  sessionRest: number;
}

export const LIMITS = {
  seconds: 3600,
  rounds: 99,
  blocks: 20,
  presets: 100,
  text: 40,
} as const;

export const DEFAULT_LABELS: Record<BlockKind, string> = { work: 'Travail', rest: 'Repos' };

export const GAINAGE: Preset = {
  id: 'gainage',
  name: 'Gainage',
  prepare: 10,
  rounds: 6,
  blocks: [
    { kind: 'work', label: 'Gainage', seconds: 30 },
    { kind: 'rest', label: 'Repos', seconds: 10 },
  ],
  cooldown: 30,
  sessionRest: 60,
};

export function newId(): string {
  // crypto.randomUUID only exists in secure contexts; ids just need to be unique locally.
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function newPreset(): Preset {
  return { ...structuredClone(GAINAGE), id: newId(), name: 'Nouveau programme' };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function int(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function text(value: unknown, fallback: string): string {
  const trimmed = typeof value === 'string' ? value.trim().slice(0, LIMITS.text) : '';
  return trimmed || fallback;
}

/** Returns a clean preset, or null when the input cannot describe a workout. */
export function parsePreset(value: unknown): Preset | null {
  if (!isRecord(value) || !Array.isArray(value.blocks)) return null;

  const blocks: Block[] = [];
  for (const raw of value.blocks.slice(0, LIMITS.blocks)) {
    if (!isRecord(raw) || (raw.kind !== 'work' && raw.kind !== 'rest')) return null;
    const seconds = int(raw.seconds, 0, LIMITS.seconds, 0);
    if (seconds > 0) {
      blocks.push({ kind: raw.kind, label: text(raw.label, DEFAULT_LABELS[raw.kind]), seconds });
    }
  }
  if (!blocks.some((block) => block.kind === 'work')) return null;

  return {
    id: text(value.id, newId()),
    name: text(value.name, 'Sans nom'),
    prepare: int(value.prepare, 0, LIMITS.seconds, 0),
    rounds: int(value.rounds, 1, LIMITS.rounds, 1),
    blocks,
    cooldown: int(value.cooldown, 0, LIMITS.seconds, 0),
    sessionRest: int(value.sessionRest, 0, LIMITS.seconds, 0),
  };
}

export function parsePresets(value: unknown): Preset[] {
  if (!Array.isArray(value)) return [];
  const byId = new Map<string, Preset>();
  for (const raw of value.slice(0, LIMITS.presets)) {
    const preset = parsePreset(raw);
    if (preset) byId.set(preset.id, preset);
  }
  return [...byId.values()];
}

/** Imported presets replace those with the same id; the others are appended. */
export function mergePresets(current: Preset[], incoming: Preset[]): Preset[] {
  const byId = new Map(current.map((preset) => [preset.id, preset]));
  for (const preset of incoming) byId.set(preset.id, preset);
  return [...byId.values()].slice(0, LIMITS.presets);
}

const EXPORT_APP = 'entite-timer';

export function serializeExport(presets: Preset[]): string {
  return JSON.stringify(
    { app: EXPORT_APP, version: 1, exportedAt: new Date().toISOString(), presets },
    null,
    2,
  );
}

/** Throws a user-facing (French) message when the file is not usable. */
export function parseExport(json: string): Preset[] {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error("Ce fichier n'est pas un JSON valide.");
  }
  if (!isRecord(data) || data.app !== EXPORT_APP) {
    throw new Error("Ce fichier n'est pas un export Entité Timer.");
  }
  const presets = parsePresets(data.presets);
  if (presets.length === 0) throw new Error('Aucun programme valide dans ce fichier.');
  return presets;
}
