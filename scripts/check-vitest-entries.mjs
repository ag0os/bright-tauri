/**
 * Writes the Vitest entry files of one tree (test files, setupFiles and
 * globalSetup of the root project and every project), as Vitest itself resolves them, to a JSON file.
 * Usage: node scripts/check-vitest-entries.mjs <tree> <output.json>
 * Any load error or unexpected shape exits non-zero; the caller then selects
 * every subject.
 */
import { writeFileSync } from 'node:fs';
import { createVitest } from 'vitest/node';

const [directory, output] = process.argv.slice(2);
const vitest = await createVitest(
  'test',
  { root: directory, watch: false, run: true },
  { logLevel: 'silent', server: { watch: null } },
);
try {
  const strings = (value, label) => {
    const list = value === undefined ? [] : typeof value === 'string' ? [value] : value;
    if (!Array.isArray(list) || list.some((item) => typeof item !== 'string'))
      throw new Error(`Unreadable Vitest ${label}`);
    return list;
  };
  const tests = (await vitest.globTestSpecifications()).map((spec) => spec.moduleId);
  // Vitest runs the root project's globalSetup even when it is not one of the
  // listed projects, so read the root alongside them.
  const projects = new Set([vitest.getRootProject(), ...vitest.projects]);
  const setups = [...projects].flatMap((project) => [
    ...strings(project.config.setupFiles, 'setupFiles'),
    ...strings(project.config.globalSetup, 'globalSetup'),
  ]);
  writeFileSync(output, JSON.stringify({ tests: strings(tests, 'tests'), setups }));
} finally {
  await vitest.close();
}
