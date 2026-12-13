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

### STORY-SETTINGS-001 The Story Type field offers valid story types, restricted to the work's part when inside a work

The Story Type field offers chapter, scene, short story, episode, poem, outline, treatment and script (the backend's `StoryType` values, with script in place of screenplay) and no container type (novel, screenplay, series, collection). For a story inside a work (`novel` or `screenplay`), the field offers only the work's part (`chapter` for a novel, `scene` for a screenplay), except that for an older story inside a work whose saved type differs from the work's part, the field opens on that saved type and also offers the work's part so saving without changing the type or correcting it to the work's part both match what the field shows. When loading the parent container or container kinds fails, the field is disabled and shows only the story's saved type. It opens on the story's saved type.

Reason: The backend rejects unknown story types and rejects changing a story inside a work to any type other than the work's part, so offering disallowed values would fail the whole save.
Kind: functional
Proof: Tests named STORY-SETTINGS-001 in `src/test/contract/story-settings.test.tsx`.

## Decisions

- [Stories inside containers design record](../design/stories-in-containers.md)
