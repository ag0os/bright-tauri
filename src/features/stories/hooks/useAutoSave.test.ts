/**
 * Tests for useAutoSave Hook
 *
 * Tests debounced auto-saving with state indicators for the DBV system.
 * This hook updates the current snapshot in place (30s debounce) for crash protection.
 */

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAutoSave } from './useAutoSave';

describe('useAutoSave', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  describe('Initial State', () => {
    it('starts with idle save state', () => {
      const onSave = vi.fn().mockResolvedValue(undefined);

      const { result } = renderHook(() =>
        useAutoSave({
          content: 'Initial content',
          onSave,
        }),
      );

      expect(result.current.saveState).toBe('idle');
      expect(result.current.error).toBeNull();
    });

    it('does not call onSave on initial render', () => {
      const onSave = vi.fn().mockResolvedValue(undefined);

      renderHook(() =>
        useAutoSave({
          content: 'Initial content',
          onSave,
        }),
      );

      expect(onSave).not.toHaveBeenCalled();
    });
  });

  describe('Debounced Saving', () => {
    it('calls onSave after delay when content changes', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);

      const { rerender } = renderHook(
        ({ content }) =>
          useAutoSave({
            content,
            onSave,
            delay: 1000,
          }),
        { initialProps: { content: 'Initial' } },
      );

      // Change content
      rerender({ content: 'Updated content' });

      // Not called immediately
      expect(onSave).not.toHaveBeenCalled();

      // Advance time by delay
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });

      expect(onSave).toHaveBeenCalledWith('Updated content');
    });

    it('debounces multiple rapid changes', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);

      const { rerender } = renderHook(
        ({ content }) =>
          useAutoSave({
            content,
            onSave,
            delay: 1000,
          }),
        { initialProps: { content: 'Initial' } },
      );

      // Rapid changes
      rerender({ content: 'Change 1' });
      await act(async () => {
        vi.advanceTimersByTime(500);
      });
      rerender({ content: 'Change 2' });
      await act(async () => {
        vi.advanceTimersByTime(500);
      });
      rerender({ content: 'Change 3' });

      // Wait for debounce delay
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });

      // Should only save the final value
      expect(onSave).toHaveBeenCalledTimes(1);
      expect(onSave).toHaveBeenCalledWith('Change 3');
    });

    it('uses default 30 second delay', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);

      const { rerender } = renderHook(
        ({ content }) =>
          useAutoSave({
            content,
            onSave,
            // No delay specified - should default to 30000ms
          }),
        { initialProps: { content: 'Initial' } },
      );

      rerender({ content: 'Updated' });

      // Not called before 30 seconds
      await act(async () => {
        vi.advanceTimersByTime(29000);
      });
      expect(onSave).not.toHaveBeenCalled();

      // Called after 30 seconds
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      expect(onSave).toHaveBeenCalled();
    });
  });

  describe('Save State Transitions', () => {
    it('transitions to saving state when saving', async () => {
      let resolvePromise: (() => void) | undefined;
      const onSave = vi.fn().mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            resolvePromise = resolve;
          }),
      );

      const { result, rerender } = renderHook(
        ({ content }) =>
          useAutoSave({
            content,
            onSave,
            delay: 100,
          }),
        { initialProps: { content: 'Initial' } },
      );

      rerender({ content: 'Updated' });

      await act(async () => {
        vi.advanceTimersByTime(100);
      });

      expect(result.current.saveState).toBe('saving');

      expect(resolvePromise).toBeDefined();

      await act(async () => {
        resolvePromise?.();
      });
    });

    it('transitions to saved state after successful save', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);

      const { result, rerender } = renderHook(
        ({ content }) =>
          useAutoSave({
            content,
            onSave,
            delay: 100,
          }),
        { initialProps: { content: 'Initial' } },
      );

      rerender({ content: 'Updated' });

      await act(async () => {
        vi.advanceTimersByTime(100);
      });

      expect(result.current.saveState).toBe('saved');
    });

    it('transitions back to idle after 2 seconds of saved state', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);

      const { result, rerender } = renderHook(
        ({ content }) =>
          useAutoSave({
            content,
            onSave,
            delay: 100,
          }),
        { initialProps: { content: 'Initial' } },
      );

      rerender({ content: 'Updated' });

      await act(async () => {
        vi.advanceTimersByTime(100);
      });
      expect(result.current.saveState).toBe('saved');

      await act(async () => {
        vi.advanceTimersByTime(2000);
      });
      expect(result.current.saveState).toBe('idle');
    });

    it('transitions to error state on save failure', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const onSave = vi.fn().mockRejectedValue(new Error('Database error'));

      const { result, rerender } = renderHook(
        ({ content }) =>
          useAutoSave({
            content,
            onSave,
            delay: 100,
          }),
        { initialProps: { content: 'Initial' } },
      );

      rerender({ content: 'Updated' });

      await act(async () => {
        vi.advanceTimersByTime(100);
      });

      expect(result.current.saveState).toBe('error');
      expect(result.current.error).toBe('Database error');

      consoleSpy.mockRestore();
    });
  });

  describe('Enabled State', () => {
    it('does not save when disabled', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);

      const { rerender } = renderHook(
        ({ content, enabled }) =>
          useAutoSave({
            content,
            onSave,
            delay: 100,
            enabled,
          }),
        { initialProps: { content: 'Initial', enabled: false } },
      );

      rerender({ content: 'Updated', enabled: false });

      await act(async () => {
        vi.advanceTimersByTime(100);
      });

      expect(onSave).not.toHaveBeenCalled();
    });

    it('resumes saving when enabled', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);

      const { rerender } = renderHook(
        ({ content, enabled }) =>
          useAutoSave({
            content,
            onSave,
            delay: 100,
            enabled,
          }),
        { initialProps: { content: 'Initial', enabled: false } },
      );

      // Enable and change content
      rerender({ content: 'Updated', enabled: true });

      await act(async () => {
        vi.advanceTimersByTime(100);
      });

      expect(onSave).toHaveBeenCalledWith('Updated');
    });
  });

  describe('Manual Trigger', () => {
    it('allows manual save trigger', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);

      const { result, rerender } = renderHook(
        ({ content }) =>
          useAutoSave({
            content,
            onSave,
            delay: 30000, // Long delay
          }),
        { initialProps: { content: 'Initial' } },
      );

      rerender({ content: 'Updated content' });

      // Manually trigger save without waiting for debounce
      await act(async () => {
        result.current.triggerSave();
      });

      expect(onSave).toHaveBeenCalledWith('Updated content');
      expect(result.current.saveState).toBe('saved');
    });

    it('cancels pending debounced save on manual trigger', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);

      const { result, rerender } = renderHook(
        ({ content }) =>
          useAutoSave({
            content,
            onSave,
            delay: 1000,
          }),
        { initialProps: { content: 'Initial' } },
      );

      rerender({ content: 'Updated' });

      // Advance partially
      await act(async () => {
        vi.advanceTimersByTime(500);
      });

      // Manual trigger
      await act(async () => {
        result.current.triggerSave();
      });

      // Wait for rest of debounce
      await act(async () => {
        vi.advanceTimersByTime(500);
      });

      // Should only have been called once (from manual trigger)
      expect(onSave).toHaveBeenCalledTimes(1);
    });
  });

  describe('Reset Function', () => {
    it('resets state to idle', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);

      const { result, rerender } = renderHook(
        ({ content }) =>
          useAutoSave({
            content,
            onSave,
            delay: 100,
          }),
        { initialProps: { content: 'Initial' } },
      );

      rerender({ content: 'Updated' });

      await act(async () => {
        vi.advanceTimersByTime(100);
      });

      expect(result.current.saveState).toBe('saved');

      act(() => {
        result.current.reset();
      });

      expect(result.current.saveState).toBe('idle');
      expect(result.current.error).toBeNull();
    });

    it('cancels pending saves on reset', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);

      const { result, rerender } = renderHook(
        ({ content }) =>
          useAutoSave({
            content,
            onSave,
            delay: 1000,
          }),
        { initialProps: { content: 'Initial' } },
      );

      rerender({ content: 'Updated' });

      act(() => {
        result.current.reset();
      });

      await act(async () => {
        vi.advanceTimersByTime(1000);
      });

      expect(onSave).not.toHaveBeenCalled();
    });
  });

  describe('Content Reference Stability', () => {
    it('saves the latest content value', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);

      const { rerender } = renderHook(
        ({ content }) =>
          useAutoSave({
            content,
            onSave,
            delay: 100,
          }),
        { initialProps: { content: 'Initial' } },
      );

      // First change
      rerender({ content: 'Update 1' });

      // Change content again before debounce fires
      await act(async () => {
        vi.advanceTimersByTime(50);
      });
      rerender({ content: 'Update 2' });

      await act(async () => {
        vi.advanceTimersByTime(100);
      });

      // Should save the latest content
      expect(onSave).toHaveBeenCalledWith('Update 2');
    });
  });

  describe('Cleanup', () => {
    it('cancels pending saves on unmount', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);

      const { rerender, unmount } = renderHook(
        ({ content }) =>
          useAutoSave({
            content,
            onSave,
            delay: 1000,
          }),
        { initialProps: { content: 'Initial' } },
      );

      rerender({ content: 'Updated' });

      unmount();

      await act(async () => {
        vi.advanceTimersByTime(1000);
      });

      expect(onSave).not.toHaveBeenCalled();
    });
  });

  describe('Flush', () => {
    it('saves changed content at once and resolves true', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);

      const { result, rerender } = renderHook(
        ({ content }) => useAutoSave({ content, onSave, delay: 30000 }),
        { initialProps: { content: 'Initial' } },
      );

      rerender({ content: 'Updated' });

      let saved: boolean | undefined;
      await act(async () => {
        saved = await result.current.flush();
      });

      expect(onSave).toHaveBeenCalledTimes(1);
      expect(onSave).toHaveBeenCalledWith('Updated');
      expect(saved).toBe(true);
      expect(result.current.saveState).toBe('saved');
    });

    it('resolves true without saving when nothing changed since the last save', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);

      const { result, rerender } = renderHook(
        ({ content }) => useAutoSave({ content, onSave, delay: 1000 }),
        { initialProps: { content: 'Initial' } },
      );

      let saved: boolean | undefined;
      await act(async () => {
        saved = await result.current.flush();
      });
      expect(saved).toBe(true);
      expect(onSave).not.toHaveBeenCalled();

      rerender({ content: 'Updated' });
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      expect(onSave).toHaveBeenCalledTimes(1);

      await act(async () => {
        saved = await result.current.flush();
      });
      expect(saved).toBe(true);
      expect(onSave).toHaveBeenCalledTimes(1);
    });

    it('resolves false when the save fails, and saves again on the next flush', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const onSave = vi
        .fn()
        .mockRejectedValueOnce(new Error('Database error'))
        .mockResolvedValue(undefined);

      const { result, rerender } = renderHook(
        ({ content }) => useAutoSave({ content, onSave, delay: 1000 }),
        { initialProps: { content: 'Initial' } },
      );

      rerender({ content: 'Updated' });

      let saved: boolean | undefined;
      await act(async () => {
        saved = await result.current.flush();
      });
      expect(saved).toBe(false);
      expect(result.current.saveState).toBe('error');
      expect(result.current.error).toBe('Database error');

      await act(async () => {
        saved = await result.current.flush();
      });
      expect(saved).toBe(true);
      expect(onSave).toHaveBeenCalledTimes(2);
      expect(onSave).toHaveBeenLastCalledWith('Updated');

      consoleSpy.mockRestore();
    });

    it('cancels the pending debounced save', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);

      const { result, rerender } = renderHook(
        ({ content }) => useAutoSave({ content, onSave, delay: 1000 }),
        { initialProps: { content: 'Initial' } },
      );

      rerender({ content: 'Updated' });
      await act(async () => {
        await result.current.flush();
      });
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });

      expect(onSave).toHaveBeenCalledTimes(1);
    });

    it('resolves true and saves nothing when disabled', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);

      const { result, rerender } = renderHook(
        ({ content }) => useAutoSave({ content, onSave, delay: 1000, enabled: false }),
        { initialProps: { content: 'Initial' } },
      );

      rerender({ content: 'Updated' });

      let saved: boolean | undefined;
      await act(async () => {
        saved = await result.current.flush();
      });

      expect(saved).toBe(true);
      expect(onSave).not.toHaveBeenCalled();
    });
  });

  describe('Max Wait', () => {
    async function changeEvery500ms(
      rerender: (props: { content: string; maxWait?: number }) => void,
      maxWait?: number,
    ) {
      for (let i = 1; i <= 6; i++) {
        rerender({ content: `Change ${i}`, maxWait });
        await act(async () => {
          vi.advanceTimersByTime(500);
        });
      }
    }

    it('saves by maxWait while the content keeps changing', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);

      const { rerender } = renderHook(
        ({ content }: { content: string; maxWait?: number }) =>
          useAutoSave({ content, onSave, delay: 1000, maxWait: 3000 }),
        { initialProps: { content: 'Initial' } },
      );

      await changeEvery500ms(rerender);

      expect(onSave).toHaveBeenCalledTimes(1);
      expect(onSave).toHaveBeenCalledWith('Change 6');
    });

    it('without maxWait, continuous changes keep postponing the save', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);

      const { rerender } = renderHook(
        ({ content, maxWait }: { content: string; maxWait?: number }) =>
          useAutoSave({ content, onSave, delay: 1000, maxWait }),
        { initialProps: { content: 'Initial' } as { content: string; maxWait?: number } },
      );

      await changeEvery500ms(rerender);

      expect(onSave).not.toHaveBeenCalled();
    });

    it('applies a maxWait given after the first render', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);

      const { rerender } = renderHook(
        ({ content, maxWait }: { content: string; maxWait?: number }) =>
          useAutoSave({ content, onSave, delay: 1000, maxWait }),
        { initialProps: { content: 'Initial' } as { content: string; maxWait?: number } },
      );

      await changeEvery500ms(rerender, 3000);

      expect(onSave).toHaveBeenCalledTimes(1);
      expect(onSave).toHaveBeenCalledWith('Change 6');
    });

    it('cancels a pending save when disabled', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);

      const { rerender } = renderHook(
        ({ content, enabled }) => useAutoSave({ content, onSave, delay: 1000, enabled }),
        { initialProps: { content: 'Initial', enabled: true } },
      );

      rerender({ content: 'Updated', enabled: true });
      rerender({ content: 'Updated', enabled: false });
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });

      expect(onSave).not.toHaveBeenCalled();
    });
  });
});
