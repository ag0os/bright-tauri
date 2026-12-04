---
component: story-history
covers:
  - src/features/stories/views/StoryHistory.tsx
depends_on: []
tests:
  - src/test/contract/story-history.test.tsx
---

# Story history

Coverage: unknown

## Obligations

### STORY-HISTORY-001 Restoring a snapshot asks first

Clicking Restore on a snapshot asks the writer to confirm. `switch_story_snapshot` runs only after the writer confirms, for the snapshot they chose; Cancel closes the question and restores nothing.

Reason: A restore makes the chosen snapshot the story's text, and at the snapshot limit it deletes the oldest snapshot, so a misclick could look like lost work and does lose history.
Kind: functional
Proof: Test named STORY-HISTORY-001 in `src/test/contract/story-history.test.tsx`.

## Decisions

- [Database-only versioning](../decisions/002-database-only-versioning.md)
