/**
 * Initial-state test for useContainerKindsStore (runs before any setState call).
 */

import { describe, expect, it } from 'vitest';
import { useContainerKindsStore } from './useContainerKindsStore';

describe('useContainerKindsStore - initial state', () => {
  it('starts empty and not loading with no error', () => {
    const state = useContainerKindsStore.getState();
    expect(state.kinds).toEqual([]);
    expect(state.isLoading).toBe(false);
    expect(state.error).toBeNull();
  });
});
