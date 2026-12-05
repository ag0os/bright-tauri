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

export interface UseAutoSaveReturn {
  /** Current save state */
  saveState: SaveState;
  /** Error message if save failed */
  error: string | null;
  /** Manually trigger a save */
  triggerSave: () => void;
  /**
   * Save now if the content changed since the last successful save.
   * Resolves true when nothing is left unsaved, false when the save failed. Never rejects.
   */
  flush: () => Promise<boolean>;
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
}: UseAutoSaveOptions<T>): UseAutoSaveReturn {
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [error, setError] = useState<string | null>(null);

  // Track if this is the first render
  const isFirstRender = useRef(true);

  // Store the latest content to avoid stale closures
  const contentRef = useRef(content);
  contentRef.current = content;

  // Store the latest onSave callback to avoid stale closures and dependency issues
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;

  // The content of the last successful save; the initial content counts as saved
  const lastSavedRef = useRef(content);

  // Track timeout for cleanup
  const savedTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Save function - uses refs to avoid dependency on onSave
  const performSave = useCallback(
    async (contentToSave: T): Promise<boolean> => {
      if (!enabled) return true;

      setSaveState('saving');
      setError(null);

      try {
        await onSaveRef.current(contentToSave);
        lastSavedRef.current = contentToSave;
        setSaveState('saved');

        // Clear any existing timeout
        if (savedTimeoutRef.current) {
          clearTimeout(savedTimeoutRef.current);
        }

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
    },
    [enabled],
  );

  // Create debounced save function
  const debouncedSave = useRef(createDebouncedSave(delay, maxWait));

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
  useEffect(() => {
    // Skip auto-save on first render (initial content load)
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    if (!enabled) {
      debouncedSave.current.cancel();
      return;
    }

    // Schedule a save; each call postpones it, up to maxWait. Cancelling here would
    // restart the maxWait clock, so the pending save is cancelled only when disabled
    // and on unmount (in the effect above).
    debouncedSave.current(() => {
      void performSave(content);
    });
  }, [content, enabled, performSave]);

  // Manual save trigger
  const triggerSave = useCallback(() => {
    debouncedSave.current.cancel();
    void performSave(contentRef.current);
  }, [performSave]);

  const flush = useCallback(async (): Promise<boolean> => {
    debouncedSave.current.cancel();
    if (contentRef.current === lastSavedRef.current) return true;
    return performSave(contentRef.current);
  }, [performSave]);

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
    triggerSave,
    flush,
    reset,
  };
}
