/**
 * Contract tests for the Story Editor (docs/contracts/story-editor.md).
 */

import { invoke } from '@tauri-apps/api/core';
import type { CloseRequestedEvent } from '@tauri-apps/api/window';
import { act, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StoryEditor } from '@/features/stories/views/StoryEditor';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import { useToastStore } from '@/shared/stores/useToastStore';
import { createMockStoryDetail, mockTauriInvoke, renderWithProviders } from '@/test/utils';

const appWindow = vi.hoisted(() => ({
  closeHandler: undefined as ((event: CloseRequestedEvent) => Promise<void>) | undefined,
  destroy: vi.fn(),
}));

vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    onCloseRequested: async (handler: (event: CloseRequestedEvent) => Promise<void>) => {
      appWindow.closeHandler = handler;
      return () => {};
    },
    destroy: appWindow.destroy,
  }),
}));

const draft = (text: string) => `{"root":{"children":[{"children":[{"text":"${text}"}]}]}}`;

vi.mock('@/editor/RichTextEditor', () => ({
  RichTextEditor: ({ onChange }: { onChange?: (content: string) => void }) => (
    <div>
      <button type="button" onClick={() => onChange?.(draft('The storm came'))}>
        Write first draft
      </button>
      <button type="button" onClick={() => onChange?.(draft('The storm came at dusk'))}>
        Write second draft
      </button>
    </div>
  ),
}));

const story = createMockStoryDetail({
  activeSnapshot: {
    id: 'snapshot-1',
    versionId: 'version-1',
    content: draft('Opening'),
    createdAt: '2024-01-01T00:00:00Z',
  },
});

function deferredSaves() {
  const saves: Array<{ resolve: () => void; reject: (error: Error) => void }> = [];
  mockTauriInvoke(
    'update_snapshot_content',
    () =>
      new Promise<void>((resolve, reject) => {
        saves.push({ resolve, reject });
      }),
  );
  return saves;
}

function saveCalls() {
  return vi.mocked(invoke).mock.calls.filter(([command]) => command === 'update_snapshot_content');
}

async function openEditor() {
  renderWithProviders(<StoryEditor />);
  await screen.findByRole('button', { name: 'Write first draft' });
}

async function write(name: string) {
  await act(async () => {
    screen.getByRole('button', { name }).click();
  });
}

function startClose() {
  const handler = appWindow.closeHandler;
  if (!handler) throw new Error('No close handler is registered');
  const event = { preventDefault: vi.fn() };
  const closing = handler(event as unknown as CloseRequestedEvent);
  return { event, closing };
}

async function requestClose() {
  const { event, closing } = startClose();
  await act(async () => {
    await closing;
  });
  return event;
}

// Failed saves log to the console by design; keep the test output readable.
const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

describe('StoryEditor Contract', () => {
  beforeEach(() => {
    appWindow.closeHandler = undefined;
    appWindow.destroy.mockReset();
    useToastStore.setState({ toasts: [] });
    useNavigationStore.setState({ currentRoute: { screen: 'story-editor', storyId: story.id } });
    mockTauriInvoke('get_story', story);
    mockTauriInvoke('create_story_snapshot', undefined);
    mockTauriInvoke('update_snapshot_content', undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    consoleError.mockClear();
  });

  it('EDITOR-001 a close request writes the latest content, and the write finishes before the window is destroyed', async () => {
    let finishSave: (() => void) | undefined;
    mockTauriInvoke(
      'update_snapshot_content',
      () =>
        new Promise<void>((resolve) => {
          finishSave = resolve;
        }),
    );
    await openEditor();
    await write('Write first draft');
    await write('Write second draft');

    const { event, closing } = startClose();
    await vi.waitFor(() => expect(saveCalls()).toHaveLength(1));

    expect(saveCalls()[0][1]).toEqual({
      storyId: story.id,
      content: draft('The storm came at dusk'),
      wordCount: 5,
    });
    expect(appWindow.destroy).not.toHaveBeenCalled();

    await act(async () => {
      finishSave?.();
      await closing;
    });

    expect(appWindow.destroy).toHaveBeenCalledTimes(1);
    expect(event.preventDefault).toHaveBeenCalled();
  });

  it('EDITOR-001 with nothing newer than the last save, the window closes without writing', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await openEditor();
    await write('Write first draft');
    // The autosave 5 s after the change writes the text
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(saveCalls()).toHaveLength(1);

    await requestClose();

    expect(saveCalls()).toHaveLength(1);
    expect(appWindow.destroy).toHaveBeenCalledTimes(1);
  });

  it('EDITOR-002 a failed final save keeps the window open once and shows the error; the next close closes without saving', async () => {
    mockTauriInvoke('update_snapshot_content', () => {
      throw new Error('disk full');
    });
    await openEditor();
    await write('Write first draft');

    await requestClose();

    expect(saveCalls()).toHaveLength(1);
    expect(appWindow.destroy).not.toHaveBeenCalled();
    expect(screen.getByText('Error saving')).toBeInTheDocument();
    expect(useToastStore.getState().toasts).toEqual([
      expect.objectContaining({
        type: 'error',
        message: "Your latest changes couldn't be saved. Close again to leave without them.",
      }),
    ]);

    await requestClose();

    expect(saveCalls()).toHaveLength(1);
    expect(appWindow.destroy).toHaveBeenCalledTimes(1);
  });

  it('EDITOR-002 after a later save succeeds, closing saves first again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockTauriInvoke('update_snapshot_content', () => {
      throw new Error('disk full');
    });
    await openEditor();
    await write('Write first draft');
    await requestClose();
    expect(appWindow.destroy).not.toHaveBeenCalled();

    mockTauriInvoke('update_snapshot_content', undefined);
    await write('Write second draft');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(saveCalls()).toHaveLength(2);
    expect(screen.getByText('Saved')).toBeInTheDocument();

    await write('Write first draft');
    await requestClose();

    expect(saveCalls()).toHaveLength(3);
    expect(saveCalls()[2][1]).toEqual(
      expect.objectContaining({ content: draft('The storm came') }),
    );
    expect(appWindow.destroy).toHaveBeenCalledTimes(1);
  });

  it('EDITOR-001 opening a story and closing it without edits writes nothing', async () => {
    await openEditor();

    await requestClose();

    expect(saveCalls()).toHaveLength(0);
    expect(appWindow.destroy).toHaveBeenCalledTimes(1);
  });

  it('EDITOR-001 a close during an autosave waits for it, then writes the newer text before the window is destroyed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const saves = deferredSaves();
    await openEditor();
    await write('Write first draft');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(saveCalls()).toHaveLength(1);

    await write('Write second draft');
    const { closing } = startClose();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(saveCalls()).toHaveLength(1);

    await act(async () => {
      saves[0].resolve();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(saveCalls()).toHaveLength(2);
    expect(saveCalls()[1][1]).toEqual(
      expect.objectContaining({ content: draft('The storm came at dusk') }),
    );
    expect(appWindow.destroy).not.toHaveBeenCalled();

    await act(async () => {
      saves[1].resolve();
      await closing;
    });
    expect(appWindow.destroy).toHaveBeenCalledTimes(1);
  });

  it('EDITOR-001 text written while the save on close runs is saved too before the window is destroyed', async () => {
    const saves = deferredSaves();
    await openEditor();
    await write('Write first draft');

    const { closing } = startClose();
    await vi.waitFor(() => expect(saveCalls()).toHaveLength(1));
    await write('Write second draft');
    await act(async () => {
      saves[0].resolve();
    });

    await vi.waitFor(() => expect(saveCalls()).toHaveLength(2));
    expect(saveCalls()[1][1]).toEqual(
      expect.objectContaining({ content: draft('The storm came at dusk') }),
    );
    expect(appWindow.destroy).not.toHaveBeenCalled();
    await act(async () => {
      saves[1].resolve();
      await closing;
    });
    expect(appWindow.destroy).toHaveBeenCalledTimes(1);
  });

  it('EDITOR-002 a close request while the save on close is still running closes at once', async () => {
    const saves = deferredSaves();
    await openEditor();
    await write('Write first draft');

    const first = startClose();
    await vi.waitFor(() => expect(saveCalls()).toHaveLength(1));

    await requestClose();

    expect(appWindow.destroy).toHaveBeenCalledTimes(1);
    expect(saveCalls()).toHaveLength(1);

    await act(async () => {
      saves[0].reject(new Error('disk full'));
      await first.closing;
    });

    expect(appWindow.destroy).toHaveBeenCalledTimes(1);
    expect(saveCalls()).toHaveLength(1);
    expect(useToastStore.getState().toasts).toEqual([]);
  });

  it('EDITOR-002 after switching to another story, closing saves first again', async () => {
    mockTauriInvoke('update_snapshot_content', () => {
      throw new Error('disk full');
    });
    await openEditor();
    await write('Write first draft');
    await requestClose();
    expect(appWindow.destroy).not.toHaveBeenCalled();

    await act(async () => {
      useNavigationStore.setState({ currentRoute: { screen: 'story-editor', storyId: 'story-2' } });
    });
    await vi.waitFor(() =>
      expect(vi.mocked(invoke).mock.calls.filter(([c]) => c === 'get_story')).toHaveLength(2),
    );
    await screen.findByRole('button', { name: 'Write second draft' });
    await write('Write second draft');

    await requestClose();

    expect(saveCalls()).toHaveLength(2);
    expect(saveCalls()[1][1]).toEqual(expect.objectContaining({ storyId: 'story-2' }));
    expect(appWindow.destroy).not.toHaveBeenCalled();
  });
});
