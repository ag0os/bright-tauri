/**
 * Contract tests for the Create Story modal (docs/contracts/create-story-modal.md).
 */

import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useContainersStore } from '@/features/containers/stores/useContainersStore';
import { useStoriesStore } from '@/features/stories/stores/useStoriesStore';
import { StoriesList } from '@/features/stories/views/StoriesList';
import { useUniverseStore } from '@/features/universe/stores/useUniverseStore';
import { CreateStoryModal } from '@/shared/components/CreateStoryModal';
import { useContainerKindsStore } from '@/shared/stores/useContainerKindsStore';
import { mockTauriInvoke, renderWithProviders, resetTauriMocks } from '@/test/utils';
import type { Container, Universe } from '@/types';
import type { ContainerKind } from '@/types/ContainerKind';

const definedKinds: ContainerKind[] = [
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

const universe: Universe = {
  id: 'universe-1',
  name: 'Harbor Towns',
  description: 'Coastal stories',
  createdAt: '2026-01-20T10:00:00Z',
  updatedAt: '2026-01-20T10:00:00Z',
  genre: null,
  tone: null,
  worldbuildingNotes: null,
  themes: null,
  status: 'active',
  color: null,
  icon: null,
  tags: null,
};

function container(
  id: string,
  title: string,
  containerType: string,
  parentContainerId: string | null = null,
  universeId = universe.id,
): Container {
  return {
    id,
    universeId,
    parentContainerId,
    containerType,
    title,
    description: null,
    order: 0,
    createdAt: '2026-01-20T10:00:00Z',
    updatedAt: '2026-01-20T10:00:00Z',
  };
}

const containers = [
  container('series-1', 'The Tides', 'series'),
  container('novel-1', 'Book One', 'novel', 'series-1'),
  container('screenplay-1', 'Low Tide', 'screenplay'),
  container('collection-1', 'Harbor Sketches', 'collection'),
  container('novel-2', 'Inland', 'novel', null, 'universe-2'),
];

const offeredForChapter = [
  ['', 'Standalone (no container)'],
  ['series-1', 'The Tides'],
  ['novel-1', 'Book One'],
  ['collection-1', 'Harbor Sketches'],
];

const offeredForScene = [
  ['', 'Standalone (no container)'],
  ['series-1', 'The Tides'],
  ['screenplay-1', 'Low Tide'],
  ['collection-1', 'Harbor Sketches'],
];

const offeredForShortStory = [
  ['', 'Standalone (no container)'],
  ['series-1', 'The Tides'],
  ['collection-1', 'Harbor Sketches'],
];

function containerOptions() {
  return within(screen.getByRole('combobox', { name: /container/i }))
    .getAllByRole('option')
    .map((option) => [(option as HTMLOptionElement).value, option.textContent]);
}

describe('CreateStoryModal Contract', () => {
  beforeEach(() => {
    resetTauriMocks();
    useUniverseStore.setState({ currentUniverse: universe, universes: [universe] });
    useContainersStore.setState({ containers });
    useStoriesStore.setState({ stories: [], isLoading: false, error: null });
    useContainerKindsStore.setState({ kinds: definedKinds, isLoading: false, error: null });
    mockTauriInvoke('list_containers', containers);
    mockTauriInvoke('list_container_kinds', definedKinds);
    mockTauriInvoke('list_stories_by_universe', []);
    mockTauriInvoke('list_universes', [universe]);
  });

  it('CREATE-STORY-001 offers Standalone, every grouping (even with child containers), and only works matching the chosen story type', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <CreateStoryModal universeId={universe.id} containers={containers} onClose={vi.fn()} />,
    );

    // Default story type is chapter: groupings + novels, no screenplays, no other-universe containers.
    expect(containerOptions()).toEqual(offeredForChapter);

    // Switching to scene offers groupings + screenplays, no novels.
    const storyTypeField = screen.getByRole('combobox', { name: /story type/i });
    await user.selectOptions(storyTypeField, 'scene');
    expect(containerOptions()).toEqual(offeredForScene);

    // Switching to short-story offers groupings only, no works.
    await user.selectOptions(storyTypeField, 'short-story');
    expect(containerOptions()).toEqual(offeredForShortStory);
  });

  it('CREATE-STORY-001 containers and kinds loaded after the modal opens are filtered the same way', async () => {
    useContainerKindsStore.setState({ kinds: [], isLoading: false, error: null });
    renderWithProviders(<CreateStoryModal universeId={universe.id} onClose={vi.fn()} />);

    await waitFor(() => expect(containerOptions()).toEqual(offeredForChapter));
  });

  it('CREATE-STORY-001 with no current universe only Standalone is offered', () => {
    renderWithProviders(
      <CreateStoryModal universeId={null} containers={containers} onClose={vi.fn()} />,
    );

    expect(containerOptions()).toEqual([['', 'Standalone (no container)']]);
  });

  it('CREATE-STORY-001 before container kinds finish loading only Standalone is offered', async () => {
    let resolveKinds!: (value: ContainerKind[]) => void;
    useContainerKindsStore.setState({ kinds: [], isLoading: false, error: null });
    mockTauriInvoke(
      'list_container_kinds',
      () =>
        new Promise<ContainerKind[]>((resolve) => {
          resolveKinds = resolve;
        }),
    );

    renderWithProviders(
      <CreateStoryModal universeId={universe.id} containers={containers} onClose={vi.fn()} />,
    );

    expect(containerOptions()).toEqual([['', 'Standalone (no container)']]);

    resolveKinds(definedKinds);
    await waitFor(() => expect(containerOptions()).toEqual(offeredForChapter));
  });

  it('CREATE-STORY-001 holds when opened from StoriesList New Story button', async () => {
    const user = userEvent.setup();
    renderWithProviders(<StoriesList />);

    await user.click(await screen.findByRole('button', { name: /new story/i }));

    await waitFor(() => expect(containerOptions()).toEqual(offeredForChapter));
    await user.selectOptions(screen.getByRole('combobox', { name: /story type/i }), 'scene');
    expect(containerOptions()).toEqual(offeredForScene);
  });
});
