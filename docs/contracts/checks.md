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

### CHECKS-002 New in-source mutation suppressions fail

Reason: Suppression requires review of the code-owned configuration.
Kind: functional
Proof: Gate regression test CHECKS-002 and recorded Stryker/cargo-mutants suppression probes in fix-report.md for add-checks round 2.

### CHECKS-003 Package-only changes do not expand TypeScript selection

Reason: Both runs share tip dependencies, so a full comparison supplies no dependency-change evidence.
Kind: functional
Proof: Gate regression test CHECKS-003 and recorded package-only probe in fix-report.md for add-checks round 2.
