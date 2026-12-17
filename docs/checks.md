# Merge-base checks

`npm run ci` runs type checking, lint, frontend tests, Rust tests, gate regression
tests, health floors, Rust mutation, TypeScript mutation, and generated binding
drift checking, in that order. Type checking, lint, the test suites and the
gate regression tests stop at the first failure: the floors would compare a
tree that does not build or pass its tests, and `cargo test` regenerates the
types the drift check reads. The health floor, the Rust floor, the TypeScript
floor and the drift check then each run even when an earlier one failed, so a
red Rust floor no longer hides the TypeScript floor or the drift check; each
failure (a step that ends with any result but 0, or throws) is named with its
exit status or error as it happens and again in a closing line, and the exit
is non-zero if any failed (owner ruling 2026-12-15, CHECKS-009). A gated step
that returns anything but 0 ends the run non-zero: with its status when that
is an integer from 1 to 255, and with 1 otherwise, since a process exits with
its status modulo 256 and 256 would end it green.
`scripts/ci.mjs` has no main-module guard, so its steps run whatever path node
is started with (a symlinked one included); the steps and their runner live in
`scripts/check-ci-steps.mjs`. Floors are invoked by script path, not package
script indirection. `BASE` selects the reference for `git merge-base`
(default `origin/main`). Fetch that reference and enough history first. Local
checks include tracked working edits and untracked files, not only HEAD.
Changed paths are listed NUL-separated, so git's quoting of non-ASCII names
never reaches the selection. Before either mutation floor selects anything, a
changed path under `src/` or `src-tauri/src/` fails the gate when it has a
character outside `A-Za-z0-9._/-`, a dot-prefixed segment, or (for a non-test
file under `src/`) a JS or TS module extension other than `.ts` or `.tsx`.
Stryker reads its `mutate` entries as globs without dotfiles and the configs
match only `.ts`/`.tsx`, so such a path would otherwise leave the floor
silently. No tracked path trips the guard today; rename the file or extend the
owned configuration and the guard together.

CI also runs a release build of the app in its own `build` job
(`.github/workflows/lint.yml`): `npm run tauri build -- --bundles deb -- --locked`
on `ubuntu-latest`, then checks that a `.deb` was produced, in parallel with the
`lint` job and with its own cache (CHECKS-007). It is not part of `npm run ci`. To run the same check locally on
macOS, use `npm run tauri build -- --bundles app` (or set `CI=true`): the DMG
step drives Finder by AppleScript and times out without Automation permission.

`npm run check:mutation` selects changed files under the Stryker configuration's
mutate globs. Changed test/spec files select application subjects they import,
directly or transitively, using dependency-cruiser on both base and tip. Test
recognition includes Vitest module extensions such as `.mts`, `.cts`, `.mjs`,
and `.cjs`, as well as ordinary TS/TSX and JS/JSX tests. Deleted
tests retain their base imports. The graph resolves with dependency-cruiser's
default extensions. An unresolved relative or `@/` import fails closed; an
unresolved bare package specifier is skipped, since a package is never an app
subject and the base tree runs on the tip's `node_modules`. A new path alias
other than `@/` would be treated as a package until this rule names it. The
graph uses TypeScript paths and includes type imports, without the health
graph's test exclusions. Graph reports are retained alongside mutation reports.

Changes under `src/test/`, `vitest.config.*`, `stryker.config.*`,
`scripts/check-floor.mjs` and `scripts/check-vitest-entries.mjs` select every
TypeScript subject. A change under `src/test-utils/` selects every subject only
when a Vitest entry reaches it in base or tip. The entries come from Vitest
itself: `scripts/check-vitest-entries.mjs` loads each tree's config with
`createVitest` from `vitest/node` (tip's Vitest, logging silent, no watcher)
and lists the test files under the configured `include` and `exclude`, plus
`setupFiles` and `globalSetup` for the root project and every project (Vitest
runs the root `globalSetup` even when `projects` lists only others). Any expression form Vitest
accepts is therefore read as Vitest reads it. A load error, a shape other than
strings, or an entry that is missing or outside the tree selects every subject.
Loading took about 4.5 seconds on the tip tree here (Vitest's test glob walks
`src-tauri/target`) and about 0.2 seconds on a fresh base worktree; it runs only
when a `src/test-utils/` file changes. Reach follows every local module, including helpers
outside `src/` such as a `test-support/` bridge or a setup file's own imports,
but never `node_modules`; only mutation subjects are selected from the result.
A file only Storybook loads, such as
`src/test-utils/tauriMocks.ts` today, selects nothing, because Stryker excludes
`src/test-utils/` from its subjects.
Package manifests and other floor scripts do not trigger full TypeScript runs. Base
and tip subjects are written to `reports/checks/mutation-subjects.json` and
printed before execution. Removed or renamed subjects fail closed and require
an explicit review rather than silently losing their old obligations. The one
exception is a move the branch records, below.

**Moved subjects (owner ruling 2026-12-15, CHECKS-008).** A subject that moves
is recorded on the branch with a git trailer in a commit between the merge
base and HEAD, one line per moved file, with repository-relative paths:

```
refine: move CreateStoryModal into shared components

Mutation-Subject-Moved: src/features/stories/components/CreateStoryModal.tsx -> src/shared/components/CreateStoryModal.tsx
Co-Authored-By: ...
```

The trailer must be in the message's last paragraph, the trailer block, as git
parses it (`git log --format='%(trailers:key=Mutation-Subject-Moved,unfold)'`,
so a value folded onto a second line is read whole); the same words in the
body are prose and record nothing. An empty commit (`git commit --allow-empty`)
can carry it. The record must be committed; the move need not be: records come
from commits and subjects from the working tree, so a local run accepts a
committed record for a move still in the working tree, and a record left
uncommitted records nothing. Records whose old path is
under `src-tauri/` belong to the Rust floor, every other record to the
TypeScript floor, so each record is checked by one floor. A floor accepts a
missing base subject only when one of its records names it and all of these
hold: the old path is a selected base subject missing at the tip; the new path
is a selected tip subject; the new path is not a base subject (an existing
subject cannot absorb a deleted file); no path is named by two records. A
record that matches no missing subject fails, and so does an unreadable one: a
trailer with the key and no `<old path> -> <new path>` value, an empty value
or the hint's own placeholder text included. A refusal two identical records
share is printed once.
The floor then reads the base side's mutants at the old path under the new
path: unchanged survivors stay old debt; a survivor whose span, replacement or
trimmed containing line changed is new, as with any edit. Re-indenting a mutant
that lies on one line does not make it new, because only the outer whitespace
of its containing lines is trimmed; a mutant spanning several lines keeps the
inner lines' indentation in its span and lines, so re-indenting it does. A TypeScript rerun of a moved file
(CHECKS-006) mutates the old path at base. A missing subject without a record
(a deletion) stops as before, and the message says how to record a move.

**What the record proves, and what it does not (a known limit of the rule).**
The conditions refuse a truthful record of code leaving the floor: a record
whose new path is not a tip subject, such as `src/a/one.ts ->
src/test-utils/one.ts`, fails. They look only at the two paths a record names,
so they do not catch a false record that names an unrelated new subject. With
one, a deletion passes both floors without the owner's review; the new file's
survivors that are identical to the deleted file's (same mutator or function
and genre, span, replacement and trimmed containing line, counted per
occurrence) count as old debt; and code moved to a path the floor does not
mutate (`src/test-utils/`, `src/test/`, `src/types/`, a `*.stories.*`, `*.test.*`
or `*.spec.*` name, a `*.d.ts`, or for Rust anything outside `src-tauri/src/`)
can stay in the app while its old path is recorded as moved to the unrelated
file. What limits it: the record is a commit trailer the pull request's
reviewer reads, and the floor prints `Mutation subject moved: <old> -> <new>`
(`Rust subject moved: ...` for the Rust floor) for every accepted record. The
gate has no check against a false record; that is the owner's decision.

**A record cannot be withdrawn by a later commit.** Every commit between the
merge base and HEAD is read, so these each fail: a recorded move that a later
commit reverts (the old path is no longer missing); a file moved twice with a
record for each step (`a -> b` then `b -> c`); a trailer block holding the
gate's own placeholder text (unreadable, and it stops both floors whether or
not a subject moved); the same record repeated in two commits. The remedy is to
rewrite the message of the commit that carries the record on the branch
(`git rebase -i` or `git commit --amend`) and force-push; the refusal says so.
A branch stacked on a parent that carried a record still carries the parent's
original commit after the parent is squash-merged. Where the merge base is
main's tip, the record's old path is no longer a base subject and the floor
stops on it ("not a missing base mutation subject"): in the hosted pull request
run, which checks out the merge of main and the branch, and in a local run
after main is merged in. A local run before that still uses the old fork point,
where the record matches, and passes. A plain `git rebase main` clears it, since
git drops the parent's commit as already upstream; rewriting the parent
commit's message clears it too, but done before main is merged in it makes
that local run stop the move as unrecorded.
Two moves cannot be recorded at all: a move that leaves a file at the old path
(for example a re-export stub), since nothing is missing and a record fails as
"not a missing base mutation subject", after which the moved code's old
survivors count as new at the new path; and a file split in two, since a path
may be named by one record only.

Both runs are fresh, without incremental reuse. Survived and NoCoverage mutants
share a bad-outcome category. Runtime errors are compared in a separate category,
so existing runner failures do not masquerade as killed mutants or hide new survivors.
Ignored mutants are also findings, in a separate category, except the ones Stryker
ignored as static (below). New source directives
containing `Stryker disable` or `mutants::skip` (including spaced and multiline
Rust paths, inter-token comments and cfg_attr forms) fail before mutation, even in tests or files with
zero mutants. The Rust scan reads U+0085, U+200E and U+200F as spaces, as
proc-macro2 does, and also rejects an added tool-namespace test attribute
(`rust_analyzer`, `miri`, `clippy`, `rustfmt` or `diagnostic`, then `::test`),
because cargo-mutants skips any function whose attribute path ends in `test`.
As a proposal the owner has not settled, an added `macro_rules!` or `unsafe fn`
item (any Rust identifier, Unicode included, follows `fn`) under `src-tauri/src` also fails: cargo-mutants
generates no mutants inside either, and neither exists there today. Function
pointer types such as `unsafe fn(i32) -> i32` have no body and pass. This conservative text check can also reject examples in strings
or comments. Suppressions belong only in the owned `stryker.config.mjs` or
`src-tauri/.cargo/mutants.toml`, under owner review. Identity uses path, mutator, original source span,
replacement, and trimmed containing lines, with occurrence counts for duplicates.
Line shifts do not matter. Context edits can flag old debt as new; identical
expressions on identical lines can swap outcomes without detection. See the
script header for this deliberately conservative rule's limits. Reports retain
all evidence; there is no editable survivor baseline.

Inconclusive findings (owner ruling B5, 2026-12-02). Static (module-level)
mutants ran the whole suite until `ignoreStatic` (below), so under load one
could end `Timeout` at the base, which Stryker counts as detected, and
`Survived` at the tip on identical code. The rule applies to any base `Timeout`.
A new finding whose base mutant ended `Timeout` (same identity apart from the
outcome category, counted per occurrence) is therefore inconclusive. The floor
reruns Stryker once at base and tip with the same configuration, mutating only
the files of the inconclusive findings, and fails only on a finding that
reproduces: the rerun base detects the mutant and the rerun tip reports any
bad outcome for it, of any category. It passes when the rerun base no longer
detects it (any bad outcome, whatever its category) or the rerun tip detects
it (a tip `Timeout` counts as detected, as in the main comparison). Rerun bad
outcomes are counted per occurrence of the identity: each tip occurrence beyond
the base's bad occurrences is one reproduction. A rerun that cannot run, a mutant that ends `Timeout` at base
again, or a mutant missing from either rerun report fails closed. Any other new
finding fails at once and skips the rerun. The rerun costs time only on a run
that would otherwise be red; its verdicts are kept in
`reports/checks/mutation-rerun-verdicts.json`, with `mutation-inconclusive.json`
and the `mutation-rerun-base.json` and `mutation-rerun-tip.json` reports.

**Owner exclusion in `stryker.config.mjs`.** One, by owner ruling of
2026-12-16: `ignoreStatic: true`. Under the vitest runner a static mutant is
any mutant hit while no test's `beforeEach` to `afterEach` window is open:
while a module loads (a module-level constant or table, a store's initial
state or creator), in the body of a `describe` callback, or in a `beforeAll`
or `afterAll` hook. Code executed only there is outside the floor. No test
file uses `beforeAll` or `afterAll` today (0 of 30, 2026-12-17). Without the
switch each static mutant reloads the modules and runs the whole suite. A
hosted run reported 111 static mutants, 2% of the total, estimated at 47% of
the test time. Stryker 10.1.1 marks a static mutant that no
test covers at run time `Ignored` without running it; a static mutant that
tests also cover at run time still runs, against those tests only. At 715ce5c,
full selection has 5513 mutants, 111 of them static: 109 are now `Ignored`
(before the switch 41 were killed, 65 timed out and 3 survived), and the 2 in
`src/shared/utils/LRUCache.ts` still run and are killed. Cost: a wrong
module-level constant or table, or untested logic run only from a `describe`
body or those hooks, is no longer caught by the mutation floor. The
killed ones were the option tables in `CreateContainerModal.tsx` (10),
`ContainerSettings.tsx` (10) and `Settings.tsx` (8), the store creators
(2 each in five stores, 1 in `useSettingsStore.ts`) and the route registry in
`routes.ts` (2); the timed-out ones were `routes.ts` (25), the stores' module-level
state and options (30), `Settings.tsx` (9) and `useTheme.ts` (1).
Measured in a local run on 2026-12-16 at commit `c68d88b`, full selection on
both sides: base 1538 seconds without the switch, tip 816 seconds with it.

Statically ignored mutants are not findings (owner ruling 2026-12-17). The
floor leaves a mutant out at base, tip and rerun when its status is `Ignored`,
its `static` is true and its reason is exactly Stryker 10.1.1's
`Static mutant (and "ignoreStatic" was enabled)`. So a branch can add a static
mutant, or move code to module level, without a finding. A mutant ignored for
any other reason, or for none, is still a finding, and so is a static mutant
that still runs and survives. If a later Stryker words the reason differently,
static mutants count as `Ignored` findings again: a branch that adds one goes
red, and none passes unseen.

**Assessing the static mutants.** The same ruling has them assessed from time to
time, and the ones worth fixing get their own work. On a clean checkout of
`main`, after `npm ci` and with no other mutation run on the machine:

```
node scripts/static-mutants.mjs
```

It runs the owned configuration with `ignoreStatic` off on every subject and
prints the static mutants by file and status, then each one not killed with its
line and replacement; the full report is `reports/mutation/static.json`. It
took 24 minutes locally. It is a report, not a gate: nothing runs it on a
schedule, and it exits zero whatever survives. File arguments narrow it, for
example `node scripts/static-mutants.mjs src/shared/hooks/useTheme.ts` (about a
minute).

A static `Timeout` is not proof of detection: the two full runs so far disagree
on the same 111 mutants. The run counted above had 43 killed, 65 timed out and 3
survived, the hybrids included; the first run of this command, 2026-12-17 on
the same sources, had 59 killed, 8 timed out and 44 survived, 25 of those in
`routes.ts`. Of the 65 timeouts, 41 survived and 16 were killed the second time.
Assess a `Timeout` again with its file alone before counting it as detected.

`npm run mutation` remains a full local run. The weekly workflow runs the full
main tree and uploads its JSON/HTML reports and `survivors.json` for 90 days.
Scheduled reporting carries broad debt visibility, not permission to skip
subjects when the per-change floor expands. A full shared-infrastructure gate
may exceed ten minutes; do not reduce its subjects to hide that cost.

Run CI and mutation serially: Vitest can otherwise discover tests in Stryker's
sandbox. Temporary base worktrees are removed on normal success or failure.
After an interrupted process, inspect `git worktree list` and remove only the
abandoned bright-checks worktree. No development server needs to be restarted.

The workflow retains per-change subject manifests and comparison reports for 30
days, including failed gates. Gate execution errors, incomplete reports, and
missing subjects fail the check rather than becoming an empty baseline.

## TypeScript health

`npm run check:health` compares knip and dependency-cruiser JSON reports on both
trees using the tip's pinned tool versions and configuration. Raw reports and
new findings remain under `reports/checks`. `health:knip` and `health:structure`
print full local reports, including existing debt.

Knip covers unused files, exports, types and dependencies. Generated bindings
are excluded because Rust owns their exports. Storybook supplies its runtime entry points through the built-in knip plugin;
required story exports are not treated as unused. Tests are explicit entry
points, with entry exports checked. Finding identity is category, file and
symbol, ignoring source locations; duplicate groups use sorted symbol names.
An identical finding can mask another identical finding, and renames can flag
old debt as new. Framework-owned exports are handled by their plugins.

The starter structure rules prohibit cycles, imports from shared or the design
system into features, imports between feature modules, and generated types
importing application code. Tests and stories are excluded from the production
structure graph. Existing navigation-to-feature imports are compared as debt.
Identity is rule, source, target and sorted cycle members. Both trees use the
same rules; tightening a rule reports new architecture debt relative to that
rule's analysis of the base, rather than rejecting historical dependencies.

## Rust mutation

Install `cargo install cargo-mutants --version 27.1.0 --locked` and Rust 1.99.0.
`npm run mutation:rust` remains a full local report. `check:rust-mutation` selects
changed Rust source files; changes to Cargo manifests, build setup, `.cargo`,
or external tests select all Rust files. Separate test modules under `src`
(named test/tests, test directories, `_test.rs`/`_tests.rs`/`.test.rs`, or files
with an inner `#![cfg(test)]`, plus external `mod name;` declarations under a
`#[cfg(...)]` that mentions `test`, with any visibility, comments between the
attributes and `mod`, and custom `#[path]` filenames) also conservatively
select all sources. A `cfg(not(test))` module counts too, erring toward a full
run. Parent files are read by a small Rust lexer (line and nested block
comments, strings with escapes, raw, byte and C strings, char literals versus
lifetimes). Attributes, `mod name;` items, `#[path]` values and cfg predicates
come from its tokens: any `test` identifier in a `cfg` or `cfg_attr` attribute
counts (a `"test"` string does not), and every `path = "..."` in the attribute
list, including inside `cfg_attr`, names a target. A file the lexer cannot read,
with unbalanced brackets, or with a `path` value that is not a string or is a
non-raw string containing any backslash escape (the gate does not decode
escapes, so `"\x61ctual.rs"` would name the wrong file) makes every changed
Rust source select all. Raw strings carry no escapes and are read as written.
Both trees
are inspected, so deleting a separate test still selects its subjects. Embedded
tests select their containing source through the ordinary changed-file rule.
There is no Rust import resolver installed; separate test selection is broader
than TypeScript. Removed or renamed files fail closed unless the branch records
the move, under the same rule as the TypeScript floor (paths in the trailer
start with `src-tauri/`). Both Rust runs explicitly
use the tip owned `src-tauri/.cargo/mutants.toml`, preventing differing exclusions
from hiding base findings.

**Owner exclusions in `src-tauri/.cargo/mutants.toml`.** One, by owner ruling
of 2026-12-15: the whole-function mutant `replace run with ()` on
`src/lib.rs`, through
`exclude_re = ['^src/lib\.rs:[0-9]+:[0-9]+: replace run with \(\)$']`.
`run()` starts the Tauri event loop and never returns, so no test calls it
(only `src/main.rs` does), and the mutant is missed on main and on every
branch. Its identity carries the whole body, so every new
command or plugin reported it as a new finding. cargo-mutants 27.1.0 matches
`exclude_re` against the name with line and column. The expression matches a
listed name, not a declaration: it reaches any function cargo-mutants lists as
plain `run` in `src/lib.rs`, which includes a `fn run()` declared inside a
`const` or `static` initializer there, and a second top-level `run` under
another `cfg`. None exists today. `main`, `run_migrations`, methods (listed as
`Type::run`) and functions nested in another function or in a module stay
mutated.
`cargo +1.99.0 mutants --list --config .cargo/mutants.toml` in `src-tauri`
listed 189 mutants before the line and 188 after, the only one removed being
`src/lib.rs:11:5: replace run with ()`.

There is no in-place mutation. Serial scratch runs share a dedicated build
target cache at `src-tauri/target/check-mutants`, including across base and
tip; they do not reuse test outcomes. Mutation builds set
`CARGO_PROFILE_DEV_DEBUG=0` and `CARGO_PROFILE_TEST_DEBUG=0`. On macOS a debug
build keeps unpacked per-codegen-unit object files beside its binaries, and
every mutant rebuild adds hundreds more that nothing removes. Gatekeeper's
first-launch check of each freshly linked test binary slows with the size of
that directory. At 840,000 files in `src-tauri/target/debug/deps` it took
about 33 seconds per binary, so the baseline's two test binaries exceeded its
60-second test timeout on every run. Without debuginfo no object files are
kept, and test outcomes do not change. Timeouts still fail closed. Avoid
concurrent Cargo or gate runs against that target. Only the Rust mutation
floor moved: `cargo test` in `scripts/check-ci-steps.mjs` and clippy in `lint:rust` still
build into `src-tauri/target/debug` with debuginfo, so on macOS that directory
still gains object files on each Rust source change (per change, not per
mutant). Deleting `src-tauri/target/debug` reclaims what earlier gate revisions
left there; `cargo clean` removes all of `src-tauri/target`, including
`check-mutants`, so the next gate run pays a cold dependency build again.

Identity uses path, function, genre, replacement, exact original span and
trimmed containing lines. Its context and duplicate limits match the TS floor.
Only newly missed mutants fail the floor; compile failures are unviable mutants.
Timeouts, baseline failures and incomplete results fail the execution itself.
Cargo uses locked dependency resolution and may fetch missing crates. Set
`CARGO_NET_OFFLINE=true` when measuring with an already populated registry cache.
CI pins the toolchain and tool; reports and subject lists are uploaded with the
other gate evidence. Timing on macOS is evidence about this machine, not a
measurement of the Linux CI runner. The single required workflow job has a
240-minute timeout, including setup. The earlier hosted checks step measured
56 minutes; adding the owned Rust configuration now also triggers full Rust
selection. Measured locally with the dedicated debuginfo-free target, full Rust
selection took 424 seconds for the base run (including a cold dependency build)
and 395 seconds for the tip run (about 14 minutes together). At 738bc93, with
the shared target, it took 1283 and 1447 seconds, and the whole local
`npm run ci` about 75 minutes. The timeout was 150 minutes until a hosted run with full selection on both
floors was cancelled at that limit (2026-12-16, on the pull request that changed
the gate scripts and the Rust mutation configuration together): setup 2.5
minutes, the Rust floor 1141 and 1071 seconds, the TypeScript floor's base run
4116 seconds and its tip run cut short, so about 180 minutes in all. 240 leaves
room for that and for a CHECKS-006 rerun. Its Cargo cache key and restore prefix include Rust 1.99.0.
The ten-minute typical-change budget and broader full-run costs remain distinct.
Pushes to main compare HEAD with origin/main and normally select no changes;
PR jobs compare with the fetched merge base. Local results depend on the last fetch.

Measured locally with Rust 1.99.0 and cargo-mutants 27.1.0: the full four-worker
run tested 189 mutants in 447.02 seconds (64 caught, 54 missed, 71 unviable,
zero timeouts). The serial cached floor on
`src/repositories/story_version.rs` tested 13 mutants on each side in 112.38
seconds total, including setup (65.52 seconds base, 46.52 seconds tip). Each
side caught nine mutants and found four unviable ones. The full run overlapped
TypeScript mutation work; these numbers do not establish Linux CI runtime or
a worst-case full-infrastructure budget.

Zero-mutant files remain in the subject manifests. Stryker omits their file
entries in reports; cargo-mutants emits an empty mutant list without an outcome
report. These documented zero cases are accepted only after successful tool
execution and source existence checks. Vitest collects coverage from every test
to include application subjects that have no test importers.

Base worktrees reuse the installed tip node_modules to keep analysis tool versions
consistent. They do not reconstruct historical npm dependency installations.
Dependency-induced changes shared by both trees can therefore be masked; compare
package upgrades with this limitation in mind.

Gate scripts (`scripts/check-*`, `scripts/ci.mjs`, and
`scripts/mutation-survivors.mjs`), `.github/`, Stryker configuration, `knip.json`,
`.dependency-cruiser.cjs`, and `src-tauri/.cargo/` require the owner's review.
Package and Vitest configuration ownership remains an open decision.

Open policies retained from the initial gate: one job without a matrix; Rust
manifest full triggers and fail-closed timeouts; context-sensitive identities,
duplicate limits and nondeterministic mutation outcomes other than base
timeouts (rerun once, above); removed subjects requiring review;
package/Vitest ownership. No other retry is added. Moves are accepted only
through the branch-scoped trailer above, validated by the gate, and there is
no removal allowlist: a deletion without a record stops for the owner's
review, and a false record can pass one without it (the known limit above).

## Check records

Each check added on 2026-12-15, with the conforming case it accepts and the
named violation it rejects (proofs in `docs/contracts/checks.md`):

- **Moved subject (CHECKS-008).** Accepts: `src/features/a/Modal.tsx`, missing
  at the tip, recorded as moved to the new tip subject `src/shared/Modal.tsx`;
  its unchanged survivor compares as old debt. Rejects, each by name: an
  unrecorded missing subject ("require review"); a new path outside the tip
  subjects ("is not a tip mutation subject"); a new path that is a base subject
  ("is already a base mutation subject"); a record whose old path is not a
  missing base subject ("is not a missing base mutation subject"); a path named
  by two records ("is named by more than one record"); a malformed or empty
  trailer, or the hint's placeholder text ("Unreadable Mutation-Subject-Moved
  record"). The Rust floor gives the same answers with "Rust subject", and also
  refuses a new path outside `src-tauri/`. Every record refusal ends with how to
  remove a record (rewrite the commit message on the branch).
- **Every floor runs (CHECKS-009).** Accepts: all steps green, exit zero.
  Rejects: a failing floor (any result but 0, a kill by a signal, a command
  that cannot start, or a throw), with the later floors and the drift check
  still run, the failure named with its status or error ("ci: <step> failed
  (exit <n>)" or "(threw: <message>)", plus "; the remaining checks still run"
  unless it is the last) and again in "ci: <n> failed: <steps>", and exit 1; a
  failing build or test step stops before the floors with that step's status
  when it is an integer from 1 to 255, or 1 otherwise.
- **The `run` exclusion.** Accepts: `src/lib.rs:<line>:<col>: replace run with ()`
  is not listed (and would not be for any other function listed as plain `run`
  in `src/lib.rs`, of which there is none). Rejects (keeps listed): `replace main with ()` in `src/main.rs`
  and every `run_migrations` mutant, as the `--list` diff shows.

## Open items

**Rust embedded tests.** Every Rust test in the tree today is an inline
`#[cfg(test)] mod tests { ... }`, and there is no `src-tauri/tests/`. An edit to
such a module selects only its own file, so deleting or weakening the tests in
`commands/story.rs` does not compare the services and repositories they
exercise (for example `services/story_service.rs`, which has no tests of its
own). This is within the ruling's letter ("where a test file is separate").
Options for the owner: a full Rust run for any hunk inside a `cfg(test)`
module (sound, but it costs most Rust PRs a full run: 424 seconds base plus
395 seconds tip locally); selecting every source under each `use crate::<module>` the
changed test module imports (about 15 lines, conservative per module, does not
follow callees); or leave as is.

**Base-side StoryEditor flake in this PR's runs.** main's
`StoryEditor.test.tsx` asserts mount counts synchronously; this PR wraps them in
`waitFor`. The base tree always runs main's version, so in this PR's own runs
base mutant `StoryEditor.tsx:97` (`[storyId]` to `[]`) can flip from Killed to
Survived and cause a false red. After merge every base contains the repaired
test. A red on that one mutant is rerun-worthy, or the test hardening can land
on main first as its own small PR.

**Gate tests pinned to live files.** Two gate regression tests read the real
tree: `LRUCache.test.ts` must select exactly `src/shared/utils/LRUCache.ts`, and
`src-tauri/src/models/story.rs` must not be a full Rust trigger. Renaming
either file fails the gate tests loudly and needs an owner edit to
`scripts/check-*`. `rustFull` and the floors' entry functions take the tip
directory from the state (the move tests use it), except the suppression
scan's `git diff`, which runs in the process's working directory: a fixture
that edits a file the base already has needs the floor started as a program
in the fixture, as the entry tests do (`floorProgram` in
`scripts/check-fixtures.mjs`). The two tests could move to fixtures; they still
read the live tree. The gate tests' fixture repositories, and the floors they
start, drop the caller's `GIT_*` variables and its global and system git
configuration (`isolateGit`), so an exported `GIT_DIR` or `GIT_WORK_TREE`,
commit signing, hooks, an init template or `status.showUntrackedFiles` neither
redirect nor fail them.

**Closure size for broad tests.** A test-only edit selects its whole import
closure. `src/App.test.tsx` reaches 54 of 64 subjects, close to a full run; the
47-second test-only measurement is the smallest closure, not the typical one.

**knip tags.** knip 6.45.1 always ignores exports tagged `@public`, `@beta` or
`@alias`, and the health floor has no tag scan. None exist in `src/` today.
Adding `@(public|beta|alias)\b` to the TypeScript scan would be a one-line
fail-closed rule if the owner wants it.

**Unrecorded proofs.** No hosted run of this gate revision exists yet, and
GitHub's parsing of `.github/CODEOWNERS` is unverified beyond the local
fixture. A real separate Rust test file and a same-configuration Rust
neutralisation run are also unrecorded; the gate's unit tests cover their
logic. A real Stryker run producing Ignored is a local one: the floor's tip run
on 2026-12-16 at commit `c68d88b`, whose counts and timings are quoted above
and whose reports were not retained in the repository. The hosted run of the
pull request that sets `ignoreStatic` retains its floor reports as the
workflow's evidence artifact.

**Rust code without mutants.** The `macro_rules!` and `unsafe fn` rule above is
a proposal. If the owner rejects it, both stay open residuals: new code inside
either is invisible to cargo-mutants.

