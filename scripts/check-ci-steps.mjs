import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

// The exit status of one command, its output shown as it runs.
export function status(command, args, cwd = root) {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit' });
  if (result.error) console.error(result.error.message);
  return result.status ?? 1;
}

// `gated` steps stop at the first failure: the floors would compare a tree that
// does not build or pass its tests, and cargo test regenerates the types the
// drift check reads. Every `collected` step then runs whatever an earlier one
// returned, so a red Rust floor cannot hide the TypeScript floor or the drift
// check; each failure is named and the result is non-zero if any failed.
// Steps are { name, run } with run returning an exit status. A gated result
// that is not 0 ends the run with that status when it is an integer from 1 to
// 255, and with 1 otherwise: a process exits with its status modulo 256, so
// 256 would end it green, and a step that returns nothing cannot either. A
// collected step that throws counts as failed, and the later steps still run.
export function runSteps(gated, collected) {
  for (const step of gated) {
    const code = step.run();
    if (code !== 0) return Number.isInteger(code) && code > 0 && code < 256 ? code : 1;
  }
  const failed = [];
  collected.forEach((step, index) => {
    let outcome;
    try {
      const code = step.run();
      if (code === 0) return;
      outcome = `exit ${code}`;
    } catch (error) {
      outcome = `threw: ${error instanceof Error ? error.message : String(error)}`;
    }
    failed.push(step.name);
    const rest = index < collected.length - 1 ? '; the remaining checks still run' : '';
    console.error(`ci: ${step.name} failed (${outcome})${rest}.`);
  });
  if (failed.length) {
    console.error(`ci: ${failed.length} failed: ${failed.join(', ')}`);
    return 1;
  }
  console.log('All checks passed, including generated TS type drift.');
  return 0;
}

// cargo test regenerates these files via ts-rs, including previously untracked types.
export function typeDrift(cwd = root) {
  const drift = spawnSync('git', ['status', '--porcelain', '--', 'src/types'], {
    cwd,
    encoding: 'utf8',
  });
  if (drift.error) console.error(drift.error.message);
  if (drift.status !== 0) return drift.status ?? 1;
  if (!drift.stdout.trim()) return 0;
  status('git', ['status', '--short', '--', 'src/types'], cwd);
  status('git', ['diff', '--', 'src/types'], cwd);
  console.error("src/types is stale: run 'cd src-tauri && cargo test --lib' and commit the result");
  return 1;
}

const command = (name, executable, args, cwd = root) => ({
  name,
  command: [executable, ...args],
  run: () => status(executable, args, cwd),
});

// The real steps of `npm run ci`, as data so the gate tests can read them.
export const gated = [
  command('types', 'tsc', ['--noEmit']),
  command('lint', 'npm', ['run', 'lint:all']),
  command('frontend tests', 'npm', ['run', 'test:run']),
  command('Rust tests', 'cargo', ['test'], path.join(root, 'src-tauri')),
  command('gate tests', 'node', [
    '--test',
    'scripts/check-floor.tests.mjs',
    'scripts/check-health-floor.tests.mjs',
    'scripts/check-rust-floor.tests.mjs',
    'scripts/check-ci.tests.mjs',
  ]),
  {
    // The gate unit tests write into reports/checks; keep only the floors' evidence.
    name: 'clear gate test reports',
    run: () => {
      rmSync(path.join(root, 'reports/checks'), { recursive: true, force: true });
      return 0;
    },
  },
];
export const collected = [
  command('health floor', 'node', ['scripts/check-health-floor.mjs']),
  command('Rust mutation floor', 'node', ['scripts/check-rust-floor.mjs']),
  command('TypeScript mutation floor', 'node', ['scripts/check-floor.mjs']),
  { name: 'generated type drift', run: typeDrift },
];
