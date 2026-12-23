import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GAINAGE, mergePresets, parseExport, parsePreset, serializeExport } from '../src/presets.ts';

test('export then import returns the same presets', () => {
  assert.deepEqual(parseExport(serializeExport([GAINAGE])), [GAINAGE]);
});

test('foreign or broken files are rejected with a readable message', () => {
  assert.throws(() => parseExport('{'), /JSON valide/);
  assert.throws(() => parseExport('{"presets":[]}'), /export Entité Timer/);
  assert.throws(() => parseExport('{"app":"entite-timer","presets":[{}]}'), /Aucun programme/);
});

test('out-of-range values are clamped and unusable presets refused', () => {
  const parsed = parsePreset({ ...GAINAGE, rounds: 1e9, cooldown: -5, prepare: 'x', name: ' ' });
  assert.deepEqual(
    [parsed?.rounds, parsed?.cooldown, parsed?.prepare, parsed?.name],
    [99, 0, 0, 'Sans nom'],
  );
  assert.equal(parsePreset({ ...GAINAGE, blocks: [{ kind: 'rest', label: 'R', seconds: 5 }] }), null);
  assert.equal(parsePreset({ ...GAINAGE, blocks: [{ kind: 'work', label: 'W', seconds: 0 }] }), null);
});

test('merge replaces by id and appends the rest', () => {
  const merged = mergePresets([GAINAGE], [{ ...GAINAGE, rounds: 3 }, { ...GAINAGE, id: 'other' }]);
  assert.deepEqual(merged.map((p) => [p.id, p.rounds]), [['gainage', 3], ['other', 6]]);
});
