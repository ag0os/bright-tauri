/**
 * useAutoSave Hook
 *
 * Custom React hook for debounced auto-saving with state indicators.
 * Prevents excessive save calls by debouncing user input changes.
 */

import debounce from 'lodash.debounce';
import { useCallback, useEffect, useRef, useState } from 'react';

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export interface UseAutoSaveOptions<T> {
  /** The content to auto-save */
  content: T;
  /** Callback function to save the content */
  onSave: (content: T) => Promise<void>;
  /** Debounce delay in milliseconds (default: 30000ms = 30 seconds) */
  delay?: number;
  /** Longest a change waits for a save while the content keeps changing (default: no limit) */
  maxWait?: number;
  /** Whether auto-save is enabled (default: true) */
  enabled?: boolean;
}

export interface UseAutoSaveReturn<T> {
  /** Current save state */
  saveState: SaveState;
  /** Error message if save failed */
  error: string | null;
  /** Manually trigger a save (skipped when nothing changed since the last save) */
  triggerSave: () => void;
  /**
   * Save now if the content changed since the last successful save, after any save
   * already running, and again for content that changes meanwhile. Resolves true when
   * nothing is left unsaved, false when a save failed. Never rejects.
   */
  flush: () => Promise<boolean>;
  /** Take this content as already saved (for example, just loaded); drops a pending save */
  markSaved: (savedContent: T) => void;
  /** Reset save state and error */
  reset: () => void;
}

/**
 * useAutoSave Hook
 *
 * Automatically saves content after a specified delay of inactivity.
 * Provides save state for UI indicators.
 *
 * @example
 * ```tsx
 * const { saveState } = useAutoSave({
 *   content: editorContent,
 *   onSave: async (content) => {
 *     await invoke('update_snapshot_content', { storyId, content, wordCount });
 *   },
 *   delay: 30000, // 30 seconds
 * });
 * ```
 */
function createDebouncedSave(delay: number, maxWait: number | undefined) {
  // lodash treats a present but undefined maxWait as maxWait = delay, so pass it only when given.
  return debounce(
    (callback: () => void) => {
      callback();
    },
    delay,
    maxWait === undefined ? undefined : { maxWait },
  );
}

export function useAutoSave<T>({
  content,
  onSave,
  delay = 30000,
  maxWait,
  enabled = true,
}: UseAutoSaveOptions<T>): UseAutoSaveReturn<T> {
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [error, setError] = useState<string | null>(null);

  // Store the latest content to avoid stale closures
  const contentRef = useRef(content);
  contentRef.current = content;

  // Store the latest onSave callback to avoid stale closures and dependency issues
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;

  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  // The content of the last successful save; the initial content counts as saved
  const lastSavedRef = useRef(content);

  // Track timeout for cleanup
  const savedTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Create debounced save function
  const debouncedSave = useRef(createDebouncedSave(delay, maxWait));

  // The save functions read only refs and state setters, so they are created once
  const [saver] = useState(() => {
    // Saves run one at a time, in order: each waits for the one before it
    let saveQueue: Promise<unknown> = Promise.resolve();

    // Save function - uses refs to avoid dependency on onSave
    const performSave = async (contentToSave: T): Promise<boolean> => {
      if (!enabledRef.current) return true;

      // A new save supersedes the previous one's "saved" indicator
      if (savedTimeoutRef.current) {
        clearTimeout(savedTimeoutRef.current);
      }
      setSaveState('saving');
      setError(null);

      try {
        await onSaveRef.current(contentToSave);
        lastSavedRef.current = contentToSave;
        setSaveState('saved');

        // Reset to idle after showing "saved" for a moment
        savedTimeoutRef.current = setTimeout(() => {
          setSaveState('idle');
          savedTimeoutRef.current = null;
        }, 2000);
        return true;
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Save failed';
        setError(errorMessage);
        setSaveState('error');
        console.error('Auto-save error:', err);
        return false;
      }
    };

    // Save the content as it is when this save's turn comes, unless it is already saved
    const saveLatest = (): Promise<boolean> => {
      // A save that throws counts as failed and never blocks the saves after it
      const save = saveQueue
        .then(() =>
          contentRef.current === lastSavedRef.current ? true : performSave(contentRef.current),
        )
        .catch(() => false);
      saveQueue = save;
      return save;
    };

    return {
      saveLatest,
      // Manual save trigger; a pending debounced save then finds nothing new to save
      triggerSave: () => {
        void saveLatest();
      },
      // Save until the saved text is the latest, stopping at a failed save
      flush: async (): Promise<boolean> => {
        debouncedSave.current.cancel();
        let saved = await saveLatest();
        while (saved && enabledRef.current && contentRef.current !== lastSavedRef.current) {
          saved = await saveLatest();
        }
        return saved;
      },
      markSaved: (savedContent: T) => {
        lastSavedRef.current = savedContent;
        debouncedSave.current.cancel();
      },
    };
  });

  // Update debounce timing if it changes
  useEffect(() => {
    debouncedSave.current = createDebouncedSave(delay, maxWait);

    return () => {
      debouncedSave.current.cancel();
      // Clean up saved timeout on unmount
      if (savedTimeoutRef.current) {
        clearTimeout(savedTimeoutRef.current);
      }
    };
  }, [delay, maxWait]);

  // Trigger auto-save when content changes
  // biome-ignore lint/correctness/useExhaustiveDependencies: content is the trigger; the save reads the latest content from a ref when it runs
  useEffect(() => {
    if (!enabled) {
      debouncedSave.current.cancel();
      return;
    }

    // Schedule a save; each call postpones it, up to maxWait. Cancelling here would
    // restart the maxWait clock. The save skips content that is already saved.
    debouncedSave.current(() => {
      void saver.saveLatest();
    });
  }, [content, enabled, saver]);

  // Reset function
  const reset = useCallback(() => {
    setSaveState('idle');
    setError(null);
    debouncedSave.current.cancel();
    if (savedTimeoutRef.current) {
      clearTimeout(savedTimeoutRef.current);
      savedTimeoutRef.current = null;
    }
  }, []);

  return {
    saveState,
    error,
    triggerSave: saver.triggerSave,
    flush: saver.flush,
    markSaved: saver.markSaved,
    reset,
  };
}
