import assert from 'node:assert/strict';
import test from 'node:test';
import { badMutants, compare } from './check-floor.mjs';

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

test('CHECKS-002 ignored mutants are findings', () => {
  const ignored = badMutants(report('return true;\n', 1, 'Ignored'));
  assert.equal(ignored.length, 1);
  assert.throws(() => compare([], ignored, 'ignored-proof'), /new findings/);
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
  ]) {
    assert.equal(typescriptFull([file]), false, file);
  }
  for (const file of [
    'src/test/setup.ts',
    'src/test-utils/tauri.ts',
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
    ]) {
      writeFileSync(path.join(tipDirectory, files[1]), source);
      assert.throws(() => assertNoSourceSuppressions(state, 'rust'), /Source mutation suppression/);
    }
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
