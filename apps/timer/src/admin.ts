/** Preset editor, data import / export and PIN, behind the optional PIN screen. */
import { button, h } from './dom.ts';
import { checkPin, clearPin, hasPin, PIN_PATTERN, pinSupported, setPin } from './pin.ts';
import type { Block, BlockKind, Preset } from './presets.ts';
import {
  DEFAULT_LABELS,
  LIMITS,
  mergePresets,
  newId,
  newPreset,
  parseExport,
  parsePreset,
  serializeExport,
} from './presets.ts';
import type { State } from './storage.ts';
import { saveState } from './storage.ts';

let root: HTMLElement;
let state: State;
let unlocked = false;

export function openAdmin(element: HTMLElement, appState: State): void {
  root = element;
  state = appState;
  if (unlocked || !hasPin()) renderHome();
  else renderLock();
}

/** Leaving the admin view locks it again. */
export function closeAdmin(): void {
  unlocked = false;
  root.replaceChildren();
}

function save(): string {
  return saveState(state)
    ? ''
    : "Le navigateur refuse d'enregistrer : la modification sera perdue à la fermeture.";
}

// ---------------------------------------------------------------- Shared pieces

const HEADING = 'text-2xl font-bold';

function status(message = ''): HTMLParagraphElement {
  return h('p', { class: 'min-h-6 text-gold', attrs: { role: 'status' } }, message);
}

function labelled(label: string, input: HTMLElement): HTMLLabelElement {
  return h('label', { class: 'grid gap-1' }, h('span', { class: 'text-paper/75' }, label), input);
}

function textInput(value: string): HTMLInputElement {
  const input = h('input', {
    class: 'field',
    attrs: { type: 'text', maxlength: String(LIMITS.text), required: '' },
  });
  input.value = value;
  return input;
}

function numberInput(value: number, min: number, max: number): HTMLInputElement {
  const input = h('input', {
    class: 'field tabular-nums',
    attrs: {
      type: 'number',
      inputmode: 'numeric',
      min: String(min),
      max: String(max),
      step: '1',
      required: '',
    },
  });
  input.value = String(value);
  return input;
}

function pinInput(autocomplete: string): HTMLInputElement {
  return h('input', {
    class: 'field',
    attrs: {
      type: 'password',
      inputmode: 'numeric',
      pattern: '[0-9]{4,8}',
      maxlength: '8',
      title: '4 à 8 chiffres',
      autocomplete,
      required: '',
    },
  });
}

function submitButton(label: string): HTMLButtonElement {
  return h('button', { class: 'btn btn-primary', attrs: { type: 'submit' } }, label);
}

function onSubmit(form: HTMLFormElement, handler: () => void): HTMLFormElement {
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    handler();
  });
  return form;
}

// ---------------------------------------------------------------- Lock

function renderLock(): void {
  const input = pinInput('current-password');
  const message = status();
  const form = h(
    'form',
    { class: 'mx-auto grid max-w-sm gap-4' },
    h('h2', { class: HEADING }, 'Code Admin'),
    labelled('Code à 4 à 8 chiffres', input),
    message,
    submitButton('Déverrouiller'),
  );
  onSubmit(form, () => {
    void checkPin(input.value).then((valid) => {
      // The user may have left the admin view meanwhile.
      if (!form.isConnected) return;
      if (valid) {
        unlocked = true;
        renderHome();
      } else {
        message.textContent = 'Code incorrect.';
        input.value = '';
        input.focus();
      }
    });
  });
  root.replaceChildren(form);
}

// ---------------------------------------------------------------- Admin home

function renderHome(notice = ''): void {
  root.replaceChildren(
    h(
      'div',
      { class: 'grid gap-12' },
      h('div', { class: 'grid gap-4' }, ...presetSection(notice)),
      h('div', { class: 'grid gap-4' }, ...dataSection()),
      h('div', { class: 'grid gap-4' }, ...pinSection()),
    ),
  );
}

function presetSection(notice: string): HTMLElement[] {
  const create = button('Nouveau programme', 'btn btn-primary', () => renderEditor(newPreset()));
  create.disabled = state.presets.length >= LIMITS.presets;

  const items = state.presets.map((preset) => {
    const remove = button('Supprimer', 'btn', () => {
      if (!confirm(`Supprimer le programme « ${preset.name} » ?`)) return;
      state.presets = state.presets.filter((p) => p !== preset);
      renderHome(save() || 'Programme supprimé.');
    });
    // The runner always needs something to start.
    remove.disabled = state.presets.length === 1;
    const duplicate = button('Dupliquer', 'btn', () =>
      renderEditor({
        ...structuredClone(preset),
        id: newId(),
        name: `${preset.name} (copie)`.slice(0, LIMITS.text),
      }),
    );
    duplicate.disabled = create.disabled;
    return h(
      'li',
      { class: 'grid gap-3 rounded-lg border border-paper/25 p-4' },
      h('h3', { class: 'text-xl font-bold break-words' }, preset.name),
      h(
        'div',
        { class: 'flex flex-wrap gap-2' },
        button('Modifier', 'btn', () => renderEditor(structuredClone(preset))),
        duplicate,
        remove,
      ),
    );
  });

  return [
    h('h2', { class: HEADING }, 'Programmes'),
    status(notice),
    h('ul', { class: 'grid gap-3' }, ...items),
    create,
  ];
}

function dataSection(): HTMLElement[] {
  const message = status();
  const file = h('input', {
    class: 'sr-only',
    attrs: { type: 'file', accept: 'application/json,.json', tabindex: '-1', 'aria-hidden': 'true' },
  });
  file.addEventListener('change', () => {
    const selected = file.files?.[0];
    file.value = '';
    if (!selected) return;
    void selected
      .text()
      .then((json) => {
        const incoming = parseExport(json);
        const replaced = incoming.filter((p) => state.presets.some((q) => q.id === p.id)).length;
        const question =
          `Importer ${incoming.length} programme(s) ?` +
          (replaced > 0 ? ` ${replaced} programme(s) existant(s) seront remplacés.` : '');
        if (!confirm(question)) return;
        state.presets = mergePresets(state.presets, incoming);
        renderHome(save() || 'Import terminé.');
      })
      .catch((error: unknown) => {
        message.textContent = error instanceof Error ? error.message : 'Import impossible.';
      });
  });

  return [
    h('h2', { class: HEADING }, 'Sauvegarde'),
    h(
      'p',
      { class: 'text-paper/75' },
      'Les programmes restent sur cet appareil. Exportez-les pour les conserver ou les copier ailleurs.',
    ),
    h(
      'div',
      { class: 'flex flex-wrap gap-2' },
      button('Exporter en JSON', 'btn', () => void exportPresets()),
      button('Importer un JSON', 'btn', () => file.click()),
      file,
    ),
    message,
  ];
}

async function exportPresets(): Promise<void> {
  const name = `entite-timer-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([serializeExport(state.presets)], name, { type: 'application/json' });

  // Installed iOS apps handle downloads poorly: the share sheet offers "Save to Files".
  const touch = matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  h('a', { attrs: { href: url, download: name } }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function pinSection(): HTMLElement[] {
  const title = h('h2', { class: HEADING }, 'Code Admin');
  if (!pinSupported) {
    return [title, h('p', { class: 'text-paper/75' }, 'Disponible uniquement en HTTPS.')];
  }

  const active = hasPin();
  const input = pinInput('new-password');
  const message = status();
  const form = h(
    'form',
    { class: 'grid gap-4' },
    labelled(active ? 'Nouveau code (4 à 8 chiffres)' : 'Code (4 à 8 chiffres)', input),
    message,
    h(
      'div',
      { class: 'flex flex-wrap gap-2' },
      submitButton(active ? 'Changer le code' : 'Activer le code'),
      active
        ? button('Retirer le code', 'btn', () => {
            clearPin();
            renderHome('Code retiré.');
          })
        : null,
    ),
  );
  onSubmit(form, () => {
    if (!PIN_PATTERN.test(input.value)) return;
    setPin(input.value).then(
      () => {
        unlocked = true;
        if (form.isConnected) renderHome('Code enregistré. Il sera demandé à la prochaine ouverture.');
      },
      () => {
        message.textContent = "Le navigateur refuse d'enregistrer le code.";
      },
    );
  });

  return [
    title,
    h(
      'p',
      { class: 'text-paper/75' },
      "Évite les modifications accidentelles. Ce n'est pas une protection de sécurité.",
    ),
    form,
  ];
}

// ---------------------------------------------------------------- Editor

function renderEditor(preset: Preset): void {
  const name = textInput(preset.name);
  const prepare = numberInput(preset.prepare, 0, LIMITS.seconds);
  const rounds = numberInput(preset.rounds, 1, LIMITS.rounds);
  const cooldown = numberInput(preset.cooldown, 0, LIMITS.seconds);
  const sessionRest = numberInput(preset.sessionRest, 0, LIMITS.seconds);
  const message = status();

  let rows: { element: HTMLElement; read: () => Block }[] = [];
  const list = h('ol', { class: 'grid gap-3' });

  const addWork = button('Ajouter un travail', 'btn', () => addBlock('work', 30));
  const addRest = button('Ajouter un repos', 'btn', () => addBlock('rest', 10));

  function refreshRows(): void {
    list.replaceChildren(...rows.map((row) => row.element));
    addWork.disabled = addRest.disabled = rows.length >= LIMITS.blocks;
  }

  function addBlock(kind: BlockKind, seconds: number): void {
    rows.push(createRow({ kind, label: DEFAULT_LABELS[kind], seconds }));
    refreshRows();
  }

  function createRow(block: Block): (typeof rows)[number] {
    const label = textInput(block.label);
    const seconds = numberInput(block.seconds, 1, LIMITS.seconds);
    const row = {
      element: h(
        'li',
        { class: 'grid gap-3 rounded-lg border border-paper/25 p-4' },
        h(
          'div',
          { class: 'flex flex-wrap items-center justify-between gap-2' },
          h(
            'span',
            { class: block.kind === 'work' ? 'font-bold text-gold' : 'font-bold' },
            DEFAULT_LABELS[block.kind],
          ),
          h(
            'span',
            { class: 'flex gap-2' },
            button('Monter', 'btn', () => {
              const index = rows.indexOf(row);
              if (index <= 0) return;
              rows.splice(index, 1);
              rows.splice(index - 1, 0, row);
              refreshRows();
            }),
            button('Retirer', 'btn', () => {
              rows = rows.filter((other) => other !== row);
              refreshRows();
            }),
          ),
        ),
        h(
          'div',
          { class: 'grid grid-cols-[1fr_7rem] gap-3' },
          labelled('Nom', label),
          labelled('Secondes', seconds),
        ),
      ),
      read: (): Block => ({ kind: block.kind, label: label.value, seconds: seconds.valueAsNumber }),
    };
    return row;
  }

  rows = preset.blocks.map(createRow);
  refreshRows();

  const form = h(
    'form',
    { class: 'grid gap-6' },
    h('h2', { class: HEADING }, 'Programme'),
    labelled('Nom du programme', name),
    h(
      'div',
      { class: 'grid grid-cols-2 items-end gap-4' },
      labelled('Préparation (s)', prepare),
      labelled('Nombre de tours', rounds),
      labelled('Retour au calme (s)', cooldown),
      labelled('Repos entre séances (s)', sessionRest),
    ),
    h('p', { class: 'text-paper/75' }, '0 désactive une étape. Le repos qui suit le dernier tour est omis.'),
    h('h3', { class: 'text-xl font-bold' }, "Déroulé d'un tour"),
    list,
    h('div', { class: 'flex flex-wrap gap-2' }, addWork, addRest),
    message,
    h(
      'div',
      { class: 'flex flex-wrap gap-2' },
      submitButton('Enregistrer'),
      button('Annuler', 'btn', () => renderHome()),
    ),
  );
  onSubmit(form, () => {
    const parsed = parsePreset({
      id: preset.id,
      name: name.value,
      prepare: prepare.valueAsNumber,
      rounds: rounds.valueAsNumber,
      cooldown: cooldown.valueAsNumber,
      sessionRest: sessionRest.valueAsNumber,
      blocks: rows.map((row) => row.read()),
    });
    if (!parsed) {
      message.textContent = 'Ajoutez au moins un bloc de travail.';
      return;
    }
    state.presets = mergePresets(state.presets, [parsed]);
    renderHome(save() || 'Programme enregistré.');
    scrollTo(0, 0);
  });
  root.replaceChildren(form);
  scrollTo(0, 0);
}
