---
component: create-story-modal
covers:
  - src/shared/components/CreateStoryModal.tsx
  - src/features/stories/views/StoriesList.tsx
depends_on: []
tests:
  - src/test/contract/create-story-modal.test.tsx
---

# Create story modal

Coverage: unknown

## Obligations

### CREATE-STORY-001 The Container field offers Standalone and the containers of the current universe that can hold the chosen story type

The Container field offers "Standalone (no container)" and the containers of the current universe that can hold the chosen story type: every grouping (`series`, `collection`, including groupings that already have child containers), and a work (`novel`, `screenplay`) only when the chosen story type matches its part (`chapter` for a novel, `scene` for a screenplay). Containers from another universe, and works whose part does not match the chosen story type, are not offered. When no universe is selected, or before container kinds finish loading, only "Standalone (no container)" is offered.

Reason: Groupings accept containers and stories together, while works hold only their part type and the backend refuses anything else. Offering only compatible containers of the current universe prevents invalid selections and stale cross-universe lists.
Kind: functional
Proof: Tests named CREATE-STORY-001 in `src/test/contract/create-story-modal.test.tsx`.

## Decisions

- [Stories inside containers design record](../design/stories-in-containers.md)
