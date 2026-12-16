// Shared fixtures for the gate tests.
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { devNull, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { changedPaths, run } from './check-floor.mjs';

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

// A git repository in a new temporary directory: `files` committed as the
// base, then `change(git, directory)` applied and committed with `message`,
// new files included.
function fixtureRepository(files, change, message) {
  isolateGit();
  const directory = realpathSync(mkdtempSync(path.join(tmpdir(), 'bright-floor-tip-')));
  const git = (...args) =>
    run('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], directory);
  git('init', '-q');
  for (const [file, source] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(directory, file)), { recursive: true });
    writeFileSync(path.join(directory, file), source);
  }
  git('add', '.');
  git('commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD');
  const copy = mkdtempSync(path.join(tmpdir(), 'bright-floor-base-'));
  cpSync(directory, copy, { recursive: true, filter: (file) => !file.endsWith('.git') });
  change(git, directory);
  git('add', '-A');
  git('commit', '-q', '--allow-empty', '-m', message);
  return { directory, base, copy };
}

// A fixture repository for the floors' entry functions. Returns the floor
// state, with a copy of the base tree as the base directory.
export async function floorFixture(files, change, message) {
  const { directory, base, copy } = fixtureRepository(files, change, message);
  return {
    state: {
      directory: copy,
      tipDirectory: directory,
      base,
      changed: changedPaths(base, directory),
    },
    cleanup: async () => {
      rmSync(copy, { recursive: true, force: true });
      rmSync(directory, { recursive: true, force: true });
    },
  };
}

// The stand-in for Stryker and cargo-mutants in `floorProgram`. It reports a
// Survived mutant (Stryker) or a MissedMutant (cargo-mutants) on each line of a
// selected file that holds `SURVIVES`, and logs each run's tree and files.
const standIn = `import { appendFileSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const here = path.dirname(process.argv[1]);
const [tool, ...args] = process.argv.slice(2);
const marked = (source) =>
  source.split('\\n').flatMap((text, index) => {
    const column = text.indexOf('SURVIVES');
    if (column < 0) return [];
    return [{ start: { line: index + 1, column: column + 1 }, end: { line: index + 1, column: column + 9 } }];
  });
const log = (tree, files) =>
  appendFileSync(path.join(here, 'runs.jsonl'), JSON.stringify({ tool, tree: realpathSync(tree), files }) + '\\n');
if (tool === 'stryker') {
  const config = (await import(pathToFileURL(path.resolve(args[1])).href)).default;
  log(process.cwd(), config.mutate);
  const files = {};
  for (const file of config.mutate) {
    const source = readFileSync(file, 'utf8');
    const mutants = marked(source).map((location, index) => ({
      id: file + index, mutatorName: 'StringLiteral', replacement: '""', status: 'Survived', location,
    }));
    files[file] = { language: 'typescript', source, mutants };
  }
  writeFileSync(config.jsonReporter.fileName, JSON.stringify({ files }));
} else if (args.includes('--version')) {
  console.log('cargo-mutants ' + readFileSync(path.join(here, 'version'), 'utf8').trim());
} else {
  const files = args.flatMap((arg, index) => (args[index - 1] === '--file' ? [arg] : []));
  const output = path.join(args[args.indexOf('--output') + 1], 'mutants.out');
  log(path.dirname(process.cwd()), files);
  const mutants = files.flatMap((file) =>
    marked(readFileSync(file, 'utf8')).map((span) => ({
      file, function: { function_name: 'f' }, genre: 'FnValue', replacement: '()', span,
    })),
  );
  mkdirSync(output, { recursive: true });
  writeFileSync(path.join(output, 'mutants.json'), JSON.stringify(mutants));
  writeFileSync(path.join(output, 'outcomes.json'), JSON.stringify({
    outcomes: [{ scenario: 'Baseline', summary: 'Success' }, ...mutants.map((Mutant) => ({ scenario: { Mutant }, summary: 'MissedMutant' }))],
    total_mutants: mutants.length, end_time: 'now', caught: 0, missed: mutants.length, timeout: 0, unviable: 0,
  }));
  process.exitCode = mutants.length ? 2 : 0;
}
`;
const quoted = (text) => `'${text.replaceAll("'", "'\\''")}'`;

// Starts a floor script (`check-floor.mjs` or `check-rust-floor.mjs`) as the
// program, the way ci starts it, in a fixture repository: its working
// directory (the floors' root) is the fixture, BASE names the fixture's base
// commit, and only the mutation tool is a stand-in, found where the gate finds
// it (`node_modules/.bin/stryker` under the root, `cargo` on PATH). So the
// main-module block, the snapshot, the default runners, the default tip
// directory and the comparison all run as in the gate. Returns the process
// result, the stand-in's runs and the fixture's path.
export function floorProgram(script, files, change, message, { cargoVersion = '27.1.0' } = {}) {
  const ignore = { '.gitignore': 'node_modules/\nreports/\n' };
  const { directory, base, copy } = fixtureRepository({ ...ignore, ...files }, change, message);
  const tools = mkdtempSync(path.join(tmpdir(), 'bright-floor-tools-'));
  try {
    writeFileSync(path.join(tools, 'stand-in.mjs'), standIn);
    writeFileSync(path.join(tools, 'version'), cargoVersion);
    const wrapper = (tool) =>
      `#!/bin/sh\nexec ${quoted(process.execPath)} ${quoted(path.join(tools, 'stand-in.mjs'))} ${tool} "$@"\n`;
    mkdirSync(path.join(directory, 'node_modules/.bin'), { recursive: true });
    writeFileSync(path.join(directory, 'node_modules/.bin/stryker'), wrapper('stryker'), {
      mode: 0o755,
    });
    mkdirSync(path.join(tools, 'bin'));
    writeFileSync(path.join(tools, 'bin/cargo'), wrapper('cargo'), { mode: 0o755 });
    const result = spawnSync(
      process.execPath,
      [fileURLToPath(new URL(`./${script}`, import.meta.url))],
      {
        cwd: directory,
        encoding: 'utf8',
        env: {
          ...process.env,
          BASE: base,
          PATH: `${path.join(tools, 'bin')}${path.delimiter}${process.env.PATH}`,
        },
      },
    );
    const log = path.join(tools, 'runs.jsonl');
    const runs = existsSync(log)
      ? readFileSync(log, 'utf8')
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line))
      : [];
    return { ...result, runs, tip: directory };
  } finally {
    for (const scratch of [tools, copy, directory])
      rmSync(scratch, { recursive: true, force: true });
  }
}
