---
component: containers
covers:
  - src-tauri/src/config/container_kinds.json
  - src-tauri/src/models/container_kind.rs
  - src-tauri/src/services/container_service.rs
  - src-tauri/src/commands/container.rs
  - src-tauri/src/repositories/container.rs
  - src/shared/api/containerKinds.ts
  - src/shared/api/containers.ts
  - src/shared/api/stories.ts
  - src/shared/stores/useContainerKindsStore.ts
  - src/shared/components/ContainerKindIcon.tsx
  - src/shared/components/CreateStoryModal.tsx
  - src/features/containers/components/CreateContainerModal.tsx
  - src/features/containers/views/ContainerSettings.tsx
  - src/features/containers/components/ContainerCard.tsx
  - src/features/containers/views/ContainerView.tsx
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

A work (`novel`: `chapter`; `screenplay`: `scene`) accepts only stories of its part type. Creating a child container inside a work, creating a story of another type inside a work, changing a story inside a work to another type, or changing a container's kind to a work whose existing children violate that rule is refused with a readable error message.

Reason: Treating a work as one cohesive document lets the app offer a single focused add action ("Add chapter" / "Add scene") and excludes invalid nesting such as a novel inside a novel without special-case rules.
Kind: functional
Proof: Tests named `container_kinds_002_*` in `src-tauri/tests/contract/containers.rs`.

### CONTAINER-KINDS-003 A grouping accepts containers of any kind and stories of any type, together

A grouping (`series`, `collection`) accepts child containers of any defined kind (subject to the nesting depth limit) and stories of any story type at the same time, in either order of creation. Leaf protection ("containers or stories, never both") no longer blocks groupings.

Reason: Authors group works, standalone stories, and nested groupings however fits their body of work; the old Git-era leaf-protection rule no longer has a technical basis under Database-Only Versioning.
Kind: functional
Proof: Tests named `container_kinds_003_*` in `src-tauri/tests/contract/containers.rs`.

### CONTAINER-VIEW-001 Inside a work the author has one action to add its part, which creates a part in that work

Inside a work (`novel`, `screenplay`), the container screen offers a single add action named for its part (`"Add chapter"` for a novel, `"Add scene"` for a screenplay) and no `"Add container"` action. Activating it opens the shared story-creation dialog with the container fixed to that work and the story type fixed to its part; creating the part keeps the author on the container screen and shows the new part in the list.

Reason: Works represent one cohesive document made of one kind of part, so a single add action matches how authors think about chapters in a novel or scenes in a screenplay without asking them to pick a type.
Kind: functional
Proof: Tests named `CONTAINER-VIEW-001` in `src/test/contract/containers.test.tsx`.

### CONTAINER-VIEW-002 Inside a grouping the author has "Add story" and "Add container" and sees both lists; a series offers episodes and novels first, and nothing is hidden behind "More"

Inside a grouping (`series`, `collection`), the container screen offers two buttons (`"Add story"` and `"Add container"`) with no dropdown menus on the buttons, and displays child containers and child stories as two lists. `"Add story"` opens the shared story-creation dialog with all eight story types in its Story type field (listing `Episode` first for a series); `"Add container"` opens the container creation dialog with all defined kinds in its Container type field (listing `Novel` first for a series). Nothing is hidden behind `"More"`. Creating either child keeps the author on the container screen and shows the new child.

Reason: Authors group heterogeneous works, stories, and nested groupings together; separate clear actions with full type/kind fields keep both paths direct while surfacing the most common choices first in a series.
Kind: functional
Proof: Tests named `CONTAINER-VIEW-002` in `src/test/contract/containers.test.tsx`.

### CONTAINER-VIEW-003 Moving a story or a container up or down inside a container is kept after a restart

Reordering child containers or child stories inside a container via the move up/down controls persists the updated order in SQLite so reloading the container or restarting the application returns both lists in the updated order.

Reason: `reorder_container_children` previously looked up IDs only in the `containers` table, so reordering chapters or other stories inside a container failed with "Query returned no rows" and rolled back.
Kind: functional
Proof: Backend persistence test named `container_view_003_reordering_containers_and_stories_persists_across_restart` in `src-tauri/tests/contract/containers.rs` and frontend UI test named `CONTAINER-VIEW-003` in `src/test/contract/containers.test.tsx`.

## Decisions

- [Stories inside containers design record](../design/stories-in-containers.md)
- [Clean-slate container and story separation](../decisions/001-clean-slate-migration.md)
