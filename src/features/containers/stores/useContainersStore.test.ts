/**
 * Tests for useContainersStore - Optimistic Reordering
 */

import { invoke } from '@tauri-apps/api/core';
import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Container, ContainerChildren, StorySummary } from '@/types';
import { useContainersStore } from './useContainersStore';

// Mock Tauri invoke
vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}));

const CACHE_TEST_TIME = Date.UTC(2025, 0, 1);

// Helper to create mock Container (DBV: no git fields)
const createMockContainer = (overrides: Partial<Container> = {}): Container => ({
  id: 'container-1',
  universeId: 'u1',
  parentContainerId: null,
  containerType: 'novel',
  title: 'Test Container',
  description: '',
  order: 0,
  createdAt: '2025-01-01T00:00:00Z',
  updatedAt: '2025-01-01T00:00:00Z',
  ...overrides,
});

// Helper to create mock StorySummary (lightweight list type)
const createMockStory = (overrides: Partial<StorySummary> = {}): StorySummary => ({
  id: 'story-1',
  universeId: 'u1',
  containerId: 'parent',
  title: 'Test Story',
  description: '',
  storyType: 'chapter',
  status: 'draft',
  wordCount: 0,
  targetWordCount: null,
  order: 0,
  tags: [],
  color: null,
  favorite: null,
  seriesName: null,
  createdAt: '2025-01-01T00:00:00Z',
  updatedAt: '2025-01-01T00:00:00Z',
  lastEditedAt: '2025-01-01T00:00:00Z',
  version: 1,
  variationGroupId: 'group-1',
  variationType: 'original',
  parentVariationId: null,
  ...overrides,
});

describe('useContainersStore - Optimistic Reordering', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(Date, 'now').mockReturnValue(CACHE_TEST_TIME);
    // Reset store state before each test (including clearing the cache)
    act(() => {
      const store = useContainersStore.getState();
      store._childrenCache.clear();
      useContainersStore.setState({
        containers: [],
        selectedContainer: null,
        isLoading: false,
        error: null,
        childrenLoading: {},
      });
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('optimistically updates container order immediately', async () => {
    // Setup: Create mock containers
    const mockContainers: Container[] = [
      createMockContainer({
        id: 'c1',
        title: 'Container 1',
        parentContainerId: 'parent',
        order: 0,
      }),
      createMockContainer({
        id: 'c2',
        title: 'Container 2',
        parentContainerId: 'parent',
        order: 1,
      }),
    ];

    const mockChildren: ContainerChildren = {
      containers: mockContainers,
      stories: [],
    };

    // Set up initial state using cache
    act(() => {
      const store = useContainersStore.getState();
      store._childrenCache.set('parent', mockChildren);
    });

    // A normal pause must not expire the five-minute cache.
    vi.mocked(Date.now).mockReturnValue(CACHE_TEST_TIME + 1000);

    // Mock successful backend call
    vi.mocked(invoke).mockResolvedValue(undefined);

    // Get the store functions
    const { reorderChildren, getContainerChildren } = useContainersStore.getState();

    // Swap containers: c2 should come before c1
    const newContainerOrder = ['c2', 'c1'];

    // Execute reorder
    const reorderPromise = act(async () => {
      await reorderChildren('parent', newContainerOrder, []);
    });

    // Check optimistic update happened immediately (before backend resolves)
    const childrenDuringUpdate = getContainerChildren('parent');
    expect(childrenDuringUpdate?.containers[0].id).toBe('c2');
    expect(childrenDuringUpdate?.containers[1].id).toBe('c1');

    // Wait for backend call to complete
    await reorderPromise;

    // Verify backend was called
    expect(invoke).toHaveBeenCalledWith('reorder_container_children', {
      parentId: 'parent',
      childIds: ['c2', 'c1'],
    });
  });

  it('reverts to original order on backend error', async () => {
    // Setup: Create mock containers
    const mockContainers: Container[] = [
      createMockContainer({
        id: 'c1',
        title: 'Container 1',
        parentContainerId: 'parent',
        order: 0,
      }),
      createMockContainer({
        id: 'c2',
        title: 'Container 2',
        parentContainerId: 'parent',
        order: 1,
      }),
    ];

    const mockChildren: ContainerChildren = {
      containers: mockContainers,
      stories: [],
    };

    // Set up initial state using cache
    act(() => {
      const store = useContainersStore.getState();
      store._childrenCache.set('parent', mockChildren);
    });

    // Mock backend error
    vi.mocked(invoke).mockRejectedValue('Query returned no rows');

    // Get the store functions
    const { reorderChildren, getContainerChildren } = useContainersStore.getState();

    // Save original order
    const originalOrder = mockChildren.containers.map((c) => c.id);

    // Swap containers: c2 should come before c1
    const newContainerOrder = ['c2', 'c1'];

    // Execute reorder (should fail)
    await act(async () => {
      try {
        await reorderChildren('parent', newContainerOrder, []);
      } catch {
        // Expected error
      }
    });

    // Verify order was reverted to original
    const childrenAfterError = getContainerChildren('parent');
    expect(childrenAfterError?.containers[0].id).toBe(originalOrder[0]);
    expect(childrenAfterError?.containers[1].id).toBe(originalOrder[1]);

    // Verify error was set in store
    expect(useContainersStore.getState().error).toBe('Failed to reorder children');
  });

  it('optimistically updates story order immediately', async () => {
    // Setup: Create mock stories
    const mockStories: StorySummary[] = [
      createMockStory({ id: 's1', title: 'Story 1', order: 0 }),
      createMockStory({ id: 's2', title: 'Story 2', order: 1 }),
    ];

    const mockChildren: ContainerChildren = {
      containers: [],
      stories: mockStories,
    };

    const reorderedMockChildren: ContainerChildren = {
      containers: [],
      stories: [mockStories[1], mockStories[0]], // s2, s1
    };

    // Set up initial state using cache
    act(() => {
      const store = useContainersStore.getState();
      store._childrenCache.set('parent', mockChildren);
    });

    // Mock successful backend call and loadContainerChildren to return reordered data
    vi.mocked(invoke)
      .mockResolvedValueOnce(undefined) // reorder_container_children
      .mockResolvedValueOnce(reorderedMockChildren); // list_container_children

    // Get the store functions
    const { reorderChildren, getContainerChildren } = useContainersStore.getState();

    // Swap stories: s2 should come before s1
    const newStoryOrder = ['s2', 's1'];

    // Execute reorder
    await act(async () => {
      await reorderChildren('parent', [], newStoryOrder);
    });

    // Check final state after reload
    const childrenAfterUpdate = getContainerChildren('parent');
    expect(childrenAfterUpdate?.stories[0].id).toBe('s2');
    expect(childrenAfterUpdate?.stories[1].id).toBe('s1');

    // Verify backend was called
    expect(invoke).toHaveBeenCalledWith('reorder_container_children', {
      parentId: 'parent',
      childIds: ['s2', 's1'],
    });
  });

  it('handles mixed container and story reordering', async () => {
    // Setup: Create mock containers and stories
    const mockContainers: Container[] = [
      createMockContainer({
        id: 'c1',
        title: 'Container 1',
        parentContainerId: 'parent',
        order: 0,
      }),
    ];

    const mockStories: StorySummary[] = [createMockStory({ id: 's1', title: 'Story 1', order: 0 })];

    const mockChildren: ContainerChildren = {
      containers: mockContainers,
      stories: mockStories,
    };

    // Set up initial state using cache
    act(() => {
      const store = useContainersStore.getState();
      store._childrenCache.set('parent', mockChildren);
    });

    // Mock successful backend call and loadContainerChildren to return same data
    vi.mocked(invoke)
      .mockResolvedValueOnce(undefined) // reorder_container_children
      .mockResolvedValueOnce(mockChildren); // list_container_children

    // Get the store functions
    const { reorderChildren, getContainerChildren } = useContainersStore.getState();

    // Execute reorder
    await act(async () => {
      await reorderChildren('parent', ['c1'], ['s1']);
    });

    // Verify both are still present
    const childrenAfterUpdate = getContainerChildren('parent');
    expect(childrenAfterUpdate?.containers).toHaveLength(1);
    expect(childrenAfterUpdate?.stories).toHaveLength(1);

    // Verify backend was called
    expect(invoke).toHaveBeenCalledWith('reorder_container_children', {
      parentId: 'parent',
      childIds: ['c1', 's1'],
    });
  });

  it('does not update if children not loaded', async () => {
    // Don't set up any children in state
    vi.mocked(invoke).mockResolvedValue(undefined);

    const { optimisticReorderChildren } = useContainersStore.getState();

    // Execute optimistic reorder (should be a no-op)
    act(() => {
      optimisticReorderChildren('parent', ['c1', 'c2'], []);
    });

    // Verify state was not modified (cache should be empty)
    expect(useContainersStore.getState()._childrenCache.size).toBe(0);
  });

  it('handles container creation failure and sets error state', async () => {
    // Mock backend refusal
    vi.mocked(invoke).mockRejectedValue({
      kind: 'refusal',
      message: 'A Novel holds only chapters, not child containers.',
    });

    // Get the store function
    const { createContainer } = useContainersStore.getState();

    // Try to create a container (should fail)
    await act(async () => {
      try {
        await createContainer({
          universeId: 'u1',
          parentContainerId: 'parent-with-stories',
          containerType: 'novel',
          title: 'New Novel',
          description: 'A new novel',
          order: 0,
        });
      } catch {
        // Expected error
      }
    });

    // Verify error was set in store
    const state = useContainersStore.getState();
    expect(state.error).toBe('A Novel holds only chapters, not child containers.');

    // Verify isLoading is false
    expect(state.isLoading).toBe(false);

    // Verify backend was called with correct parameters
    expect(invoke).toHaveBeenCalledWith('create_container', {
      input: {
        universeId: 'u1',
        parentContainerId: 'parent-with-stories',
        containerType: 'novel',
        title: 'New Novel',
        description: 'A new novel',
        order: 0,
      },
    });
  });

  it('surfaces tagged refusals and general fallbacks across all container store actions', async () => {
    const cases: Array<{
      run: () => Promise<unknown>;
      fallback: string;
      refusalMessage?: string;
      invalidArgsError?: string;
    }> = [
      {
        run: () => useContainersStore.getState().loadContainers('u1'),
        fallback: 'Failed to load containers',
      },
      {
        run: () =>
          useContainersStore.getState().createContainer({
            universeId: 'u1',
            parentContainerId: null,
            containerType: 'novel',
            title: 'Book',
            description: null,
            order: null,
          }),
        fallback: 'Failed to create container',
        refusalMessage: 'A Novel holds only chapters, not child containers.',
        invalidArgsError:
          'invalid args `input` for command `create_container`: missing field `title`',
      },
      {
        run: () => useContainersStore.getState().getContainer('c1'),
        fallback: 'Failed to get container',
      },
      {
        run: () =>
          useContainersStore.getState().updateContainer('c1', {
            title: 'Updated',
            description: null,
            containerType: 'novel',
            order: null,
          }),
        fallback: 'Failed to update container',
        refusalMessage:
          'Cannot change to Novel because this container holds child containers. A Novel holds only chapters.',
        invalidArgsError:
          'invalid args `id` for command `update_container`: command update_container missing required key id',
      },
      {
        run: () => useContainersStore.getState().deleteContainer('c1'),
        fallback: 'Failed to delete container',
      },
      {
        run: () => useContainersStore.getState().loadContainerChildren('c1'),
        fallback: 'Failed to load container children',
      },
      {
        run: () => useContainersStore.getState().reorderChildren('c1', ['c2'], []),
        fallback: 'Failed to reorder children',
      },
    ];

    for (const { run, fallback, refusalMessage, invalidArgsError } of cases) {
      if (refusalMessage && invalidArgsError) {
        const refusal = { kind: 'refusal', message: refusalMessage };
        vi.mocked(invoke).mockRejectedValueOnce(refusal);
        await expect(run()).rejects.toEqual(refusal);
        expect(useContainersStore.getState().error).toBe(refusalMessage);

        const internal = { kind: 'internal', message: 'Query returned no rows' };
        vi.mocked(invoke).mockRejectedValueOnce(internal);
        await expect(run()).rejects.toEqual(internal);
        expect(useContainersStore.getState().error).toBe(fallback);

        vi.mocked(invoke).mockRejectedValueOnce(invalidArgsError);
        await expect(run()).rejects.toBe(invalidArgsError);
        expect(useContainersStore.getState().error).toBe(fallback);
        expect(useContainersStore.getState().error).not.toBe(invalidArgsError);
      } else {
        vi.mocked(invoke).mockRejectedValueOnce('Query returned no rows');
        await expect(run()).rejects.toBe('Query returned no rows');
        expect(useContainersStore.getState().error).toBe(fallback);
      }

      vi.mocked(invoke).mockRejectedValueOnce(null);
      await expect(run()).rejects.toBeNull();
      expect(useContainersStore.getState().error).toBe(fallback);
    }
  });
});
