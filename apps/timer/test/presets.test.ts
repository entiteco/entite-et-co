import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Block } from '../src/presets.ts';
import {
  canRemoveBlock,
  duplicatePreset,
  GAINAGE,
  moveBlock,
  parsePreset,
} from '../src/presets.ts';

const WORK: Block = { kind: 'work', label: 'W', seconds: 10 };
const REST: Block = { kind: 'rest', label: 'R', seconds: 5 };

test('out-of-range values are clamped and unusable presets refused', () => {
  const parsed = parsePreset({ ...GAINAGE, rounds: 1e9, cooldown: -5, prepare: 'x', name: ' ' });
  assert.deepEqual(
    [parsed?.rounds, parsed?.cooldown, parsed?.prepare, parsed?.name],
    [99, 0, 0, 'Sans nom'],
  );
  assert.equal(parsePreset({ ...GAINAGE, blocks: [{ kind: 'rest', label: 'R', seconds: 5 }] }), null);
  assert.equal(parsePreset({ ...GAINAGE, blocks: [{ kind: 'work', label: 'W', seconds: 0 }] }), null);
});

test('the only work block cannot be removed, any other block can', () => {
  assert.equal(canRemoveBlock([WORK, REST], 0), false);
  assert.equal(canRemoveBlock([WORK, REST], 1), true);
  assert.equal(canRemoveBlock([WORK, REST, WORK], 0), true);
});

test('moving a block swaps it with its neighbour and stops at both ends', () => {
  const labels = (index: number, offset: -1 | 1) => {
    const blocks = ['a', 'b', 'c'].map((label) => ({ ...WORK, label }));
    moveBlock(blocks, index, offset);
    return blocks.map((block) => block.label).join('');
  };
  assert.equal(labels(1, -1), 'bac');
  assert.equal(labels(1, 1), 'acb');
  assert.equal(labels(0, -1), 'abc');
  assert.equal(labels(2, 1), 'abc');
});

test('a duplicate has its own id and blocks, and a name within the limit', () => {
  const copy = duplicatePreset(GAINAGE);
  assert.notEqual(copy.id, GAINAGE.id);
  assert.equal(copy.name, 'Gainage (copie)');
  assert.notEqual(copy.blocks[0], GAINAGE.blocks[0]);
  assert.deepEqual(copy.blocks, GAINAGE.blocks);
  assert.equal(duplicatePreset({ ...GAINAGE, name: 'x'.repeat(40) }).name.length, 40);
});
