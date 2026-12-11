/**
 * Contract tests for containers (docs/contracts/containers.md).
 */

import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CreateContainerModal } from '@/features/containers/components/CreateContainerModal';
import { useContainersStore } from '@/features/containers/stores/useContainersStore';
import { ContainerSettings } from '@/features/containers/views/ContainerSettings';
import { useStoriesStore } from '@/features/stories/stores/useStoriesStore';
import { StoriesList } from '@/features/stories/views/StoriesList';
import { useUniverseStore } from '@/features/universe/stores/useUniverseStore';
import { useContainerKindsStore } from '@/shared/stores/useContainerKindsStore';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import { mockTauriInvoke, renderWithProviders, resetTauriMocks } from '@/test/utils';
import type { Container, Universe } from '@/types';
import type { ContainerKind } from '@/types/ContainerKind';

const definedKinds: ContainerKind[] = [
  {
    id: 'novel',
    label: 'Novel',
    category: 'work',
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

const savedContainer: Container = {
  id: 'series-1',
  universeId: universe.id,
  parentContainerId: null,
  containerType: 'series',
  title: 'The Tides',
  description: null,
  order: 0,
  createdAt: '2026-01-20T10:00:00Z',
  updatedAt: '2026-01-20T10:00:00Z',
};

function selectOptions(element: HTMLElement) {
  return within(element)
    .getAllByRole('option')
    .map((option) => [(option as HTMLOptionElement).value, option.textContent]);
}

describe('Containers Contract', () => {
  beforeEach(() => {
    resetTauriMocks();
    useContainerKindsStore.setState({ kinds: [], isLoading: false, error: null });
    useUniverseStore.setState({ currentUniverse: universe, universes: [universe] });
    useContainersStore.setState({ containers: [], isLoading: false, error: null });
    useStoriesStore.setState({ stories: [], isLoading: false, error: null });
  });

  it('CONTAINER-KINDS-001 CreateContainerModal offers exactly the kinds from the single definition', async () => {
    mockTauriInvoke('list_container_kinds', definedKinds);

    renderWithProviders(<CreateContainerModal onClose={vi.fn()} />);

    const field = screen.getByRole('combobox', { name: /container type/i });
    await waitFor(() =>
      expect(selectOptions(field)).toEqual([
        ['novel', 'Novel'],
        ['screenplay', 'Screenplay'],
        ['series', 'Series'],
        ['collection', 'Collection'],
      ]),
    );
  });

  it('CONTAINER-KINDS-001 ContainerSettings offers exactly the kinds from the single definition', async () => {
    mockTauriInvoke('list_container_kinds', definedKinds);
    mockTauriInvoke('get_container', savedContainer);
    useNavigationStore.setState({
      currentRoute: { screen: 'container-settings', containerId: savedContainer.id },
    });

    renderWithProviders(<ContainerSettings />);

    const field = await screen.findByRole('combobox', { name: /container type/i });
    expect(selectOptions(field)).toEqual([
      ['novel', 'Novel'],
      ['screenplay', 'Screenplay'],
      ['series', 'Series'],
      ['collection', 'Collection'],
    ]);
    expect(field).toHaveValue('series');
  });

  it('CONTAINER-KINDS-001 StoriesList container filter offers All Containers and exactly the kinds from the single definition', async () => {
    mockTauriInvoke('list_container_kinds', definedKinds);
    mockTauriInvoke('list_stories_by_universe', []);
    mockTauriInvoke('list_containers', []);
    mockTauriInvoke('list_universes', [universe]);

    renderWithProviders(<StoriesList />);

    const filter = await screen.findByRole('combobox', {
      name: (_, element) =>
        element instanceof HTMLSelectElement &&
        Array.from(element.options).some((opt) => opt.text === 'All Containers'),
    });

    await waitFor(() =>
      expect(selectOptions(filter)).toEqual([
        ['', 'All Containers'],
        ['novel', 'Novel'],
        ['screenplay', 'Screenplay'],
        ['series', 'Series'],
        ['collection', 'Collection'],
      ]),
    );
  });

  it('CONTAINER-KINDS-001 screens reflect whatever kinds the single definition returns', async () => {
    const customDefinition: ContainerKind[] = [
      {
        id: 'anthology',
        label: 'Anthology',
        category: 'grouping',
        partStoryType: null,
        partLabel: null,
        partPluralLabel: null,
        preferredStoryType: null,
        preferredContainerKind: null,
      },
    ];
    mockTauriInvoke('list_container_kinds', customDefinition);

    renderWithProviders(<CreateContainerModal onClose={vi.fn()} />);

    const field = screen.getByRole('combobox', { name: /container type/i });
    await waitFor(() => expect(selectOptions(field)).toEqual([['anthology', 'Anthology']]));
  });
});
