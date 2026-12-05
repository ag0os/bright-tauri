/**
 * StoryEditor saving: autosave timing (5 s after the last change, at most 30 s while
 * typing nonstop) and the window close listener's lifetime. The close behavior itself
 * is Contract, in src/test/contract/story-editor.test.tsx.
 */

import { invoke } from '@tauri-apps/api/core';
import type { CloseRequestedEvent } from '@tauri-apps/api/window';
import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSettingsStore } from '@/features/settings/stores/useSettingsStore';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import { createMockStoryDetail, mockTauriInvoke, renderWithProviders } from '@/test/utils';
import { StoryEditor } from './StoryEditor';

const appWindow = vi.hoisted(() => ({
  stopListening: vi.fn(),
  closeHandler: undefined as ((event: CloseRequestedEvent) => Promise<void>) | undefined,
  registrations: 0,
  registrationError: undefined as Error | undefined,
}));

vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    onCloseRequested: async (handler: (event: CloseRequestedEvent) => Promise<void>) => {
      appWindow.registrations += 1;
      if (appWindow.registrationError) throw appWindow.registrationError;
      appWindow.closeHandler = handler;
      return () => {
        appWindow.stopListening();
        if (appWindow.closeHandler === handler) appWindow.closeHandler = undefined;
      };
    },
    destroy: async () => {},
  }),
}));

// The toast action can change between renders; the close handler must use the current one.
const toast = vi.hoisted(() => ({ state: { error: (_message: string) => '' } }));

vi.mock('@/shared/stores/useToastStore', () => ({
  useToastStore: (selector: (state: typeof toast.state) => unknown) => selector(toast.state),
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

function savedStoryIds() {
  return saveCalls().map(([, args]) => (args as { storyId: string }).storyId);
}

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

async function openStory(storyId: string) {
  const loads = vi.mocked(invoke).mock.calls.filter(([c]) => c === 'get_story').length;
  await act(async () => {
    useNavigationStore.setState({ currentRoute: { screen: 'story-editor', storyId } });
  });
  await waitFor(() =>
    expect(vi.mocked(invoke).mock.calls.filter(([c]) => c === 'get_story')).toHaveLength(loads + 1),
  );
  await screen.findByRole('button', { name: 'Type' });
}

// Starts a close request without waiting for it, so other steps can run meanwhile
function startClose() {
  const handler = appWindow.closeHandler;
  if (!handler) throw new Error('No close handler is registered');
  return handler({ preventDefault: () => {} } as unknown as CloseRequestedEvent);
}

async function close() {
  await act(async () => {
    await startClose();
  });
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
    appWindow.closeHandler = undefined;
    appWindow.registrations = 0;
    appWindow.registrationError = undefined;
    toast.state = { error: vi.fn() };
    useNavigationStore.setState({ currentRoute: { screen: 'story-editor', storyId: story.id } });
    mockTauriInvoke('get_story', story);
    mockTauriInvoke('create_story_snapshot', undefined);
    mockTauriInvoke('update_snapshot_content', undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('saves 5 seconds after the last change', async () => {
    // Fake time only, so the margin does not depend on how fast the machine runs
    vi.useFakeTimers();
    renderWithProviders(<StoryEditor />);
    await wait(0);
    expect(screen.getByRole('button', { name: 'Type' })).toBeInTheDocument();

    await type();
    await wait(4999);
    expect(saveCalls()).toHaveLength(0);

    await wait(1);
    expect(saveCalls()).toHaveLength(1);
  });

  it('does not save a story that was only opened', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderWithProviders(<StoryEditor />);
    await screen.findByRole('button', { name: 'Type' });

    await wait(30000);

    expect(saveCalls()).toHaveLength(0);
  });

  it('never writes the story when it fails to load', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockTauriInvoke('get_story', () => {
      throw new Error('database is locked');
    });
    renderWithProviders(<StoryEditor />);
    await screen.findByText('Story not found');

    await wait(30000);

    expect(saveCalls()).toHaveLength(0);
    // Nothing to save, so the window closes as usual
    expect(appWindow.closeHandler).toBeUndefined();
  });

  it("never writes the previous story's text into a story that fails to load", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderWithProviders(<StoryEditor />);
    await screen.findByRole('button', { name: 'Type' });
    await type();

    mockTauriInvoke('get_story', () => {
      throw new Error('database is locked');
    });
    await act(async () => {
      useNavigationStore.setState({ currentRoute: { screen: 'story-editor', storyId: 'story-2' } });
    });
    await waitFor(() =>
      expect(vi.mocked(invoke).mock.calls.filter(([c]) => c === 'get_story')).toHaveLength(2),
    );
    await wait(30000);

    expect(savedStoryIds()).not.toContain('story-2');
    // Nothing to save, so the window closes as usual
    expect(appWindow.closeHandler).toBeUndefined();
  });

  it("never writes to a newly opened story while the previous story's saves finish", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const saves = deferredSaves();
    renderWithProviders(<StoryEditor />);
    await screen.findByRole('button', { name: 'Type' });
    await type();
    await wait(5000);
    await type();
    await wait(5000);
    // The first save is still running and the second waits behind it
    expect(saves).toHaveLength(1);

    await openStory('story-2');
    let settled = 0;
    while (settled < saves.length) {
      await act(async () => {
        saves[settled].resolve();
      });
      settled += 1;
      await wait(30000);
    }
    const closing = startClose();
    await act(async () => {
      for (const save of saves.slice(settled)) save.resolve();
      await closing;
    });

    expect(savedStoryIds()).not.toContain('story-2');
  });

  it("a failed save on close does not make the next story's first close leave unsaved", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const saves = deferredSaves();
    renderWithProviders(<StoryEditor />);
    await screen.findByRole('button', { name: 'Type' });
    await type();
    const firstClose = startClose();
    await waitFor(() => expect(saves).toHaveLength(1));

    await openStory('story-2');
    await act(async () => {
      saves[0].reject(new Error('disk full'));
      await firstClose;
    });
    await type();
    const secondClose = close();

    // The close saves the new story first instead of leaving without saving
    await waitFor(() => expect(saves).toHaveLength(2));
    await act(async () => {
      saves[1].resolve();
    });
    await secondClose;
    consoleError.mockRestore();
  });

  it('never snapshots a story that fails to load', async () => {
    const trigger = useSettingsStore.getState().snapshotTrigger;
    useSettingsStore.setState({ snapshotTrigger: 'on_leave' });
    mockTauriInvoke('get_story', () => {
      throw new Error('database is locked');
    });
    const { unmount } = renderWithProviders(<StoryEditor />);
    await screen.findByText('Story not found');

    unmount();

    expect(
      vi.mocked(invoke).mock.calls.filter(([c]) => c === 'create_story_snapshot'),
    ).toHaveLength(0);
    useSettingsStore.setState({ snapshotTrigger: trigger });
  });

  it('takes a newly opened story as saved after switching stories', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderWithProviders(<StoryEditor />);
    await screen.findByRole('button', { name: 'Type' });
    await type();
    await wait(5000);
    expect(saveCalls()).toHaveLength(1);

    await act(async () => {
      useNavigationStore.setState({ currentRoute: { screen: 'story-editor', storyId: 'story-2' } });
    });
    await waitFor(() =>
      expect(vi.mocked(invoke).mock.calls.filter(([c]) => c === 'get_story')).toHaveLength(2),
    );
    await screen.findByRole('button', { name: 'Type' });
    await wait(30000);

    expect(saveCalls()).toHaveLength(1);
  });

  it('registers the close listener once while the toast action changes', async () => {
    renderWithProviders(<StoryEditor />);
    await screen.findByRole('button', { name: 'Type' });

    toast.state = { error: vi.fn() };
    await type();
    await waitFor(() =>
      expect(vi.mocked(invoke).mock.calls.filter(([c]) => c === 'get_story')).toHaveLength(2),
    );
    await screen.findByRole('button', { name: 'Type' });

    expect(appWindow.registrations).toBe(1);
  });

  it('logs, rather than leaving unhandled, a close listener that fails to register', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    appWindow.registrationError = new Error('not allowed');
    const { unmount } = renderWithProviders(<StoryEditor />);
    await screen.findByRole('button', { name: 'Type' });

    unmount();

    await waitFor(() =>
      expect(consoleError).toHaveBeenCalledWith(
        'Could not listen for window close:',
        appWindow.registrationError,
      ),
    );
    consoleError.mockRestore();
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

  it('reports a failed save on close through the current toast action', async () => {
    mockTauriInvoke('update_snapshot_content', () => {
      throw new Error('disk full');
    });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderWithProviders(<StoryEditor />);
    await screen.findByRole('button', { name: 'Type' });

    const firstError = toast.state.error;
    const currentError = vi.fn();
    toast.state = { error: currentError };
    // A rerender picks up the new action; it also reloads the story (the load effect
    // depends on it), so write again once the reload is done.
    await type();
    await waitFor(() =>
      expect(vi.mocked(invoke).mock.calls.filter(([c]) => c === 'get_story')).toHaveLength(2),
    );
    await screen.findByRole('button', { name: 'Type' });
    await type();

    const handler = appWindow.closeHandler;
    if (!handler) throw new Error('No close handler is registered');
    await act(async () => {
      await handler({ preventDefault: () => {} } as unknown as CloseRequestedEvent);
    });

    expect(currentError).toHaveBeenCalledTimes(1);
    expect(firstError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('stops listening for close requests when the editor unmounts', async () => {
    const { unmount } = renderWithProviders(<StoryEditor />);
    await screen.findByRole('button', { name: 'Type' });
    expect(appWindow.stopListening).not.toHaveBeenCalled();

    unmount();

    await waitFor(() => expect(appWindow.stopListening).toHaveBeenCalledTimes(1));
  });
});
