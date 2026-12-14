---
component: containers
covers:
  - src-tauri/src/config/container_kinds.json
  - src-tauri/src/models/command_error.rs
  - src-tauri/src/models/container_kind.rs
  - src-tauri/src/services/mod.rs
  - src-tauri/src/services/container_service.rs
  - src-tauri/src/services/story_service.rs
  - src-tauri/src/commands/container.rs
  - src-tauri/src/commands/story.rs
  - src-tauri/src/repositories/container.rs
  - src-tauri/src/repositories/story.rs
  - src/shared/api/containerKinds.ts
  - src/shared/api/containers.ts
  - src/shared/api/stories.ts
  - src/shared/stores/useContainerKindsStore.ts
  - src/shared/components/ContainerKindIcon.tsx
  - src/shared/components/CreateStoryModal.tsx
  - src/shared/components/TopBar.tsx
  - src/shared/utils/errorMessage.ts
  - src/features/containers/api/containers.ts
  - src/features/containers/stores/useContainersStore.ts
  - src/features/containers/components/CreateContainerModal.tsx
  - src/features/containers/views/ContainerSettings.tsx
  - src/features/containers/components/ContainerCard.tsx
  - src/features/containers/views/ContainerView.tsx
  - src/features/stories/api/stories.ts
  - src/features/stories/stores/useStoriesStore.ts
  - src/features/stories/views/StoriesList.tsx
depends_on: []
tests:
  - src-tauri/tests/contract/containers.rs
  - src/test/contract/containers.test.tsx
---

# Containers

Coverage: unknown

## Obligations

### CONTAINER-KINDS-001 Kinds come from one definition; screens and backend offer and accept exactly its kinds

Container kinds come from one bundled definition (`novel`, `screenplay`, `series`, `collection`). The backend offers those kinds through `list_container_kinds` and accepts only those kinds on container creation and update; screens read from that same definition and offer exactly its kinds.

Reason: Container kinds were previously repeated as literals across the backend and five frontend files, and `update_container` accepted any string without validation. One definition keeps kinds, their labels, and their rules aligned everywhere.
Kind: functional
Proof: Tests named `container_kinds_001_*` in `src-tauri/tests/contract/containers.rs` and `CONTAINER-KINDS-001` in `src/test/contract/containers.test.tsx`.

### CONTAINER-KINDS-002 A work accepts only its part; anything else is refused with a reason the author can read

A work (`novel`: `chapter`; `screenplay`: `scene`) accepts only stories of its part type. Creating a child container inside a work, creating a story of another type inside a work, changing a story inside a work to another type, or changing a container's kind to a work whose existing children violate that rule is refused with a plain author-readable reason. Saving an existing container or story without changing its kind or story type is allowed even for older rows that predate the work rule. When something fails that is not a refusal written for the author, the author sees the general sentence for the action. Known limitation: the story versions screen still shows raw technical text, and the container screen shows "Container not found" for any failure to load the container; both are fixed later, not in this pull request.

Reason: Treating a work as one cohesive document lets the app offer a single focused add action ("Add chapter" / "Add scene") and excludes invalid nesting such as a novel inside a novel without special-case rules.
Kind: functional
Proof: Tests named `container_kinds_002_*` in `src-tauri/tests/contract/containers.rs` and `CONTAINER-KINDS-002` in `src/test/contract/containers.test.tsx`.

### CONTAINER-KINDS-003 A grouping accepts containers of any kind and stories of any type, together

A grouping (`series`, `collection`) accepts child containers of any defined kind (up to the nesting depth limit of 10) and stories of any story type at the same time, in either order of creation. Leaf protection ("containers or stories, never both") no longer blocks groupings.

Reason: Authors group works, standalone stories, and nested groupings however fits their body of work; the old Git-era leaf-protection rule no longer has a technical basis under Database-Only Versioning.
Kind: functional
Proof: Tests named `container_kinds_003_*` in `src-tauri/tests/contract/containers.rs`.

### CONTAINER-VIEW-001 Inside a work the author has one action to add its part, which creates a part in that work

Inside a work (`novel`, `screenplay`), the container screen offers only the add action named for its part (`"Add chapter"` for a novel, `"Add scene"` for a screenplay), shown in the header and repeated in the empty state when the work has no parts, with no `"Add container"` or `"Add story"` action. Activating it opens the shared story-creation dialog with the container fixed to that work and the story type fixed to its part; creating the part requires a title, does not require a description, keeps the author on the container screen, and shows the new part in the list. Selecting a part opens it in the editor. A part created inside a work always belongs to the work's universe, and switching universes in the top bar while viewing a work navigates to the new universe's stories list.

Reason: Works represent one cohesive document made of one kind of part, so a single add action matches how authors think about chapters in a novel or scenes in a screenplay without asking them to pick a type.
Kind: functional
Proof: Tests named `CONTAINER-VIEW-001` in `src/test/contract/containers.test.tsx` and `container_view_001_002_*` in `src-tauri/tests/contract/containers.rs`.

### CONTAINER-VIEW-002 Inside a grouping the author has "Add story" and "Add container" and sees both lists; a series offers episodes and novels first, and nothing is hidden behind "More"

Inside a grouping (`series`, `collection`), the container screen offers `"Add story"` and `"Add container"` buttons (shown in the header and repeated in the empty state when the grouping has no children, with no dropdown menus on the buttons) and displays child containers and child stories as two lists, containers first and stories second. `"Add story"` opens the shared story-creation dialog with all eight story types in its Story type field (listing and preselecting `Episode` first for a series); `"Add container"` opens the container creation dialog with all defined kinds in its Container type field (listing and preselecting `Novel` first for a series). Nothing is hidden behind `"More"`. Creating either child does not require a description, keeps the author on the container screen, and shows the new child. Selecting a child story opens it in the editor. Any child container or story created inside a grouping always belongs to the grouping's universe, and switching universes in the top bar while viewing a grouping navigates to the new universe's stories list.

Reason: Authors group heterogeneous works, stories, and nested groupings together; separate clear actions with full type/kind fields keep both paths direct while surfacing the most common choices first in a series.
Kind: functional
Proof: Tests named `CONTAINER-VIEW-002` in `src/test/contract/containers.test.tsx` and `container_view_001_002_*` in `src-tauri/tests/contract/containers.rs`.

### CONTAINER-VIEW-003 Moving a story or a container up or down inside a container is kept after a restart

Reordering child containers or child stories inside a container via the move up/down controls persists the updated order in SQLite so reloading the container or restarting the application returns both lists in the updated order. Newly added child containers (when order is omitted) and newly added stories inside a container append at the end of their list rather than displacing earlier reordered items.

Reason: `reorder_container_children` previously looked up IDs only in the `containers` table, so reordering chapters or other stories inside a container failed with "Query returned no rows" and rolled back.
Kind: functional
Proof: Backend persistence test named `container_view_003_reordering_containers_and_stories_persists_across_restart` in `src-tauri/tests/contract/containers.rs` and frontend UI test named `CONTAINER-VIEW-003` in `src/test/contract/containers.test.tsx`.

## Public surface

### Tauri commands

- `list_container_kinds() -> ContainerKind[]`: returns the bundled container kinds (`novel`, `screenplay`, `series`, `collection`) with their category, icon, part metadata, and preferred child types.
- `create_container(input: CreateContainerInput) -> Result<Container, CommandError>`: creates a container of a defined kind; refuses empty or whitespace-only titles, titles over 255 bytes, unknown kinds, child containers inside works, and nesting past depth 10 with `CommandError::Refusal` (shown verbatim). Technical failures inside the command return `CommandError::Internal`, while an argument Tauri rejects before the command runs arrives as a plain string (not `CommandError`); in both cases screens show the action's general error message. When `parentContainerId` is set, the child inherits its parent's universe and, when `order` is omitted, appends after existing sibling containers.
- `get_container(id: string) -> Result<Container, String>`: returns one container by ID.
- `list_containers(universeId: string) -> Result<Container[], String>`: lists containers in a universe.
- `list_container_children(containerId: string) -> Result<ContainerChildren, String>`: returns `{ containers: Container[], stories: StorySummary[] }` ordered by each table's `"order"` column.
- `update_container(id: string, input: UpdateContainerInput) -> Result<Container, CommandError>`: updates container fields; validates `containerType` against defined kinds and refuses kind changes whose existing children would violate the target work's part rule with `CommandError::Refusal` (saving without changing `containerType` is allowed). Technical failures inside the command return `CommandError::Internal`, while an argument Tauri rejects before the command runs arrives as a plain string (not `CommandError`); in both cases screens show the action's general error message.
- `delete_container(id: string) -> Result<string[], String>`: deletes a container and its descendants, returning deleted container IDs.
- `reorder_container_children(parentId: string, childIds: string[]) -> Result<void, String>`: given every child ID of `parentId` once, persists sequential 0-based `"order"` values for both child containers and child stories of `parentId` in one transaction, rolling back if any ID is missing or belongs to another parent.
- Story commands governed by container rules:
  - `create_story(input: CreateStoryInput) -> Result<StoryDetail, CommandError>`: defaults `storyType` to the work's part when omitted inside a work; refuses disallowed story types inside a work with `CommandError::Refusal`; technical failures inside the command return `CommandError::Internal`, while an argument Tauri rejects before the command runs arrives as a plain string (not `CommandError`), and screens show the action's general error message; when `containerId` is set, inherits the parent container's universe and appends using sequential `"order"`.
  - `update_story(id: string, input: UpdateStoryInput) -> Result<Story, CommandError>`: refuses changing `storyType` to a disallowed type for a story inside a work with `CommandError::Refusal`; technical failures inside the command return `CommandError::Internal`, while an argument Tauri rejects before the command runs arrives as a plain string (not `CommandError`), and screens show the action's general error message.

### Screen entry points

- Route `{ screen: 'container-view'; containerId: string }`: opens a container screen displaying work actions (`"Add chapter"` / `"Add scene"`) or grouping actions (`"Add story"` and `"Add container"`), ordered child lists with move up/down controls, and navigation into child containers, stories, and container settings. Switching the active universe in the top bar navigates to `{ screen: 'stories-list' }` for the new universe.
- Route `{ screen: 'container-settings'; containerId: string }`: edits container title, non-empty description (known limitation: clearing a description does not persist; not fixed in this pull request), and kind (drawn from `list_container_kinds`).
- Creation dialogs entered from `{ screen: 'stories-list' }` (`"New Container"`, `"New Story"`, and `"Create Your First Story"` when empty) and `{ screen: 'container-view' }` (`"Add chapter"`, `"Add scene"`, `"Add story"`, `"Add container"`). Creating from inside a container stays on `{ screen: 'container-view'; containerId }`.

### Persisted data and shared types

- SQLite `containers` table: `id TEXT`, `universe_id TEXT`, `parent_container_id TEXT`, `container_type TEXT` (one of the defined kind IDs), `title TEXT`, `description TEXT`, `"order" INTEGER`, `created_at TEXT`, `updated_at TEXT`.
- SQLite `stories` table: `container_id TEXT` (nullable FK to `containers.id`), `story_type TEXT` (one of `chapter`, `scene`, `short-story`, `episode`, `poem`, `outline`, `treatment`, `script`), `"order" INTEGER`. Schema migration v3 renames stored `'screenplay'` values in `stories.story_type` to `'script'`.
- Generated TypeScript types: `CommandError` (`{ kind: 'refusal'; message: string } | { kind: 'internal'; message: string }`, returned by the four refusable commands; Tauri argument rejections still arrive as plain strings), `ContainerKind`, `ContainerKindCategory` (`'work' | 'grouping'`), `Container`, `ContainerChildren`, `CreateContainerInput`, `UpdateContainerInput`, and `StoryType`.

## Decisions

- [Stories inside containers design record](../design/stories-in-containers.md)
- [Clean-slate container and story separation](../decisions/001-clean-slate-migration.md)
