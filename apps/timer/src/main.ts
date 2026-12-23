import { closeAdmin, openAdmin } from './admin.ts';
import { Cues, playOnSilentSupported, setPlayOnSilent } from './audio.ts';
import { byId, h } from './dom.ts';
import type { Segment } from './engine.ts';
import { buildTimeline, Engine, formatTime, totalSeconds } from './engine.ts';
import type { Preset } from './presets.ts';
import { loadState, saveState } from './storage.ts';
import { registerServiceWorker } from './sw-client.ts';
import { speak, stopVoice, unlockVoice, voiceSupported } from './voice.ts';
import type { WakeState } from './wakelock.ts';
import { ScreenWake } from './wakelock.ts';

const TICK_MS = 50;

const WAKE_TEXT: Record<WakeState, string> = {
  on: 'Écran maintenu allumé',
  off: 'Veille autorisée',
  refused: "L'appareil refuse de garder l'écran allumé",
  unsupported: "Écran : désactivez la mise en veille à la main",
};

const state = loadState();
const cues = new Cues();
const wake = new ScreenWake(renderWake);
const engine = new Engine((event) => {
  if (event.type === 'count') {
    cues.count(event.value);
  } else if (event.type === 'phase') {
    cues.phase(event.segment.kind);
    if (state.settings.voice) speak(announcement(event.segment));
    rememberSession(false);
  } else {
    cues.done();
    if (state.settings.voice) speak('Séance terminée');
    rememberSession(true);
    leaveRunner();
    showDone();
  }
});

/** The session being played: a copy, so that editing presets cannot alter it. */
let session: { preset: Preset; restFirst: boolean } | null = null;
let ticker: ReturnType<typeof setInterval> | undefined;

// ---------------------------------------------------------------- Views

type View = 'home' | 'run' | 'done' | 'admin';

function show(view: View): void {
  for (const name of ['home', 'run', 'done', 'admin'] as const) {
    byId(`view-${name}`).hidden = name !== view;
  }
  byId('header').hidden = view === 'run';
  const toggle = byId('admin-toggle');
  toggle.textContent = view === 'admin' ? 'Retour au minuteur' : 'Admin';
  toggle.setAttribute('aria-pressed', String(view === 'admin'));
  scrollTo(0, 0);
}

function selectedPreset(): Preset {
  const preset = state.presets.find((p) => p.id === state.selectedId) ?? state.presets[0];
  if (!preset) throw new Error('At least one preset is always kept');
  return preset;
}

function describe(preset: Preset): string {
  const blocks = preset.blocks.map((block) => formatDuration(block.seconds)).join(' / ');
  const rounds = `${preset.rounds} ${preset.rounds > 1 ? 'tours' : 'tour'}`;
  return `${rounds} de ${blocks}, ${formatTotal(totalSeconds(buildTimeline(preset)))} au total`;
}

/** For running text: "30 s" or "1:30". */
function formatDuration(seconds: number): string {
  return seconds < 60 ? `${seconds} s` : formatTime(seconds);
}

/** Always minutes and seconds, unlike the bare seconds of the big countdown. */
function formatTotal(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function showHome(): void {
  const selected = selectedPreset();
  byId('preset-list').replaceChildren(
    ...state.presets.map((preset) => {
      const input = h('input', {
        class: 'size-6 shrink-0 accent-gold',
        attrs: { type: 'radio', name: 'preset', value: preset.id },
      });
      input.checked = preset === selected;
      input.addEventListener('change', () => {
        state.selectedId = preset.id;
        saveState(state);
      });
      return h(
        'label',
        {
          class:
            'flex cursor-pointer items-center gap-4 rounded-lg border border-paper/25 p-4 has-checked:border-gold',
        },
        input,
        h(
          'span',
          { class: 'min-w-0' },
          h('span', { class: 'block text-xl font-bold break-words' }, preset.name),
          h('span', { class: 'block text-paper/75' }, describe(preset)),
        ),
      );
    }),
  );

  const last = state.lastSession;
  byId('resume').hidden = last === null;
  if (last) {
    const date = new Date(last.at).toLocaleString('fr-FR', {
      day: 'numeric',
      month: 'long',
      hour: '2-digit',
      minute: '2-digit',
    });
    const outcome = last.completed ? 'terminée' : 'interrompue';
    byId('resume-text').textContent = `Dernière séance : ${last.preset.name}, ${outcome} le ${date}`;
    byId('resume-start').hidden = last.completed;
  }
  show('home');
}

function showDone(): void {
  if (!session) return showHome();
  const { preset } = session;
  byId('done-text').textContent =
    `${preset.name}, ${preset.rounds} ${preset.rounds > 1 ? 'tours' : 'tour'}.`;
  const rest = byId('done-rest');
  rest.hidden = preset.sessionRest === 0;
  rest.textContent = `Repos de ${formatDuration(preset.sessionRest)}, puis recommencer`;
  show('done');
  byId('done-title').focus();
}

// ---------------------------------------------------------------- Runner

function announcement(segment: Segment): string {
  return segment.kind === 'work' && session && session.preset.rounds > 1
    ? `Tour ${segment.round}. ${segment.label}`
    : segment.label;
}

/** Audio and speech can only be unlocked from inside a tap handler. */
function unlockAudio(): void {
  cues.unlock();
  if (state.settings.voice) unlockVoice();
}

function startSession(preset: Preset, restFirst = false): void {
  unlockAudio();
  session = { preset: structuredClone(preset), restFirst };
  const timeline = buildTimeline(session.preset, restFirst);
  renderStrip(timeline);
  engine.start(timeline);
  enterRunner();
}

function resumeLastSession(): void {
  const last = state.lastSession;
  if (!last || last.completed) return;
  const timeline = buildTimeline(last.preset, last.restFirst);
  if (!engine.restore(timeline, last.index, last.remainingMs)) return;
  unlockAudio();
  session = { preset: last.preset, restFirst: last.restFirst };
  renderStrip(timeline);
  engine.resume();
  enterRunner();
}

function enterRunner(): void {
  show('run');
  byId('run-pause').focus({ preventScroll: true });
  syncRunner();
}

function leaveRunner(): void {
  clearInterval(ticker);
  ticker = undefined;
  wake.disable();
}

/** Aligns the ticker, the wake lock and the display with the engine status. */
function syncRunner(): void {
  const running = engine.status === 'running';
  if (running) {
    ticker ??= setInterval(() => {
      engine.tick();
      renderRunner();
    }, TICK_MS);
    wake.enable();
  } else {
    leaveRunner();
  }
  renderRunner();
}

function togglePause(): void {
  if (engine.status === 'running') {
    if (engine.pause()) {
      stopVoice();
      rememberSession(false);
    }
  } else {
    unlockAudio();
    engine.resume();
  }
  syncRunner();
}

function quit(): void {
  if (engine.pause()) rememberSession(false);
  engine.stop();
  stopVoice();
  leaveRunner();
  showHome();
}

function rememberSession(completed: boolean): void {
  if (!session) return;
  state.lastSession = {
    ...session,
    completed,
    at: Date.now(),
    index: engine.index,
    remainingMs: engine.remainingMs,
  };
  saveState(state);
}

function setText(id: string, text: string): void {
  const element = byId(id);
  // Avoids needless DOM work and repeated screen reader announcements on every tick.
  if (element.textContent !== text) element.textContent = text;
}

function renderStrip(timeline: Segment[]): void {
  const strip = byId('run-strip');
  // With many blocks the gaps alone would overflow a phone screen.
  strip.style.gap = timeline.length > 60 ? '0' : '';
  strip.replaceChildren(
    ...timeline.map((segment) => {
      const bar = h('span', { attrs: { 'data-kind': segment.kind } }, h('i'));
      bar.style.flexGrow = String(segment.seconds);
      return bar;
    }),
  );
}

function renderRunner(): void {
  const { segment, next } = engine;
  if (!segment || !session || (engine.status !== 'running' && engine.status !== 'paused')) return;

  const view = byId('view-run');
  view.dataset.kind = segment.kind;
  view.dataset.status = engine.status;

  setText(
    'run-round',
    segment.round > 0 ? `Tour ${segment.round} / ${session.preset.rounds}` : session.preset.name,
  );
  setText('run-label', segment.label);
  const digits = formatTime(engine.remainingSeconds);
  setText('run-digits', digits);
  byId('run-digits').dataset.length = String(digits.length);
  setText(
    'run-next',
    next ? `Ensuite : ${next.label}, ${formatDuration(next.seconds)}` : 'Dernier bloc',
  );
  setText('run-pause', engine.status === 'running' ? 'Pause' : 'Reprendre');
  setText(
    'run-total',
    `Reste ${formatTotal(engine.remainingSeconds + totalSeconds(engine.timeline.slice(engine.index + 1)))}`,
  );

  const progress = 1 - engine.remainingMs / (segment.seconds * 1000);
  [...byId('run-strip').children].forEach((bar, index) => {
    const scale = index < engine.index ? 1 : index === engine.index ? progress : 0;
    (bar.firstElementChild as HTMLElement).style.transform = `scaleX(${scale.toFixed(3)})`;
  });
}

function renderWake(wakeState: WakeState): void {
  setText('run-wake-text', WAKE_TEXT[wakeState]);
  byId('run-wake-dot').classList.toggle('bg-gold', wakeState === 'on');
}

// ---------------------------------------------------------------- Wiring

function bindSettings(): void {
  const { settings } = state;
  const sound = byId<HTMLInputElement>('set-sound');
  const voice = byId<HTMLInputElement>('set-voice');
  const silent = byId<HTMLInputElement>('set-silent');

  sound.checked = cues.enabled = settings.sound;
  sound.addEventListener('change', () => {
    settings.sound = cues.enabled = sound.checked;
    saveState(state);
    cues.unlock();
    cues.count(5);
  });

  if (!voiceSupported) settings.voice = false;
  voice.checked = settings.voice;
  voice.disabled = !voiceSupported;
  byId('voice-note').hidden = voiceSupported;
  voice.addEventListener('change', () => {
    settings.voice = voice.checked;
    saveState(state);
    if (voice.checked) speak('Annonces vocales activées');
    else stopVoice();
  });

  byId('set-silent-row').hidden = !playOnSilentSupported;
  silent.checked = settings.playOnSilent;
  setPlayOnSilent(settings.playOnSilent);
  silent.addEventListener('change', () => {
    settings.playOnSilent = silent.checked;
    setPlayOnSilent(silent.checked);
    saveState(state);
  });
}

function onClick(id: string, handler: () => void): void {
  byId(id).addEventListener('click', handler);
}

onClick('start', () => startSession(selectedPreset()));
onClick('resume-start', resumeLastSession);
onClick('run-pause', togglePause);
onClick('run-skip', () => {
  unlockAudio();
  engine.skip();
  if (engine.status !== 'done') syncRunner();
});
onClick('run-restart-round', () => {
  unlockAudio();
  engine.restartRound();
  syncRunner();
});
onClick('run-restart', () => session && startSession(session.preset));
onClick('run-quit', quit);
onClick('done-again', () => session && startSession(session.preset));
onClick('done-rest', () => session && startSession(session.preset, true));
onClick('done-home', showHome);

onClick('admin-toggle', () => {
  if (byId('view-admin').hidden) {
    openAdmin(byId('view-admin'), state);
    show('admin');
  } else {
    closeAdmin();
    showHome();
  }
});

document.addEventListener('keydown', (event) => {
  if (byId('view-run').hidden || event.repeat) return;
  // A focused button already reacts to the space bar.
  if (event.code === 'Space' && !(event.target instanceof HTMLButtonElement)) {
    event.preventDefault();
    togglePause();
  }
});

// iOS may kill a hidden page without notice: keep the exact position.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    if (engine.status === 'running') rememberSession(false);
  } else if (engine.status === 'running') {
    engine.tick();
    renderRunner();
  }
});

bindSettings();
wake.disable();
showHome();
registerServiceWorker((apply) => {
  byId('update').hidden = false;
  byId('update-apply').onclick = apply;
});
