---
component: rich-text-editor
covers:
  - src/editor/
depends_on: []
tests:
  - src/test/contract/rich-text-editor.test.tsx
---

# Rich-text editor

Coverage: unknown

## Obligations

### RTE-001 The list buttons turn the current paragraph into a list and back

Clicking "Bullet List" turns the paragraph holding the caret into a bulleted list item, and "Numbered List" into a numbered one; clicking the same button again turns it back into a paragraph. The change reaches the content the editor reports to its `onChange`.

Reason: The toolbar offers both buttons; without a list command handler they did nothing, so a writer could not make a list.
Kind: functional
Proof: Tests named RTE-001 in `src/test/contract/rich-text-editor.test.tsx`.
