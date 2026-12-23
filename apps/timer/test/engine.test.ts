import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildTimeline, Engine, formatTime, summarize, totalSeconds } from '../src/engine.ts';
import type { Preset } from '../src/presets.ts';
import { GAINAGE } from '../src/presets.ts';

const SHORT: Preset = {
  id: 's',
  name: 'Short',
  prepare: 0,
  rounds: 2,
  blocks: [
    { kind: 'work', label: 'W', seconds: 10 },
    { kind: 'rest', label: 'R', seconds: 5 },
  ],
  cooldown: 8,
  sessionRest: 20,
};

function setup() {
  let time = 1_000_000;
  const log: string[] = [];
  const engine = new Engine(
    (event) => {
      if (event.type === 'phase') log.push(event.segment.label);
      else if (event.type === 'count') log.push(String(event.value));
      else log.push('done');
    },
    () => time,
  );
  return {
    engine,
    log,
    /** Advances in 50 ms steps, like the real interval. */
    run(ms: number) {
      for (let elapsed = 0; elapsed < ms; elapsed += 50) {
        time += 50;
        engine.tick();
      }
    },
    /** One single tick after a long gap, like a suspended page. */
    jump(ms: number) {
      time += ms;
      engine.tick();
    },
  };
}

test('Gainage: prepare, 6 x work with 5 rests between, cooldown', () => {
  const timeline = buildTimeline(GAINAGE);
  const count = (kind: string) => timeline.filter((s) => s.kind === kind).length;
  assert.equal(count('work'), 6);
  assert.equal(count('rest'), 5);
  assert.equal(timeline[0]?.kind, 'prepare');
  assert.equal(timeline.at(-1)?.kind, 'cooldown');
  assert.equal(totalSeconds(timeline), 10 + 6 * 30 + 5 * 10 + 30);
});

test('rest-first timeline replaces the prepare countdown', () => {
  const timeline = buildTimeline(GAINAGE, true);
  assert.deepEqual([timeline[0]?.kind, timeline[0]?.seconds], ['rest', 60]);
  assert.equal(timeline[1]?.kind, 'work');
});

test('full session emits each cue exactly once, in order', () => {
  const { engine, log, run } = setup();
  engine.start(buildTimeline(SHORT));
  run(33_000);
  assert.deepEqual(log, [
    ...['W', '5', '4', '3', '2', '1'],
    ...['R', '4', '3', '2', '1'],
    ...['W', '5', '4', '3', '2', '1'],
    ...['Retour au calme', '5', '4', '3', '2', '1'],
    'done',
  ]);
  assert.equal(engine.status, 'done');
});

test('pause freezes the time and resume continues from it', () => {
  const { engine, run } = setup();
  engine.start(buildTimeline(SHORT));
  run(3_000);
  engine.pause();
  run(60_000);
  assert.equal(engine.remainingMs, 7_000);
  engine.resume();
  run(1_000);
  assert.equal(engine.remainingSeconds, 6);
});

test('a suspended page catches up with a single transition', () => {
  const { engine, log, jump } = setup();
  engine.start(buildTimeline(SHORT));
  jump(17_000);
  assert.equal(engine.index, 2);
  assert.equal(engine.remainingMs, 8_000);
  assert.deepEqual(log, ['W', 'W']);
  jump(3_600_000);
  assert.equal(engine.status, 'done');
});

test('skip moves on, keeps a paused session paused, and ends the last block', () => {
  const { engine, run } = setup();
  engine.start(buildTimeline(SHORT));
  run(2_000);
  engine.pause();
  engine.skip();
  assert.deepEqual([engine.status, engine.segment?.kind, engine.remainingMs], ['paused', 'rest', 5_000]);
  engine.skip();
  engine.skip();
  engine.skip();
  assert.equal(engine.status, 'done');
});

test('restart round returns to its first block; in cooldown restarts the cooldown', () => {
  const { engine, run } = setup();
  engine.start(buildTimeline(SHORT));
  run(12_000);
  assert.equal(engine.segment?.kind, 'rest');
  engine.restartRound();
  assert.deepEqual([engine.index, engine.remainingMs], [0, 10_000]);
  run(28_000);
  assert.equal(engine.segment?.kind, 'cooldown');
  engine.restartRound();
  assert.deepEqual([engine.segment?.kind, engine.remainingMs], ['cooldown', 8_000]);
});

test('restore reopens a session paused, and rejects an impossible position', () => {
  const { engine } = setup();
  const timeline = buildTimeline(SHORT);
  assert.equal(engine.restore(timeline, 99, 1), false);
  assert.equal(engine.restore(timeline, 1, 2_500), true);
  assert.deepEqual([engine.status, engine.remainingSeconds], ['paused', 3]);
});

test('formatTime', () => {
  assert.deepEqual([5, 59, 60, 605].map(formatTime), ['5', '59', '1:00', '10:05']);
});

test('summary gives the rounds and the full duration, without the final rest', () => {
  assert.equal(summarize(GAINAGE), '6 tours · 4:30 au total');
  // 10 s of work and 8 s of cooldown: the rest after the only round is skipped.
  assert.equal(summarize({ ...SHORT, rounds: 1 }), '1 tour · 0:18 au total');
});
