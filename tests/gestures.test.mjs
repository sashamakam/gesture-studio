import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { FEATURES, HeldGesture, SYMBOLS, predictForest } from '../gestures.mjs';

const forest = JSON.parse(readFileSync(new URL('../assets/forest.json', import.meta.url)));
const thumb = { handCount: 1, prediction: { label: 'like', score: 0.93 } };

test('the workshop export matches the 21 landmark input order', () => {
  assert.deepEqual(forest.features, FEATURES);
  assert.deepEqual(forest.labels.toSorted(), Object.keys(SYMBOLS).toSorted());
  assert.equal(forest.trees.length, 100);
  const result = predictForest(forest, Array(63).fill(0.2));
  assert.ok(Math.abs(result.scores.reduce((a, b) => a + b) - 1) < 1e-6);
  assert.equal(result.score, Math.max(...result.scores));
  assert.throws(() => predictForest(forest, [1, 2]), /63/);
  assert.throws(() => predictForest(forest, Array(63).fill(NaN)), /finite/);
});

test('holding triggers one event, then releasing rearms the same gesture', () => {
  const detector = new HeldGesture();
  const times = [0, 210, 420, 630, 840];
  assert.deepEqual(times.map(t => detector.update(thumb, t).event), [null, null, 'like', null, null]);
  for (const t of [900, 1200]) detector.update({ handCount: 0 }, t);
  for (const t of [1300, 1550]) detector.update(thumb, t);
  assert.equal(detector.update(thumb, 1750).event, 'like');
});

test('ambiguous hands, weak scores and interrupted frames cannot advance slides', () => {
  const detector = new HeldGesture();
  for (const hand of [{ ...thumb, handCount: 2 }, { ...thumb, prediction: { label: 'like', score: 0.2 } }]) {
    detector.reset();
    for (const t of [0, 200, 450]) assert.equal(detector.update(hand, t).event, null);
  }
  detector.update(thumb, 500);
  assert.equal(detector.update(thumb, 1500).event, null);
});
