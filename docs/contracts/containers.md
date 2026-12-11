---
component: containers
covers:
  - src-tauri/src/config/container_kinds.json
  - src-tauri/src/models/container_kind.rs
  - src-tauri/src/services/container_service.rs
  - src-tauri/src/commands/container.rs
  - src-tauri/src/repositories/container.rs
depends_on: []
tests:
  - src-tauri/tests/contract/containers.rs
---

# Containers

Coverage: unknown

## Obligations

### CONTAINER-KINDS-001 Kinds come from one definition; screens and backend offer and accept exactly its kinds

Container kinds come from one bundled definition (`novel`, `screenplay`, `series`, `collection`). The backend offers those kinds through `list_container_kinds` and accepts only those kinds on container creation and update; screens read from that same definition (frontend proof added in Step 6).

Reason: Container kinds were previously repeated as literals across the backend and five frontend files, and `update_container` accepted any string without validation. One definition keeps kinds, their labels, and their rules aligned everywhere.
Kind: functional
Proof: Tests named `container_kinds_001_*` in `src-tauri/tests/contract/containers.rs`.

## Decisions

- [Stories inside containers design record](../design/stories-in-containers.md)
- [Clean-slate container and story separation](../decisions/001-clean-slate-migration.md)
