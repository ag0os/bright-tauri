/**
 * StoryEditor View Tests
 *
 * Tests for the story editing interface with DBV (Database-Only Versioning).
 * Focuses on:
 * - Loading content from active snapshot
 * - Auto-save behavior (30s debounce via useAutoSave)
 * - Integration with useAutoSnapshot for history snapshots
 */

import { invoke } from '@tauri-apps/api/core';
import { act, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSettingsStore } from '@/features/settings/stores/useSettingsStore';
import { useStoriesStore } from '@/features/stories/stores/useStoriesStore';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import { useToastStore } from '@/shared/stores/useToastStore';
import { mockTauriInvoke, renderWithProviders, resetTauriMocks } from '@/test/utils';
import type { StoryDetail } from '@/types';
import { StoryEditor } from './StoryEditor';

// Mock stores
vi.mock('@/shared/stores/useNavigationStore');
vi.mock('@/features/stories/stores/useStoriesStore');
vi.mock('@/shared/stores/useToastStore');
vi.mock('@/features/settings/stores/useSettingsStore');

// The editor listens for window close requests; jsdom has no Tauri window.
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    onCloseRequested: async () => () => {},
    destroy: async () => {},
  }),
}));

let richTextEditorMountCount = 0;
let richTextEditorUnmountCount = 0;

// Mock RichTextEditor to simplify testing
vi.mock('@/editor/RichTextEditor', () => ({
  RichTextEditor: ({
    initialContent,
    onChange,
    placeholder,
  }: {
    initialContent?: string;
    onChange?: (content: string) => void;
    placeholder?: string;
  }) => {
    useEffect(() => {
      richTextEditorMountCount += 1;

      return () => {
        richTextEditorUnmountCount += 1;
      };
    }, []);

    return (
      <div data-testid="rich-text-editor">
        <div data-testid="editor-content">{initialContent || ''}</div>
        <div data-testid="editor-placeholder">{placeholder}</div>
        <button
          type="button"
          data-testid="editor-change"
          onClick={() =>
            onChange?.('{"root":{"children":[{"children":[{"text":"Updated content"}]}]}}')
          }
        >
          Simulate Change
        </button>
      </div>
    );
  },
}));

const mockInvoke = invoke as ReturnType<typeof vi.fn>;

// Mock story data with active snapshot (DBV)
const mockStory: StoryDetail = {
  id: 'story-1',
  universeId: 'universe-1',
  title: 'Test Story',
  description: 'A test story description',
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
  storyType: 'chapter',
  status: 'draft',
  wordCount: 500,
  targetWordCount: null,
  notes: null,
  outline: null,
  order: 0,
  tags: null,
  color: null,
  favorite: false,
  relatedElementIds: null,
  containerId: null,
  seriesName: null,
  lastEditedAt: '2024-01-01T00:00:00Z',
  version: 1,
  variationGroupId: 'group-1',
  variationType: 'original',
  parentVariationId: null,
  activeVersionId: 'version-1',
  activeSnapshotId: 'snapshot-1',
  activeVersion: {
    id: 'version-1',
    storyId: 'story-1',
    name: 'Original',
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
  },
  activeSnapshot: {
    id: 'snapshot-1',
    versionId: 'version-1',
    content: '{"root":{"children":[{"children":[{"text":"Initial content from snapshot"}]}]}}',
    createdAt: '2024-01-01T00:00:00Z',
  },
};

describe('StoryEditor', () => {
  const mockGoBack = vi.fn();
  const mockNavigate = vi.fn();
  const mockGetStory = vi.fn();
  const mockUpdateStory = vi.fn();
  const mockShowError = vi.fn();

  const setupMocks = (storyToReturn: StoryDetail | null = mockStory) => {
    vi.clearAllMocks();
    resetTauriMocks();
    richTextEditorMountCount = 0;
    richTextEditorUnmountCount = 0;

    // Setup default Tauri invoke responses
    mockTauriInvoke('update_snapshot_content', undefined);
    mockTauriInvoke('create_story_snapshot', undefined);

    // Mock navigation store
    (useNavigationStore as unknown as ReturnType<typeof vi.fn>).mockImplementation(
      (selector: (state: unknown) => unknown) => {
        const state = {
          currentRoute: { screen: 'story-editor', storyId: 'story-1' },
          goBack: mockGoBack,
          navigate: mockNavigate,
        };
        return selector(state);
      },
    );

    // Mock stories store - use mockResolvedValue for async getStory
    mockGetStory.mockResolvedValue(storyToReturn);
    (useStoriesStore as unknown as ReturnType<typeof vi.fn>).mockImplementation(
      (selector: (state: unknown) => unknown) => {
        const state = {
          getStory: mockGetStory,
          updateStory: mockUpdateStory,
        };
        return selector(state);
      },
    );

    // Mock toast store
    (useToastStore as unknown as ReturnType<typeof vi.fn>).mockImplementation(
      (selector: (state: unknown) => unknown) => {
        const state = {
          error: mockShowError,
        };
        return selector(state);
      },
    );

    // Mock settings store with default values
    (useSettingsStore as unknown as ReturnType<typeof vi.fn>).mockImplementation(
      (selector: (state: unknown) => unknown) => {
        const state = {
          snapshotTrigger: 'character_count',
          snapshotCharacterThreshold: 500,
          maxSnapshotsPerVersion: 50,
        };
        return selector(state);
      },
    );
  };

  beforeEach(() => {
    setupMocks();
  });

  describe('Content Loading from Active Snapshot', () => {
    it('shows loading state initially', () => {
      // Override mockGetStory to never resolve (for testing loading state)
      mockGetStory.mockReturnValue(new Promise(() => {}));

      renderWithProviders(<StoryEditor />);

      expect(screen.getByText('Loading story...')).toBeInTheDocument();
    });

    it('loads content from activeSnapshot (DBV)', async () => {
      renderWithProviders(<StoryEditor />);

      await waitFor(() => {
        expect(mockGetStory).toHaveBeenCalledWith('story-1');
      });

      await waitFor(() => {
        // The RichTextEditor should receive the initial content from activeSnapshot
        const editorContent = screen.getByTestId('editor-content');
        expect(editorContent).toHaveTextContent(
          '{"root":{"children":[{"children":[{"text":"Initial content from snapshot"}]}]}}',
        );
      });
    });

    it('renders story title from loaded story', async () => {
      renderWithProviders(<StoryEditor />);

      await waitFor(() => {
        expect(screen.getByText('Test Story')).toBeInTheDocument();
      });
    });

    it('loads the story once and does not remount the editor when content changes', async () => {
      renderWithProviders(<StoryEditor />);

      await waitFor(() => {
        expect(screen.getByText('Test Story')).toBeInTheDocument();
      });

      await waitFor(() => {
        expect(mockGetStory).toHaveBeenCalledTimes(1);
        expect(richTextEditorMountCount).toBe(1);
        expect(richTextEditorUnmountCount).toBe(0);
      });

      await act(async () => {
        screen.getByTestId('editor-change').click();
      });

      await waitFor(() => {
        expect(screen.getByText('2 words')).toBeInTheDocument();
      });

      await waitFor(() => {
        expect(mockGetStory).toHaveBeenCalledTimes(1);
        expect(richTextEditorMountCount).toBe(1);
        expect(richTextEditorUnmountCount).toBe(0);
      });
    });

    it('does not load a story when the route carries no story id', () => {
      (useNavigationStore as unknown as ReturnType<typeof vi.fn>).mockImplementation(
        (selector: (state: unknown) => unknown) =>
          selector({
            currentRoute: { screen: 'stories-list' },
            goBack: mockGoBack,
            navigate: mockNavigate,
          }),
      );

      renderWithProviders(<StoryEditor />);

      // The load effect runs synchronously within render; with no id it must return early.
      expect(mockGetStory).not.toHaveBeenCalled();
      expect(screen.getByText('Loading story...')).toBeInTheDocument();
    });

    it('handles empty activeSnapshot content gracefully', async () => {
      const storyWithEmptySnapshot = {
        ...mockStory,
        activeSnapshot: {
          ...mockStory.activeSnapshot,
          content: '',
        },
      };
      setupMocks(storyWithEmptySnapshot);

      renderWithProviders(<StoryEditor />);

      await waitFor(() => {
        const editorContent = screen.getByTestId('editor-content');
        expect(editorContent).toHaveTextContent(''); // Empty content
      });
    });

    it('shows error state when story not found', async () => {
      setupMocks();
      mockGetStory.mockRejectedValue(new Error('Story not found'));

      renderWithProviders(<StoryEditor />);

      await waitFor(() => {
        expect(mockShowError).toHaveBeenCalledWith('Story not found');
      });
    });

    it('shows "Story not found" when getStory returns null-like', async () => {
      setupMocks(null);

      renderWithProviders(<StoryEditor />);

      await waitFor(() => {
        expect(screen.getByText('Story not found')).toBeInTheDocument();
      });
    });
  });

  describe('Auto-Save via story_id (30s Debounce)', () => {
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('calls update_snapshot_content after content change with debounce', async () => {
      renderWithProviders(<StoryEditor />);

      // Wait for initial load - need to flush microtasks for the promise to resolve
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });

      // Verify editor is rendered
      await waitFor(() => {
        expect(screen.getByTestId('rich-text-editor')).toBeInTheDocument();
      });

      // Simulate content change
      const changeButton = screen.getByTestId('editor-change');
      await act(async () => {
        changeButton.click();
      });

      // Should not call immediately
      expect(mockInvoke).not.toHaveBeenCalledWith('update_snapshot_content', expect.anything());

      // Advance time by 30 seconds (default debounce delay)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30000);
      });

      // Now it should have called update_snapshot_content
      expect(mockInvoke).toHaveBeenCalledWith('update_snapshot_content', {
        storyId: 'story-1',
        content: '{"root":{"children":[{"children":[{"text":"Updated content"}]}]}}',
        wordCount: 2, // "Updated content" = 2 words
      });
    });

    it('uses storyId for auto-save (not snapshotId)', async () => {
      renderWithProviders(<StoryEditor />);

      // Wait for initial load
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });

      await waitFor(() => {
        expect(screen.getByTestId('rich-text-editor')).toBeInTheDocument();
      });

      // Simulate content change
      const changeButton = screen.getByTestId('editor-change');
      await act(async () => {
        changeButton.click();
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(30000);
      });

      // Verify the call uses storyId, which backend resolves to active snapshot
      const calls = mockInvoke.mock.calls;
      const updateCall = calls.find((call) => call[0] === 'update_snapshot_content');
      expect(updateCall).toBeDefined();
      if (!updateCall) {
        throw new Error('Expected update_snapshot_content to be called');
      }
      expect(updateCall[1]).toHaveProperty('storyId', 'story-1');
    });
  });

  describe('Save State Indicator', () => {
    it('does not show save indicator initially (idle state)', async () => {
      renderWithProviders(<StoryEditor />);

      await waitFor(() => {
        expect(screen.getByTestId('rich-text-editor')).toBeInTheDocument();
      });

      // No save indicator visible in idle state
      expect(screen.queryByText('Saving...')).not.toBeInTheDocument();
      expect(screen.queryByText('Saved')).not.toBeInTheDocument();
    });
  });

  describe('Navigation', () => {
    it('renders back button that calls goBack', async () => {
      renderWithProviders(<StoryEditor />);

      const button = await screen.findByRole('button', { name: 'Go back' });
      await act(async () => {
        button.click();
      });
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('renders history button that navigates to story-history', async () => {
      renderWithProviders(<StoryEditor />);

      const button = await screen.findByRole('button', { name: 'View history' });
      await act(async () => {
        button.click();
      });
      expect(mockNavigate).toHaveBeenCalledWith({ screen: 'story-history', storyId: 'story-1' });
    });

    it('renders settings button that navigates to story-settings', async () => {
      renderWithProviders(<StoryEditor />);

      const button = await screen.findByRole('button', { name: 'Story settings' });
      await act(async () => {
        button.click();
      });
      expect(mockNavigate).toHaveBeenCalledWith({ screen: 'story-settings', storyId: 'story-1' });
    });

    it('renders versions button that navigates to story-versions', async () => {
      renderWithProviders(<StoryEditor />);

      const versionsButton = await screen.findByRole('button', { name: 'Manage versions' });
      await act(async () => {
        versionsButton.click();
      });
      expect(mockNavigate).toHaveBeenCalledWith({ screen: 'story-versions', storyId: 'story-1' });
    });
  });

  describe('Word Count', () => {
    it('calculates and displays word count from content', async () => {
      setupMocks({
        ...mockStory,
        activeSnapshot: {
          ...mockStory.activeSnapshot,
          content: JSON.stringify({
            root: {
              children: [
                { children: [{ text: '  Initial content' }, { text: 'from snapshot  ' }] },
              ],
            },
          }),
        },
      });
      renderWithProviders(<StoryEditor />);

      // Node boundaries and surrounding whitespace still produce four words.
      await waitFor(() => {
        expect(screen.getByText('4 words')).toBeInTheDocument();
      });
    });

    it('updates word count when content changes', async () => {
      renderWithProviders(<StoryEditor />);

      await waitFor(() => {
        expect(screen.getByText('4 words')).toBeInTheDocument();
      });

      // Simulate content change to "Updated content" = 2 words
      const changeButton = screen.getByTestId('editor-change');
      await act(async () => {
        changeButton.click();
      });

      await waitFor(() => {
        expect(screen.getByText('2 words')).toBeInTheDocument();
      });
    });

    it('shows singular "word" for count of 1', async () => {
      const activeSnapshot = mockStory.activeSnapshot;
      if (!activeSnapshot) {
        throw new Error('Expected mock story to have an active snapshot');
      }

      const singleWordStory = {
        ...mockStory,
        activeSnapshot: {
          ...activeSnapshot,
          content: '{"root":{"children":[{"children":[{"text":"Hello"}]}]}}',
        },
      };
      setupMocks(singleWordStory);

      renderWithProviders(<StoryEditor />);

      await waitFor(() => {
        expect(screen.getByText('1 word')).toBeInTheDocument();
      });
    });
  });

  describe('Title Editing', () => {
    it('displays story title', async () => {
      renderWithProviders(<StoryEditor />);

      await waitFor(() => {
        expect(screen.getByText('Test Story')).toBeInTheDocument();
      });
    });
  });

  describe('Settings Integration', () => {
    it('receives snapshot settings from settings store', async () => {
      // The settings are passed to useAutoSnapshot hook
      // We can verify by checking the mock was called
      renderWithProviders(<StoryEditor />);

      await waitFor(() => {
        expect(screen.getByTestId('rich-text-editor')).toBeInTheDocument();
      });

      // Settings store should have been called to get snapshot config
      expect(useSettingsStore).toHaveBeenCalled();
    });
  });
});
