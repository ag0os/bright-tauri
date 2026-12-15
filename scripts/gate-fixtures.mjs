// Shared fixtures for the gate tests.
// A fixture repository for the floors' entry functions: `files` committed as
// the base, then `change(git, tipDirectory)` applied and committed with `message`. Returns the
// floor state, with a copy of the base tree as the base directory.
export async function floorFixture(files, change, message) {
  const { cpSync, mkdtempSync, mkdirSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const { changedPaths, run } = await import('./check-floor.mjs');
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
  git('commit', '-qam', message);
  return {
    state: { directory, tipDirectory, base, changed: changedPaths(base, tipDirectory) },
    cleanup: async () => {
      const { rmSync } = await import('node:fs');
      rmSync(directory, { recursive: true, force: true });
      rmSync(tipDirectory, { recursive: true, force: true });
    },
  };
}
