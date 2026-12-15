/**
 * Rust floor identity: path, function name, mutation genre, replacement, exact
 * original source span, and trimmed containing lines. Like the TS gate, line
 * shifts are stable; context edits can flag old debt, and identical duplicate
 * expressions can swap outcomes. Counts retain duplicate missed mutants.
 * Cargo-mutants 27.1.0 uses one-based columns. Timeouts are inconclusive and fail
 * closed, as do incomplete reports, failed baselines and removed subjects that
 * the branch does not record as moved (`resolveMoves` in check-floor.mjs).
 * Runs are serial and share a target cache, not mutated source or test results.
 */
import { spawnSync } from 'node:child_process';
import { globSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  assertNoSourceSuppressions,
  assertSelectablePaths,
  cleanup,
  compare,
  moveRecords,
  output,
  remapFindings,
  resolveMoves,
  root,
  run,
  save,
  snapshot,
} from './check-floor.mjs';

export function rustFindings(report, source) {
  if (!Array.isArray(report.outcomes) || !report.end_time)
    throw new Error('Incomplete cargo-mutants report');
  const mutants = report.outcomes.filter((entry) => entry.scenario?.Mutant);
  if (mutants.length !== report.total_mutants) throw new Error('Incomplete cargo-mutants outcomes');
  const baseline = report.outcomes.find((entry) => entry.scenario === 'Baseline');
  if (baseline?.summary !== 'Success') throw new Error('cargo-mutants baseline failed');
  const findings = [];
  for (const entry of mutants) {
    if (!['CaughtMutant', 'MissedMutant', 'Unviable'].includes(entry.summary)) {
      throw new Error(`Inconclusive Rust outcome: ${entry.summary}`);
    }
    if (entry.summary !== 'MissedMutant') continue;
    const m = entry.scenario.Mutant;
    const text = source(m.file);
    const lines = text.split('\n');
    const offset = ({ line, column }) =>
      lines.slice(0, line - 1).reduce((n, s) => n + s.length + 1, 0) + column - 1;
    findings.push(
      JSON.stringify([
        m.file,
        m.function?.function_name,
        m.genre,
        m.replacement,
        text.slice(offset(m.span.start), offset(m.span.end)),
        lines
          .slice(m.span.start.line - 1, m.span.end.line)
          .join('\n')
          .trim(),
      ]),
    );
  }
  return findings;
}
// Mutation builds use their own target dir without debuginfo, so macOS keeps no
// per-mutant object files beside the test binaries (docs/checks.md, CHECKS-005).
// Debuginfo does not change outcomes.
function rustMutationEnv(environment = process.env) {
  return {
    ...environment,
    CARGO_TARGET_DIR: path.join(root, 'src-tauri/target/check-mutants'),
    CARGO_PROFILE_DEV_DEBUG: '0',
    CARGO_PROFILE_TEST_DEBUG: '0',
  };
}
// `spawn` is a seam for the CHECKS-005 test; the gate always uses spawnSync.
export function rustRun(directory, subjects, label, spawn = spawnSync) {
  if (!subjects.length) return [];
  for (const file of subjects) readFileSync(path.join(directory, 'src-tauri', file), 'utf8');
  const destination = path.join(output, `rust-${label}`);
  rmSync(destination, { recursive: true, force: true });
  const start = performance.now();
  const result = spawn(
    'cargo',
    [
      '+1.99.0',
      'mutants',
      '--config',
      path.join(root, 'src-tauri/.cargo/mutants.toml'),
      '--copy-target=false',
      '--jobs',
      '1',
      '--timeout',
      '60',
      '--build-timeout',
      '300',
      '--cargo-arg=--locked',
      '--output',
      destination,
      ...subjects.flatMap((file) => ['--file', file]),
    ],
    {
      cwd: path.join(directory, 'src-tauri'),
      stdio: 'inherit',
      env: rustMutationEnv(),
    },
  );
  console.log(`Rust mutation ${label}: ${((performance.now() - start) / 1000).toFixed(2)}s`);
  if (result.error || ![0, 2].includes(result.status)) {
    throw new Error(`cargo-mutants execution failed (${result.status}): ${result.error ?? ''}`);
  }
  const listed = JSON.parse(
    readFileSync(path.join(destination, 'mutants.out/mutants.json'), 'utf8'),
  );
  if (!Array.isArray(listed)) throw new Error('Invalid cargo-mutants subject report');
  // cargo-mutants emits no outcomes.json when a valid subject has no mutants.
  if (listed.length === 0 && result.status === 0) {
    save(`rust-${label}-summary.json`, { total: 0, caught: 0, missed: 0, timeout: 0, unviable: 0 });
    return [];
  }
  const report = JSON.parse(
    readFileSync(path.join(destination, 'mutants.out/outcomes.json'), 'utf8'),
  );
  if (listed.length !== report.total_mutants) throw new Error('Missing Rust mutants');
  save(`rust-${label}-summary.json`, {
    total: report.total_mutants,
    caught: report.caught,
    missed: report.missed,
    timeout: report.timeout,
    unviable: report.unviable,
  });
  return rustFindings(report, (file) =>
    readFileSync(path.join(directory, 'src-tauri', file), 'utf8'),
  );
}
// A small Rust lexer: comments (nested blocks), strings with escapes, raw,
// byte and C strings, char literals versus lifetimes, identifiers and single
// punctuation. Anything it cannot read throws.
function rustTokens(source) {
  const tokens = [];
  const patterns = [
    ['space', /\s+/uy],
    ['comment', /\/\/[^\n]*/uy],
    ['string', /[bc]?r(#*)"[\s\S]*?"\1/uy],
    ['string', /[bc]?"(?:[^"\\]|\\[\s\S])*"/uy],
    ['char', /b?'(?:[^'\\\n]|\\(?:x[0-9a-fA-F]{2}|u\{[0-9a-fA-F_]{1,6}\}|[^xu\n]))'/uy],
    ['lifetime', /'(?:r#)?[\p{XID_Start}_]\p{XID_Continue}*/uy],
    ['ident', /(?:r#)?[\p{XID_Start}_]\p{XID_Continue}*/uy],
    ['number', /[0-9][0-9A-Za-z_]*/uy],
  ];
  let index = 0;
  next: while (index < source.length) {
    if (source.startsWith('/*', index)) {
      let depth = 0;
      do {
        const step = source.startsWith('/*', index) ? 1 : source.startsWith('*/', index) ? -1 : 0;
        if (index >= source.length) throw new Error('Unterminated block comment');
        depth += step;
        index += step ? 2 : 1;
      } while (depth > 0);
      continue;
    }
    for (const [type, pattern] of patterns) {
      pattern.lastIndex = index;
      const match = pattern.exec(source);
      if (!match) continue;
      index = pattern.lastIndex;
      if (type === 'string') {
        const raw = /^[bc]?r(#*)"([\s\S]*)"\1$/u.exec(match[0]);
        const value = raw ? raw[2] : match[0].replace(/^[bc]?"|"$/gu, '');
        // Escapes are not decoded; an escaped string's value is not its text.
        tokens.push({ type, value, escaped: !raw && value.includes('\\') });
      } else if (type === 'ident') tokens.push({ type, value: match[0].replace(/^r#/u, '') });
      else if (type !== 'space' && type !== 'comment') tokens.push({ type, value: match[0] });
      continue next;
    }
    if (source[index] === '"' || source[index] === "'") throw new Error('Unreadable literal');
    tokens.push({ type: 'punct', value: source[index] });
    index++;
  }
  return tokens;
}

// External `mod name;` declarations whose outer cfg or cfg_attr mentions test
// count as separate test modules, with their #[path] targets. Brackets must
// balance across the file; otherwise the whole file is unreadable.
function rustTestModules(source) {
  const tokens = rustTokens(source);
  const is = (token, type, value) =>
    token?.type === type && (value === undefined || token.value === value);
  const close = { '(': ')', '[': ']', '{': '}' };
  const group = (at) => {
    const stack = [];
    for (let index = at; index < tokens.length; index++) {
      const { type, value } = tokens[index];
      if (type !== 'punct') continue;
      if (close[value]) stack.push(close[value]);
      else if (Object.values(close).includes(value) && stack.pop() !== value)
        throw new Error('Unbalanced brackets');
      if (!stack.length) return index;
    }
    throw new Error('Unbalanced brackets');
  };
  const stack = [];
  for (const { type, value } of tokens) {
    if (type !== 'punct') continue;
    if (close[value]) stack.push(close[value]);
    else if (Object.values(close).includes(value) && stack.pop() !== value)
      throw new Error('Unbalanced brackets');
  }
  if (stack.length) throw new Error('Unbalanced brackets');
  const names = new Set();
  let pending = [];
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (is(token, 'punct', '#') && is(tokens[index + 1], 'punct', '[')) {
      const end = group(index + 1);
      pending.push(tokens.slice(index + 2, end));
      index = end;
    } else if (
      is(token, 'punct', '#') &&
      is(tokens[index + 1], 'punct', '!') &&
      is(tokens[index + 2], 'punct', '[')
    ) {
      index = group(index + 2);
      pending = [];
    } else if (is(token, 'ident', 'pub')) {
      if (is(tokens[index + 1], 'punct', '(')) index = group(index + 1);
    } else if (
      is(token, 'ident', 'mod') &&
      is(tokens[index + 1], 'ident') &&
      is(tokens[index + 2], 'punct', ';')
    ) {
      const test = pending.some(
        (attribute) =>
          (is(attribute[0], 'ident', 'cfg') || is(attribute[0], 'ident', 'cfg_attr')) &&
          attribute.some((part) => is(part, 'ident', 'test')),
      );
      if (test) {
        names.add(tokens[index + 1].value);
        for (const attribute of pending) {
          for (let at = 0; at < attribute.length; at++) {
            if (!is(attribute[at], 'ident', 'path') || !is(attribute[at + 1], 'punct', '='))
              continue;
            if (!is(attribute[at + 2], 'string') || attribute[at + 2].escaped)
              throw new Error('Unreadable module path');
            names.add(path.basename(attribute[at + 2].value, '.rs'));
          }
        }
      }
      pending = [];
      index += 2;
    } else pending = [];
  }
  return names;
}

// Separate test module names in one tree, or null when a parent file cannot be
// read, in which case every changed Rust source selects all.
function separateRustTestNames(directory) {
  const names = new Set();
  for (const file of globSync('src/**/*.rs', { cwd: path.join(directory, 'src-tauri') })) {
    const source = readFileSync(path.join(directory, 'src-tauri', file), 'utf8');
    try {
      for (const name of rustTestModules(source)) names.add(name);
    } catch {
      return null;
    }
  }
  return names;
}
export function rustFull(state) {
  const tipDirectory = state.tipDirectory ?? root;
  const trees = [separateRustTestNames(state.directory), separateRustTestNames(tipDirectory)];
  const separate = new Set(trees.flatMap((names) => [...(names ?? [])]));
  return state.changed.some((file) => {
    if (/^src-tauri\/(tests\/|\.cargo\/|Cargo\.(toml|lock)$|build\.rs$)/.test(file)) return true;
    // Without a Rust import resolver, separate test modules conservatively cover
    // every source. Check both trees so deletions retain their obligations.
    if (!/^src-tauri\/src\/.*\.rs$/.test(file)) return false;
    if (trees.includes(null)) return true;
    if (
      file
        .slice(0, -3)
        .split('/')
        .some((part) => separate.has(part))
    )
      return true;
    if (/(^|\/)(tests?)(\/|\.rs$)|(_tests?|\.test)\.rs$/.test(file)) return true;
    return [state.directory, tipDirectory].some((directory) => {
      try {
        return /^\s*#!\s*\[\s*cfg\s*\(\s*test\s*\)\s*\]/m.test(
          readFileSync(path.join(directory, file), 'utf8'),
        );
      } catch (error) {
        if (error.code === 'ENOENT') return false;
        throw error;
      }
    });
  });
}
// `mutate` and `version` are seams for the gate tests; the gate uses rustRun
// and the installed cargo-mutants.
export function rustFloor(
  state,
  mutate = rustRun,
  version = () => run('cargo', ['mutants', '--version']),
) {
  const tipDirectory = state.tipDirectory ?? root;
  assertSelectablePaths(state.changed);
  assertNoSourceSuppressions(state, 'rust');
  const all = (directory) =>
    [...globSync('src/**/*.rs', { cwd: path.join(directory, 'src-tauri') })].sort();
  const full = rustFull(state);
  const changed = new Set(
    state.changed.filter((file) => file.startsWith('src-tauri/')).map((file) => file.slice(10)),
  );
  const base = all(state.directory).filter((file) => full || changed.has(file));
  const tip = all(tipDirectory).filter((file) => full || changed.has(file));
  save('rust-subjects.json', { baseCommit: state.base, full, base, tip });
  console.log(
    `Rust subjects base: ${JSON.stringify(base)}\nRust subjects tip: ${JSON.stringify(tip)}`,
  );
  const moves = resolveMoves({
    base,
    tip,
    records: moveRecords(state.base, tipDirectory),
    language: 'rust',
  });
  for (const [from, to] of moves) console.log(`Rust subject moved: ${from} -> ${to}`);
  if (!base.length && !tip.length) return;
  if (!version().includes('27.1.0')) throw new Error('Install cargo-mutants 27.1.0');
  compare(
    remapFindings(mutate(state.directory, base, 'base'), moves),
    mutate(tipDirectory, tip, 'tip'),
    'rust-mutation',
  );
}
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  let state;
  try {
    state = snapshot();
    rustFloor(state);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    if (state) cleanup(state.directory);
  }
}
