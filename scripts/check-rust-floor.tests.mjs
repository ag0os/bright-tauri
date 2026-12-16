import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { floorFixture, floorProgram, isolateGit } from './check-fixtures.mjs';
import { rustFindings } from './check-rust-floor.mjs';

isolateGit();

function report(line = 1, summary = 'MissedMutant') {
  return {
    end_time: '2026-11-11T00:00:00Z',
    total_mutants: 1,
    outcomes: [
      { scenario: 'Baseline', summary: 'Success' },
      {
        summary,
        scenario: {
          Mutant: {
            file: 'src/a.rs',
            genre: 'BinaryOperator',
            replacement: '-',
            function: { function_name: 'sum' },
            span: { start: { line, column: 3 }, end: { line, column: 4 } },
          },
        },
      },
    ],
  };
}

test('Rust identity survives line shifts and extracts one-based columns', () => {
  const base = rustFindings(report(), () => 'a + b\n');
  const tip = rustFindings(report(2), () => '// inserted\na + b\n');
  assert.deepEqual(base, tip);
  assert.equal(JSON.parse(base[0])[4], '+');
  assert.deepEqual(
    rustFindings(report(1, 'CaughtMutant'), () => ''),
    [],
  );
});

test('Rust timeouts, failed baselines and incomplete outcomes fail closed', () => {
  assert.throws(() => rustFindings(report(1, 'Timeout'), () => ''), /Inconclusive/);
  const missing = report();
  missing.outcomes.pop();
  assert.throws(() => rustFindings(missing, () => ''), /Incomplete/);
  const failed = report();
  failed.outcomes[0].summary = 'Failure';
  assert.throws(() => rustFindings(failed, () => ''), /baseline failed/);
});

test('CHECKS-001 separate Rust tests select all sources and manifests retain full selection', async () => {
  const { rustFull } = await import('./check-rust-floor.mjs');
  for (const file of [
    'src-tauri/tests/story.rs',
    'src-tauri/src/tests/story.rs',
    'src-tauri/src/story_tests.rs',
    'src-tauri/Cargo.lock',
    'src-tauri/.cargo/mutants.toml',
  ]) {
    assert.equal(rustFull({ directory: process.cwd(), changed: [file] }), true, file);
  }
  assert.equal(
    rustFull({ directory: process.cwd(), changed: ['src-tauri/src/models/story.rs'] }),
    false,
  );
});

test('CHECKS-001 custom external Rust test module remains selected after deletion', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const { rustFull } = await import('./check-rust-floor.mjs');
  const directory = mkdtempSync(path.join(tmpdir(), 'bright-rust-test-modules-'));
  try {
    mkdirSync(path.join(directory, 'src-tauri/src'), { recursive: true });
    writeFileSync(
      path.join(directory, 'src-tauri/src/lib.rs'),
      '#[cfg(test)]\n#[path = "regression.rs"]\nmod custom;\n',
    );
    assert.equal(rustFull({ directory, changed: ['src-tauri/src/regression.rs'] }), true);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('CHECKS-001 separate Rust test modules with visibility, comments and compound cfg select all sources', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const { rustFull } = await import('./check-rust-floor.mjs');
  const directory = mkdtempSync(path.join(tmpdir(), 'bright-rust-test-modules-'));
  try {
    mkdirSync(path.join(directory, 'src-tauri/src'), { recursive: true });
    writeFileSync(
      path.join(directory, 'src-tauri/src/lib.rs'),
      [
        '#[cfg(test)]\npub mod test_support;',
        '#[cfg(test)]\npub(crate) mod fixtures;',
        '#[cfg(test)]\n// shared helpers\nmod helpers;',
        '/// Docs.\n#[cfg(test)]\n/* scoped */ pub(in crate::a) mod scoped;',
        '#[cfg(all(test, feature = "x"))]\nmod featured;',
        'pub mod plain;',
        '#[cfg(feature = "contest")]\nmod contested;',
      ].join('\n'),
    );
    for (const name of ['test_support', 'fixtures', 'helpers', 'scoped', 'featured']) {
      assert.equal(rustFull({ directory, changed: [`src-tauri/src/${name}.rs`] }), true, name);
    }
    for (const name of ['plain', 'contested']) {
      assert.equal(rustFull({ directory, changed: [`src-tauri/src/${name}.rs`] }), false, name);
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('CHECKS-001 a test module declaration whose attributes cannot be classified selects all sources', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const { rustFull } = await import('./check-rust-floor.mjs');
  const directory = mkdtempSync(path.join(tmpdir(), 'bright-rust-test-modules-'));
  try {
    mkdirSync(path.join(directory, 'src-tauri/src'), { recursive: true });
    writeFileSync(
      path.join(directory, 'src-tauri/src/lib.rs'),
      [
        '#![allow(dead_code)]\n//! Crate docs.\nmod first;',
        '#[cfg(test)]\n#[doc = "See [helpers]"]\npub mod support;',
        '#[doc = "a; b"]\n#[cfg(test)]\nmod split;',
        '#[allow(unused)]\n#[doc = "Plain [link]"]\nmod documented;',
        '#[cfg(test)]\n#[doc = r#"raw ] bracket"#]\nmod raw;',
        '#[cfg(test)]\n#[allow(clippy::all)]\nmod settled;',
      ].join('\n'),
    );
    for (const name of ['support', 'split', 'raw', 'settled']) {
      assert.equal(rustFull({ directory, changed: [`src-tauri/src/${name}.rs`] }), true, name);
    }
    for (const name of ['first', 'documented']) {
      assert.equal(rustFull({ directory, changed: [`src-tauri/src/${name}.rs`] }), false, name);
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('CHECKS-001 Rust test module detection reads tokens, not text spans', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const { rustFull } = await import('./check-rust-floor.mjs');
  const directory = mkdtempSync(path.join(tmpdir(), 'bright-rust-test-modules-'));
  try {
    mkdirSync(path.join(directory, 'src-tauri/src'), { recursive: true });
    writeFileSync(
      path.join(directory, 'src-tauri/src/lib.rs'),
      [
        '#[cfg(test)]\n// setup notes;\nmod commented;',
        '#[cfg(test)]\n#[path = "actual.rs"]\n#[doc = "a; b"]\nmod pathed;',
        '#[cfg(any(feature = "]", test))]\nmod stringed;',
        '#[cfg_attr(test, path = "attr_target.rs")]\nmod attributed;',
        '#[cfg(feature = "test")]\nmod quoted;',
        "fn f<'a>(x: &'a str) -> char { let _ = b']'; '}' }\n#[cfg(test)]\nmod after_chars;",
        '/* outer /* nested ; */ still */\n#[cfg(test)]\nmod after_block;',
      ].join('\n'),
    );
    for (const name of [
      'commented',
      'actual',
      'stringed',
      'attr_target',
      'after_chars',
      'after_block',
    ]) {
      assert.equal(rustFull({ directory, changed: [`src-tauri/src/${name}.rs`] }), true, name);
    }
    assert.equal(rustFull({ directory, changed: ['src-tauri/src/quoted.rs'] }), false, 'quoted');
    writeFileSync(
      path.join(directory, 'src-tauri/src/lib.rs'),
      'mod plain;\n#[cfg(test)\nmod unbalanced;',
    );
    assert.equal(rustFull({ directory, changed: ['src-tauri/src/plain.rs'] }), true, 'unbalanced');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('CHECKS-001 an escaped #[path] string makes the parent unreadable, so every Rust change selects all', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const { rustFull } = await import('./check-rust-floor.mjs');
  const directory = mkdtempSync(path.join(tmpdir(), 'bright-rust-test-modules-'));
  try {
    mkdirSync(path.join(directory, 'src-tauri/src'), { recursive: true });
    for (const literal of ['"\\x61ctual.rs"', '"\\u{61}ctual.rs"', '"act\\\n    ual.rs"']) {
      writeFileSync(
        path.join(directory, 'src-tauri/src/lib.rs'),
        `#[cfg(test)]\n#[path = ${literal}]\nmod support;\n`,
      );
      for (const file of ['actual.rs', 'unrelated.rs']) {
        assert.equal(
          rustFull({ directory, changed: [`src-tauri/src/${file}`] }),
          true,
          `${literal} ${file}`,
        );
      }
    }
    // Raw and plain strings carry no escapes and keep their exact target only.
    for (const literal of ['r"actual.rs"', 'r#"actual.rs"#', '"actual.rs"']) {
      writeFileSync(
        path.join(directory, 'src-tauri/src/lib.rs'),
        `#[cfg(test)]\n#[path = ${literal}]\nmod support;\n// "escapes elsewhere \\x61 are fine"\nconst S: &str = "\\x61";\n`,
      );
      assert.equal(rustFull({ directory, changed: ['src-tauri/src/actual.rs'] }), true, literal);
      assert.equal(
        rustFull({ directory, changed: ['src-tauri/src/unrelated.rs'] }),
        false,
        literal,
      );
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('CHECKS-005 Rust mutation runs spawn cargo-mutants with a dedicated target without debuginfo', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const { rustRun } = await import('./check-rust-floor.mjs');
  const directory = mkdtempSync(path.join(tmpdir(), 'bright-rust-run-'));
  const calls = [];
  try {
    mkdirSync(path.join(directory, 'src-tauri/src'), { recursive: true });
    writeFileSync(path.join(directory, 'src-tauri/src/lib.rs'), 'pub fn a() {}\n');
    // The recorder stands in for cargo-mutants and reports failure, so rustRun
    // stops after the spawn; what matters is the options it passed.
    const record = (command, args, options) => {
      calls.push({ command, args, options });
      return { status: 1 };
    };
    assert.throws(
      () => rustRun(directory, ['src/lib.rs'], 'checks-005-test', record),
      /cargo-mutants execution failed/,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
    rmSync(path.join(process.cwd(), 'reports/checks/rust-checks-005-test'), {
      recursive: true,
      force: true,
    });
  }
  assert.equal(calls.length, 1);
  const { command, args, options } = calls[0];
  assert.equal(command, 'cargo');
  assert.ok(args.includes('mutants'));
  assert.equal(
    options.env.CARGO_TARGET_DIR,
    path.join(process.cwd(), 'src-tauri/target/check-mutants'),
  );
  assert.equal(options.env.CARGO_PROFILE_DEV_DEBUG, '0');
  assert.equal(options.env.CARGO_PROFILE_TEST_DEBUG, '0');
  assert.equal(options.env.PATH, process.env.PATH);
});

test('CHECKS-008 an unrecorded missing Rust subject stops the floor', async () => {
  const { resolveMoves } = await import('./check-floor.mjs');
  assert.deepEqual(
    resolveMoves({ base: ['src/a.rs'], tip: ['src/a.rs', 'src/b.rs'], language: 'rust' }),
    new Map(),
  );
  assert.throws(
    () => resolveMoves({ base: ['src/a.rs'], tip: ['src/b.rs'], language: 'rust' }),
    /Removed or renamed Rust subjects require review: src\/a\.rs/,
  );
});

test('CHECKS-008 the Rust floor accepts a recorded move and compares it against the old baseline', async () => {
  const { remapFindings, resolveMoves } = await import('./check-floor.mjs');
  const state = {
    base: ['src/keep.rs', 'src/a.rs'],
    tip: ['src/keep.rs', 'src/b.rs'],
    language: 'rust',
  };
  const moved = { old: 'src-tauri/src/a.rs', new: 'src-tauri/src/b.rs' };
  const moves = resolveMoves({ ...state, records: [moved] });
  assert.deepEqual(moves, new Map([['src/a.rs', 'src/b.rs']]));
  const base = rustFindings(report(), () => 'a + b\n');
  const tipReport = report(2);
  tipReport.outcomes[1].scenario.Mutant.file = 'src/b.rs';
  const tip = rustFindings(tipReport, () => '// moved\na + b\n');
  assert.notDeepEqual(base, tip);
  assert.deepEqual(remapFindings(base, moves), tip);
});

test('CHECKS-008 the Rust floor rejects the same invalid records as the TypeScript floor', async () => {
  const { resolveMoves } = await import('./check-floor.mjs');
  const state = {
    base: ['src/keep.rs', 'src/a.rs'],
    tip: ['src/keep.rs', 'src/b.rs'],
    language: 'rust',
  };
  const record = (from, to) => ({ old: `src-tauri/${from}`, new: `src-tauri/${to}` });
  assert.throws(
    () => resolveMoves({ ...state, records: [] }),
    /Removed or renamed Rust subjects require review: src\/a\.rs[\s\S]*Mutation-Subject-Moved: <old path> -> <new path>/,
  );
  assert.throws(
    () => resolveMoves({ ...state, records: [record('src/a.rs', 'tests/a.rs')] }),
    /src-tauri\/tests\/a\.rs is not a tip Rust subject/,
  );
  assert.throws(
    () => resolveMoves({ ...state, records: [{ old: 'src-tauri/src/a.rs', new: 'src/a.rs' }] }),
    /src\/a\.rs is not a tip Rust subject/,
  );
  assert.throws(
    () => resolveMoves({ ...state, records: [record('src/a.rs', 'src/keep.rs')] }),
    /src-tauri\/src\/keep\.rs is already a base Rust subject/,
  );
  assert.throws(
    () =>
      resolveMoves({
        ...state,
        records: [record('src/a.rs', 'src/b.rs'), record('src/keep.rs', 'src/c.rs')],
      }),
    /src-tauri\/src\/keep\.rs is not a missing base Rust subject/,
  );
  assert.throws(
    () =>
      resolveMoves({
        ...state,
        records: [record('src/a.rs', 'src/b.rs'), record('src/a.rs', 'src/b.rs')],
      }),
    /more than one record/,
  );
});

const rustFixture = {
  'src-tauri/src/keep.rs': 'pub fn keep() {}\n',
  'src-tauri/src/a.rs': 'pub fn sum(a: i32, b: i32) -> i32 {\n    a + b\n}\n',
};
const missed = (file) => JSON.stringify([file, 'sum', 'BinaryOperator', '-', '+', 'a + b']);
function fakeMutate(findings) {
  const calls = [];
  const directories = [];
  return {
    calls,
    directories,
    mutate: (directory, subjects, label) => {
      calls.push([subjects, label]);
      directories.push([directory, label]);
      return findings[label];
    },
  };
}
const version = () => 'cargo-mutants 27.1.0';

test('CHECKS-008 the Rust floor stops on an unrecorded deletion that leaves no tip subject', async () => {
  const { rustFloor } = await import('./check-rust-floor.mjs');
  const fixture = await floorFixture(
    rustFixture,
    (git) => git('rm', '-q', 'src-tauri/src/a.rs'),
    'delete a',
  );
  try {
    const { mutate, calls } = fakeMutate({ base: [], tip: [] });
    assert.throws(
      () => rustFloor(fixture.state, mutate, version),
      /Removed or renamed Rust subjects require review: src\/a\.rs/,
    );
    assert.deepEqual(calls, []);
  } finally {
    await fixture.cleanup();
  }
});

test('CHECKS-008 the Rust floor reads the record and compares the moved file against its old baseline', async (t) => {
  const { rustFloor } = await import('./check-rust-floor.mjs');
  const fixture = await floorFixture(
    rustFixture,
    (git) => git('mv', 'src-tauri/src/a.rs', 'src-tauri/src/b.rs'),
    'move a\n\nMutation-Subject-Moved: src-tauri/src/a.rs -> src-tauri/src/b.rs',
  );
  try {
    const { mutate, calls, directories } = fakeMutate({
      base: [missed('src/a.rs')],
      tip: [missed('src/b.rs')],
    });
    const printed = [];
    t.mock.method(console, 'log', (line) => printed.push(line));
    rustFloor(fixture.state, mutate, version);
    assert.deepEqual(calls, [
      [['src/a.rs'], 'base'],
      [['src/b.rs'], 'tip'],
    ]);
    assert.deepEqual(directories, [
      [fixture.state.directory, 'base'],
      [fixture.state.tipDirectory, 'tip'],
    ]);
    assert.ok(printed.includes('Rust subject moved: src/a.rs -> src/b.rs'));
  } finally {
    await fixture.cleanup();
  }
});

const addNew = (_git, directory) =>
  writeFileSync(path.join(directory, 'src-tauri/src/new.rs'), 'pub fn f() {}\n');

test('CHECKS-008 the Rust floor mutates a new tip subject in the tip tree and fails on its missed mutant', async () => {
  const { rustFloor } = await import('./check-rust-floor.mjs');
  const fixture = await floorFixture(rustFixture, addNew, 'add new');
  try {
    const { mutate, calls, directories } = fakeMutate({ base: [], tip: [missed('src/new.rs')] });
    assert.throws(() => rustFloor(fixture.state, mutate, version), /rust-mutation: 1 new findings/);
    assert.deepEqual(calls, [
      [[], 'base'],
      [['src/new.rs'], 'tip'],
    ]);
    assert.deepEqual(directories, [
      [fixture.state.directory, 'base'],
      [fixture.state.tipDirectory, 'tip'],
    ]);
  } finally {
    await fixture.cleanup();
  }
});

test('CHECKS-008 the Rust floor refuses any cargo-mutants but 27.1.0 before a run', async () => {
  const { rustFloor } = await import('./check-rust-floor.mjs');
  const fixture = await floorFixture(rustFixture, addNew, 'add new');
  try {
    for (const other of ['27.1.1', '27.2.0', '28.1.0', '26.1.0']) {
      const { mutate, calls } = fakeMutate({ base: [], tip: [] });
      assert.throws(
        () => rustFloor(fixture.state, mutate, () => `cargo-mutants ${other}`),
        /Install cargo-mutants 27\.1\.0/,
        other,
      );
      assert.deepEqual(calls, [], other);
    }
  } finally {
    await fixture.cleanup();
  }
});

test('CHECKS-008 a stale or unreadable record stops the Rust floor when no subject was selected', async () => {
  const { rustFloor } = await import('./check-rust-floor.mjs');
  const readme = (_git, directory) => writeFileSync(path.join(directory, 'README.md'), 'docs\n');
  for (const [trailer, refusal] of [
    [
      'Mutation-Subject-Moved: src-tauri/src/never.rs -> src-tauri/src/new.rs',
      /src-tauri\/src\/never\.rs is not a missing base Rust subject[\s\S]*rewrite the message of the commit/,
    ],
    ['Mutation-Subject-Moved:\nCo-Authored-By: t <t@example.invalid>', /Unreadable/],
  ]) {
    const fixture = await floorFixture(rustFixture, readme, `docs\n\n${trailer}`);
    try {
      const { mutate, calls } = fakeMutate({});
      assert.throws(() => rustFloor(fixture.state, mutate, version), refusal);
      assert.deepEqual(calls, []);
    } finally {
      await fixture.cleanup();
    }
  }
});

// The Rust floor as the gate starts it (`floorProgram`): the stand-in
// cargo-mutants reports a missed mutant on each line holding SURVIVES.
const programFixture = { 'src-tauri/src/keep.rs': 'pub fn keep() {}\n' };
const addMarked = (_git, directory) =>
  writeFileSync(path.join(directory, 'src-tauri/src/new.rs'), 'fn f() { SURVIVES }\n');

test('CHECKS-008 the Rust floor program mutates the tip it runs in and fails on a new missed mutant', () => {
  const result = floorProgram('check-rust-floor.mjs', programFixture, addMarked, 'add new');
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /rust-mutation: 1 new findings/);
  assert.deepEqual(result.runs, [{ tool: 'cargo', tree: result.tip, files: ['src/new.rs'] }]);
});

test('CHECKS-008 the Rust floor program asks the installed cargo-mutants for its version', () => {
  const result = floorProgram('check-rust-floor.mjs', programFixture, addNew, 'add new', {
    cargoVersion: '27.1.1',
  });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /Install cargo-mutants 27\.1\.0/);
  assert.deepEqual(result.runs, []);
});

test('CHECKS-008 the Rust floor program accepts a recorded move and compares the base tree against the tip', () => {
  const result = floorProgram(
    'check-rust-floor.mjs',
    { ...programFixture, 'src-tauri/src/a.rs': 'fn f() { SURVIVES }\n' },
    (git) => git('mv', 'src-tauri/src/a.rs', 'src-tauri/src/b.rs'),
    'move a\n\nMutation-Subject-Moved: src-tauri/src/a.rs -> src-tauri/src/b.rs',
  );
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Rust subject moved: src\/a\.rs -> src\/b\.rs/);
  assert.match(result.stdout, /rust-mutation: no new findings \(1 base, 1 tip\)/);
  const [base, tip] = result.runs;
  assert.deepEqual(
    [base.files, tip],
    [['src/a.rs'], { tool: 'cargo', tree: result.tip, files: ['src/b.rs'] }],
  );
  assert.notEqual(base.tree, result.tip);
});

test('CHECKS-008 a Rust record whose new path lies outside src-tauri/ is refused', async () => {
  const { resolveMoves } = await import('./check-floor.mjs');
  assert.throws(
    () =>
      resolveMoves({
        base: ['src/a.rs'],
        tip: ['src/b.rs'],
        records: [{ old: 'src-tauri/src/a.rs', new: 'elsewhere/src/b.rs' }],
        language: 'rust',
      }),
    /elsewhere\/src\/b\.rs is not a tip Rust subject/,
  );
});
