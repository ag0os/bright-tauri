---
component: checks
covers:
  - scripts/check-floor.mjs
  - scripts/check-rust-floor.mjs
  - scripts/ci.mjs
  - scripts/check-ci-steps.mjs
depends_on: []
tests:
  - scripts/check-floor.tests.mjs
  - scripts/check-rust-floor.tests.mjs
  - scripts/check-ci.tests.mjs
---

# Merge-base checks

Coverage: unknown

## Obligations

### CHECKS-001 Test changes retain their covered mutation subjects

Reason: Removing or weakening tests must not silently escape the mutation floor.
Kind: functional
Proof: Gate regression test CHECKS-001 and recorded deletion probe in fix-report.md for add-checks round 2. Separate Rust tests conservatively select all sources because there is no Rust import resolver in this gate.

The test graph resolves imports with dependency-cruiser's default extensions, so a test importing `.jsx`, `.mts` or `.d.ts` app files selects them instead of failing. Reason: an override listing four extensions turned resolvable app imports into false reds. Proof: CHECKS-001 test "test graph skips missing packages and fails on unresolved app imports".

An unresolved bare package specifier is skipped, while an unresolved relative or `@/` import still fails. Reason: the base tree runs on the tip's `node_modules`, so a removed dependency is unresolved there, and a package is never an app subject. Proof: the same CHECKS-001 test.

A changed file under `src/test-utils/` selects every subject only when a Vitest entry (a test file, a `setupFiles` or a `globalSetup` file of the root project or any project) reaches it in base or tip. Reason: `src/test-utils/tauriMocks.ts` is loaded only by Storybook, so a full run for it buys no evidence. Proof: CHECKS-001 test "test utilities select every subject only when Vitest reaches them".

The entries come from Vitest's own config loading (`createVitest` in `scripts/check-vitest-entries.mjs`), in base and tip, honouring `include`, `exclude` and `projects`. A load error, a non-string shape, or an entry missing or outside the tree selects every subject. Reason: hand-parsing the config missed setup files built by expressions and tests under a custom `include`. The root project's `setupFiles` and `globalSetup` count alongside the listed projects. Reason: Vitest runs the root `globalSetup` even when `projects` lists only other projects. Proof: CHECKS-001 tests "Vitest entries come from Vitest config loading, including expressions, include and projects", "setupFiles expressions select what Vitest loads; a missing setup file selects every subject" and "the root project globalSetup counts when projects are configured".

Reach, for changed tests and for the test-utils rule alike, follows every local module including those outside `src/`, never `node_modules`, and selects only mutation subjects from the result. Reason: a test or setup file can load a utility through a helper outside `src/`. Proof: CHECKS-001 test "reach follows local modules outside src without selecting them".

A `#[cfg(...)]` external Rust module declaration counts as a separate test module when the cfg mentions `test` anywhere, with any visibility and with comments between the attributes and `mod`. Reason: `pub mod test_support;` or `#[cfg(all(test, ...))]` must not reduce a separate test to its own file. Proof: CHECKS-001 test "separate Rust test modules with visibility, comments and compound cfg select all sources".

Separate test modules are found from tokens of a small Rust lexer (nested comments, strings with escapes, raw, byte and C strings, chars versus lifetimes): a `mod name;` whose outer `cfg` or `cfg_attr` attribute contains a `test` identifier counts, with every `path = "..."` target in its attributes. A parent file that cannot be lexed, has unbalanced brackets, or has a `path` value that is not a string or is a non-raw string with any backslash escape makes every changed Rust source select all; escapes are not decoded, and raw strings are read as written. Reason: text-span splitting let a `;` in a comment or string detach a `cfg(test)` or drop a `#[path]`, and a `]` in a cfg string hide `test`. Proof: CHECKS-001 tests "a test module declaration whose attributes cannot be classified selects all sources", "Rust test module detection reads tokens, not text spans" and "an escaped #[path] string makes the parent unreadable, so every Rust change selects all".

### CHECKS-002 New in-source mutation suppressions fail

Reason: Suppression requires review of the code-owned configuration.
Kind: functional
Proof: Gate regression test CHECKS-002 and recorded Stryker/cargo-mutants suppression probes in fix-report.md for add-checks round 2. An `Ignored` TypeScript mutant is a finding unless the owned `ignoreStatic` ignored it (Owner exclusions, below): CHECKS-002 tests "ignored mutants are findings unless Stryker ignored them as static", "statically ignored mutants are left out of the comparison at base and tip" and "a statically ignored mutant hides no other finding".

The Rust scan reads U+0085, U+200E and U+200F as spaces, and also fails on an added tool-namespace test attribute (`rust_analyzer`, `miri`, `clippy`, `rustfmt` or `diagnostic`, then `::test`). Reason: proc-macro2 treats those characters as whitespace, and cargo-mutants skips any function whose attribute path ends in `test`. Proof: CHECKS-002 test "source suppression checks reject directives in both languages".

Proposal, not settled by the owner: an added `macro_rules!` or `unsafe fn` item (any Rust identifier start, `\p{XID_Start}` or `_`, follows `fn`) under `src-tauri/src` fails the same scan; function pointer types pass. Reason: cargo-mutants generates no mutants inside either, so new code there leaves the floor; neither exists in `src-tauri/src` today. Proof: the same CHECKS-002 test and CHECKS-002 tests "the unsafe fn proposal flags function items, not function pointer types" and "the unsafe fn proposal recognises any Rust identifier start".

### CHECKS-003 Package-only changes do not expand TypeScript selection

Reason: Both runs share tip dependencies, so a full comparison supplies no dependency-change evidence.
Kind: functional
Proof: Gate regression test CHECKS-003 and recorded package-only probe in fix-report.md for add-checks round 2.

### CHECKS-004 Changed paths the floors cannot select fail closed

Reason: git quotes non-ASCII paths in newline output, and Stryker reads `mutate` entries as globs without dotfiles over `.ts`/`.tsx` only, so such a change would silently leave both floors.
Kind: functional
Proof: Gate regression test CHECKS-004. Changes are listed NUL-separated and unquoted. A changed path under `src/` or `src-tauri/src/` fails when it has a character outside `A-Za-z0-9._/-`, a dot-prefixed segment, or (non-test, under `src/`) a JS or TS module extension other than `.ts` or `.tsx`.

### CHECKS-005 Rust mutation builds do not accumulate artifacts that slow later runs

Reason: on macOS, debug builds keep unpacked object files beside the test binaries, every mutant adds hundreds, and Gatekeeper's first-launch check of each new test binary slows with that directory's size; at 840,000 files the unmutated baseline timed out on every run.
Kind: functional
Proof: Gate regression test CHECKS-005 observes the options `rustRun` passes to its cargo-mutants spawn: the target is `src-tauri/target/check-mutants`, with `CARGO_PROFILE_DEV_DEBUG=0` and `CARGO_PROFILE_TEST_DEBUG=0`. It does not cover debuginfo forced back through `RUSTFLAGS` or Cargo config; none is set in this repo. Recorded red and green runs of `scripts/check-rust-floor.mjs` in fix3-report.md, fix round 7.

### CHECKS-006 A TypeScript finding whose base mutant timed out fails only if it reproduces

Reason: a static mutant could end `Timeout` at the base under load (before `ignoreStatic`, 2026-12-16), which counts as detected, and `Survived` at the tip on identical code, so the floor reported existing survivors as new (three runs of one PR gave 10, 17 and 1 such findings, each a different set). Owner ruling B5, 2026-12-02.
Kind: functional
Proof: Gate regression tests CHECKS-006 in `scripts/check-floor.tests.mjs`. A new finding whose base mutant ended `Timeout` is rerun once at base and tip, mutating only its file with the same configuration; it passes when the rerun base no longer detects it, fails when it reproduces (any bad outcome at the rerun tip against a detected rerun base), and fails closed when the rerun errors, times out again at base or lacks the mutant (a rerun that ignores it as static lacks it). Any other new finding fails without a rerun. Recorded live rerun on PR A's retained reports in b5-report.md for add-checks.

### CHECKS-007 CI proves the native app still builds

Every pull request and every push to `main` runs `npm run tauri build -- --bundles deb -- --locked` on `ubuntu-latest`, in the `build` job of `.github/workflows/lint.yml`, beside the `lint` job, and then checks that a non-empty `.deb` was produced; a failing frontend build, release Rust build or Linux packaging, or a missing package, fails that job. The bundle directory is cleared before each build, so a cached package cannot pass the check.

Reason: `npm run ci` runs debug tests and type checks but never a release build or a bundle, so a change could pass every gate and still not produce an app. Owner ruling, 2026-11-11: "`npm run tauri build` succeeding as a check" (M1, Q7 c: a separate parallel job, `--bundles deb`).
Kind: functional
Proof: Recorded PR evidence on the pull request that added it: the `build` job's green run on `ubuntu-latest`. Supporting only: a local macOS run of the same build with `--bundles app`, green on the intact tree and red with a `compile_error!` probe in `src-tauri/src/lib.rs` (a Rust release-build failure; the Linux bundle and the package check are proven only by the CI run).

### CHECKS-008 A moved mutation subject compares against its old baseline only when the branch records the move

Reason: the path is part of both floors' identities, and the removed-subject stop cannot tell a move from a deletion or from code leaving the floor, so a forced move (a structure rule moved `CreateStoryModal.tsx`) either stopped the floor before any run or, with the stop lifted, counted the file's old debt as new. A truthful record of a move the gate validates keeps the moved code in the floor and its old debt old, and a truthful record of code leaving the floor is refused. A false record naming an unrelated new subject is not caught: it lets a deletion pass without review, counts the new file's identical survivors as old, and lets code moved to an unmutated path stay in the app; its limits are the commit trailer the reviewer reads and the floor's `Mutation subject moved:` line. Owner ruling 2026-12-15; the trailer, its rules and this limit are in `docs/checks.md`, "Moved subjects".
Kind: functional
Proof: Gate regression tests CHECKS-008 in `scripts/check-floor.tests.mjs` and `scripts/check-rust-floor.tests.mjs`. The floors as the gate starts them (`floorProgram` in `scripts/check-fixtures.mjs`: the real `scripts/check-floor.mjs` or `scripts/check-rust-floor.mjs` started by node in a fixture git repository with `BASE` naming its base, so the main-module block, the snapshot, the default runners, the default tip directory and the comparison run unchanged, and only Stryker, found under the root's `node_modules/.bin`, and cargo-mutants, found on PATH, are stand-ins): a new tip subject is mutated in the tree the floor runs in and its survivor or missed mutant fails the floor; a recorded move is printed (`Mutation subject moved:` or `Rust subject moved:`), its old path mutated in the base tree and its new path in the tip, and its unchanged survivor or missed mutant passes as old; the Rust floor asks the installed cargo-mutants for its version and stops on 27.1.1. The entry functions (`mutationFloor` and `rustFloor` on a fixture repository, with injected runners): an unrecorded move stops the TypeScript floor, and an unrecorded deletion that leaves no tip subject stops the Rust floor, both before any run and with a message that says how to record a move; a stale record and an unreadable one each stop both floors when no subject was selected; a recorded move is read from the commit trailer and printed, with the base side run in the base tree and the tip side in the tip tree; a new tip subject is run in the tip tree and its finding fails the floor; the Rust floor refuses cargo-mutants 27.1.1, 27.2.0, 28.1.0 and 26.1.0 before any run. The rule (`resolveMoves`): a record is accepted when the old path is a missing base subject, the new path a tip subject and not a base subject, and no path is named by two records; it fails when the new path is outside the tip subjects (for Rust, also outside `src-tauri/`), is a base subject, when the record matches no missing subject, or when a path is named twice, with a refusal two records share printed once and every record refusal naming the remedy (rewrite the commit message). Each floor reads only its own records (old path under `src-tauri/` for Rust). Reading (`moveRecords`): only git's trailer block between the merge base and HEAD counts, a well-formed record line elsewhere in the message does not, a folded value is read unfolded, and a trailer with the key and no readable record (an empty value included) is unreadable. The comparison: an accepted move compares the base side's mutants under the new path; an unchanged survivor is old, one whose containing line changed with the same span is new, and a TypeScript rerun mutates the old path at base. The fixtures drop the caller's `GIT_*` variables and its global and system git configuration (`isolateGit`), recorded in fix2-report.md for gate-floor-rules. Not proven by a test: the real Stryker and cargo-mutants runs (`strykerRun`, and `rustRun` beyond the CHECKS-005 options), which need the tools themselves. Recorded live run on `stories-in-containers` in builder-report.md for gate-floor-rules.

### CHECKS-009 `npm run ci` runs every floor and the drift check after a floor fails

Reason: `scripts/ci.mjs` stopped at the first failure and the Rust floor runs before the TypeScript floor, so a red Rust floor hid the TypeScript floor and the generated type drift check, and accepting a Rust finding by hand silently accepted an unexamined TypeScript floor. Owner ruling 2026-12-15.
Kind: functional
Proof: Gate regression tests CHECKS-009 in `scripts/check-ci.tests.mjs`. The runner (`runSteps` in `scripts/check-ci-steps.mjs`): after a failing floor the later floors and the drift check still run and the result is non-zero; a collected step whose result is anything but 0 fails (a non-zero status, `undefined`, `null`, `NaN`, `false`, `''`, `'0'` or 256), and so does one that throws, with the later steps still run; each failure is named with its status or error, the last one without "the remaining checks still run", and all of them again in a closing line; a failing build or test step stops before the floors with its own status, and a gated result that is not an integer from 1 to 255 ends the run with 1; all green exits zero. The real steps, run: copies of the real `scripts/ci.mjs` and `scripts/check-ci-steps.mjs` started by node in a scratch tree, with stand-ins for `tsc`, `npm`, `cargo`, `node` and `git` alone on PATH, run type checking, lint, the frontend tests, `cargo test` in `src-tauri`, the gate tests, then clear `reports/checks`, then the health, Rust and TypeScript floors by script path and the drift check's `git status`, in that order and otherwise in the tree's root, and exit 0; with the Rust floor failing every later step still runs and the exit is 1; with the frontend tests failing the run stops there with their status. The real steps, read as data: the gated and collected names and commands, and the drift step is `typeDrift`. A command killed by a signal or one that cannot start counts as failed; the drift check fails on a modified or untracked file under `src/types` in a fixture repository and on a `git status` that fails. The entry: a copy of `scripts/ci.mjs` started by node through a symlinked absolute path runs its steps and exits with their status, and with the real runner and a gated result of 256, 512 or -256 node exits non-zero without running a later step.

## Owner exclusions

Mutation exclusions live only in the owned `stryker.config.mjs` and `src-tauri/.cargo/mutants.toml`, each listed with its reason in `docs/checks.md`. Today: the `replace run with ()` mutant on `src-tauri/src/lib.rs` (owner ruling 2026-12-15). Reason: `run()` starts the Tauri event loop and never returns, so no test reaches it and the mutant is missed on main; its identity carries the whole body, so every edit of `run()` reported it as new. Reach: the expression matches a listed name, so it removes any function cargo-mutants lists as plain `run` in `src/lib.rs`, one declared inside a `const` or `static` initializer included; none exists today. Proof: `cargo +1.99.0 mutants --list` in `src-tauri` with the owned config, 189 mutants before and 188 after, recorded in `docs/checks.md`.

And `ignoreStatic: true` in `stryker.config.mjs` (owner ruling 2026-12-16). Reason: a static mutant reloads the modules and runs the whole suite; a hosted run reported 111 static mutants, 2% of the total, estimated at 47% of the test time. Reach: under the vitest runner a static mutant is any mutant hit while no test's `beforeEach` to `afterEach` window is open (module load, `describe` callback bodies, `beforeAll` and `afterAll` hooks), so code executed only there is outside the floor; no test file uses `beforeAll` or `afterAll` today (0 of 30, 2026-12-17). Stryker 10.1.1 marks every static mutant that no test covers at run time `Ignored` without running it, 109 of 5513 at 715ce5c (before the switch 41 killed, 65 timed out, 3 survived), in module-level tables, route registry, store creators and store state; a static mutant that tests also cover at run time still runs against those tests (the 2 in `src/shared/utils/LRUCache.ts`). The floor leaves these mutants out of the comparison, so they are not findings and a branch can add one (owner ruling 2026-12-17); any other `Ignored` mutant stays a finding (CHECKS-002). They are assessed from time to time instead, with `node scripts/static-mutants.mjs` (`docs/checks.md`). Proof: the CHECKS-002 tests for the rule; for the counts, a local floor run on 2026-12-16 at commit `c68d88b`: 111 static mutants at base, 109 `Ignored` and 2 killed at tip, quoted in `docs/checks.md`. The hosted run of the pull request that sets the switch retains its floor reports as the workflow's evidence artifact.
