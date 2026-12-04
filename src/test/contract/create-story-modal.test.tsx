/**
 * Contract tests for the Create Story modal (docs/contracts/create-story-modal.md).
 */

import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useContainersStore } from '@/features/containers/stores/useContainersStore';
import { CreateStoryModal } from '@/features/stories/components/CreateStoryModal';
import { useUniverseStore } from '@/features/universe/stores/useUniverseStore';
import { mockTauriInvoke, renderWithProviders } from '@/test/utils';
import type { Container, Universe } from '@/types';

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
  container('collection-1', 'Harbor Sketches', 'collection'),
  container('novel-2', 'Inland', 'novel', null, 'universe-2'),
];

const offeredLeaves = [
  ['', 'Standalone (no container)'],
  ['novel-1', 'Book One'],
  ['collection-1', 'Harbor Sketches'],
];

function containerOptions() {
  return within(screen.getByRole('combobox', { name: /container/i }))
    .getAllByRole('option')
    .map((option) => [(option as HTMLOptionElement).value, option.textContent]);
}

describe('CreateStoryModal Contract', () => {
  beforeEach(() => {
    useUniverseStore.setState({ currentUniverse: universe });
    useContainersStore.setState({ containers });
    mockTauriInvoke('list_containers', containers);
  });

  it('CREATE-STORY-001 the Container field offers Standalone and only leaf containers of the current universe', () => {
    renderWithProviders(<CreateStoryModal onClose={vi.fn()} />);

    expect(containerOptions()).toEqual(offeredLeaves);
  });

  it('CREATE-STORY-001 containers loaded after the modal opens are filtered the same way', async () => {
    useContainersStore.setState({ containers: [] });
    renderWithProviders(<CreateStoryModal onClose={vi.fn()} />);

    await waitFor(() => expect(containerOptions()).toEqual(offeredLeaves));
  });

  it('CREATE-STORY-001 with no current universe only Standalone is offered', () => {
    useUniverseStore.setState({ currentUniverse: null });
    renderWithProviders(<CreateStoryModal onClose={vi.fn()} />);

    expect(containerOptions()).toEqual([['', 'Standalone (no container)']]);
  });
});
