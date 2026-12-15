// Shared fixtures for the gate tests.
import { devNull } from 'node:os';

// The caller's git environment must not reach a fixture repository: an
// exported GIT_DIR or GIT_WORK_TREE would redirect its commits into another
// repository, and global or system settings (commit signing, hooks, an init
// template, status.showUntrackedFiles) would fail or change them. Every GIT_*
// variable is dropped and both configuration files are replaced by nothing, in
// `environment` (the test process's own by default, so the floors' git calls on
// a fixture inherit it, and every child started from it).
export function isolateGit(environment = process.env) {
  for (const key of Object.keys(environment)) if (key.startsWith('GIT_')) delete environment[key];
  environment.GIT_CONFIG_NOSYSTEM = '1';
  environment.GIT_CONFIG_GLOBAL = devNull;
  return environment;
}

// A fixture repository for the floors' entry functions: `files` committed as
// the base, then `change(git, tipDirectory)` applied and committed with `message`. Returns the
// floor state, with a copy of the base tree as the base directory.
export async function floorFixture(files, change, message) {
  const { cpSync, mkdtempSync, mkdirSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const { changedPaths, run } = await import('./check-floor.mjs');
  isolateGit();
  const tipDirectory = mkdtempSync(path.join(tmpdir(), 'bright-floor-tip-'));
  const directory = mkdtempSync(path.join(tmpdir(), 'bright-floor-base-'));
  const git = (...args) =>
    run('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], tipDirectory);
  git('init', '-q');
  for (const [file, source] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(tipDirectory, file)), { recursive: true });
    writeFileSync(path.join(tipDirectory, file), source);
  }
  git('add', '.');
  git('commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD');
  cpSync(tipDirectory, directory, { recursive: true, filter: (file) => !file.endsWith('.git') });
  change(git, tipDirectory);
  git('add', '-A');
  git('commit', '-q', '--allow-empty', '-m', message);
  return {
    state: { directory, tipDirectory, base, changed: changedPaths(base, tipDirectory) },
    cleanup: async () => {
      const { rmSync } = await import('node:fs');
      rmSync(directory, { recursive: true, force: true });
      rmSync(tipDirectory, { recursive: true, force: true });
    },
  };
}
