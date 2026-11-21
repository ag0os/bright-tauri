# Merge-base checks

`npm run ci` runs type checking, lint, frontend tests, Rust tests, gate regression
tests, health floors, Rust mutation, TypeScript mutation, and generated binding
drift checking, in that order. Floors are invoked by script path, not package
script indirection. `BASE` selects the reference for `git merge-base`
(default `origin/main`). Fetch that reference and enough history first. Local
checks include tracked working edits and untracked files, not only HEAD.

`npm run check:mutation` selects changed files under the Stryker configuration's
mutate globs. Changed test/spec files select application subjects they import,
directly or transitively, using dependency-cruiser on both base and tip. Test
recognition includes Vitest module extensions such as `.mts`, `.cts`, `.mjs`,
and `.cjs`, as well as ordinary TS/TSX and JS/JSX tests. Deleted
tests retain their base imports. Unresolved imports fail closed. The graph uses
TypeScript paths and includes type imports, without the health graph's test
exclusions. Graph reports are retained alongside mutation reports.

Changes under `src/test/` or `src/test-utils/`, `vitest.config.*`,
`stryker.config.*`, and `scripts/check-floor.mjs` select every TypeScript subject.
Package manifests and other floor scripts do not trigger full TypeScript runs. Base
and tip subjects are written to `reports/checks/mutation-subjects.json` and
printed before execution. Removed or renamed subjects fail closed and require
an explicit review rather than silently losing their old obligations.

Both runs are fresh, without incremental reuse. Survived and NoCoverage mutants
share a bad-outcome category. Runtime errors are compared in a separate category,
so existing runner failures do not masquerade as killed mutants or hide new survivors.
Ignored mutants are also findings, in a separate category. New source directives
containing `Stryker disable` or `mutants::skip` (including spaced and multiline
Rust paths, inter-token comments and cfg_attr forms) fail before mutation, even in tests or files with
zero mutants. This conservative text check can also reject examples in strings
or comments. Suppressions belong only in the owned `stryker.config.mjs` or
`src-tauri/.cargo/mutants.toml`, under owner review. Identity uses path, mutator, original source span,
replacement, and trimmed containing lines, with occurrence counts for duplicates.
Line shifts do not matter. Context edits can flag old debt as new; identical
expressions on identical lines can swap outcomes without detection. See the
script header for this deliberately conservative rule's limits. Reports retain
all evidence; there is no editable survivor baseline.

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
with an inner `#![cfg(test)]`, plus external `#[cfg(test)] mod` declarations
including custom `#[path]` filenames) also conservatively select all sources. Both trees
are inspected, so deleting a separate test still selects its subjects. Embedded
tests select their containing source through the ordinary changed-file rule.
There is no Rust import resolver installed; separate test selection is broader
than TypeScript. Removed or renamed files fail closed. Both Rust runs explicitly
use the tip owned `src-tauri/.cargo/mutants.toml`, preventing differing exclusions
from hiding base findings.
There is no in-place mutation. Serial scratch runs share a build target cache
at `src-tauri/target`, including across base and tip; they do not reuse test
outcomes. Avoid concurrent Cargo or gate runs against that target.

Identity uses path, function, genre, replacement, exact original span and
trimmed containing lines. Its context and duplicate limits match the TS floor.
Only newly missed mutants fail the floor; compile failures are unviable mutants.
Timeouts, baseline failures and incomplete results fail the execution itself.
Cargo uses locked dependency resolution and may fetch missing crates. Set
`CARGO_NET_OFFLINE=true` when measuring with an already populated registry cache.
CI pins the toolchain and tool; reports and subject lists are uploaded with the
other gate evidence. Timing on macOS is evidence about this machine, not a
measurement of the Linux CI runner. The single required workflow job has a
150-minute timeout, including setup. The earlier hosted checks step measured
56 minutes; adding the owned Rust configuration now also triggers full Rust
selection, measured at about 20 minutes locally. The larger timeout provides
headroom for that additional work; the combined hosted runtime is unmeasured. Its Cargo cache key and restore prefix include Rust 1.99.0.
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
duplicate limits and nondeterministic mutation outcomes; removed/renamed subjects
requiring review; package/Vitest ownership. No retry or removal allowlist is added.
