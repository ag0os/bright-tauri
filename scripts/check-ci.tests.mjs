import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runSteps } from './check-ci-steps.mjs';
import { isolateGit } from './check-fixtures.mjs';

isolateGit();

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
      path.join(real, 'check-ci-steps.mjs'),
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

// A process exits with its status modulo 256, so a run fails only on 1 to 255.
const failing = (code) => Number.isInteger(code) && code > 0 && code < 256;

test('CHECKS-009 a gated result other than 0 ends the run non-zero', () => {
  for (const result of [undefined, null, true, '0', 0.5, Number.NaN, 256, 512, -1, -256]) {
    const ran = [];
    const code = runSteps(steps({ types: result }, ran), steps({ rust: 0 }, ran));
    assert.ok(failing(code), `${String(result)} gave ${String(code)}`);
    assert.deepEqual(ran, ['types'], String(result));
  }
  assert.equal(runSteps(steps({ types: 2 }, []), []), 2);
});

test('CHECKS-009 a gated result that is a non-zero multiple of 256 ends node non-zero', () => {
  const real = mkdtempSync(path.join(tmpdir(), 'bright-ci-exit-'));
  try {
    copyFileSync(fileURLToPath(new URL('./ci.mjs', import.meta.url)), path.join(real, 'ci.mjs'));
    for (const result of [256, 512, -256]) {
      // The real runner, with one gated step returning `result`.
      writeFileSync(
        path.join(real, 'check-ci-steps.mjs'),
        `export { runSteps } from ${JSON.stringify(new URL('./check-ci-steps.mjs', import.meta.url).href)};\n` +
          `export const gated = [{ name: 'types', run: () => ${result} }];\n` +
          "export const collected = [{ name: 'later', run: () => { console.log('later ran'); return 0; } }];\n",
      );
      const ran = spawnSync(process.execPath, [path.join(real, 'ci.mjs')], { encoding: 'utf8' });
      assert.notEqual(ran.status, 0, String(result));
      assert.doesNotMatch(ran.stdout, /later ran/, String(result));
    }
  } finally {
    rmSync(real, { recursive: true, force: true });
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

test('CHECKS-009 each failure is named as it happens and again in the closing line, and the last one promises nothing more', (t) => {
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

test('CHECKS-009 a collected step that throws fails, is named, and the later steps still run', (t) => {
  const ran = [];
  const throwing = {
    name: 'rust',
    run: () => {
      ran.push('rust');
      throw new Error('cargo-mutants report unreadable');
    },
  };
  const later = steps({ typescript: 0, drift: 0 }, ran);
  const { code, lines } = failures(t, () =>
    runSteps([], [...steps({ health: 0 }, ran), throwing, ...later]),
  );
  assert.equal(code, 1);
  assert.deepEqual(ran, ['health', 'rust', 'typescript', 'drift']);
  assert.deepEqual(lines, [
    'ci: rust failed (threw: cargo-mutants report unreadable); the remaining checks still run.',
    'ci: 1 failed: rust',
  ]);
});

test('CHECKS-009 a collected result that is not 0 fails, whatever it is', (t) => {
  const results = { a: undefined, b: null, c: Number.NaN, d: false, e: '', f: '0', g: 256 };
  const { code, lines } = failures(t, () => runSteps([], steps(results, [])));
  assert.equal(code, 1);
  assert.equal(lines.at(-1), `ci: 7 failed: ${Object.keys(results).join(', ')}`);
});

test('CHECKS-009 the real steps: build and tests gated, the three floors and the drift check collected', async () => {
  const { collected, gated, typeDrift } = await import('./check-ci-steps.mjs');
  assert.deepEqual(
    gated.map((step) => step.name),
    ['types', 'lint', 'frontend tests', 'Rust tests', 'gate tests', 'clear gate test reports'],
  );
  assert.deepEqual(
    collected.map((step) => [step.name, step.command]),
    [
      ['health floor', ['node', 'scripts/check-health-floor.mjs']],
      ['Rust mutation floor', ['node', 'scripts/check-rust-floor.mjs']],
      ['TypeScript mutation floor', ['node', 'scripts/check-floor.mjs']],
      ['generated type drift', undefined],
    ],
  );
  assert.equal(collected[3].run, typeDrift);
  assert.deepEqual(gated.find((step) => step.name === 'gate tests').command, [
    'node',
    '--test',
    'scripts/check-floor.tests.mjs',
    'scripts/check-health-floor.tests.mjs',
    'scripts/check-rust-floor.tests.mjs',
    'scripts/check-ci.tests.mjs',
  ]);
});

test('CHECKS-009 a command killed by a signal counts as failed', async () => {
  const { status } = await import('./check-ci-steps.mjs');
  assert.equal(status(process.execPath, ['-e', 'process.exit(0)']), 0);
  assert.equal(status(process.execPath, ['-e', "process.kill(process.pid, 'SIGKILL')"]), 1);
});

test('CHECKS-009 a command that cannot start counts as failed', async (t) => {
  const { status } = await import('./check-ci-steps.mjs');
  t.mock.method(console, 'error', () => {});
  const missing = path.join(tmpdir(), 'bright-no-such-command', 'tsc');
  assert.ok(failing(status(missing, ['--noEmit'])));
});

test('CHECKS-009 the drift check fails on stale or untracked generated types', async (t) => {
  const { mkdirSync } = await import('node:fs');
  const { typeDrift } = await import('./check-ci-steps.mjs');
  const { run } = await import('./check-floor.mjs');
  t.mock.method(console, 'error', () => {});
  const directory = mkdtempSync(path.join(tmpdir(), 'bright-drift-'));
  try {
    const git = (...args) =>
      run('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], directory);
    git('init', '-q');
    mkdirSync(path.join(directory, 'src/types'), { recursive: true });
    writeFileSync(path.join(directory, 'src/types/A.ts'), 'export type A = 1;\n');
    git('add', '.');
    git('commit', '-qm', 'types');
    assert.equal(typeDrift(directory), 0);
    writeFileSync(path.join(directory, 'src/types/A.ts'), 'export type A = 2;\n');
    assert.equal(typeDrift(directory), 1);
    git('checkout', '-q', '--', 'src/types');
    writeFileSync(path.join(directory, 'src/types/B.ts'), 'export type B = 1;\n');
    assert.equal(typeDrift(directory), 1);
    // A git status that fails (here a .git file naming no repository) is no pass.
    rmSync(path.join(directory, '.git'), { recursive: true, force: true });
    writeFileSync(path.join(directory, '.git'), `gitdir: ${path.join(directory, 'missing')}\n`);
    assert.ok(failing(typeDrift(directory)));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

// Stand-ins for the commands ci runs. Each logs `<name> <args> @ <directory>`
// and exits 3 when that call (without the directory) is CI_STAND_IN_FAIL.
const standIn = `#!/bin/sh
call="\${0##*/} $*"
printf '%s @ %s\\n' "$call" "$(pwd -P)" >> "$CI_STAND_IN_LOG"
if [ "$call" = "$CI_STAND_IN_FAIL" ]; then exit 3; fi
exit 0
`;

// The real ci.mjs and check-ci-steps.mjs, copied into a scratch tree and
// started by node with a PATH holding only the stand-ins, so every step runs
// exactly what the gate runs, from the lists ci.mjs passes.
function ciWithStandIns(fail) {
  const tree = realpathSync(mkdtempSync(path.join(tmpdir(), 'bright-ci-run-')));
  try {
    const bin = path.join(tree, 'bin');
    const log = path.join(tree, 'calls.log');
    for (const directory of ['bin', 'scripts', 'src-tauri', 'reports/checks'])
      mkdirSync(path.join(tree, directory), { recursive: true });
    writeFileSync(path.join(tree, 'reports/checks/stale.json'), '{}\n');
    for (const file of ['ci.mjs', 'check-ci-steps.mjs'])
      copyFileSync(
        fileURLToPath(new URL(`./${file}`, import.meta.url)),
        path.join(tree, 'scripts', file),
      );
    for (const name of ['tsc', 'npm', 'cargo', 'node', 'git'])
      writeFileSync(path.join(bin, name), standIn, { mode: 0o755 });
    const result = spawnSync(process.execPath, [path.join(tree, 'scripts/ci.mjs')], {
      cwd: tree,
      encoding: 'utf8',
      env: { ...process.env, PATH: bin, CI_STAND_IN_LOG: log, CI_STAND_IN_FAIL: fail },
    });
    const calls = existsSync(log)
      ? readFileSync(log, 'utf8')
          .trim()
          .split('\n')
          .map((line) => line.replace(` @ ${tree}`, ' @ .'))
      : [];
    return { ...result, calls, cleared: !existsSync(path.join(tree, 'reports/checks')) };
  } finally {
    rmSync(tree, { recursive: true, force: true });
  }
}
const realCalls = [
  'tsc --noEmit @ .',
  'npm run lint:all @ .',
  'npm run test:run @ .',
  'cargo test @ ./src-tauri',
  'node --test scripts/check-floor.tests.mjs scripts/check-health-floor.tests.mjs scripts/check-rust-floor.tests.mjs scripts/check-ci.tests.mjs @ .',
  'node scripts/check-health-floor.mjs @ .',
  'node scripts/check-rust-floor.mjs @ .',
  'node scripts/check-floor.mjs @ .',
  'git status --porcelain -- src/types @ .',
];

test('CHECKS-009 ci.mjs runs every real step, in order, in its directory', () => {
  const result = ciWithStandIns('none');
  assert.deepEqual(result.calls, realCalls);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /All checks passed/);
  assert.ok(result.cleared, 'the gate test reports are cleared before the floors');
});

test('CHECKS-009 ci.mjs runs the later floors and the drift check after the real Rust floor fails', () => {
  const result = ciWithStandIns('node scripts/check-rust-floor.mjs');
  assert.deepEqual(result.calls, realCalls);
  assert.equal(result.status, 1);
  assert.match(
    result.stderr,
    /ci: Rust mutation floor failed \(exit 3\); the remaining checks still run\./,
  );
  assert.match(result.stderr, /ci: 1 failed: Rust mutation floor\n/);
});

test('CHECKS-009 ci.mjs stops at a failing real test step with its status', () => {
  const result = ciWithStandIns('npm run test:run');
  assert.deepEqual(result.calls, realCalls.slice(0, 3));
  assert.equal(result.status, 3);
});
