/**
 * useElementsStore initial state, read before any other test changes it.
 */

import { describe, expect, it } from 'vitest';
import { useElementsStore } from './useElementsStore';

describe('useElementsStore initial state', () => {
  it('starts empty, idle and unfiltered', () => {
    expect(useElementsStore.getState()).toMatchObject({
      elements: [],
      selectedElement: null,
      isLoading: false,
      error: null,
      filters: { type: null, searchQuery: '' },
    });
  });
});
