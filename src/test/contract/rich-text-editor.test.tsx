/**
 * Contract tests for the rich-text editor (docs/contracts/rich-text-editor.md).
 */

import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { $getRoot, type LexicalEditor } from 'lexical';
import { describe, expect, it, vi } from 'vitest';
import { RichTextEditor } from '@/editor/RichTextEditor';
import { renderWithProviders } from '@/test/utils';

const oneParagraph = JSON.stringify({
  root: {
    children: [
      {
        children: [
          {
            detail: 0,
            format: 0,
            mode: 'normal',
            style: '',
            text: 'Hello',
            type: 'text',
            version: 1,
          },
        ],
        direction: 'ltr',
        format: '',
        indent: 0,
        type: 'paragraph',
        version: 1,
        textFormat: 0,
        textStyle: '',
      },
    ],
    direction: 'ltr',
    format: '',
    indent: 0,
    type: 'root',
    version: 1,
  },
});

type RootChild = { type: string; listType?: string };

// The first root child of the latest content the editor reported, or undefined
// when it has reported no change yet.
function firstRootChild(onChange: ReturnType<typeof vi.fn>): RootChild | undefined {
  const latest = onChange.mock.lastCall?.[0];
  return latest === undefined ? undefined : JSON.parse(latest).root.children[0];
}

async function renderWithCaretInParagraph() {
  const onChange = vi.fn();
  renderWithProviders(<RichTextEditor initialContent={oneParagraph} onChange={onChange} />);
  const root = (await screen.findByText('Hello')).closest('[contenteditable]') as HTMLElement & {
    __lexicalEditor: LexicalEditor;
  };
  // jsdom has no real selection, so place the caret through Lexical itself.
  await act(async () => {
    root.__lexicalEditor.update(() => {
      $getRoot().getFirstChildOrThrow().selectEnd();
    });
  });
  return { onChange, root };
}

describe('RichTextEditor Contract', () => {
  it('RTE-001 Bullet List turns the current paragraph into a bulleted list and back', async () => {
    const user = userEvent.setup();
    const { onChange, root } = await renderWithCaretInParagraph();

    await user.click(screen.getByRole('button', { name: 'Bullet List' }));
    await waitFor(() => {
      expect(firstRootChild(onChange)).toMatchObject({ type: 'list', listType: 'bullet' });
    });
    expect(root.querySelector('ul')).toHaveTextContent('Hello');

    await user.click(screen.getByRole('button', { name: 'Bullet List' }));
    await waitFor(() => {
      expect(firstRootChild(onChange)).toMatchObject({ type: 'paragraph' });
    });
    expect(root.querySelector('ul')).toBeNull();
  });

  it('RTE-001 Numbered List turns the current paragraph into a numbered list and back', async () => {
    const user = userEvent.setup();
    const { onChange, root } = await renderWithCaretInParagraph();

    await user.click(screen.getByRole('button', { name: 'Numbered List' }));
    await waitFor(() => {
      expect(firstRootChild(onChange)).toMatchObject({ type: 'list', listType: 'number' });
    });
    expect(root.querySelector('ol')).toHaveTextContent('Hello');

    await user.click(screen.getByRole('button', { name: 'Numbered List' }));
    await waitFor(() => {
      expect(firstRootChild(onChange)).toMatchObject({ type: 'paragraph' });
    });
    expect(root.querySelector('ol')).toBeNull();
  });
});
