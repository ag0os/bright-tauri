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

test('CHECKS-009 a gated result other than 0 ends the run non-zero', () => {
  for (const result of [undefined, null, true, '0', 0.5, Number.NaN]) {
    const ran = [];
    const code = runSteps(steps({ types: result }, ran), steps({ rust: 0 }, ran));
    assert.ok(Number.isInteger(code) && code !== 0, `${String(result)} gave ${String(code)}`);
    assert.deepEqual(ran, ['types'], String(result));
  }
});

// Captures what runSteps prints on stderr.
function failures(t, run) {
  const lines = [];
  t.mock.method(console, 'error', (line) => lines.push(line));
  t.mock.method(console, 'log', () => {});
  const code = run();
  return { code, lines };
}

test('CHECKS-009 a collected step with any non-zero status fails and is named', (t) => {
  const ran = [];
  const { code, lines } = failures(t, () =>
    runSteps([], steps({ health: 0, rust: 2, typescript: 0, drift: 0 }, ran)),
  );
  assert.equal(code, 1);
  assert.deepEqual(ran, ['health', 'rust', 'typescript', 'drift']);
  assert.deepEqual(lines, [
    'ci: rust failed (exit 2); the remaining checks still run.',
    'ci: 1 failed: rust',
  ]);
});

test('CHECKS-009 every failure is named once, and the last one promises nothing more', (t) => {
  const { code, lines } = failures(t, () =>
    runSteps([], steps({ health: 1, rust: 0, typescript: 3, drift: 1 }, [])),
  );
  assert.equal(code, 1);
  assert.deepEqual(lines, [
    'ci: health failed (exit 1); the remaining checks still run.',
    'ci: typescript failed (exit 3); the remaining checks still run.',
    'ci: drift failed (exit 1).',
    'ci: 3 failed: health, typescript, drift',
  ]);
});
