# AGENTS.md

Guidance for AI coding agents working in this repository.

## Project

**bright-tauri** — a Tauri v2 desktop app for writers and creators to develop series of books, scripts, and stories. Writers build a **universe** (characters, locations, vehicles, custom elements) that provides context for AI-assisted writing, voice dictation, and a rich-text editor.

**Current phase**: the core writing loop works end to end: universes, containers, stories, the Lexical editor with autosave, named versions, snapshot history with restore, elements with templates, settings, and the Ink & Paper design system. Diff/compare is still a stub.

**Roadmap to v1**:
- **M1** — data safety and correctness bugs.
- **M2** — close the CRUD gaps (universe edit/delete, story status, stories inside containers, element relationships).
- **M3** — writing experience (editor sidebars, word targets, focus mode, shortcuts).
- **M4** — versioning polish, including snapshot preview and diff/compare.
- **M5** — packaging and export.

AI assistance and voice dictation come after v1; neither has code yet.

See `docs/ui-navigation.md` for product direction and `docs/decisions/` for ADRs. `docs/implementation-plan.md` is historical (its Phase 1 is done).

## Stack

- **Frontend**: React 19 + TypeScript (~5.8), Vite 7, Zustand, Lexical editor, Phosphor icons, custom token-first design system, Storybook
- **Backend**: Rust (Tauri 2), SQLite via `rusqlite` (bundled), `ts-rs` for auto-generated TS types, `uuid`, `chrono`
- **Testing**: Vitest + React Testing Library + jsdom; Playwright available

## Commands

```bash
npm run tauri dev          # full app with hot reload
npm run dev                # frontend only (UI iteration)
npm run storybook          # component workbench at :6006
npm run build              # tsc + vite build
npm run tauri build        # native executable

npm test                   # vitest watch
npm run test:run           # vitest once (CI)
npm run test:coverage      # coverage report
npm run ci                 # shared local and CI checks, including generated type drift
npm run mutation           # full local TypeScript mutation report
npm run check:mutation     # changed-subject TypeScript floor against BASE (origin/main)
npm run check:health       # knip + dependency-cruiser floors against BASE
npm run check:rust-mutation # changed-file cargo-mutants floor against BASE
npm run mutation:rust      # full local cargo-mutants report (install 27.1.0 first)
npx tsc                    # typecheck only

npm run lint               # Biome lint + format check (frontend)
npm run lint:fix           # Biome auto-fix + format
npm run lint:rust          # cargo fmt --check + cargo clippy -D warnings
npm run lint:rust:fix      # cargo fmt + cargo clippy --fix
npm run lint:all           # frontend + Rust lint in one shot

cd src-tauri && cargo test --lib   # runs Rust tests AND regenerates src/types/*.ts via ts-rs
```

## Architecture

### Frontend layout (`src/`)
- `features/{universe,containers,stories,elements,settings}` — feature-first modules
- `shared/navigation/` — route registry and screen routing (Zustand route stack)
- `design-system/{tokens,organisms,templates,stories}` — token-first design system (see `docs/design-system.md`)
- `editor/` — Lexical-based editor
- `shared/` (components, hooks, stores, config), `test/`, `test-utils/`
- `types/` — **auto-generated from Rust via ts-rs. Do not edit.**

### Backend layout (`src-tauri/src/`)
- `commands/` — `#[tauri::command]` handlers exposed to the frontend
- `models/` — domain entities (annotated with `#[derive(TS)]` for type export)
- `repositories/` — CRUD + transactions
- `services/` — domain logic
- `db/` — SQLite setup + migrations
- `lib.rs` — registers commands in `invoke_handler(tauri::generate_handler![...])`

### Domain model

**Container / Story separation** — the core architectural decision:

- **Container** (`models/container.rs`, `config/container_kinds.json`): organizational entity whose kinds come from one bundled definition (`novel`, `screenplay`, `series`, `collection`) served via `list_container_kinds`. Works (`novel`: `chapter`, `screenplay`: `scene`) hold only stories of their part type. Groupings (`series`, `collection`) hold child containers of any kind and stories of any type together.
- **Story** (`models/story.rs`): content entity. Types: `chapter`, `scene`, `short-story`, `episode`, `poem`, `outline`, `treatment`, `script`. Stories never contain other stories.

**Database-Only Versioning (DBV)** — see `docs/decisions/002-database-only-versioning.md`:
- `StoryVersion` — named alternate versions (e.g., "Alternate Ending") with independent content
- `StorySnapshot` — automatic save points per version for history/undo, created on a character-count threshold or when leaving the editor

### Element templates (`src/shared/config/element-templates.json`)

Core fields `name`, `description`, `details` exist for every element. Templates (Character, Location, Vehicle, Item, Organization, Creature, Event, Concept) are **suggestions, not requirements** — writers pick, skip, or extend attributes freely.

## Working conventions

### UI philosophy: minimalism over feature density

This is a focused writing app. Prefer multiple clean, focused screens over one bloated view.

- Each view has a single, clear purpose.
- Use navigation to separate concerns (editor / settings / history as separate screens).
- Progressive disclosure — reveal complexity only when needed.
- When in doubt, split into a new screen.

✅ Separate screens for editor, settings, history, diff viewer.
❌ Tabs or side panels cramming multiple features into one screen.

### Design system

- Token-first, CSS custom properties, WCAG AA. Do not introduce external component libraries.
- The system is **Ink & Paper**: warm ink + marigold, Newsreader + Geist, Phosphor regular weight, flat cards with hairline borders.
- **For any UI/CSS/component work, load `/skill:ink-and-paper` first** — it has the native token table, iconography policy, editor reading values, and alias-retirement status.
- Full reference: `docs/design-system.md`. Exported source of truth: `docs/design-reference/`.

### Adding a Tauri command

1. Define `#[tauri::command]` function in the appropriate `src-tauri/src/commands/*` module.
2. Register it in `generate_handler![...]` in `src-tauri/src/lib.rs`.
3. Invoke from the frontend via `@tauri-apps/api/core` `invoke("name", { args })`.
4. If return/arg types are new, annotate the Rust struct with `#[derive(TS)] #[ts(export, export_to = "../../src/types/")]` and run `cd src-tauri && cargo test --lib` to regenerate TS types.

### Adding a Tauri plugin

1. Add to `src-tauri/Cargo.toml` and register with `.plugin(name::init())` in the builder chain in `lib.rs`.
2. Add the matching `@tauri-apps/plugin-*` npm package if the plugin needs a JS side.

### Testing

- Use `renderWithProviders` from `src/test/utils.tsx` and the `mockTauriInvoke` helper for Tauri calls.
- Query by role / label / text, not by class or test id.
- Prefer `findBy*` and `waitFor` for async UI.
- Vitest config: `vitest.config.ts`. Setup + Tauri mocks: `src/test/setup.ts`.
- Example tests: `src/App.test.tsx`, `src/design-system/tokens/atoms/button/Button.test.tsx`.

### The Contract and the checks

Each component's obligations live in `docs/contracts/<component>.md`: an id, a statement, a reason, and its proof (a test named by the id, in `src/test/contract/` for the frontend or `src-tauri/tests/contract/` for the backend, or recorded PR evidence). A component with no Contract file has no Contract; claim no coverage for it. **A PR that adds or changes behavior updates the component's Contract in the same PR.** Decisions and their derivations are in `docs/decisions/`; the Contract points to them and never repeats them.

A bug goes into the Contract first: add the missing obligation, write its test red against the unfixed code (the unfixed code is the mutant that matches the bug, so red is the proof the test kills it), then fix the code, then run `npm run mutation` where the fix is TypeScript and check that no mutant survives or goes uncovered on the lines you fixed, then run `npm run ci`. Label that PR `fix:` if the bug is live in a released build, naming the obligation id. Everything else is `refine:`.

Before you say done, run `npm run ci`: it is the same set CI runs, and a check that could not run is a gap to name, never a pass. TypeScript mutation fails on survivors or uncovered mutants added against the merge base with `BASE` (default `origin/main`); Rust mutation uses cargo-mutants 27.1.0 and Rust 1.99.0 and fails on new missed mutants. Removed or renamed subjects, inconclusive results, and changed paths the floors cannot select (non-ASCII or unusual characters, dot segments, `.mts`/`.js`-family app modules) fail closed. Changed TypeScript tests select their direct and transitive app imports, resolved with dependency-cruiser in base and tip, including deleted tests. Shared `src/test/` infrastructure, `vitest.config.*`, `stryker.config.*`, `scripts/check-floor.mjs`, `scripts/check-vitest-entries.mjs`, and `src/test-utils/` files that a Vitest entry (as Vitest itself loads its config) reaches select all TypeScript subjects; package manifests and unrelated gate scripts do not. Rust separate test modules, external tests, Cargo manifests, build setup and `.cargo/` select all Rust sources; embedded tests select their containing source. Both Rust runs use the owned tip `.cargo/mutants.toml`. Added source suppression directives fail; allowed suppressions live only in owned `stryker.config.mjs` or `src-tauri/.cargo/mutants.toml`. Ignored TypeScript mutants are findings. CI runs type, lint and tests before the health, Rust mutation and TypeScript mutation floors, called by path. The single workflow job has a 150-minute timeout, allowing headroom beyond the recorded 56-minute hosted checks step for full Rust selection. See `docs/checks.md` for selection details and open policies. Knip and dependency-cruiser fail only on new findings against the same merge base. Do not edit a baseline to pass. Keep mutation and CI runs serial. Full shared-infrastructure runs can exceed the ten-minute target; no subjects are dropped. Weekly full TypeScript reports retain the survivor snapshot. See `docs/checks.md` for identity rules, retained evidence, costs and limits.

## Warnings

- **Never hand-edit `src/types/*.ts`** — generated by ts-rs.
- **Work part rules**: a work (`novel`, `screenplay`) holds only stories of its part type (`chapter` or `scene`), never child containers or other story types; changing a container's kind to a work fails if existing children would violate that rule. Groupings (`series`, `collection`) hold containers and stories together (leaf protection was dropped for groupings).
- **Schema changes**: the Container/Story split required a clean-slate DB drop. Future schema changes should add a proper migration in `src-tauri/src/db/migrations.rs`.
- **Crate name quirk**: the Rust library crate is `bright_tauri_lib` (the `_lib` suffix avoids a Windows conflict — see `src-tauri/Cargo.toml`).
- Dev server is pinned to `http://localhost:1420` (`tauri.conf.json`).

## Key docs

- `docs/design-system.md` — design system reference
- `docs/design-reference/` — Ink & Paper source of truth (tokens, preview HTML, voice). Read-only; do not edit.
- `docs/decisions/002-database-only-versioning.md` — DBV rationale
- `docs/ui-navigation.md`, `docs/implementation-plan.md`
