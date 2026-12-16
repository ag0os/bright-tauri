// The entry point of `npm run ci`. It has no main-module guard: whatever path
// node was started with, symlinked or not, the steps run. The steps and their
// runner live in check-ci-steps.mjs, where the gate tests import them.
import { collected, gated, runSteps } from './check-ci-steps.mjs';

process.exitCode = runSteps(gated, collected);
