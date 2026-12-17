/**
 * StoryEditor close handler: it stays able to close the window when the save on close
 * throws or destroying the window fails (docs/contracts/story-editor.md, EDITOR-002).
 * The save itself is stubbed here so it can throw; the saving behavior is covered in
 * StoryEditor.saving.test.tsx and the Contract tests.
 */

import type { CloseRequestedEvent } from '@tauri-apps/api/window';
import { act, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import { createMockStoryDetail, mockTauriInvoke, renderWithProviders } from '@/test/utils';
import { StoryEditor } from './StoryEditor';

const appWindow = vi.hoisted(() => ({
  closeHandler: undefined as ((event: CloseRequestedEvent) => Promise<void>) | undefined,
  destroy: vi.fn<() => Promise<void>>(),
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

const autoSave = vi.hoisted(() => ({
  flush: undefined as unknown as ReturnType<typeof vi.fn<() => Promise<boolean>>>,
}));

vi.mock('@/features/stories/hooks/useAutoSave', () => ({
  useAutoSave: () => ({ saveState: 'idle', flush: autoSave.flush, markSaved: () => {} }),
}));

const toast = vi.hoisted(() => ({ error: vi.fn() }));

vi.mock('@/shared/stores/useToastStore', () => ({
  useToastStore: (selector: (state: { error: typeof toast.error }) => unknown) =>
    selector({ error: toast.error }),
}));

vi.mock('@/editor/RichTextEditor', () => ({
  RichTextEditor: () => <div>Editor</div>,
}));

function close() {
  const handler = appWindow.closeHandler;
  if (!handler) throw new Error('No close handler is registered');
  return handler({ preventDefault: () => {} } as unknown as CloseRequestedEvent);
}

function deferred() {
  let resolve: (value: boolean) => void = () => {};
  const promise = new Promise<boolean>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('StoryEditor close handler', () => {
  beforeEach(() => {
    appWindow.closeHandler = undefined;
    appWindow.destroy.mockReset();
    appWindow.destroy.mockResolvedValue(undefined);
    autoSave.flush = vi.fn<() => Promise<boolean>>().mockResolvedValue(true);
    toast.error.mockReset();
    const story = createMockStoryDetail();
    useNavigationStore.setState({ currentRoute: { screen: 'story-editor', storyId: story.id } });
    mockTauriInvoke('get_story', story);
    mockTauriInvoke('create_story_snapshot', undefined);
  });

  async function openEditor() {
    renderWithProviders(<StoryEditor />);
    await screen.findByText('Editor');
  }

  it('a save on close that throws shows the error once, and the next close leaves', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    autoSave.flush.mockRejectedValueOnce(new Error('queue broken'));
    await openEditor();

    await act(async () => {
      await expect(close()).resolves.toBeUndefined();
    });
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(appWindow.destroy).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalledWith('Save on close failed:', expect.any(Error));

    await act(async () => {
      await close();
    });
    expect(autoSave.flush).toHaveBeenCalledTimes(1);
    expect(appWindow.destroy).toHaveBeenCalledTimes(1);
    consoleError.mockRestore();
  });

  it('a window that fails to close stays able to close on the next request', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    appWindow.destroy.mockRejectedValueOnce(new Error('not allowed'));
    await openEditor();

    await act(async () => {
      await expect(close()).resolves.toBeUndefined();
    });
    expect(toast.error).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalledWith('Could not close the window:', expect.any(Error));

    await act(async () => {
      await close();
    });
    // The next close goes the usual way: save first (nothing new), then close
    expect(autoSave.flush).toHaveBeenCalledTimes(2);
    expect(appWindow.destroy).toHaveBeenCalledTimes(2);
    expect(toast.error).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('when a second close fails to destroy the window, the first close still closes it after saving', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const save = deferred();
    autoSave.flush.mockReturnValueOnce(save.promise);
    appWindow.destroy.mockRejectedValueOnce(new Error('not allowed'));
    await openEditor();

    let firstClose: Promise<void> | undefined;
    await act(async () => {
      firstClose = close();
    });
    await act(async () => {
      await expect(close()).resolves.toBeUndefined();
    });
    expect(appWindow.destroy).toHaveBeenCalledTimes(1);

    await act(async () => {
      save.resolve(true);
      await firstClose;
    });
    expect(appWindow.destroy).toHaveBeenCalledTimes(2);
    expect(autoSave.flush).toHaveBeenCalledTimes(1);
    expect(toast.error).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('when a second close destroys the window, the first close does nothing more', async () => {
    const save = deferred();
    autoSave.flush.mockReturnValueOnce(save.promise);
    await openEditor();

    let firstClose: Promise<void> | undefined;
    await act(async () => {
      firstClose = close();
    });
    await act(async () => {
      await close();
    });
    await act(async () => {
      save.resolve(false);
      await firstClose;
    });

    expect(appWindow.destroy).toHaveBeenCalledTimes(1);
    expect(toast.error).not.toHaveBeenCalled();
  });
});
