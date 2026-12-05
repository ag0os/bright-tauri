/**
 * StoryEditor View
 *
 * Full-screen story editing interface with minimal chrome and auto-save.
 * Provides a distraction-free writing experience.
 */

import {
  ArrowLeft,
  Check,
  Clock,
  FloppyDisk,
  Gear,
  StackSimple,
  WarningCircle,
} from '@phosphor-icons/react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RichTextEditor } from '@/editor/RichTextEditor';
import { useSettingsStore } from '@/features/settings/stores/useSettingsStore';
import { updateSnapshotContent } from '@/features/stories/api/snapshots';
import { useAutoSave } from '@/features/stories/hooks/useAutoSave';
import { useAutoSnapshot } from '@/features/stories/hooks/useAutoSnapshot';
import { useStoriesStore } from '@/features/stories/stores/useStoriesStore';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import { useToastStore } from '@/shared/stores/useToastStore';
import { countLexicalWords } from '@/shared/utils/lexicalWordCount';
import type { StoryDetail } from '@/types';
import '@/design-system/tokens/colors/ink-and-paper.css';
import '@/design-system/tokens/typography/newsreader-geist.css';
import '@/design-system/tokens/icons/phosphor.css';
import '@/design-system/tokens/atoms/button/minimal-squared.css';
import '@/design-system/tokens/atoms/input/filled-background.css';
import '@/design-system/tokens/spacing.css';
import './StoryEditor.css';

const CLOSE_SAVE_FAILED_MESSAGE =
  "Your latest changes couldn't be saved. Close again to leave without them.";

export function StoryEditor() {
  const currentRoute = useNavigationStore((state) => state.currentRoute);
  const navigate = useNavigationStore((state) => state.navigate);
  const goBack = useNavigationStore((state) => state.goBack);
  const updateStory = useStoriesStore((state) => state.updateStory);
  const getStory = useStoriesStore((state) => state.getStory);
  const showError = useToastStore((state) => state.error);

  // Get snapshot settings from store
  const snapshotTrigger = useSettingsStore((state) => state.snapshotTrigger);
  const snapshotCharacterThreshold = useSettingsStore((state) => state.snapshotCharacterThreshold);
  const maxSnapshotsPerVersion = useSettingsStore((state) => state.maxSnapshotsPerVersion);

  const [story, setStory] = useState<StoryDetail | null>(null);
  const [content, setContent] = useState<string>('');
  const [title, setTitle] = useState<string>('');
  const [isLoadingStory, setIsLoadingStory] = useState(true);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  // Extract story ID from route
  const storyId = currentRoute.screen === 'story-editor' ? currentRoute.storyId : null;

  // Close requests (docs/contracts/story-editor.md, EDITOR-001 and EDITOR-002):
  // set after a failed save on close, so the next close leaves without saving
  const leaveOnCloseRef = useRef(false);
  // set while a save on close runs, so another close leaves without waiting for it
  const closeSaveRunningRef = useRef(false);
  // set when a second close has destroyed the window during a save on close
  const closedRef = useRef(false);

  // Memoized save callback - saves to snapshot via DBV system
  // Backend resolves the active snapshot internally from storyId
  const handleSaveContent = useCallback(
    async (newContent: string) => {
      if (!storyId) return;
      const wordCountValue = countLexicalWords(newContent);
      await updateSnapshotContent(storyId, newContent, wordCountValue);
      // A save that succeeds after a failed save on close lets the next close save again
      leaveOnCloseRef.current = false;
    },
    [storyId],
  );

  // Auto-save content changes to database via DBV system: 5s after the last change,
  // and at least every 30s while typing nonstop. Updates the current snapshot in place.
  // Only a loaded story is saved, so a failed load never writes.
  const { saveState, flush, markSaved } = useAutoSave({
    content,
    onSave: handleSaveContent,
    delay: 5000,
    maxWait: 30000,
    enabled: !isLoadingStory && !!story,
  });

  // Load story on mount - content comes from activeSnapshot (DBV system)
  useEffect(() => {
    if (!storyId) return;

    const loadStoryData = async () => {
      setIsLoadingStory(true);
      try {
        const loadedStory = await getStory(storyId);
        setStory(loadedStory);
        // Load content from active snapshot (DBV) - guaranteed present in StoryDetail
        const snapshotContent = loadedStory.activeSnapshot.content || '';
        // The loaded content is what is saved: opening a story writes nothing
        markSaved(snapshotContent);
        setContent(snapshotContent);
        setTitle(loadedStory.title);
      } catch (error) {
        // No story is loaded, so nothing is saved under this id
        setStory(null);
        const message = error instanceof Error ? error.message : 'Failed to load story';
        showError(message);
      } finally {
        setIsLoadingStory(false);
      }
    };

    loadStoryData();
  }, [storyId, getStory, showError, markSaved]);

  // Closing the window does not unmount the editor, so save before it is destroyed.
  const flushRef = useRef(flush);
  flushRef.current = flush;
  const showErrorRef = useRef(showError);
  showErrorRef.current = showError;

  // biome-ignore lint/correctness/useExhaustiveDependencies: storyId resets the close state, so a newly opened story saves on close again
  useEffect(() => {
    const appWindow = getCurrentWindow();
    const listening = appWindow
      .onCloseRequested(async (event) => {
        // We destroy the window ourselves
        event.preventDefault();
        if (leaveOnCloseRef.current || closeSaveRunningRef.current) {
          // A save on close failed or is still running: leave without waiting for it
          closedRef.current = true;
          await appWindow.destroy();
          return;
        }
        closeSaveRunningRef.current = true;
        const saved = await flushRef.current();
        closeSaveRunningRef.current = false;
        // A second close request has already closed the window
        if (closedRef.current) return;
        if (saved) {
          await appWindow.destroy();
          return;
        }
        leaveOnCloseRef.current = true;
        showErrorRef.current(CLOSE_SAVE_FAILED_MESSAGE);
      })
      .catch((error) => {
        // Without a listener the window closes natively, without saving first
        console.error('Could not listen for window close:', error);
        return () => undefined;
      });

    return () => {
      // Leaving this story: the next one saves on close again
      leaveOnCloseRef.current = false;
      void listening.then((stopListening) => stopListening());
    };
  }, [storyId]);

  useEffect(() => {
    if (isEditingTitle) {
      titleInputRef.current?.focus();
    }
  }, [isEditingTitle]);

  // Calculate word count by extracting text from Lexical editor state
  const wordCount = useMemo(() => countLexicalWords(content), [content]);

  // Auto-snapshot: creates new snapshots for history restore points
  // Works alongside useAutoSave (two-layer model):
  // - useAutoSave (5s, 30s max): Updates current snapshot in place (crash protection)
  // - useAutoSnapshot: Creates new snapshots for history restore points
  useAutoSnapshot({
    storyId: storyId ?? '',
    content,
    wordCount,
    enabled: !isLoadingStory && !!storyId,
    trigger: snapshotTrigger,
    characterThreshold: snapshotCharacterThreshold,
    maxSnapshots: maxSnapshotsPerVersion,
  });

  // Handle title changes
  const handleTitleBlur = async () => {
    setIsEditingTitle(false);
    if (!storyId || title === story?.title) return;

    try {
      await updateStory(storyId, { title });
      if (story) {
        setStory({ ...story, title });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to update title';
      showError(message);
      // Revert title on error
      if (story) {
        setTitle(story.title);
      }
    }
  };

  const handleTitleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleTitleBlur();
    } else if (e.key === 'Escape') {
      setIsEditingTitle(false);
      if (story) {
        setTitle(story.title);
      }
    }
  };

  // Render save state indicator
  const renderSaveIndicator = () => {
    switch (saveState) {
      case 'saving':
        return (
          <div className="save-indicator saving">
            <FloppyDisk size={16} />
            <span>Saving...</span>
          </div>
        );
      case 'saved':
        return (
          <div className="save-indicator saved">
            <Check size={16} />
            <span>Saved</span>
          </div>
        );
      case 'error':
        return (
          <div className="save-indicator error">
            <WarningCircle size={16} />
            <span>Error saving</span>
          </div>
        );
      default:
        return null;
    }
  };

  if (isLoadingStory) {
    return (
      <div className="story-editor-loading">
        <p>Loading story...</p>
      </div>
    );
  }

  if (!story) {
    return (
      <div className="story-editor-error">
        <p>Story not found</p>
        <button type="button" className="btn btn-outline btn-base" onClick={goBack}>
          <ArrowLeft size={18} />
          Go Back
        </button>
      </div>
    );
  }

  return (
    <div className="story-editor">
      {/* Top Chrome - Minimal */}
      <div className="story-editor-header">
        <button
          type="button"
          className="back-button"
          onClick={goBack}
          aria-label="Go back"
          title="Back to Stories"
        >
          <ArrowLeft size={20} />
        </button>

        {isEditingTitle ? (
          <input
            ref={titleInputRef}
            type="text"
            className="title-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={handleTitleBlur}
            onKeyDown={handleTitleKeyDown}
          />
        ) : (
          <h1 className="story-title">
            <button
              type="button"
              className="story-title-button"
              onClick={() => setIsEditingTitle(true)}
              title="Click to edit title"
            >
              {title}
            </button>
          </h1>
        )}

        <div className="header-actions">
          {renderSaveIndicator()}

          <button
            type="button"
            className="icon-button"
            onClick={() => storyId && navigate({ screen: 'story-versions', storyId })}
            aria-label="Manage versions"
            title="Manage versions"
          >
            <StackSimple size={18} />
          </button>

          <button
            type="button"
            className="icon-button"
            onClick={() => storyId && navigate({ screen: 'story-settings', storyId })}
            aria-label="Story settings"
            title="Story settings"
          >
            <Gear size={18} />
          </button>

          <button
            type="button"
            className="icon-button"
            onClick={() => storyId && navigate({ screen: 'story-history', storyId })}
            aria-label="View history"
            title="View version history"
          >
            <Clock size={18} />
          </button>
        </div>
      </div>

      {/* Editor - Main Area */}
      <div className="story-editor-content">
        <RichTextEditor
          initialContent={content}
          onChange={setContent}
          placeholder="Start writing your story..."
        />
      </div>

      {/* Bottom Status Bar */}
      <div className="story-editor-footer">
        <div className="word-count">
          {wordCount.toLocaleString()} {wordCount === 1 ? 'word' : 'words'}
        </div>
      </div>
    </div>
  );
}
