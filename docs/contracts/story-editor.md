---
component: story-editor
covers:
  - src/features/stories/views/StoryEditor.tsx
  - src/features/stories/hooks/useAutoSave.ts
  - src-tauri/src/menu.rs
depends_on: []
tests:
  - src/test/contract/story-editor.test.tsx
---

# Story editor

Coverage: unknown

## Obligations

### EDITOR-001 Closing the window saves the latest text first

When the window is asked to close while the editor holds content newer than the last save, the latest content is written with `update_snapshot_content`, and the write has finished before the window is destroyed. With nothing newer than the last save, the window closes without writing.

Reason: Closing the window does not unmount the editor, so neither the debounced autosave nor the on-leave snapshot runs; without this, everything typed since the last autosave is lost on close.
Kind: functional
Proof: Tests named EDITOR-001 in `src/test/contract/story-editor.test.tsx`.

### EDITOR-002 A failed final save never leaves the window unable to close

If the save on a close request fails, the window stays open once and the writer sees the save error. The next close request closes the window without saving again, unless a later save has succeeded in the meantime, in which case closing saves first again as in EDITOR-001. Whatever happens, the close handler either destroys the window or leaves it open for exactly this one failed save.

Reason: A close handler that waits on a save can trap the window open if the save fails or throws; the writer must be told the text is unsaved, and must still be able to leave.
Kind: functional
Proof: Tests named EDITOR-002 in `src/test/contract/story-editor.test.tsx`.

### EDITOR-003 Quit from the app menu goes through the same save

On macOS, Quit in the app menu (Cmd+Q) closes the main window through the same close request, so EDITOR-001 and EDITOR-002 apply to quitting as well.

Reason: macOS's built-in Quit terminates the app without a close request, so it would skip the save; on macOS Cmd+Q is the usual way to leave an app.
Kind: functional
Proof: Recorded PR evidence from `npm run tauri dev` (open a story, type, press Cmd+Q within 5 seconds, reopen, the text is there). Not yet recorded. Supporting evidence only: the unit tests of `menu_action` in `src-tauri/src/menu.rs`.

## Decisions

- [Database-only versioning](../decisions/002-database-only-versioning.md)
