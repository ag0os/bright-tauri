/**
 * Tests for useContainerKindsStore and container kind helpers.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { mockTauriInvoke, resetTauriMocks } from '@/test/utils';
import type { ContainerKind } from '@/types/ContainerKind';
import {
  canContainerHoldStoryType,
  findContainerKind,
  getContainerKindLabel,
  orderContainerKinds,
  useContainerKindsStore,
} from './useContainerKindsStore';

const sampleKinds: ContainerKind[] = [
  {
    id: 'novel',
    label: 'Novel',
    category: 'work',
    icon: 'book',
    partStoryType: 'chapter',
    partLabel: 'Chapter',
    partPluralLabel: 'Chapters',
    preferredStoryType: null,
    preferredContainerKind: null,
  },
  {
    id: 'screenplay',
    label: 'Screenplay',
    category: 'work',
    icon: 'film-slate',
    partStoryType: 'scene',
    partLabel: 'Scene',
    partPluralLabel: 'Scenes',
    preferredStoryType: null,
    preferredContainerKind: null,
  },
  {
    id: 'series',
    label: 'Series',
    category: 'grouping',
    icon: 'books',
    partStoryType: null,
    partLabel: null,
    partPluralLabel: null,
    preferredStoryType: 'episode',
    preferredContainerKind: 'novel',
  },
  {
    id: 'collection',
    label: 'Collection',
    category: 'grouping',
    icon: 'folder-open',
    partStoryType: null,
    partLabel: null,
    partPluralLabel: null,
    preferredStoryType: null,
    preferredContainerKind: null,
  },
];

describe('useContainerKindsStore', () => {
  beforeEach(() => {
    resetTauriMocks();
    useContainerKindsStore.setState({ kinds: [], isLoading: false, error: null });
  });

  it('loads container kinds from the backend command and clears loading state', async () => {
    mockTauriInvoke('list_container_kinds', sampleKinds);

    const loaded = await useContainerKindsStore.getState().loadKinds();

    expect(loaded).toEqual(sampleKinds);
    expect(useContainerKindsStore.getState()).toMatchObject({
      kinds: sampleKinds,
      isLoading: false,
      error: null,
    });
  });

  it('sets isLoading true while awaiting the backend response and clears stale errors', async () => {
    let resolveKinds!: (value: ContainerKind[]) => void;
    mockTauriInvoke(
      'list_container_kinds',
      () =>
        new Promise<ContainerKind[]>((resolve) => {
          resolveKinds = resolve;
        }),
    );
    useContainerKindsStore.setState({ error: 'Previous error' });

    const pending = useContainerKindsStore.getState().loadKinds();
    expect(useContainerKindsStore.getState().isLoading).toBe(true);
    expect(useContainerKindsStore.getState().error).toBeNull();

    resolveKinds(sampleKinds);
    await pending;

    expect(useContainerKindsStore.getState().isLoading).toBe(false);
    expect(useContainerKindsStore.getState().kinds).toEqual(sampleKinds);
  });

  it('records the general fallback when loading container kinds rejects with an Error', async () => {
    mockTauriInvoke('list_container_kinds', () =>
      Promise.reject(new Error('Database unavailable')),
    );

    const loaded = await useContainerKindsStore.getState().loadKinds();

    expect(loaded).toEqual([]);
    expect(useContainerKindsStore.getState()).toMatchObject({
      kinds: [],
      isLoading: false,
      error: 'Failed to load container kinds',
    });
  });

  it('falls back to the general message for plain string, blank, and null rejections', async () => {
    for (const rejection of ['Kinds table unavailable', '', '   ', null]) {
      mockTauriInvoke('list_container_kinds', () => Promise.reject(rejection));

      const loaded = await useContainerKindsStore.getState().loadKinds();

      expect(loaded).toEqual([]);
      expect(useContainerKindsStore.getState().error).toBe('Failed to load container kinds');
      expect(useContainerKindsStore.getState().isLoading).toBe(false);
    }
  });

  it('finds a kind by id and formats labels with fallback capitalization', () => {
    const customKinds: ContainerKind[] = [
      ...sampleKinds,
      {
        id: 'short-book',
        label: 'Novella Edition',
        category: 'work',
        icon: 'book',
        partStoryType: 'chapter',
        partLabel: 'Chapter',
        partPluralLabel: 'Chapters',
        preferredStoryType: null,
        preferredContainerKind: null,
      },
    ];

    expect(findContainerKind(customKinds, 'screenplay')?.label).toBe('Screenplay');
    expect(findContainerKind(customKinds, 'unknown')).toBeUndefined();

    expect(getContainerKindLabel(customKinds, 'short-book')).toBe('Novella Edition');
    expect(getContainerKindLabel([], 'screenplay')).toBe('Screenplay');
    expect(getContainerKindLabel(customKinds, 'anthology')).toBe('Anthology');
  });

  it('orders kinds with the preferred kind first while preserving remaining order', () => {
    expect(orderContainerKinds(sampleKinds, null).map((k) => k.id)).toEqual([
      'novel',
      'screenplay',
      'series',
      'collection',
    ]);
    expect(orderContainerKinds(sampleKinds, 'series').map((k) => k.id)).toEqual([
      'series',
      'novel',
      'screenplay',
      'collection',
    ]);
    expect(orderContainerKinds(sampleKinds, 'missing').map((k) => k.id)).toEqual([
      'novel',
      'screenplay',
      'series',
      'collection',
    ]);
  });

  it('determines which container kinds can hold a given story type', () => {
    expect(canContainerHoldStoryType(sampleKinds, 'series', 'episode')).toBe(true);
    expect(canContainerHoldStoryType(sampleKinds, 'series', 'chapter')).toBe(true);
    expect(canContainerHoldStoryType(sampleKinds, 'collection', 'script')).toBe(true);

    expect(canContainerHoldStoryType(sampleKinds, 'novel', 'chapter')).toBe(true);
    expect(canContainerHoldStoryType(sampleKinds, 'novel', 'scene')).toBe(false);

    expect(canContainerHoldStoryType(sampleKinds, 'screenplay', 'scene')).toBe(true);
    expect(canContainerHoldStoryType(sampleKinds, 'screenplay', 'chapter')).toBe(false);

    expect(canContainerHoldStoryType(sampleKinds, 'unknown', 'chapter')).toBe(false);
    expect(canContainerHoldStoryType([], 'novel', 'chapter')).toBe(false);
  });
});
