---
component: story-settings
covers:
  - src/features/stories/views/StorySettings.tsx
depends_on: []
tests:
  - src/test/contract/story-settings.test.tsx
---

# Story settings

Coverage: unknown

## Obligations

### STORY-SETTINGS-001 The Story Type field offers exactly the backend's story types

The Story Type field offers chapter, scene, short story, episode, poem, outline, treatment and screenplay, the backend's `StoryType` values, and no container type (novel, series, collection). It opens on the story's saved type.

Reason: The backend rejects any other value, so choosing a container type failed the whole save, including the title, description and target edits made with it.
Kind: functional
Proof: Test named STORY-SETTINGS-001 in `src/test/contract/story-settings.test.tsx`.
