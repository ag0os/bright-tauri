/**
 * StoryEditor saving: autosave timing (5 s after the last change, at most 30 s while
 * typing nonstop) and the window close listener's lifetime. The close behavior itself
 * is Contract, in src/test/contract/story-editor.test.tsx.
 */

import { invoke } from '@tauri-apps/api/core';
import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import { createMockStoryDetail, mockTauriInvoke, renderWithProviders } from '@/test/utils';
import { StoryEditor } from './StoryEditor';

const appWindow = vi.hoisted(() => ({ stopListening: vi.fn() }));

vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    onCloseRequested: async () => appWindow.stopListening,
    destroy: async () => {},
  }),
}));

let edits = 0;

vi.mock('@/editor/RichTextEditor', () => ({
  RichTextEditor: ({ onChange }: { onChange?: (content: string) => void }) => (
    <button
      type="button"
      onClick={() => {
        edits += 1;
        onChange?.(`{"root":{"children":[{"children":[{"text":"Edit ${edits}"}]}]}}`);
      }}
    >
      Type
    </button>
  ),
}));

const story = createMockStoryDetail();

function saveCalls() {
  return vi.mocked(invoke).mock.calls.filter(([command]) => command === 'update_snapshot_content');
}

async function type() {
  await act(async () => {
    screen.getByRole('button', { name: 'Type' }).click();
  });
}

async function wait(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe('StoryEditor saving', () => {
  beforeEach(() => {
    edits = 0;
    appWindow.stopListening.mockReset();
    useNavigationStore.setState({ currentRoute: { screen: 'story-editor', storyId: story.id } });
    mockTauriInvoke('get_story', story);
    mockTauriInvoke('create_story_snapshot', undefined);
    mockTauriInvoke('update_snapshot_content', undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('saves 5 seconds after the last change', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderWithProviders(<StoryEditor />);
    await screen.findByRole('button', { name: 'Type' });

    await type();
    await wait(4900);
    expect(saveCalls()).toHaveLength(0);

    await wait(100);
    expect(saveCalls()).toHaveLength(1);
  });

  it('saves within 30 seconds while changes keep coming', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderWithProviders(<StoryEditor />);
    await screen.findByRole('button', { name: 'Type' });

    for (let second = 0; second < 28; second += 4) {
      await type();
      await wait(4000);
    }
    expect(saveCalls()).toHaveLength(0);

    await type();
    await wait(2000);
    expect(saveCalls()).toHaveLength(1);
  });

  it('stops listening for close requests when the editor unmounts', async () => {
    const { unmount } = renderWithProviders(<StoryEditor />);
    await screen.findByRole('button', { name: 'Type' });
    expect(appWindow.stopListening).not.toHaveBeenCalled();

    unmount();

    await waitFor(() => expect(appWindow.stopListening).toHaveBeenCalledTimes(1));
  });
});
