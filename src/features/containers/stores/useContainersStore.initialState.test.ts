/**
 * useContainersStore initial state and children cache lifetime. The initial
 * state test runs first, before any other test changes the store.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockTauriInvoke } from '@/test/utils';
import type { ContainerChildren } from '@/types';
import { useContainersStore } from './useContainersStore';

describe('useContainersStore initial state', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts empty, idle and unfiltered', () => {
    expect(useContainersStore.getState()).toMatchObject({
      containers: [],
      selectedContainer: null,
      isLoading: false,
      error: null,
      childrenLoading: {},
      filters: { containerType: null, searchQuery: '' },
    });
  });

  it('keeps loaded children for five minutes', async () => {
    vi.useFakeTimers({ now: new Date('2026-01-20T10:00:00Z') });
    const children: ContainerChildren = { containers: [], stories: [] };
    mockTauriInvoke('list_container_children', children);

    await useContainersStore.getState().loadContainerChildren('series-1');

    vi.setSystemTime(new Date('2026-01-20T10:05:00Z'));
    expect(useContainersStore.getState().getContainerChildren('series-1')).toEqual(children);
    vi.setSystemTime(new Date('2026-01-20T10:05:00.001Z'));
    expect(useContainersStore.getState().getContainerChildren('series-1')).toBeNull();
  });
});
