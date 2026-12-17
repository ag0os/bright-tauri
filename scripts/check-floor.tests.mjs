import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { floorFixture, floorProgram, isolateGit } from './check-fixtures.mjs';
import { badMutants, compare } from './check-floor.mjs';

isolateGit();

function report(source, line, status = 'Survived') {
  return {
    files: {
      'src/example.ts': {
        source,
        mutants: [
          {
            status,
            mutatorName: 'BooleanLiteral',
            replacement: 'false',
            location: { start: { line, column: 8 }, end: { line, column: 12 } },
          },
        ],
      },
    },
  };
}

test('mutant identity survives inserted lines and groups uncovered with survivors', () => {
  const base = badMutants(report('return true;\n', 1));
  const tip = badMutants(report('// inserted\nreturn true;\n', 2, 'NoCoverage'));
  assert.deepEqual(tip, base);
  assert.equal(JSON.parse(base[0])[2], 'true');
  assert.deepEqual(badMutants(report('return true;\n', 1, 'Killed')), []);
});

test('mutant identity holds the trimmed containing line, so an edited context is a new finding', () => {
  const base = badMutants(report('return true;\n', 1));
  const edited = badMutants(report('return true || x;\n', 1));
  assert.equal(JSON.parse(edited[0])[2], JSON.parse(base[0])[2]);
  assert.notDeepEqual(edited, base);
  assert.throws(() => compare(base, edited, 'test-floor'), /1 new findings/);
});

test('floor counts duplicate findings and rejects an additional occurrence', () => {
  assert.doesNotThrow(() => compare(['old', 'old'], ['old'], 'test-floor'));
  assert.throws(() => compare(['old'], ['old', 'old'], 'test-floor'), /1 new findings/);
  assert.throws(() => compare([], ['new'], 'test-floor'), /new findings/);
});

test('runtime errors stay visible and cannot mask a newly surviving mutant', () => {
  const failed = badMutants(report('return true;\n', 1, 'RuntimeError'));
  const survived = badMutants(report('return true;\n', 1));
  assert.equal(failed.length, 1);
  assert.notDeepEqual(failed, survived);
});

// `report` with more fields on its mutant, as Stryker's JSON report has them.
function reportWith(status, fields, source = 'return true;\n') {
  const result = report(source, 1, status);
  Object.assign(result.files['src/example.ts'].mutants[0], fields);
  return result;
}
// The exact fields of a static mutant in a real Stryker 10.1.1 report with
// `ignoreStatic` on.
const staticReason = 'Static mutant (and "ignoreStatic" was enabled)';
const staticFields = { static: true, statusReason: staticReason, coveredBy: [] };
const staticIgnored = reportWith('Ignored', staticFields);

test('CHECKS-002 ignored mutants are findings unless Stryker ignored them as static', async () => {
  const ignored = badMutants(report('return true;\n', 1, 'Ignored'));
  assert.equal(ignored.length, 1);
  assert.throws(() => compare([], ignored, 'ignored-proof'), /new findings/);
  const { mutationCompare } = await import('./check-floor.mjs');
  for (const fields of [
    {},
    { static: true },
    { static: true, statusReason: '' },
    { static: true, statusReason: 'Ignored by owner' },
    { static: true, statusReason: 'Ignored because of static mutant' },
    { static: true, statusReason: `${staticReason}, not really` },
    { static: true, statusReason: staticReason.toLowerCase() },
    { static: 1, statusReason: staticReason },
    { static: false, statusReason: staticReason },
    { statusReason: staticReason },
  ])
    for (const base of ['Killed', 'CompileError'])
      await assert.rejects(
        mutationCompare(
          floorState,
          fakeRunner({ base: reportWith(base, {}), tip: reportWith('Ignored', fields) }).runner,
        ),
        /^Error: mutation: 1 new findings\n.*"Ignored"\]$/,
        JSON.stringify(fields),
      );
});

test('CHECKS-002 statically ignored mutants are left out of the comparison at base and tip', async () => {
  const { mutationCompare } = await import('./check-floor.mjs');
  const passes = async (base, tip) => {
    const { runner, calls } = fakeRunner({ base, tip });
    await mutationCompare(floorState, runner);
    assert.deepEqual(
      calls.map(({ label }) => label),
      ['base', 'tip'],
    );
  };
  // The switch turned on by the branch: the base still ran the mutant.
  for (const status of ['Killed', 'Survived', 'NoCoverage', 'Timeout'])
    await passes(reportWith(status, { static: true }), staticIgnored);
  // The switch on at both sides, and a static mutant the branch adds.
  await passes(staticIgnored, staticIgnored);
  await passes({ files: {} }, staticIgnored);
  assert.deepEqual(badMutants(staticIgnored), []);
});

test('CHECKS-002 a statically ignored mutant hides no other finding', async () => {
  const { mutationCompare } = await import('./check-floor.mjs');
  const fails = (base, tip) =>
    assert.rejects(
      mutationCompare(floorState, fakeRunner({ base, tip }).runner),
      /^Error: mutation: 1 new findings\n/,
    );
  // A hybrid static mutant (tests also cover it at run time) still runs.
  const hybrid = reportWith('Survived', { static: true, coveredBy: ['1'] });
  await fails(reportWith('Killed', { static: true, coveredBy: ['1'] }), hybrid);
  // Left out at base, so it is no old debt for one that runs and survives at tip.
  await fails(staticIgnored, hybrid);
  // Nor for one ignored for another reason.
  await fails(staticIgnored, reportWith('Ignored', { statusReason: 'Ignored by owner' }));
  // Nor is a mutant that ran left out, whatever its other fields say.
  for (const status of ['Survived', 'NoCoverage'])
    await fails(reportWith('Killed', {}), reportWith(status, staticFields));
});

test('CHECKS-006 a rerun that ignores the mutant as static fails closed', async () => {
  const { mutationCompare } = await import('./check-floor.mjs');
  const ran = (status) => reportWith(status, { static: true, coveredBy: ['1'] });
  for (const rerun of [
    { 'rerun-base': ran('Killed'), 'rerun-tip': staticIgnored },
    { 'rerun-base': staticIgnored, 'rerun-tip': ran('Survived') },
  ])
    await assert.rejects(
      mutationCompare(
        floorState,
        fakeRunner({ base: ran('Timeout'), tip: ran('Survived'), ...rerun }).runner,
      ),
      /missing from rerun: /,
    );
});

test('CHECKS-001 changed tests select direct and transitive subjects', async () => {
  const { reachableSubjects } = await import('./check-floor.mjs');
  const graph = {
    modules: [
      { source: 'src/a.test.ts', dependencies: [{ resolved: 'src/a.ts' }] },
      { source: 'src/a.ts', dependencies: [{ resolved: 'src/b.ts' }] },
      { source: 'src/b.ts', dependencies: [{ resolved: 'src/a.ts' }] },
    ],
  };
  assert.deepEqual(
    [...reachableSubjects(graph, ['src/a.test.ts'])],
    ['src/a.test.ts', 'src/a.ts', 'src/b.ts'],
  );
  assert.throws(() => reachableSubjects({ modules: [] }, ['src/a.test.ts']), /Missing/);
  graph.modules[0].dependencies.push({ couldNotResolve: true, module: './missing' });
  assert.throws(() => reachableSubjects(graph, ['src/a.test.ts']), /Unresolved|unresolved/);
});

test('CHECKS-003 full triggers exclude package manifests and unrelated floor scripts', async () => {
  const { typescriptFull } = await import('./check-floor.mjs');
  for (const file of [
    'package.json',
    'package-lock.json',
    'scripts/check-rust-floor.mjs',
    'scripts/check-health-floor.mjs',
    'scripts/check-floor.tests.mjs',
    'scripts/mutation-survivors.mjs',
    // Test utilities go through the Vitest reach check instead (CHECKS-001).
    'src/test-utils/tauri.ts',
  ]) {
    assert.equal(typescriptFull([file]), false, file);
  }
  for (const file of [
    'src/test/setup.ts',
    'vitest.config.ts',
    'stryker.config.mjs',
    'scripts/check-floor.mjs',
  ]) {
    assert.equal(typescriptFull([file]), true, file);
  }
});

test('CHECKS-002 source suppression checks reject directives in both languages', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const { assertNoSourceSuppressions } = await import('./check-floor.mjs');
  const directory = mkdtempSync(path.join(tmpdir(), 'bright-suppression-test-'));
  const tipDirectory = mkdtempSync(path.join(tmpdir(), 'bright-suppression-tip-'));
  const files = ['src/suppression-check-probe.ts', 'src-tauri/src/suppression_check_probe.rs'];
  try {
    for (const file of files) {
      mkdirSync(path.dirname(path.join(tipDirectory, file)), { recursive: true });
    }
    const state = { directory, tipDirectory, changed: files };
    writeFileSync(path.join(tipDirectory, files[0]), '// ordinary comment\n');
    writeFileSync(path.join(tipDirectory, files[1]), '// ordinary comment\n');
    assert.doesNotThrow(() => assertNoSourceSuppressions(state, 'typescript'));
    assert.doesNotThrow(() => assertNoSourceSuppressions(state, 'rust'));
    writeFileSync(path.join(tipDirectory, files[0]), '// Stryker disable next-line all\n');
    assert.throws(
      () => assertNoSourceSuppressions(state, 'typescript'),
      /Source mutation suppression/,
    );
    for (const source of [
      '#[mutants::skip]',
      '#[mutants /* reason */ :: /* reason */ skip]',
      '#[mutants // reason\n :: r#skip]',
      '#[cfg_attr(miri, mutants :: skip)]',
      '#[cfg_attr(miri,\n mutants::skip)]',
      '#[rustfmt::skip]\n#[cfg_attr(miri, mutants\u200e::skip)]',
      '#[cfg_attr(miri, mutants\u200f::skip)]',
      '#[cfg_attr(miri, mutants::\u0085skip)]',
      '#[rust_analyzer::test]\npub fn hidden() {}',
      '#[miri :: /* reason */ test]\npub fn hidden() {}',
      '#[cfg_attr(miri, clippy::test)]',
    ]) {
      writeFileSync(path.join(tipDirectory, files[1]), source);
      assert.throws(
        () => assertNoSourceSuppressions(state, 'rust'),
        /Source mutation suppression/,
        JSON.stringify(source),
      );
    }
    for (const source of [
      'macro_rules! keep { () => {}; }',
      'macro_rules /* c */ ! keep { () => {}; }',
      'unsafe fn hidden() {}',
      'pub(crate) unsafe extern "C" fn hidden() {}',
      'const unsafe fn hidden() {}',
    ]) {
      writeFileSync(path.join(tipDirectory, files[1]), source);
      assert.throws(
        () => assertNoSourceSuppressions(state, 'rust'),
        /Code hidden from cargo-mutants/,
        JSON.stringify(source),
      );
    }
    for (const source of [
      '#[test]\nfn ordinary() {}',
      '#[tokio::test]\nasync fn ordinary() {}',
      'fn attest() -> bool { latest::test_value() }',
      'fn safe() { unsafe { work() } }',
    ]) {
      writeFileSync(path.join(tipDirectory, files[1]), source);
      assert.doesNotThrow(() => assertNoSourceSuppressions(state, 'rust'), JSON.stringify(source));
    }
    // macro_rules! and unsafe fn are flagged only in mutated sources, not external tests.
    const external = 'src-tauri/tests/macro_probe.rs';
    mkdirSync(path.join(tipDirectory, 'src-tauri/tests'), { recursive: true });
    writeFileSync(path.join(tipDirectory, external), 'macro_rules! helper { () => {}; }');
    assert.doesNotThrow(() =>
      assertNoSourceSuppressions({ directory, tipDirectory, changed: [external] }, 'rust'),
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
    rmSync(tipDirectory, { recursive: true, force: true });
  }
});

test('CHECKS-001 resolved test graph selects the real application subject in both trees', async () => {
  const { root, selectMutationSubjects } = await import('./check-floor.mjs');
  const selected = await selectMutationSubjects({
    directory: root,
    changed: ['src/shared/utils/LRUCache.test.ts'],
  });
  assert.equal(selected.full, false);
  assert.deepEqual(selected.base, ['src/shared/utils/LRUCache.ts']);
  assert.deepEqual(selected.tip, selected.base);
});

test('CHECKS-001 selection recognizes Vitest test module extensions', async () => {
  const { testFilePattern } = await import('./check-floor.mjs');
  for (const file of [
    'a.test.ts',
    'a.spec.tsx',
    'a.test.mts',
    'a.test.cts',
    'a.spec.mjs',
    'a.spec.cjs',
    'a.test.jsx',
  ]) {
    assert.equal(testFilePattern.test(file), true, file);
  }
  assert.equal(testFilePattern.test('scripts/check-floor.tests.mjs'), false);
});

async function fixture(files) {
  const { mkdtempSync, mkdirSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const directory = mkdtempSync(path.join(tmpdir(), 'bright-graph-fixture-'));
  const all = {
    'tsconfig.json': JSON.stringify({
      compilerOptions: { baseUrl: '.', paths: { '@/*': ['./src/*'] }, allowJs: true },
      include: ['src'],
    }),
    ...files,
  };
  for (const [file, source] of Object.entries(all)) {
    mkdirSync(path.dirname(path.join(directory, file)), { recursive: true });
    writeFileSync(path.join(directory, file), source);
  }
  return directory;
}

test('CHECKS-001 test graph skips missing packages and fails on unresolved app imports', async () => {
  const { rmSync } = await import('node:fs');
  const { testSubjects } = await import('./check-floor.mjs');
  const directory = await fixture({
    'src/a.test.ts':
      "import 'not-an-installed-package-x';\nimport '@scope/also-missing';\nimport './a';\nimport './comp';\nimport '@/alias';\n",
    'src/a.ts': 'export const a = 1;\n',
    'src/comp.jsx': 'export const comp = 1;\n',
    'src/alias.ts': 'export const alias = 1;\n',
    'src/broken.test.ts': "import './missing';\n",
    'src/broken-alias.test.ts': "import '@/missing';\n",
  });
  try {
    assert.deepEqual([...testSubjects(directory, ['src/a.test.ts'], 'fixture')].sort(), [
      'src/a.test.ts',
      'src/a.ts',
      'src/alias.ts',
      'src/comp.jsx',
    ]);
    assert.throws(
      () => testSubjects(directory, ['src/broken.test.ts'], 'fixture'),
      /Unresolved test dependency: src\/broken.test.ts -> .\/missing/,
    );
    assert.throws(
      () => testSubjects(directory, ['src/broken-alias.test.ts'], 'fixture'),
      /Unresolved test dependency/,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('CHECKS-001 test utilities select every subject only when Vitest reaches them', async () => {
  const { rmSync } = await import('node:fs');
  const { selectMutationSubjects, vitestReaches } = await import('./check-floor.mjs');
  const directory = await fixture({
    'stryker.config.mjs':
      "export default { mutate: ['src/**/*.ts', '!src/**/*.test.ts', '!src/test/**', '!src/test-utils/**'] };\n",
    'vitest.config.ts': "export default { test: { setupFiles: ['./src/test/setup.ts'] } };\n",
    'src/test/setup.ts': "import '../test-utils/setupOnly';\n",
    'src/a.test.ts': "import './a';\nimport './test-utils/used';\n",
    'src/a.ts': 'export const a = 1;\n',
    'src/b.ts': 'export const b = 1;\n',
    'src/test-utils/used.ts': 'export const used = 1;\n',
    'src/test-utils/setupOnly.ts': 'export const setupOnly = 1;\n',
    'src/test-utils/storybookOnly.ts': 'export const storybookOnly = 1;\n',
    '.storybook/preview.ts': "import '../src/test-utils/storybookOnly';\n",
  });
  try {
    assert.equal(vitestReaches(directory, ['src/test-utils/storybookOnly.ts'], 'fixture'), false);
    assert.equal(vitestReaches(directory, ['src/test-utils/used.ts'], 'fixture'), true);
    assert.equal(vitestReaches(directory, ['src/test-utils/setupOnly.ts'], 'fixture'), true);
    const state = (file) => ({ directory, tipDirectory: directory, changed: [file] });
    const storybook = await selectMutationSubjects(state('src/test-utils/storybookOnly.ts'));
    assert.deepEqual(storybook, { full: false, base: [], tip: [] });
    const used = await selectMutationSubjects(state('src/test-utils/used.ts'));
    assert.deepEqual(used, {
      full: true,
      base: ['src/a.ts', 'src/b.ts'],
      tip: ['src/a.ts', 'src/b.ts'],
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('CHECKS-004 changed paths are listed unquoted and unselectable paths fail closed', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const { assertSelectablePaths, changedPaths, run } = await import('./check-floor.mjs');
  const directory = mkdtempSync(path.join(tmpdir(), 'bright-paths-'));
  try {
    const git = (...args) => run('git', ['-c', 'core.quotepath=true', ...args], directory);
    git('init', '-q');
    mkdirSync(path.join(directory, 'src'));
    writeFileSync(path.join(directory, 'src/caf\u00e9.ts'), 'export const a = 1;\n');
    git('add', '.');
    git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-qm', 'base');
    writeFileSync(path.join(directory, 'src/caf\u00e9.ts'), 'export const a = 2;\n');
    writeFileSync(path.join(directory, 'src/new \u2014 file.ts'), 'export const b = 1;\n');
    const changed = changedPaths('HEAD', directory).sort();
    assert.deepEqual(changed, ['src/caf\u00e9.ts', 'src/new \u2014 file.ts']);
    assert.throws(() => assertSelectablePaths([changed[0]]), /cannot be selected.*caf\u00e9/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
  assert.doesNotThrow(() =>
    assertSelectablePaths([
      'src/a.ts',
      'src/a.d.ts',
      'src/Story-New_v2.tsx',
      'src/a.test.mts',
      'src/styles.css',
      'src-tauri/src/lib.rs',
      'src-tauri/tests/caf\u00e9.rs',
      'docs/caf\u00e9.md',
      '.github/workflows/lint.yml',
    ]),
  );
  for (const file of [
    'src/caf\u00e9.ts',
    'src/a b.ts',
    'src/[id].tsx',
    'src/a{b,c}.ts',
    'src/.hidden/a.ts',
    'src/.a.ts',
    'src/a.mts',
    'src/a.cts',
    'src/a.jsx',
    'src/a.js',
    'src-tauri/src/caf\u00e9.rs',
    'src-tauri/src/.hidden.rs',
  ]) {
    assert.throws(() => assertSelectablePaths([file]), /cannot be selected/, file);
  }
});

test('CHECKS-001 setupFiles expressions select what Vitest loads; a missing setup file selects every subject', async () => {
  const { rmSync } = await import('node:fs');
  const { vitestReaches } = await import('./check-floor.mjs');
  const files = {
    'support/basic.ts': 'export const basic = 1;\n',
    'support/setup.ts': "import '../src/test-utils/shared';\n",
    'src/test-utils/shared.ts': 'export const shared = 1;\n',
  };
  const understood = await fixture({
    ...files,
    'vitest.config.ts':
      'export default { test: { setupFiles: [\'./support/basic.ts\', "./support/setup.ts"] } };\n',
  });
  const partial = await fixture({
    ...files,
    'vitest.config.ts':
      "const extra = './support/setup.ts';\nexport default { test: { setupFiles: ['./support/basic.ts', extra] } };\n",
  });
  const missing = await fixture({
    ...files,
    'vitest.config.ts': "export default { test: { setupFiles: ['./support/gone.ts'] } };\n",
  });
  try {
    assert.equal(vitestReaches(understood, ['src/test-utils/shared.ts'], 'fixture'), true);
    assert.equal(vitestReaches(understood, ['src/test-utils/unused.ts'], 'fixture'), false);
    // The variable entry is read through Vitest, not guessed: it reaches shared only.
    assert.equal(vitestReaches(partial, ['src/test-utils/shared.ts'], 'fixture'), true);
    assert.equal(vitestReaches(partial, ['src/test-utils/unused.ts'], 'fixture'), false);
    assert.equal(vitestReaches(missing, ['src/test-utils/unused.ts'], 'fixture'), true);
  } finally {
    for (const directory of [understood, partial, missing])
      rmSync(directory, { recursive: true, force: true });
  }
});

test('CHECKS-001 reach follows local modules outside src without selecting them', async () => {
  const { rmSync } = await import('node:fs');
  const { selectMutationSubjects, testSubjects, vitestReaches } = await import('./check-floor.mjs');
  const directory = await fixture({
    'stryker.config.mjs':
      "export default { mutate: ['src/**/*.ts', '!src/**/*.test.ts', '!src/test/**', '!src/test-utils/**'] };\n",
    'vitest.config.ts': "export default { test: { setupFiles: ['./support/setup.ts'] } };\n",
    'support/setup.ts': "import './inner';\n",
    'support/inner.ts': "import '../src/test-utils/fromSetup';\n",
    'src/a.test.ts': "import '../test-support/bridge';\n",
    'test-support/bridge.ts': "import '../src/test-utils/shared';\nimport '../src/b';\n",
    'src/b.ts': 'export const b = 1;\n',
    'src/c.ts': 'export const c = 1;\n',
    'src/test-utils/shared.ts': 'export const shared = 1;\n',
    'src/test-utils/fromSetup.ts': 'export const fromSetup = 1;\n',
  });
  try {
    assert.equal(vitestReaches(directory, ['src/test-utils/shared.ts'], 'fixture'), true);
    assert.equal(vitestReaches(directory, ['src/test-utils/fromSetup.ts'], 'fixture'), true);
    const state = { directory, tipDirectory: directory, changed: ['src/a.test.ts'] };
    assert.ok(testSubjects(directory, state.changed, 'fixture').has('src/b.ts'));
    assert.deepEqual(await selectMutationSubjects(state), {
      full: false,
      base: ['src/b.ts'],
      tip: ['src/b.ts'],
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('CHECKS-002 the unsafe fn proposal flags function items, not function pointer types', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const { assertNoSourceSuppressions } = await import('./check-floor.mjs');
  const directory = mkdtempSync(path.join(tmpdir(), 'bright-unsafe-base-'));
  const tipDirectory = mkdtempSync(path.join(tmpdir(), 'bright-unsafe-tip-'));
  const file = 'src-tauri/src/unsafe_probe.rs';
  const state = { directory, tipDirectory, changed: [file] };
  try {
    mkdirSync(path.join(tipDirectory, 'src-tauri/src'), { recursive: true });
    for (const source of [
      'pub type Callback = unsafe fn(i32) -> i32;',
      'pub type Native = unsafe extern "C" fn (i32);',
      'fn call(f: unsafe fn()) {}',
    ]) {
      writeFileSync(path.join(tipDirectory, file), source);
      assert.doesNotThrow(() => assertNoSourceSuppressions(state, 'rust'), source);
    }
    for (const source of ['unsafe fn hidden() {}', 'unsafe fn generic<T>(t: T) {}']) {
      writeFileSync(path.join(tipDirectory, file), source);
      assert.throws(
        () => assertNoSourceSuppressions(state, 'rust'),
        /Code hidden from cargo-mutants/,
        source,
      );
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
    rmSync(tipDirectory, { recursive: true, force: true });
  }
});

test('CHECKS-001 Vitest entries come from Vitest config loading, including expressions, include and projects', async () => {
  const { rmSync } = await import('node:fs');
  const { vitestReaches } = await import('./check-floor.mjs');
  const shared = {
    'support/basic.ts': 'export const basic = 1;\n',
    'support/setup.ts': "import '../src/test-utils/shared';\n",
    'src/test-utils/shared.ts': 'export const shared = 1;\n',
  };
  const concat = await fixture({
    ...shared,
    'vitest.config.ts':
      "const extra = ['./support/setup.ts'];\nexport default { test: { setupFiles: ['./support/basic.ts'] /* more */ .concat(extra) } };\n",
  });
  const include = await fixture({
    'src/test-utils/shared.ts': 'export const shared = 1;\n',
    'src/test-utils/skippedOnly.ts': 'export const skippedOnly = 1;\n',
    'checks/a.check.ts': "import '../src/test-utils/shared';\n",
    'src/skipped.test.ts': "import './test-utils/skippedOnly';\n",
    'vitest.config.ts':
      "export default { test: { include: ['checks/**/*.check.ts', 'src/**/*.test.ts'], exclude: ['**/skipped.test.ts', '**/node_modules/**'] } };\n",
  });
  const projects = await fixture({
    'src/test-utils/shared.ts': 'export const shared = 1;\n',
    'pa/setup.ts': "import '../src/test-utils/shared';\n",
    'pa/a.test.ts': 'export {};\n',
    'vitest.config.ts':
      "export default { test: { projects: [{ test: { name: 'pa', include: ['pa/**/*.test.ts'], setupFiles: ['./pa/setup.ts'] } }] } };\n",
  });
  const broken = await fixture({
    'src/test-utils/shared.ts': 'export const shared = 1;\n',
    'vitest.config.ts': "import missing from './missing-config-helper';\nexport default missing;\n",
  });
  try {
    assert.equal(vitestReaches(concat, ['src/test-utils/shared.ts'], 'fixture'), true, 'concat');
    assert.equal(
      vitestReaches(concat, ['src/test-utils/unused.ts'], 'fixture'),
      false,
      'concat control',
    );
    assert.equal(vitestReaches(include, ['src/test-utils/shared.ts'], 'fixture'), true, 'include');
    assert.equal(
      vitestReaches(include, ['src/test-utils/skippedOnly.ts'], 'fixture'),
      false,
      'exclude',
    );
    assert.equal(
      vitestReaches(projects, ['src/test-utils/shared.ts'], 'fixture'),
      true,
      'projects',
    );
    assert.equal(
      vitestReaches(broken, ['src/test-utils/shared.ts'], 'fixture'),
      true,
      'load error',
    );
  } finally {
    for (const directory of [concat, include, projects, broken])
      rmSync(directory, { recursive: true, force: true });
  }
});

test('CHECKS-002 the unsafe fn proposal recognises any Rust identifier start', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const { assertNoSourceSuppressions } = await import('./check-floor.mjs');
  const directory = mkdtempSync(path.join(tmpdir(), 'bright-unsafe-base-'));
  const tipDirectory = mkdtempSync(path.join(tmpdir(), 'bright-unsafe-tip-'));
  const file = 'src-tauri/src/unsafe_probe.rs';
  const state = { directory, tipDirectory, changed: [file] };
  try {
    mkdirSync(path.join(tipDirectory, 'src-tauri/src'), { recursive: true });
    for (const source of [
      'unsafe fn \u03bb() {}',
      'unsafe fn \u00e9t\u00e9() {}',
      'unsafe fn _x() {}',
    ]) {
      writeFileSync(path.join(tipDirectory, file), source);
      assert.throws(
        () => assertNoSourceSuppressions(state, 'rust'),
        /Code hidden from cargo-mutants/,
        source,
      );
    }
    writeFileSync(path.join(tipDirectory, file), 'pub type F = unsafe fn(u8);');
    assert.doesNotThrow(() => assertNoSourceSuppressions(state, 'rust'));
  } finally {
    rmSync(directory, { recursive: true, force: true });
    rmSync(tipDirectory, { recursive: true, force: true });
  }
});

test('CHECKS-001 the root project globalSetup counts when projects are configured', async () => {
  const { rmSync } = await import('node:fs');
  const { vitestReaches } = await import('./check-floor.mjs');
  const directory = await fixture({
    'src/test-utils/shared.ts': 'export const shared = 1;\n',
    'support/global.ts': "import '../src/test-utils/shared';\nexport default () => {};\n",
    'pa/a.test.ts': 'export {};\n',
    'vitest.config.ts':
      "export default { test: { globalSetup: ['./support/global.ts'], projects: [{ test: { name: 'pa', include: ['pa/**/*.test.ts'] } }] } };\n",
  });
  try {
    assert.equal(vitestReaches(directory, ['src/test-utils/shared.ts'], 'fixture'), true);
    assert.equal(vitestReaches(directory, ['src/test-utils/unused.ts'], 'fixture'), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

// Fake Stryker for mutationCompare: one report per label, calls recorded.
function fakeRunner(reports) {
  const calls = [];
  const runner = async (directory, files, label) => {
    calls.push({ directory, files, label });
    const result = reports[label];
    if (result instanceof Error) throw result;
    if (!result) throw new Error(`unexpected run ${label}`);
    return result;
  };
  return { runner, calls };
}
const floorState = {
  baseDirectory: '/base',
  tipDirectory: '/tip',
  base: ['src/example.ts'],
  tip: ['src/example.ts'],
};

test('CHECKS-006 a base Timeout that does not reproduce on rerun is not a new finding', async () => {
  const { mutationCompare } = await import('./check-floor.mjs');
  const { runner, calls } = fakeRunner({
    base: report('return true;\n', 1, 'Timeout'),
    tip: report('return true;\n', 1, 'Survived'),
    'rerun-base': report('return true;\n', 1, 'Survived'),
    'rerun-tip': report('return true;\n', 1, 'Survived'),
  });
  await mutationCompare(floorState, runner);
  assert.deepEqual(
    calls.map(({ directory, files, label }) => [directory, files, label]),
    [
      ['/base', ['src/example.ts'], 'base'],
      ['/tip', ['src/example.ts'], 'tip'],
      ['/base', ['src/example.ts'], 'rerun-base'],
      ['/tip', ['src/example.ts'], 'rerun-tip'],
    ],
  );
});

test('CHECKS-006 an inconclusive finding that reproduces on rerun fails', async () => {
  const { mutationCompare } = await import('./check-floor.mjs');
  const reports = {
    base: report('return true;\n', 1, 'Timeout'),
    tip: report('return true;\n', 1, 'Survived'),
    'rerun-base': report('return true;\n', 1, 'Killed'),
    'rerun-tip': report('return true;\n', 1, 'NoCoverage'),
  };
  await assert.rejects(
    mutationCompare(floorState, fakeRunner(reports).runner),
    /1 inconclusive findings failed on rerun\nreproduced: /,
  );
  // Any bad tip category reproduces against a detected rerun base.
  reports['rerun-tip'] = report('return true;\n', 1, 'RuntimeError');
  await assert.rejects(mutationCompare(floorState, fakeRunner(reports).runner), /reproduced: /);
  // The rerun tip detecting it (Timeout counts as detected) clears it.
  reports['rerun-tip'] = report('return true;\n', 1, 'Timeout');
  await mutationCompare(floorState, fakeRunner(reports).runner);
});

test('CHECKS-006 a rerun that errors, times out again at base or lacks the mutant fails closed', async () => {
  const { mutationCompare } = await import('./check-floor.mjs');
  const main = {
    base: report('return true;\n', 1, 'Timeout'),
    tip: report('return true;\n', 1, 'Survived'),
  };
  await assert.rejects(
    mutationCompare(
      floorState,
      fakeRunner({
        ...main,
        'rerun-base': new Error('stryker crashed'),
        'rerun-tip': report('return true;\n', 1),
      }).runner,
    ),
    /stryker crashed/,
  );
  await assert.rejects(
    mutationCompare(
      floorState,
      fakeRunner({
        ...main,
        'rerun-base': report('return true;\n', 1, 'Timeout'),
        'rerun-tip': report('return true;\n', 1, 'Killed'),
      }).runner,
    ),
    /timed out again at base: /,
  );
  await assert.rejects(
    mutationCompare(
      floorState,
      fakeRunner({
        ...main,
        'rerun-base': report('return true;\n', 1, 'Survived'),
        'rerun-tip': { files: {} },
      }).runner,
    ),
    /missing from rerun: /,
  );
});

test('CHECKS-006 only base Timeouts are inconclusive, counted per occurrence', async () => {
  const { mutationCompare } = await import('./check-floor.mjs');
  // A base Killed mutant that survives at tip fails at once, with no rerun.
  const killed = fakeRunner({
    base: report('return true;\n', 1, 'Killed'),
    tip: report('return true;\n', 1, 'Survived'),
  });
  await assert.rejects(mutationCompare(floorState, killed.runner), /^Error: mutation: 1 new/);
  assert.deepEqual(
    killed.calls.map(({ label }) => label),
    ['base', 'tip'],
  );
  // Two identical tip survivors against one base Timeout: one stays conclusive.
  const twice = (status) => {
    const result = report('return true;\nreturn true;\n', 1, status);
    const [mutant] = result.files['src/example.ts'].mutants;
    result.files['src/example.ts'].mutants.push({
      ...mutant,
      location: { start: { line: 2, column: 8 }, end: { line: 2, column: 12 } },
    });
    return result;
  };
  const base = report('return true;\nreturn true;\n', 1, 'Timeout');
  const duplicate = fakeRunner({ base, tip: twice('Survived') });
  await assert.rejects(
    mutationCompare(floorState, duplicate.runner),
    /1 new findings[\s\S]*1 inconclusive \(base Timeout\), not rerun/,
  );
  assert.equal(duplicate.calls.length, 2);
});

test('CHECKS-006 reproduction needs a detected rerun base, whatever the bad categories', async () => {
  const { mutationCompare } = await import('./check-floor.mjs');
  const rerun = (base, tip) =>
    fakeRunner({
      base: report('return true;\n', 1, 'Timeout'),
      tip: report('return true;\n', 1, 'Survived'),
      'rerun-base': report('return true;\n', 1, base),
      'rerun-tip': report('return true;\n', 1, tip),
    }).runner;
  // An undetected rerun base clears the finding, even when the categories differ.
  await mutationCompare(floorState, rerun('Survived', 'RuntimeError'));
  await mutationCompare(floorState, rerun('RuntimeError', 'Survived'));
  await mutationCompare(floorState, rerun('NoCoverage', 'Ignored'));
  // A detected rerun base with any bad tip outcome reproduces.
  await assert.rejects(
    mutationCompare(floorState, rerun('Killed', 'RuntimeError')),
    /reproduced: /,
  );
  await assert.rejects(mutationCompare(floorState, rerun('Killed', 'Ignored')), /reproduced: /);
});

test('CHECKS-006 rerun reproduction counts occurrences of one identity', async () => {
  const { mutationCompare } = await import('./check-floor.mjs');
  const twice = (first, second) => {
    const result = report('return true;\nreturn true;\n', 1, first);
    const [mutant] = result.files['src/example.ts'].mutants;
    result.files['src/example.ts'].mutants.push({
      ...mutant,
      status: second,
      location: { start: { line: 2, column: 8 }, end: { line: 2, column: 12 } },
    });
    return result;
  };
  // Main: one existing survivor and one base Timeout, both surviving at tip.
  const main = { base: twice('Survived', 'Timeout'), tip: twice('Survived', 'Survived') };
  const run = (base, tip) => fakeRunner({ ...main, 'rerun-base': base, 'rerun-tip': tip }).runner;
  // The existing survivor pairs with one bad occurrence at each side.
  await mutationCompare(
    floorState,
    run(twice('Survived', 'RuntimeError'), twice('Survived', 'Survived')),
  );
  await mutationCompare(
    floorState,
    run(twice('Survived', 'Killed'), twice('RuntimeError', 'Killed')),
  );
  await assert.rejects(
    mutationCompare(
      floorState,
      run(twice('Survived', 'Killed'), twice('Survived', 'RuntimeError')),
    ),
    /reproduced: /,
  );
});

test('CHECKS-008 an unrecorded missing mutation subject stops the floor', async () => {
  const { resolveMoves } = await import('./check-floor.mjs');
  assert.deepEqual(
    resolveMoves({ base: ['src/a.ts'], tip: ['src/a.ts', 'src/b.ts'], language: 'typescript' }),
    new Map(),
  );
  assert.throws(
    () => resolveMoves({ base: ['src/a.ts'], tip: ['src/b.ts'], language: 'typescript' }),
    /Removed or renamed mutation subjects require review: src\/a\.ts/,
  );
});

// CHECKS-008 fixtures: one base subject moved to a new tip subject.
const movedFrom = 'src/features/a/Modal.tsx';
const movedTo = 'src/shared/Modal.tsx';
const moveState = {
  base: ['src/keep.ts', movedFrom],
  tip: ['src/keep.ts', movedTo],
  language: 'typescript',
};
const record = (from, to) => ({ old: from, new: to });
function at(file, data) {
  return { files: { [file]: data.files['src/example.ts'] } };
}

test('CHECKS-008 a recorded move passes and maps the old path onto the new one', async () => {
  const { resolveMoves } = await import('./check-floor.mjs');
  const moves = resolveMoves({ ...moveState, records: [record(movedFrom, movedTo)] });
  assert.deepEqual(moves, new Map([[movedFrom, movedTo]]));
});

test('CHECKS-008 a deletion without a record still stops and says how to record a move', async () => {
  const { resolveMoves } = await import('./check-floor.mjs');
  assert.throws(
    () => resolveMoves({ ...moveState, records: [] }),
    /Removed or renamed mutation subjects require review: src\/features\/a\/Modal\.tsx[\s\S]*Mutation-Subject-Moved: <old path> -> <new path>/,
  );
});

test('CHECKS-008 a move onto a path outside the tip subjects fails', async () => {
  const { resolveMoves } = await import('./check-floor.mjs');
  assert.throws(
    () =>
      resolveMoves({
        ...moveState,
        tip: ['src/keep.ts'],
        records: [record(movedFrom, 'src/test-utils/Modal.tsx')],
      }),
    /src\/test-utils\/Modal\.tsx is not a tip mutation subject/,
  );
});

test('CHECKS-008 a move onto a path that is a base subject fails', async () => {
  const { resolveMoves } = await import('./check-floor.mjs');
  assert.throws(
    () => resolveMoves({ ...moveState, records: [record(movedFrom, 'src/keep.ts')] }),
    /src\/keep\.ts is already a base mutation subject/,
  );
});

test('CHECKS-008 a record that matches no missing subject fails', async () => {
  const { resolveMoves } = await import('./check-floor.mjs');
  for (const from of ['src/keep.ts', 'src/never.ts']) {
    assert.throws(
      () =>
        resolveMoves({
          ...moveState,
          records: [record(movedFrom, movedTo), record(from, 'src/other.ts')],
        }),
      new RegExp(`${from.replace(/\./g, '\\.')} is not a missing base mutation subject`),
      from,
    );
  }
});

test('CHECKS-008 a record used twice fails', async () => {
  const { resolveMoves } = await import('./check-floor.mjs');
  const twoMoved = {
    base: [movedFrom, 'src/features/a/Other.tsx'],
    tip: [movedTo, 'src/shared/Other.tsx'],
    language: 'typescript',
  };
  for (const records of [
    [record(movedFrom, movedTo), record(movedFrom, movedTo)],
    [record(movedFrom, movedTo), record(movedFrom, 'src/shared/Other.tsx')],
    [record(movedFrom, movedTo), record('src/features/a/Other.tsx', movedTo)],
  ]) {
    assert.throws(() => resolveMoves({ ...twoMoved, records }), /more than one record/);
  }
});

test('CHECKS-008 each floor reads only its own records', async () => {
  const { resolveMoves } = await import('./check-floor.mjs');
  const rust = record('src-tauri/src/a.rs', 'src-tauri/src/b.rs');
  assert.deepEqual(
    resolveMoves({ ...moveState, records: [record(movedFrom, movedTo), rust] }),
    new Map([[movedFrom, movedTo]]),
  );
  assert.throws(
    () =>
      resolveMoves({ base: ['src/a.rs'], tip: ['src/a.rs'], records: [rust], language: 'rust' }),
    /src-tauri\/src\/a\.rs is not a missing base Rust subject/,
  );
});

test('CHECKS-008 move records come from commit trailers between the base and HEAD', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const { moveRecords, parseMoves, run } = await import('./check-floor.mjs');
  const directory = mkdtempSync(path.join(tmpdir(), 'bright-moves-'));
  try {
    const git = (...args) =>
      run('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], directory);
    git('init', '-q');
    git(
      'commit',
      '-q',
      '--allow-empty',
      '-m',
      'base\n\nMutation-Subject-Moved: src/x.ts -> src/y.ts',
    );
    const base = git('rev-parse', 'HEAD');
    git(
      'commit',
      '-q',
      '--allow-empty',
      '-m',
      'move\n\nBody text.\n\nMutation-Subject-Moved: src/a.ts -> src/b.ts\nCo-Authored-By: t <t@example.invalid>',
    );
    git(
      'commit',
      '-q',
      '--allow-empty',
      '-m',
      'Mutation-Subject-Moved: src/c.ts -> src/d.ts is prose, not a trailer',
    );
    assert.deepEqual(moveRecords(base, directory), [record('src/a.ts', 'src/b.ts')]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
  assert.deepEqual(
    parseMoves(
      'Mutation-Subject-Moved: src/a.ts -> src/b.ts\n\nmutation-subject-moved: src-tauri/src/c.rs -> src-tauri/src/d.rs\n',
    ),
    [record('src/a.ts', 'src/b.ts'), record('src-tauri/src/c.rs', 'src-tauri/src/d.rs')],
  );
  for (const value of [
    'src/a.ts => src/b.ts',
    'src/a.ts -> ',
    'src/a.ts -> src/b.ts -> src/c.ts',
    '',
    '<old path> -> <new path>',
  ])
    assert.throws(
      () => parseMoves(`Mutation-Subject-Moved: ${value}`),
      /Unreadable Mutation-Subject-Moved record[\s\S]*rewrite the message of the commit/,
      value,
    );
});

test('CHECKS-008 a moved subject compares against its old baseline', async () => {
  const { mutationCompare } = await import('./check-floor.mjs');
  const state = { baseDirectory: '/base', tipDirectory: '/tip', base: [movedFrom], tip: [movedTo] };
  const reports = {
    base: at(movedFrom, report('return true;\n', 1)),
    tip: at(movedTo, report('// moved\nreturn true;\n', 2)),
  };
  await assert.rejects(mutationCompare(state, fakeRunner(reports).runner), /1 new findings/);
  await mutationCompare(
    { ...state, moves: new Map([[movedFrom, movedTo]]) },
    fakeRunner(reports).runner,
  );
  // A survivor whose containing line changed in the moved file is still new,
  // with the same span (columns 8 to 12 hold `true` on both lines).
  reports.tip = at(movedTo, report('return true || x;\n', 1));
  assert.equal(JSON.parse(badMutants(reports.tip)[0])[2], 'true');
  await assert.rejects(
    mutationCompare(
      { ...state, moves: new Map([[movedFrom, movedTo]]) },
      fakeRunner(reports).runner,
    ),
    /1 new findings/,
  );
});

test('CHECKS-008 a rerun of a moved subject mutates the old path at base', async () => {
  const { mutationCompare } = await import('./check-floor.mjs');
  const state = {
    baseDirectory: '/base',
    tipDirectory: '/tip',
    base: [movedFrom],
    tip: [movedTo],
    moves: new Map([[movedFrom, movedTo]]),
  };
  const { runner, calls } = fakeRunner({
    base: at(movedFrom, report('return true;\n', 1, 'Timeout')),
    tip: at(movedTo, report('return true;\n', 1)),
    'rerun-base': at(movedFrom, report('return true;\n', 1, 'Killed')),
    'rerun-tip': at(movedTo, report('return true;\n', 1)),
  });
  await assert.rejects(mutationCompare(state, runner), /reproduced: /);
  assert.deepEqual(
    calls.map(({ directory, files, label }) => [directory, files, label]),
    [
      ['/base', [movedFrom], 'base'],
      ['/tip', [movedTo], 'tip'],
      ['/base', [movedFrom], 'rerun-base'],
      ['/tip', [movedTo], 'rerun-tip'],
    ],
  );
});

const strykerFixture = {
  'stryker.config.mjs': "export default { mutate: ['src/**/*.ts'] };\n",
  'src/keep.ts': 'export const keep = 1;\n',
  'src/a/one.ts': 'return true;\n',
};
const moveOne = (git, directory) => {
  mkdirSync(path.join(directory, 'src/b'));
  git('mv', 'src/a/one.ts', 'src/b/one.ts');
};

test('CHECKS-008 the TypeScript floor stops on an unrecorded move before any run', async () => {
  const { mutationFloor } = await import('./check-floor.mjs');
  const fixture = await floorFixture(strykerFixture, moveOne, 'move one');
  try {
    const { runner, calls } = fakeRunner({});
    await assert.rejects(
      mutationFloor(fixture.state, runner),
      /Removed or renamed mutation subjects require review: src\/a\/one\.ts/,
    );
    assert.deepEqual(calls, []);
  } finally {
    await fixture.cleanup();
  }
});

test('CHECKS-008 the TypeScript floor reads the record and compares the moved file against its old baseline', async (t) => {
  const { mutationFloor } = await import('./check-floor.mjs');
  const fixture = await floorFixture(
    strykerFixture,
    moveOne,
    'move one\n\nMutation-Subject-Moved: src/a/one.ts -> src/b/one.ts',
  );
  try {
    const { runner, calls } = fakeRunner({
      base: at('src/a/one.ts', report('return true;\n', 1)),
      tip: at('src/b/one.ts', report('return true;\n', 1)),
    });
    const printed = [];
    t.mock.method(console, 'log', (line) => printed.push(line));
    await mutationFloor(fixture.state, runner);
    const { directory, tipDirectory } = fixture.state;
    assert.deepEqual(
      calls.map(({ directory, files, label }) => [directory, files, label]),
      [
        [directory, ['src/a/one.ts'], 'base'],
        [tipDirectory, ['src/b/one.ts'], 'tip'],
      ],
    );
    assert.ok(printed.includes('Mutation subject moved: src/a/one.ts -> src/b/one.ts'));
  } finally {
    await fixture.cleanup();
  }
});

test('CHECKS-008 the TypeScript floor mutates a new tip subject in the tip tree and fails on its survivor', async () => {
  const { mutationFloor } = await import('./check-floor.mjs');
  const fixture = await floorFixture(
    strykerFixture,
    (_git, directory) => writeFileSync(path.join(directory, 'src/new.ts'), 'return true;\n'),
    'add new',
  );
  try {
    const { runner, calls } = fakeRunner({
      base: { files: {} },
      tip: at('src/new.ts', report('return true;\n', 1)),
    });
    await assert.rejects(mutationFloor(fixture.state, runner), /mutation: 1 new findings/);
    const { directory, tipDirectory } = fixture.state;
    assert.deepEqual(
      calls.map(({ directory, files, label }) => [directory, files, label]),
      [
        [directory, [], 'base'],
        [tipDirectory, ['src/new.ts'], 'tip'],
      ],
    );
  } finally {
    await fixture.cleanup();
  }
});

test('CHECKS-008 a stale or unreadable record stops the TypeScript floor when no subject was selected', async () => {
  const { mutationFloor } = await import('./check-floor.mjs');
  const readme = (_git, directory) => writeFileSync(path.join(directory, 'README.md'), 'docs\n');
  for (const [trailer, refusal] of [
    [
      'Mutation-Subject-Moved: src/never.ts -> src/new.ts',
      /src\/never\.ts is not a missing base mutation subject[\s\S]*rewrite the message of the commit/,
    ],
    ['Mutation-Subject-Moved:\nCo-Authored-By: t <t@example.invalid>', /Unreadable/],
  ]) {
    const fixture = await floorFixture(strykerFixture, readme, `docs\n\n${trailer}`);
    try {
      const { runner, calls } = fakeRunner({});
      await assert.rejects(mutationFloor(fixture.state, runner), refusal);
      assert.deepEqual(calls, []);
    } finally {
      await fixture.cleanup();
    }
  }
});

// The TypeScript floor as the gate starts it (`floorProgram`): the stand-in
// Stryker reports a survivor on each line holding SURVIVES.
const programFixture = {
  'stryker.config.mjs': "export default { mutate: ['src/**/*.ts'] };\n",
  'src/keep.ts': 'export const keep = 1;\n',
};

test('CHECKS-008 the TypeScript floor program mutates the tip it runs in and fails on a new survivor', () => {
  const result = floorProgram(
    'check-floor.mjs',
    programFixture,
    (_git, directory) =>
      writeFileSync(path.join(directory, 'src/new.ts'), "export const label = 'SURVIVES';\n"),
    'add new',
  );
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /mutation: 1 new findings/);
  assert.deepEqual(result.runs, [{ tool: 'stryker', tree: result.tip, files: ['src/new.ts'] }]);
});

test('CHECKS-008 the TypeScript floor program accepts a recorded move and compares the base tree against the tip', () => {
  const result = floorProgram(
    'check-floor.mjs',
    { ...programFixture, 'src/a/one.ts': "export const label = 'SURVIVES';\n" },
    (git, directory) => {
      mkdirSync(path.join(directory, 'src/b'));
      git('mv', 'src/a/one.ts', 'src/b/one.ts');
    },
    'move one\n\nMutation-Subject-Moved: src/a/one.ts -> src/b/one.ts',
  );
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Mutation subject moved: src\/a\/one\.ts -> src\/b\/one\.ts/);
  assert.match(result.stdout, /mutation: no new findings \(1 base, 1 tip\)/);
  const [base, tip] = result.runs;
  assert.deepEqual(
    [base.files, tip],
    [['src/a/one.ts'], { tool: 'stryker', tree: result.tip, files: ['src/b/one.ts'] }],
  );
  assert.notEqual(base.tree, result.tip);
});

// moveRecords over a scratch repository whose commits after the base carry
// `messages`.
async function recordsFrom(messages) {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { moveRecords, run } = await import('./check-floor.mjs');
  const directory = mkdtempSync(path.join(tmpdir(), 'bright-records-'));
  try {
    const git = (...args) =>
      run('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], directory);
    git('init', '-q');
    git('commit', '-q', '--allow-empty', '-m', 'base');
    const base = git('rev-parse', 'HEAD');
    for (const message of messages) git('commit', '-q', '--allow-empty', '-m', message);
    return moveRecords(base, directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test('CHECKS-008 a well-formed record outside the trailer block is prose, not a record', async () => {
  assert.deepEqual(
    await recordsFrom([
      'move\n\nMutation-Subject-Moved: src/c.ts -> src/d.ts\n\nThis closing paragraph is prose.',
    ]),
    [],
  );
});

test('CHECKS-008 a folded trailer value is read unfolded', async () => {
  assert.deepEqual(
    await recordsFrom([
      'move\n\nMutation-Subject-Moved: src/a.ts ->\n  src/b.ts\nCo-Authored-By: t <t@example.invalid>',
    ]),
    [record('src/a.ts', 'src/b.ts')],
  );
});

test('CHECKS-008 a trailer with the key and no record is unreadable', async () => {
  await assert.rejects(
    recordsFrom(['edit\n\nMutation-Subject-Moved:\nCo-Authored-By: t <t@example.invalid>']),
    /Unreadable Mutation-Subject-Moved record/,
  );
});

test('CHECKS-008 every record refusal names the remedy, and an unrecorded deletion alone does not', async () => {
  const { resolveMoves } = await import('./check-floor.mjs');
  const remedy =
    /A record cannot be withdrawn by a later commit: rewrite the message of the commit that carries it on the branch\./;
  for (const records of [
    [record(movedFrom, 'src/test-utils/Modal.tsx')],
    [record(movedFrom, 'src/keep.ts')],
    [record(movedFrom, movedTo), record('src/never.ts', 'src/other.ts')],
    [record(movedFrom, movedTo), record(movedFrom, movedTo)],
  ])
    assert.throws(() => resolveMoves({ ...moveState, records }), remedy, JSON.stringify(records));
  assert.throws(
    () => resolveMoves({ ...moveState, records: [] }),
    (error) => !remedy.test(error.message),
  );
});

test('CHECKS-008 a refusal two records share is printed once', async () => {
  const { resolveMoves } = await import('./check-floor.mjs');
  const error = (() => {
    try {
      resolveMoves({
        ...moveState,
        records: [record(movedFrom, movedTo), record(movedFrom, movedTo)],
      });
    } catch (caught) {
      return caught;
    }
  })();
  assert.equal(error.message.match(/is named by more than one record/g).length, 1);
});
