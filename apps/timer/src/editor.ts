/**
 * Program editor of the home page. Every change goes straight to the selected preset and to
 * storage. The preset is valid at all times: a field being typed never holds an unusable value.
 */
import { byId, h, iconButton, onClick } from './dom.ts';
import { summarize } from './engine.ts';
import type { Block, BlockKind, Preset } from './presets.ts';
import {
  canRemoveBlock,
  DEFAULT_LABELS,
  duplicatePreset,
  int,
  LIMITS,
  moveBlock,
  newPreset,
  text,
} from './presets.ts';
import type { State } from './storage.ts';
import { saveState } from './storage.ts';

const ICONS = {
  up: 'M12 19V5M5 12l7-7 7 7',
  down: 'M12 5v14M5 12l7 7 7-7',
  remove: 'M6 6l12 12M18 6L6 18',
} as const;

const DEFAULT_SECONDS: Record<BlockKind, number> = { work: 30, rest: 10 };

export function selectedPreset(state: State): Preset {
  const preset = state.presets.find((p) => p.id === state.selectedId) ?? state.presets[0];
  if (!preset) throw new Error('At least one preset is always kept');
  return preset;
}

/**
 * Applies what is typed as it is typed. An emptied field counts as untouched, and the value
 * really kept is displayed when the user leaves the field.
 */
function bindInput<T extends string | number>(
  input: HTMLInputElement,
  get: () => T,
  set: (fallback: T) => void,
): void {
  let before = get();
  input.addEventListener('focus', () => {
    before = get();
  });
  input.addEventListener('input', () => set(before));
  input.addEventListener('change', () => {
    input.value = String(get());
  });
}

export function bindEditor(state: State): void {
  const select = byId<HTMLSelectElement>('preset-select');
  const name = byId<HTMLInputElement>('preset-name');
  const create = byId<HTMLButtonElement>('preset-new');
  const duplicate = byId<HTMLButtonElement>('preset-duplicate');
  const list = byId('blocks');
  const addButtons = {
    work: byId<HTMLButtonElement>('add-work'),
    rest: byId<HTMLButtonElement>('add-rest'),
  };
  const numbers = [
    { key: 'prepare', min: 0, max: LIMITS.seconds },
    { key: 'rounds', min: 1, max: LIMITS.rounds },
    { key: 'cooldown', min: 0, max: LIMITS.seconds },
    { key: 'sessionRest', min: 0, max: LIMITS.seconds },
  ] as const;

  const current = () => selectedPreset(state);

  function changed(): void {
    byId('summary').textContent = summarize(current());
    byId('save-error').hidden = saveState(state);
  }

  // -------------------------------------------------------------- Programs

  function renderPreset(): void {
    const preset = current();
    select.replaceChildren(
      ...state.presets.map((p) => h('option', { attrs: { value: p.id } }, p.name)),
    );
    select.value = preset.id;
    const several = state.presets.length > 1;
    byId('preset-picker').hidden = !several;
    byId('preset-delete').hidden = !several;
    create.disabled = duplicate.disabled = state.presets.length >= LIMITS.presets;

    name.value = preset.name;
    for (const { key } of numbers) byId<HTMLInputElement>(key).value = String(preset[key]);
    renderBlocks();
    changed();
  }

  function add(preset: Preset): void {
    state.presets.push(preset);
    state.selectedId = preset.id;
    renderPreset();
    name.focus();
    name.select();
  }

  select.addEventListener('change', () => {
    state.selectedId = select.value;
    renderPreset();
  });
  onClick('preset-new', () => add(newPreset()));
  onClick('preset-duplicate', () => add(duplicatePreset(current())));
  onClick('preset-delete', () => {
    const preset = current();
    if (state.presets.length === 1) return;
    if (!confirm(`Supprimer le programme « ${preset.name} » ?`)) return;
    state.presets = state.presets.filter((p) => p !== preset);
    state.selectedId = current().id;
    renderPreset();
    name.focus({ preventScroll: true });
  });

  // -------------------------------------------------------------- Fields

  name.maxLength = LIMITS.text;
  bindInput(
    name,
    () => current().name,
    (fallback) => {
      const preset = current();
      preset.name = text(name.value, fallback);
      const option = select.selectedOptions[0];
      if (option) option.textContent = preset.name;
      changed();
    },
  );

  for (const { key, min, max } of numbers) {
    const input = byId<HTMLInputElement>(key);
    input.min = String(min);
    input.max = String(max);
    bindInput(
      input,
      () => current()[key],
      (fallback) => {
        current()[key] = int(input.valueAsNumber, min, max, fallback);
        changed();
      },
    );
  }

  // -------------------------------------------------------------- Blocks of a round

  function renderBlocks(): void {
    const { blocks } = current();
    list.replaceChildren(...blocks.map(blockRow));
    addButtons.work.disabled = addButtons.rest.disabled = blocks.length >= LIMITS.blocks;
  }

  function blockRow(block: Block, index: number): HTMLElement {
    const { blocks } = current();
    const position = `bloc ${index + 1}`;

    const label = h('input', {
      class: 'field',
      attrs: { type: 'text', maxlength: String(LIMITS.text), 'aria-label': `Nom du ${position}` },
    });
    label.value = block.label;
    bindInput(
      label,
      () => block.label,
      (fallback) => {
        block.label = text(label.value, fallback);
        changed();
      },
    );

    const seconds = h('input', {
      class: 'field tabular-nums',
      attrs: {
        type: 'number',
        inputmode: 'numeric',
        min: '1',
        max: String(LIMITS.seconds),
        'aria-label': `Durée (s) du ${position}`,
      },
    });
    seconds.value = String(block.seconds);
    bindInput(
      seconds,
      () => block.seconds,
      (fallback) => {
        block.seconds = int(seconds.valueAsNumber, 1, LIMITS.seconds, fallback);
        changed();
      },
    );

    const up = iconButton(`Monter le ${position}`, ICONS.up, () => move(index, -1));
    const down = iconButton(`Descendre le ${position}`, ICONS.down, () => move(index, 1));
    const remove = iconButton(`Retirer le ${position}`, ICONS.remove, () => {
      blocks.splice(index, 1);
      renderBlocks();
      changed();
      // The focused button is gone: stay close to where it was.
      const row = list.children[Math.min(index, blocks.length - 1)];
      row?.querySelector('input')?.focus({ preventScroll: true });
    });
    up.disabled = index === 0;
    down.disabled = index === blocks.length - 1;
    remove.disabled = !canRemoveBlock(blocks, index);

    return h(
      'li',
      { class: 'block-row', attrs: { 'data-kind': block.kind } },
      h(
        'div',
        { class: 'flex items-center justify-between gap-2' },
        h(
          'span',
          { class: 'block-kind text-lg font-bold' },
          `${index + 1}. ${DEFAULT_LABELS[block.kind]}`,
        ),
        h('span', { class: 'flex gap-2' }, up, down, remove),
      ),
      h(
        'div',
        { class: 'grid grid-cols-[1fr_6.5rem] gap-3' },
        h('label', { class: 'label' }, 'Nom', label),
        h('label', { class: 'label' }, 'Durée (s)', seconds),
      ),
    );
  }

  function move(index: number, offset: -1 | 1): void {
    moveBlock(current().blocks, index, offset);
    renderBlocks();
    changed();
    // Follow the block, so that it can be moved several times in a row.
    const [up, down] = list.children[index + offset]?.querySelectorAll('button') ?? [];
    const same = offset === -1 ? up : down;
    (same?.disabled ? (offset === -1 ? down : up) : same)?.focus({ preventScroll: true });
  }

  for (const kind of ['work', 'rest'] as const) {
    addButtons[kind].addEventListener('click', () => {
      current().blocks.push({
        kind,
        label: DEFAULT_LABELS[kind],
        seconds: DEFAULT_SECONDS[kind],
      });
      renderBlocks();
      changed();
    });
  }

  renderPreset();
}
