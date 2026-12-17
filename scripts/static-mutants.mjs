// The periodic assessment of static mutants (docs/checks.md): the owned Stryker
// configuration with `ignoreStatic` off, then the static mutants by file and
// status and the ones not killed. A report, not a gate. File arguments narrow it.
import path from 'node:path';
import { Stryker } from '@stryker-mutator/core';

const files = process.argv.slice(2);
const results = await new Stryker({
  ...(files.length && { mutate: files }),
  ignoreStatic: false,
  reporters: ['progress', 'json'],
  jsonReporter: { fileName: 'reports/mutation/static.json' },
}).runMutationTest();

const mutants = results
  .filter((mutant) => mutant.static)
  .map((mutant) => ({ ...mutant, file: path.relative(process.cwd(), mutant.fileName) }));
const statuses = ['Killed', 'Survived', 'Timeout', 'NoCoverage'];
const columns = {
  Static: () => true,
  ...Object.fromEntries(statuses.map((status) => [status, (mutant) => mutant.status === status])),
  Other: (mutant) => !statuses.includes(mutant.status),
  // Tests also cover it at run time, so `ignoreStatic` does not ignore it.
  Hybrid: (mutant) => mutant.coveredBy?.length > 0,
};
const row = (name, group) =>
  `| ${[name, ...Object.values(columns).map((accepts) => group.filter(accepts).length)].join(' | ')} |`;

console.log(`\n${mutants.length} static mutants of ${results.length}.\n`);
console.log(`| File | ${Object.keys(columns).join(' | ')} |`);
console.log(`|---|${'---|'.repeat(Object.keys(columns).length)}`);
for (const [file, group] of Object.entries(Object.groupBy(mutants, ({ file }) => file)).sort())
  console.log(row(file, group));
console.log(row('Total', mutants));

// A timeout counts as detected, but under load a static mutant can time out that
// survives when its file is assessed alone.
const open = mutants.filter(({ status }) => status !== 'Killed');
console.log(`\n${open.length} not killed:`);
for (const { file, location, status, mutatorName, replacement } of open)
  console.log(`${file}:${location.start.line} ${status} ${mutatorName} -> ${replacement}`);
