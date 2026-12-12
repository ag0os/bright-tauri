/**
 * Contract tests for containers (docs/contracts/containers.md).
 */

import { invoke } from '@tauri-apps/api/core';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CreateContainerModal } from '@/features/containers/components/CreateContainerModal';
import { useContainersStore } from '@/features/containers/stores/useContainersStore';
import { ContainerSettings } from '@/features/containers/views/ContainerSettings';
import { ContainerView } from '@/features/containers/views/ContainerView';
import { useStoriesStore } from '@/features/stories/stores/useStoriesStore';
import { StoriesList } from '@/features/stories/views/StoriesList';
import { useUniverseStore } from '@/features/universe/stores/useUniverseStore';
import { useContainerKindsStore } from '@/shared/stores/useContainerKindsStore';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import {
  createMockContainer,
  createMockStoryDetail,
  createMockStorySummary,
  mockTauriInvoke,
  renderWithProviders,
  resetTauriMocks,
} from '@/test/utils';
import type {
  Container,
  ContainerChildren,
  CreateContainerInput,
  CreateStoryInput,
  Universe,
} from '@/types';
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

function mockCommandHandler(handlers: Record<string, (args?: Record<string, unknown>) => unknown>) {
  vi.mocked(invoke).mockImplementation((cmd: string, args?: unknown) => {
    const handler = handlers[cmd];
    if (handler) {
      return Promise.resolve(handler(args as Record<string, unknown> | undefined));
    }
    return Promise.reject(new Error(`Unhandled command: ${cmd}`));
  });
}

describe('Containers Contract', () => {
  beforeEach(() => {
    resetTauriMocks();
    useContainerKindsStore.setState({ kinds: [], isLoading: false, error: null });
    useUniverseStore.setState({ currentUniverse: universe, universes: [universe] });
    useContainersStore.getState()._childrenCache.clear();
    useContainersStore.setState({
      containers: [],
      isLoading: false,
      error: null,
      childrenLoading: {},
    });
    useStoriesStore.setState({ stories: [], isLoading: false, error: null });
    useNavigationStore.setState({
      currentRoute: { screen: 'container-view', containerId: 'novel-1' },
      history: [],
    });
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

  it('CONTAINER-VIEW-001 inside a novel offers only Add chapter and creates a chapter while staying in the novel', async () => {
    const user = userEvent.setup();
    const novel = createMockContainer({
      id: 'novel-1',
      universeId: universe.id,
      containerType: 'novel',
      title: 'Sea Fog',
    });
    const childrenState: ContainerChildren = { containers: [], stories: [] };

    mockCommandHandler({
      list_universes: () => [universe],
      list_container_kinds: () => definedKinds,
      get_container: () => novel,
      list_container_children: () => ({
        containers: [...childrenState.containers],
        stories: [...childrenState.stories],
      }),
      create_story: (args) => {
        const input = args?.input as CreateStoryInput;
        const storyType = input.storyType ?? 'chapter';
        childrenState.stories.push(
          createMockStorySummary({
            id: 'ch-1',
            title: input.title,
            storyType,
            containerId: input.containerId,
          }),
        );
        return createMockStoryDetail({
          id: 'ch-1',
          title: input.title,
          storyType,
          containerId: input.containerId,
        });
      },
    });

    renderWithProviders(<ContainerView containerId={novel.id} />);

    const addButtons = await screen.findAllByRole('button', { name: 'Add chapter' });
    expect(addButtons.length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /add container/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add story/i })).not.toBeInTheDocument();

    await user.click(addButtons[0]);

    const dialog = screen.getByRole('dialog', { name: 'Add chapter' });
    expect(within(dialog).queryByRole('combobox', { name: /container/i })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('combobox', { name: /story type/i })).not.toBeInTheDocument();

    await user.type(within(dialog).getByLabelText(/title/i), 'Chapter One');
    await user.click(within(dialog).getByRole('button', { name: 'Add chapter' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(invoke).toHaveBeenCalledWith('create_story', {
      input: expect.objectContaining({
        containerId: 'novel-1',
        storyType: 'chapter',
        title: 'Chapter One',
        description: '',
      }),
    });
    expect(useNavigationStore.getState().currentRoute).toEqual({
      screen: 'container-view',
      containerId: 'novel-1',
    });
    expect(await screen.findByRole('heading', { name: 'Chapters (1)' })).toBeInTheDocument();
    expect(screen.getByText('Chapter One')).toBeInTheDocument();
  });

  it('CONTAINER-VIEW-001 inside a screenplay offers only Add scene and creates a scene while staying in the screenplay', async () => {
    const user = userEvent.setup();
    const screenplay = createMockContainer({
      id: 'script-1',
      universeId: universe.id,
      containerType: 'screenplay',
      title: 'Low Tide',
    });
    const childrenState: ContainerChildren = { containers: [], stories: [] };
    useNavigationStore.setState({
      currentRoute: { screen: 'container-view', containerId: screenplay.id },
      history: [],
    });

    mockCommandHandler({
      list_universes: () => [universe],
      list_container_kinds: () => definedKinds,
      get_container: () => screenplay,
      list_container_children: () => ({
        containers: [...childrenState.containers],
        stories: [...childrenState.stories],
      }),
      create_story: (args) => {
        const input = args?.input as CreateStoryInput;
        const storyType = input.storyType ?? 'scene';
        childrenState.stories.push(
          createMockStorySummary({
            id: 'sc-1',
            title: input.title,
            storyType,
            containerId: input.containerId,
          }),
        );
        return createMockStoryDetail({
          id: 'sc-1',
          title: input.title,
          storyType,
          containerId: input.containerId,
        });
      },
    });

    renderWithProviders(<ContainerView containerId={screenplay.id} />);

    const addButtons = await screen.findAllByRole('button', { name: 'Add scene' });
    expect(addButtons.length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /add container/i })).not.toBeInTheDocument();

    await user.click(addButtons[0]);

    const dialog = screen.getByRole('dialog', { name: 'Add scene' });
    await user.type(within(dialog).getByLabelText(/title/i), 'INT. DOCK - NIGHT');
    await user.click(within(dialog).getByRole('button', { name: 'Add scene' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(invoke).toHaveBeenCalledWith('create_story', {
      input: expect.objectContaining({
        containerId: 'script-1',
        storyType: 'scene',
        title: 'INT. DOCK - NIGHT',
      }),
    });
    expect(useNavigationStore.getState().currentRoute).toEqual({
      screen: 'container-view',
      containerId: 'script-1',
    });
    expect(await screen.findByRole('heading', { name: 'Scenes (1)' })).toBeInTheDocument();
    expect(screen.getByText('INT. DOCK - NIGHT')).toBeInTheDocument();
  });

  it('CONTAINER-VIEW-002 inside a series offers Add story (Episode first) and Add container (Novel first), shows both lists, and stays in the series', async () => {
    const user = userEvent.setup();
    const series = createMockContainer({
      id: 'series-1',
      universeId: universe.id,
      containerType: 'series',
      title: 'The Tides',
    });
    const childrenState: ContainerChildren = { containers: [], stories: [] };
    useNavigationStore.setState({
      currentRoute: { screen: 'container-view', containerId: series.id },
      history: [],
    });

    mockCommandHandler({
      list_universes: () => [universe],
      list_container_kinds: () => definedKinds,
      get_container: () => series,
      list_container_children: () => ({
        containers: [...childrenState.containers],
        stories: [...childrenState.stories],
      }),
      create_story: (args) => {
        const input = args?.input as CreateStoryInput;
        const storyType = input.storyType ?? 'episode';
        childrenState.stories.push(
          createMockStorySummary({
            id: 'ep-1',
            title: input.title,
            storyType,
            containerId: input.containerId,
          }),
        );
        return createMockStoryDetail({
          id: 'ep-1',
          title: input.title,
          storyType,
          containerId: input.containerId,
        });
      },
      create_container: (args) => {
        const input = args?.input as CreateContainerInput;
        const created = createMockContainer({
          id: 'book-1',
          universeId: universe.id,
          parentContainerId: series.id,
          containerType: input.containerType,
          title: input.title,
        });
        childrenState.containers.push(created);
        return created;
      },
    });

    renderWithProviders(<ContainerView containerId={series.id} />);

    // Open Add story directly (no dropdown menu on the button)
    const addStoryButtons = await screen.findAllByRole('button', { name: 'Add story' });
    await user.click(addStoryButtons[0]);

    const storyDialog = screen.getByRole('dialog', { name: 'Add story' });
    const storyTypeSelect = within(storyDialog).getByRole('combobox', { name: /story type/i });
    const storyOptions = selectOptions(storyTypeSelect);
    expect(storyOptions[0]).toEqual(['episode', 'Episode']);
    expect(storyOptions).toHaveLength(8);
    expect(storyTypeSelect).toHaveValue('episode');
    expect(within(storyDialog).queryByText(/more/i)).not.toBeInTheDocument();

    await user.type(within(storyDialog).getByLabelText(/title/i), 'Pilot');
    await user.click(within(storyDialog).getByRole('button', { name: 'Add story' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // Open Add container directly (no dropdown menu on the button)
    await user.click(screen.getByRole('button', { name: 'Add container' }));
    const containerDialog = screen.getByRole('dialog', { name: 'Create container' });
    const kindSelect = within(containerDialog).getByRole('combobox', { name: /container type/i });
    const kindOptions = selectOptions(kindSelect);
    expect(kindOptions[0]).toEqual(['novel', 'Novel']);
    expect(kindOptions).toHaveLength(4);
    expect(kindSelect).toHaveValue('novel');
    expect(within(containerDialog).queryByText(/more/i)).not.toBeInTheDocument();

    await user.type(within(containerDialog).getByLabelText(/title/i), 'Book One');
    await user.click(within(containerDialog).getByRole('button', { name: 'Create container' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // Stayed in the series and both lists are shown.
    expect(useNavigationStore.getState().currentRoute).toEqual({
      screen: 'container-view',
      containerId: series.id,
    });
    expect(await screen.findByRole('heading', { name: 'Containers (1)' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Stories (1)' })).toBeInTheDocument();
    expect(screen.getByText('Book One')).toBeInTheDocument();
    expect(screen.getByText('Pilot')).toBeInTheDocument();
  });

  it('CONTAINER-VIEW-002 inside a collection lists every story type and container kind with nothing hidden behind More', async () => {
    const user = userEvent.setup();
    const collection = createMockContainer({
      id: 'col-1',
      universeId: universe.id,
      containerType: 'collection',
      title: 'Harbor Sketches',
    });

    mockCommandHandler({
      list_universes: () => [universe],
      list_container_kinds: () => definedKinds,
      get_container: () => collection,
      list_container_children: () => ({ containers: [], stories: [] }),
    });

    renderWithProviders(<ContainerView containerId={collection.id} />);

    const addStoryButtons = await screen.findAllByRole('button', { name: 'Add story' });
    await user.click(addStoryButtons[0]);
    const storyDialog = screen.getByRole('dialog', { name: 'Add story' });
    expect(
      selectOptions(within(storyDialog).getByRole('combobox', { name: /story type/i })),
    ).toEqual([
      ['chapter', 'Chapter'],
      ['short-story', 'Short Story'],
      ['scene', 'Scene'],
      ['episode', 'Episode'],
      ['poem', 'Poem'],
      ['outline', 'Outline'],
      ['treatment', 'Treatment'],
      ['script', 'Script'],
    ]);
    expect(within(storyDialog).queryByText(/more/i)).not.toBeInTheDocument();
    await user.click(within(storyDialog).getByRole('button', { name: 'Cancel' }));

    const addContainerButtons = screen.getAllByRole('button', { name: 'Add container' });
    await user.click(addContainerButtons[0]);
    const containerDialog = screen.getByRole('dialog', { name: 'Create container' });
    expect(
      selectOptions(within(containerDialog).getByRole('combobox', { name: /container type/i })),
    ).toEqual([
      ['novel', 'Novel'],
      ['screenplay', 'Screenplay'],
      ['series', 'Series'],
      ['collection', 'Collection'],
    ]);
    expect(within(containerDialog).queryByText(/more/i)).not.toBeInTheDocument();
  });

  it('CONTAINER-VIEW-003 moving a container or story up or down persists the new order across remount', async () => {
    const user = userEvent.setup();
    const series = createMockContainer({
      id: 'series-1',
      universeId: universe.id,
      containerType: 'series',
      title: 'The Tides',
    });
    const book1 = createMockContainer({
      id: 'book-1',
      parentContainerId: series.id,
      containerType: 'novel',
      title: 'Book One',
      order: 0,
    });
    const book2 = createMockContainer({
      id: 'book-2',
      parentContainerId: series.id,
      containerType: 'novel',
      title: 'Book Two',
      order: 1,
    });
    const ep1 = createMockStorySummary({
      id: 'ep-1',
      containerId: series.id,
      storyType: 'episode',
      title: 'Episode One',
      order: 0,
    });
    const ep2 = createMockStorySummary({
      id: 'ep-2',
      containerId: series.id,
      storyType: 'episode',
      title: 'Episode Two',
      order: 1,
    });

    let persisted: ContainerChildren = {
      containers: [book1, book2],
      stories: [ep1, ep2],
    };

    mockCommandHandler({
      list_universes: () => [universe],
      list_container_kinds: () => definedKinds,
      get_container: () => series,
      list_container_children: () => ({
        containers: [...persisted.containers],
        stories: [...persisted.stories],
      }),
      reorder_container_children: (args) => {
        const childIds = (args?.childIds as string[]) ?? [];
        const containerMap = new Map(persisted.containers.map((c) => [c.id, c]));
        const storyMap = new Map(persisted.stories.map((s) => [s.id, s]));
        persisted = {
          containers: childIds
            .map((id) => containerMap.get(id))
            .filter((c): c is Container => c !== undefined),
          stories: childIds
            .map((id) => storyMap.get(id))
            .filter((s): s is typeof ep1 => s !== undefined),
        };
        return undefined;
      },
    });

    const first = renderWithProviders(<ContainerView containerId={series.id} />);
    await screen.findByText('Book One');

    // Move Book One down (becomes [Book Two, Book One])
    await user.click(screen.getByRole('button', { name: 'Move Book One down' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('reorder_container_children', {
        parentId: 'series-1',
        childIds: ['book-2', 'book-1', 'ep-1', 'ep-2'],
      }),
    );

    // Move Episode Two up (becomes [Episode Two, Episode One])
    await user.click(screen.getByRole('button', { name: 'Move Episode Two up' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('reorder_container_children', {
        parentId: 'series-1',
        childIds: ['book-2', 'book-1', 'ep-2', 'ep-1'],
      }),
    );

    first.unmount();
    useContainersStore.getState()._childrenCache.clear();

    renderWithProviders(<ContainerView containerId={series.id} />);
    await screen.findByText('Book Two');

    const rowHeadings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(rowHeadings).toEqual(['Book Two', 'Book One', 'Episode Two', 'Episode One']);
  });
});
