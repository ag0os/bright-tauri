import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runSteps } from './ci-steps.mjs';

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

test('CHECKS-009 ci.mjs runs when node starts it through a symlinked absolute path', () => {
  const real = mkdtempSync(path.join(tmpdir(), 'bright-ci-entry-'));
  const link = `${real}-link`;
  try {
    copyFileSync(fileURLToPath(new URL('./ci.mjs', import.meta.url)), path.join(real, 'ci.mjs'));
    writeFileSync(
      path.join(real, 'ci-steps.mjs'),
      "export const gated = [];\nexport const collected = [];\nexport function runSteps() {\n  console.log('stand-in steps ran');\n  return 3;\n}\n",
    );
    symlinkSync(real, link, 'dir');
    const result = spawnSync(process.execPath, [path.join(link, 'ci.mjs')], { encoding: 'utf8' });
    assert.match(result.stdout, /stand-in steps ran/);
    assert.equal(result.status, 3);
  } finally {
    rmSync(link, { force: true });
    rmSync(real, { recursive: true, force: true });
  }
});
