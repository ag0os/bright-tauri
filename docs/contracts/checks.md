---
component: checks
covers:
  - scripts/check-floor.mjs
  - scripts/check-rust-floor.mjs
depends_on: []
tests:
  - scripts/check-floor.tests.mjs
  - scripts/check-rust-floor.tests.mjs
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
Proof: Gate regression test CHECKS-002 and recorded Stryker/cargo-mutants suppression probes in fix-report.md for add-checks round 2.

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

Reason: a static mutant can end `Timeout` at the base under load, which counts as detected, and `Survived` at the tip on identical code, so the floor reported existing survivors as new (three runs of one PR gave 10, 17 and 1 such findings, each a different set). Owner ruling B5, 2026-12-02.
Kind: functional
Proof: Gate regression tests CHECKS-006 in `scripts/check-floor.tests.mjs`. A new finding whose base mutant ended `Timeout` is rerun once at base and tip, mutating only its file with the same configuration; it passes when the rerun base no longer detects it, fails when it reproduces (any bad outcome at the rerun tip against a detected rerun base), and fails closed when the rerun errors, times out again at base or lacks the mutant. Any other new finding fails without a rerun. Recorded live rerun on PR A's retained reports in b5-report.md for add-checks.

### CHECKS-007 CI proves the native app still builds

Every pull request and every push to `main` runs `npm run tauri build -- --bundles deb -- --locked` on `ubuntu-latest`, in the `build` job of `.github/workflows/lint.yml`, beside the `lint` job, and then checks that a non-empty `.deb` was produced; a failing frontend build, release Rust build or Linux packaging, or a missing package, fails that job. The bundle directory is cleared before each build, so a cached package cannot pass the check.

Reason: `npm run ci` runs debug tests and type checks but never a release build or a bundle, so a change could pass every gate and still not produce an app. Owner ruling, 2026-11-11: "`npm run tauri build` succeeding as a check" (M1, Q7 c: a separate parallel job, `--bundles deb`).
Kind: functional
Proof: Recorded PR evidence on the pull request that added it: the `build` job's green run on `ubuntu-latest`. Supporting only: a local macOS run of the same build with `--bundles app`, green on the intact tree and red with a `compile_error!` probe in `src-tauri/src/lib.rs` (a Rust release-build failure; the Linux bundle and the package check are proven only by the CI run).

