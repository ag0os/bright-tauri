---
component: create-story-modal
covers:
  - src/features/stories/components/CreateStoryModal.tsx
depends_on: []
tests:
  - src/test/contract/create-story-modal.test.tsx
---

# Create story modal

Coverage: unknown

## Obligations

### CREATE-STORY-001 The Container field offers Standalone and only leaf containers of the current universe

The Container field offers "Standalone (no container)" and the containers of the current universe that have no child containers. A container with child containers, or one from another universe, is not offered.

Reason: The backend rejects a story in a container with child containers (leaf protection), and the modal showed only "Failed to create story" with no reason. The containers store reloads only when empty, so another universe's containers could be offered too.
Kind: functional
Proof: Test named CREATE-STORY-001 in `src/test/contract/create-story-modal.test.tsx`.
