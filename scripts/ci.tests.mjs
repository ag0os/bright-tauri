import assert from 'node:assert/strict';
import test from 'node:test';
import { runSteps } from './ci.mjs';

function steps(statuses, ran) {
  return Object.entries(statuses).map(([name, code]) => ({
    name,
    run: () => {
      ran.push(name);
      return code;
    },
  }));
}

test('CHECKS-009 every floor and the drift check run after a floor fails', () => {
  const ran = [];
  const code = runSteps(
    steps({ types: 0, tests: 0 }, ran),
    steps({ health: 0, rust: 1, typescript: 1, drift: 0 }, ran),
  );
  assert.notEqual(code, 0);
  assert.deepEqual(ran, ['types', 'tests', 'health', 'rust', 'typescript', 'drift']);
});

test('CHECKS-009 a failing build or test step stops before the floors', () => {
  const ran = [];
  assert.equal(runSteps(steps({ types: 0, tests: 2 }, ran), steps({ rust: 0 }, ran)), 2);
  assert.deepEqual(ran, ['types', 'tests']);
});

test('CHECKS-009 all steps passing exits zero', () => {
  const ran = [];
  assert.equal(runSteps(steps({ types: 0 }, ran), steps({ rust: 0, drift: 0 }, ran)), 0);
  assert.deepEqual(ran, ['types', 'rust', 'drift']);
});
