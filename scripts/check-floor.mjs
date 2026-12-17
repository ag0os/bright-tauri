/**
 * Mutation floor identity: path + mutator + exact original span + replacement +
 * the source line(s) containing the span, with outer whitespace trimmed. Compare
 * occurrence counts of bad outcomes (Survived and NoCoverage together, runtime
 * errors separately), not IDs
 * or line numbers. Inserting lines above a mutant does not change its identity.
 * Editing its context can conservatively report old debt as new. Identical
 * duplicate expressions on identical lines are indistinguishable: one repaired
 * duplicate can mask one newly surviving duplicate. Counts limit, not eliminate,
 * that false negative. Renames/removals of selected subjects fail closed unless
 * the branch records the move (`resolveMoves`).
 * Reports and subject manifests are retained under reports/checks for inspection.
 */
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  globSync,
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
import { pathToFileURL } from 'node:url';

export const root = process.cwd();
export const output = path.join(root, 'reports/checks');
export function run(command, args, cwd = root, capture = true, trim = true) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error || result.status !== 0) {
    throw new Error(
      `${command} ${args.join(' ')} failed (${result.status}): ${result.error ?? result.stdout ?? ''}`,
    );
  }
  return (trim ? result.stdout?.trim() : result.stdout) ?? '';
}
export function save(name, value) {
  mkdirSync(output, { recursive: true });
  writeFileSync(path.join(output, name), `${JSON.stringify(value, null, 2)}\n`);
}
export function compare(base, tip, label) {
  const added = newFindings(base, tip);
  save(`${label}-new.json`, added);
  if (added.length) throw new Error(`${label}: ${added.length} new findings\n${added.join('\n')}`);
  console.log(`${label}: no new findings (${base.length} base, ${tip.length} tip).`);
}
// NUL-separated and untrimmed: git quotes non-ASCII paths in newline output.
export function changedPaths(base, cwd = root) {
  const list = (args) => run('git', args, cwd, true, false).split('\0');
  const changed = list(['diff', '-z', '--name-only', '--no-renames', base, '--']);
  const untracked = list(['ls-files', '-z', '--others', '--exclude-standard']);
  return [...new Set([...changed, ...untracked].filter(Boolean))];
}
export function snapshot() {
  const ref = process.env.BASE || 'origin/main';
  const base = run('git', ['merge-base', ref, 'HEAD']);
  console.log(`Floor base: ${base} (merge-base with ${ref})`);
  const directory = mkdtempSync(path.join(tmpdir(), 'bright-checks-'));
  try {
    run('git', ['worktree', 'add', '--detach', directory, base]);
    symlinkSync(path.join(root, 'node_modules'), path.join(directory, 'node_modules'), 'dir');
    return { directory, base, changed: changedPaths(base) };
  } catch (error) {
    cleanup(directory);
    throw error;
  }
}
export function cleanup(directory) {
  run('git', ['worktree', 'remove', '--force', directory]);
}
async function subjects(directory) {
  const config = (await import(pathToFileURL(path.join(directory, 'stryker.config.mjs')).href))
    .default;
  const positive = config.mutate.filter((pattern) => !pattern.startsWith('!'));
  const exclude = config.mutate.filter((pattern) => pattern.startsWith('!')).map((p) => p.slice(1));
  return [...globSync(positive, { cwd: directory, exclude })].sort();
}
// The reason Stryker 10.1.1 gives a mutant that `ignoreStatic` left unrun. Any
// other text, such as a later version's, keeps the mutant a finding.
const staticReason = 'Static mutant (and "ignoreStatic" was enabled)';
const staticallyIgnored = (mutant) =>
  mutant.status === 'Ignored' && mutant.static === true && mutant.statusReason === staticReason;
// Identity without the outcome category: path, mutator, span, replacement and
// trimmed containing lines, for every mutant whose status passes `accept`.
// Statically ignored mutants are left out of every comparison, base, tip and
// rerun alike (owner ruling 2026-12-17, docs/checks.md).
function identities(report, accept) {
  const result = [];
  for (const [file, entry] of Object.entries(report.files)) {
    const lines = entry.source.split('\n');
    const offset = ({ line, column }) =>
      lines.slice(0, line - 1).reduce((n, s) => n + s.length + 1, 0) + column - 1;
    for (const mutant of entry.mutants) {
      if (staticallyIgnored(mutant) || !accept(mutant.status)) continue;
      const { start, end } = mutant.location;
      result.push({
        status: mutant.status,
        identity: [
          file,
          mutant.mutatorName,
          entry.source.slice(offset(start), offset(end)),
          mutant.replacement,
          lines
            .slice(start.line - 1, end.line)
            .join('\n')
            .trim(),
        ],
      });
    }
  }
  return result;
}
export function badMutants(report) {
  return identities(report, (status) =>
    ['Survived', 'NoCoverage', 'RuntimeError', 'Ignored'].includes(status),
  ).map(({ status, identity }) =>
    JSON.stringify([
      ...identity,
      ['RuntimeError', 'Ignored'].includes(status) ? status : 'Uncaught',
    ]),
  );
}
// Keys comparable with a finding's identity (see `identityOf`).
function mutantIdentities(report, status) {
  return identities(report, (s) => status === undefined || s === status).map(({ identity }) =>
    JSON.stringify(identity),
  );
}
const identityOf = (finding) => JSON.stringify(JSON.parse(finding).slice(0, 5));
// Occurrence counts, consumed by `take`, so one key matches at most once per occurrence.
function counted(keys) {
  const counts = new Map();
  for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
  return {
    take(key) {
      if (!counts.get(key)) return false;
      counts.set(key, counts.get(key) - 1);
      return true;
    },
  };
}
function newFindings(base, tip) {
  const counts = counted(base);
  return tip.filter((key) => !counts.take(key));
}
// The live runner: Stryker on `selected` in `directory`, with the tree's own
// configuration, returning the parsed JSON report.
async function strykerRun(directory, selected, label) {
  if (!selected.length) return { files: {} };
  const configFile = path.join(directory, '.check-stryker.config.mjs');
  const report = path.join(output, `mutation-${label}.json`);
  rmSync(report, { force: true });
  writeFileSync(
    configFile,
    `import config from './stryker.config.mjs';\nexport default { ...config, mutate: ${JSON.stringify(selected)}, incremental: false, reporters: ['clear-text', 'json'], jsonReporter: { fileName: ${JSON.stringify(report)} }, thresholds: { break: 0 } };\n`,
  );
  try {
    const start = performance.now();
    run(path.join(root, 'node_modules/.bin/stryker'), ['run', configFile], directory, false);
    console.log(`Mutation ${label}: ${((performance.now() - start) / 1000).toFixed(2)}s`);
    const data = JSON.parse(readFileSync(report, 'utf8'));
    // Stryker omits files with zero generated mutants (for example barrels).
    // Selection manifests and source existence, not report entries, prove subjects.
    for (const file of selected) readFileSync(path.join(directory, file), 'utf8');
    const pending = Object.values(data.files)
      .flatMap((entry) => entry.mutants)
      .filter(
        (m) =>
          ![
            'Killed',
            'Survived',
            'NoCoverage',
            'Timeout',
            'CompileError',
            'Ignored',
            'RuntimeError',
          ].includes(m.status),
      );
    if (pending.length) throw new Error('Incomplete mutation results');
    return data;
  } finally {
    rmSync(configFile, { force: true });
  }
}

// `runner(directory, files, label)` returns a Stryker JSON report; tests inject it.
// A new finding whose base mutant ended Timeout is inconclusive: under load a
// static mutant can time out at base (counted as detected) and survive at tip.
// Those findings' files are mutated once more on both sides with the same
// configuration, and a finding fails only if it reproduces under the same
// identity. Any other new finding fails at once without a rerun. A rerun that
// cannot run, times out again at base, or lacks the mutant fails closed.
// `moves` maps a recorded old path onto its new one (`resolveMoves`): base runs
// mutate the old path, and their reports are read under the new path.
export async function mutationCompare(
  { baseDirectory, tipDirectory, base, tip, moves = new Map() },
  runner,
) {
  const back = new Map([...moves].map(([from, to]) => [to, from]));
  const baseRun = async (files, label) =>
    remapReport(
      await runner(
        baseDirectory,
        files.map((file) => back.get(file) ?? file),
        label,
      ),
      moves,
    );
  const baseReport = await baseRun(base, 'base');
  const tipReport = await runner(tipDirectory, tip, 'tip');
  const baseBad = badMutants(baseReport);
  const tipBad = badMutants(tipReport);
  const added = newFindings(baseBad, tipBad);
  const timeouts = counted(mutantIdentities(baseReport, 'Timeout'));
  const inconclusive = [];
  const conclusive = [];
  for (const finding of added)
    (timeouts.take(identityOf(finding)) ? inconclusive : conclusive).push(finding);
  save('mutation-new.json', added);
  save('mutation-inconclusive.json', inconclusive);
  if (conclusive.length)
    throw new Error(
      `mutation: ${conclusive.length} new findings\n${conclusive.join('\n')}` +
        (inconclusive.length
          ? `\n${inconclusive.length} inconclusive (base Timeout), not rerun:\n${inconclusive.join('\n')}`
          : ''),
    );
  if (!inconclusive.length) {
    console.log(`mutation: no new findings (${baseBad.length} base, ${tipBad.length} tip).`);
    return;
  }
  const files = [...new Set(inconclusive.map((finding) => JSON.parse(finding)[0]))].sort();
  console.log(
    `mutation: ${inconclusive.length} inconclusive findings (base Timeout); rerunning ${files.join(', ')}`,
  );
  const start = performance.now();
  const rerunBase = await baseRun(files, 'rerun-base');
  const rerunTip = await runner(tipDirectory, files, 'rerun-tip');
  console.log(`Mutation rerun: ${((performance.now() - start) / 1000).toFixed(2)}s`);
  const verdicts = rerunVerdicts(inconclusive, rerunBase, rerunTip);
  save('mutation-rerun-verdicts.json', verdicts);
  const failed = verdicts.filter(({ verdict }) => verdict !== 'not reproduced');
  if (failed.length)
    throw new Error(
      `mutation: ${failed.length} inconclusive findings failed on rerun\n${failed
        .map(({ finding, verdict }) => `${verdict}: ${finding}`)
        .join('\n')}`,
    );
  console.log(
    `mutation: no new findings; ${inconclusive.length} inconclusive findings did not reproduce (${baseBad.length} base, ${tipBad.length} tip).`,
  );
}

// Order matters: a mutant missing from either rerun report, or timing out again
// at base, is doubt and fails closed before reproduction is judged.
function rerunVerdicts(inconclusive, rerunBase, rerunTip) {
  const inBase = counted(mutantIdentities(rerunBase));
  const inTip = counted(mutantIdentities(rerunTip));
  const timedOut = counted(mutantIdentities(rerunBase, 'Timeout'));
  // Reproduced: detected at the rerun base and a bad outcome at the rerun tip.
  // Bad outcomes are counted per identity, ignoring their category, so each tip
  // occurrence beyond the base's bad occurrences is one reproduction, and a
  // rerun base with any bad outcome clears its finding.
  const undetected = (report) => badMutants(report).map(identityOf);
  const reproduced = counted(newFindings(undetected(rerunBase), undetected(rerunTip)));
  return inconclusive.map((finding) => {
    const identity = identityOf(finding);
    const present = [inBase.take(identity), inTip.take(identity)].every(Boolean);
    const verdict = !present
      ? 'missing from rerun'
      : timedOut.take(identity)
        ? 'timed out again at base'
        : reproduced.take(identity)
          ? 'reproduced'
          : 'not reproduced';
    return { finding, verdict };
  });
}
export function typescriptFull(changed) {
  return changed.some((file) =>
    /^(src\/test\/|vitest\.config\.|stryker\.config\.|scripts\/check-(floor|vitest-entries)\.mjs$)/.test(
      file,
    ),
  );
}

// Stryker reads mutate entries as globs without dotfiles, and the configs match
// only .ts/.tsx, so such paths would silently escape both floors.
export function assertSelectablePaths(changed) {
  for (const file of changed) {
    if (!/^src(-tauri\/src)?\//.test(file)) continue;
    const unsafe =
      !/^[A-Za-z0-9._/-]+$/.test(file) ||
      file.split('/').some((part) => part.startsWith('.')) ||
      (file.startsWith('src/') &&
        !testFilePattern.test(file) &&
        /\.[cm]?[jt]sx?$/.test(file) &&
        !/\.tsx?$/.test(file));
    if (unsafe) throw new Error(`Changed path cannot be selected by the floors: ${file}`);
  }
}

// Scan the changed source in both trees, including tests and zero-mutant files.
// Configuration exclusions are owner-reviewed; source directives cannot add debt.
// Rust: proc-macro2 reads U+0085, U+200E and U+200F as whitespace, and
// cargo-mutants skips any attribute path ending in `test`, every macro_rules!
// body and every unsafe fn.
export function assertNoSourceSuppressions(state, language) {
  const tipDirectory = state.tipDirectory ?? root;
  const trivia = String.raw`(?:\s|/\*[\s\S]*?\*/|//[^\n]*(?:\n|$))*`;
  const checks =
    language === 'rust'
      ? [
          [
            /^src-tauri\/.*\.rs$/,
            new RegExp(
              `mutants${trivia}::${trivia}(?:r#)?skip|\\b(?:r#)?(?:rust_analyzer|miri|clippy|rustfmt|diagnostic)${trivia}::${trivia}(?:r#)?test\\b`,
            ),
            'Source mutation suppression added',
          ],
          [
            /^src-tauri\/src\/.*\.rs$/,
            new RegExp(
              `\\bmacro_rules${trivia}!|\\bunsafe${trivia}(?:extern${trivia}(?:"[^"]*"${trivia})?)?fn${trivia}(?:r#)?[\\p{XID_Start}_]`,
              'u',
            ),
            'Code hidden from cargo-mutants (macro_rules! or unsafe fn) added',
          ],
        ]
      : [[/^src\/.*\.[cm]?[jt]sx?$/, /Stryker\s+disable/, 'Source mutation suppression added']];
  const read = (filename) =>
    existsSync(filename)
      ? readFileSync(filename, 'utf8').replace(/[\u0085\u200e\u200f]/g, ' ')
      : '';
  for (const file of state.changed.filter((file) =>
    checks.some(([accepts]) => accepts.test(file)),
  )) {
    const filename = path.join(tipDirectory, file);
    if (!existsSync(filename)) continue;
    const current = read(filename);
    const previous = read(path.join(state.directory, file));
    const added = existsSync(path.join(state.directory, file))
      ? run('git', ['diff', '--no-ext-diff', '--unified=0', state.base || 'HEAD', '--', file])
          .split('\n')
          .filter((line) => line.startsWith('+') && !line.startsWith('+++'))
          .map((line) => line.slice(1))
          .join('\n')
          .replace(/[\u0085\u200e\u200f]/g, ' ')
      : current;
    for (const [accepts, pattern, message] of checks) {
      if (!accepts.test(file)) continue;
      const count = (source) =>
        [...source.matchAll(new RegExp(pattern.source, `${pattern.flags}g`))].length;
      if (pattern.test(added) || count(current) > count(previous)) {
        throw new Error(`${message} in ${file}; use the owned mutation configuration`);
      }
    }
  }
}

export const testFilePattern = /\.(test|spec)\.[cm]?[tj]sx?$/;

function dependencyGraph(directory, entries, label) {
  const configFile = path.join(directory, '.check-depcruise.cjs');
  writeFileSync(
    configFile,
    `module.exports = { options: {
    doNotFollow: { path: 'node_modules' },
    tsConfig: { fileName: 'tsconfig.json' }, tsPreCompilationDeps: true
  } };\n`,
  );
  try {
    const graph = JSON.parse(
      run(
        path.join(root, 'node_modules/.bin/depcruise'),
        [...entries, '--config', configFile, '--output-type', 'json'],
        directory,
      ),
    );
    save(`mutation-${label}.json`, graph);
    return graph;
  } finally {
    rmSync(configFile, { force: true });
  }
}

export function testSubjects(directory, changed, label) {
  const tests = changed.filter(
    (file) => testFilePattern.test(file) && existsSync(path.join(directory, file)),
  );
  if (!tests.length) return [];
  return reachableSubjects(dependencyGraph(directory, tests, `test-graph-${label}`), tests);
}

// Changed test utilities count as shared infrastructure only when a Vitest
// entry imports them. Vitest itself loads each tree's config and lists the
// entries (test files under its include/exclude, setupFiles and globalSetup of
// every project); a load error, an unreadable shape or an entry outside the
// tree selects every subject.
export function vitestReaches(directory, files, label) {
  const scratch = mkdtempSync(path.join(tmpdir(), 'bright-vitest-entries-'));
  let loaded;
  try {
    const start = performance.now();
    const result = spawnSync(
      process.execPath,
      [
        path.join(root, 'scripts/check-vitest-entries.mjs'),
        directory,
        path.join(scratch, 'out.json'),
      ],
      { cwd: directory, encoding: 'utf8', stdio: ['ignore', 'ignore', 'pipe'] },
    );
    console.log(`Vitest entries ${label}: ${((performance.now() - start) / 1000).toFixed(2)}s`);
    if (result.error || result.status !== 0) {
      console.log(`Vitest config could not be loaded in ${label}; selecting every subject.`);
      return true;
    }
    loaded = JSON.parse(readFileSync(path.join(scratch, 'out.json'), 'utf8'));
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  const tree = realpathSync(directory);
  const entries = [...new Set([...loaded.tests, ...loaded.setups])].map((file) =>
    path.relative(tree, existsSync(file) ? realpathSync(file) : file),
  );
  if (
    entries.some(
      (file) =>
        file.startsWith('..') || path.isAbsolute(file) || !existsSync(path.join(directory, file)),
    )
  )
    return true;
  if (!entries.length) return false;
  const reached = reachableSubjects(
    dependencyGraph(directory, entries, `vitest-graph-${label}`),
    entries,
  );
  return files.some((file) => reached.has(file));
}

export function reachableSubjects(graph, tests) {
  const modules = new Map(graph.modules.map((entry) => [entry.source, entry]));
  const visited = new Set();
  function visit(file) {
    if (visited.has(file)) return;
    const entry = modules.get(file);
    if (!entry) throw new Error(`Missing dependency graph module: ${file}`);
    visited.add(file);
    for (const dependency of entry.dependencies) {
      // A bare specifier is a package, never an application subject.
      if (dependency.couldNotResolve && !/^(\.|\/|@\/)/.test(dependency.module)) continue;
      if (dependency.couldNotResolve)
        throw new Error(`Unresolved test dependency: ${file} -> ${dependency.module}`);
      // Follow every local module, including helpers outside src/; callers keep
      // only mutation subjects from the result.
      const target = dependency.resolved;
      if (
        target &&
        !dependency.coreModule &&
        !target.startsWith('../') &&
        !path.isAbsolute(target) &&
        !/(^|\/)node_modules\//.test(target)
      )
        visit(target);
    }
  }
  for (const file of tests) visit(file);
  return visited;
}

export async function selectMutationSubjects(state) {
  const tipDirectory = state.tipDirectory ?? root;
  const allBase = await subjects(state.directory);
  const allTip = await subjects(tipDirectory);
  const utilities = state.changed.filter((file) => file.startsWith('src/test-utils/'));
  const full =
    typescriptFull(state.changed) ||
    (utilities.length > 0 &&
      (vitestReaches(state.directory, utilities, 'base') ||
        vitestReaches(tipDirectory, utilities, 'tip')));
  const selected = new Set(
    full
      ? [...allBase, ...allTip]
      : [
          ...state.changed,
          ...testSubjects(state.directory, state.changed, 'base'),
          ...testSubjects(tipDirectory, state.changed, 'tip'),
        ],
  );
  return {
    full,
    base: allBase.filter((file) => selected.has(file)),
    tip: allTip.filter((file) => selected.has(file)),
  };
}

// A move is recorded on the branch as a commit trailer, one per moved file:
//   Mutation-Subject-Moved: <old path> -> <new path>
// Paths are repository-relative. Git parses the trailer block, so a line in the
// body is prose, not a record. A record cannot be withdrawn by a later commit.
const moveTrailer = 'Mutation-Subject-Moved';
const withdraw =
  'A record cannot be withdrawn by a later commit: rewrite the message of the commit that carries it on the branch.';
// `text` is git's trailer output, one `<key>: <value>` per line. A trailer with
// the key and no `<old> -> <new>` value, an empty one included, is unreadable.
export function parseMoves(text) {
  return text
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => {
      const match = /^(\S+) -> (\S+)$/.exec(line.slice(line.indexOf(':') + 1).trim());
      if (!match) throw new Error(`Unreadable ${moveTrailer} record: ${line.trim()}\n${withdraw}`);
      return { old: match[1], new: match[2] };
    });
}
export function moveRecords(base, cwd = root) {
  return parseMoves(
    run('git', ['log', `--format=%(trailers:key=${moveTrailer},unfold)`, `${base}..HEAD`], cwd),
  );
}

// A selected base subject missing at the tip stops the floor before any run,
// unless one of this floor's records moves it: the old path is a missing base
// subject, the new path a tip subject that is not a base subject, and no path
// is named by two records. Records whose old path is under src-tauri/ belong
// to the Rust floor, every other record to the TypeScript floor, so each record
// is checked by one floor. Returns old -> new in the floor's own paths.
export function resolveMoves({ base, tip, records = [], language }) {
  const rust = language === 'rust';
  const kind = rust ? 'Rust' : 'mutation';
  const prefix = rust ? 'src-tauri/' : '';
  const local = (file) => (file.startsWith(prefix) ? file.slice(prefix.length) : null);
  const missing = base.filter((file) => !tip.includes(file));
  const own = records.filter((entry) => entry.old.startsWith('src-tauri/') === rust);
  const problems = [];
  const moves = new Map();
  const named = (side) => own.map((entry) => entry[side]);
  for (const entry of own) {
    const from = local(entry.old);
    const to = local(entry.new);
    const line = `${entry.old} -> ${entry.new}`;
    if (named('old').filter((file) => file === entry.old).length > 1)
      problems.push(`${line}: ${entry.old} is named by more than one record`);
    else if (named('new').filter((file) => file === entry.new).length > 1)
      problems.push(`${line}: ${entry.new} is named by more than one record`);
    else if (!missing.includes(from))
      problems.push(`${line}: ${entry.old} is not a missing base ${kind} subject`);
    else if (!tip.includes(to)) problems.push(`${line}: ${entry.new} is not a tip ${kind} subject`);
    else if (base.includes(to))
      problems.push(`${line}: ${entry.new} is already a base ${kind} subject`);
    else moves.set(from, to);
  }
  if (problems.length) problems.push(withdraw);
  const unrecorded = missing.filter((file) => !own.some((entry) => local(entry.old) === file));
  if (unrecorded.length)
    problems.unshift(
      `Removed or renamed ${kind} subjects require review: ${unrecorded.join(', ')}. ` +
        `A move is recorded with a commit trailer on the branch, one per file: ` +
        `${moveTrailer}: <old path> -> <new path>`,
    );
  // Two identical records give the same refusal twice; print it once.
  if (problems.length) throw new Error([...new Set(problems)].join('\n'));
  return moves;
}
// Base findings and reports carry the old path; compare them under the new one.
export function remapFindings(findings, moves) {
  return findings.map((finding) => {
    const parts = JSON.parse(finding);
    return moves.has(parts[0]) ? JSON.stringify([moves.get(parts[0]), ...parts.slice(1)]) : finding;
  });
}
function remapReport(report, moves) {
  return {
    ...report,
    files: Object.fromEntries(
      Object.entries(report.files).map(([file, entry]) => [moves.get(file) ?? file, entry]),
    ),
  };
}

// `runner` is the Stryker seam for the gate tests; the gate uses strykerRun.
export async function mutationFloor(state, runner = strykerRun) {
  const tipDirectory = state.tipDirectory ?? root;
  assertSelectablePaths(state.changed);
  assertNoSourceSuppressions(state, 'typescript');
  const { full, base, tip } = await selectMutationSubjects(state);
  save('mutation-subjects.json', { baseCommit: state.base, full, base, tip });
  console.log(
    `Mutation subjects base (${base.length}):\n${base.join('\n')}\nMutation subjects tip (${tip.length}):\n${tip.join('\n')}`,
  );
  const moves = resolveMoves({
    base,
    tip,
    records: moveRecords(state.base, tipDirectory),
    language: 'typescript',
  });
  for (const [from, to] of moves) console.log(`Mutation subject moved: ${from} -> ${to}`);
  await mutationCompare({ baseDirectory: state.directory, tipDirectory, base, tip, moves }, runner);
}
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  let state;
  try {
    state = snapshot();
    await mutationFloor(state);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    if (state) cleanup(state.directory);
  }
}
