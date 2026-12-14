/**
 * Contract tests for containers (docs/contracts/containers.md).
 */

import { invoke } from '@tauri-apps/api/core';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '@/App';
import { ContainerCard } from '@/features/containers/components/ContainerCard';
import { CreateContainerModal } from '@/features/containers/components/CreateContainerModal';
import { useContainersStore } from '@/features/containers/stores/useContainersStore';
import { ContainerSettings } from '@/features/containers/views/ContainerSettings';
import { ContainerView } from '@/features/containers/views/ContainerView';
import { useStoriesStore } from '@/features/stories/stores/useStoriesStore';
import { StoriesList } from '@/features/stories/views/StoriesList';
import { StorySettings } from '@/features/stories/views/StorySettings';
import { useUniverseStore } from '@/features/universe/stores/useUniverseStore';
import { CreateStoryModal } from '@/shared/components/CreateStoryModal';
import { useContainerKindsStore } from '@/shared/stores/useContainerKindsStore';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import { useToastStore } from '@/shared/stores/useToastStore';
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
    useToastStore.setState({ toasts: [] });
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

  it('CONTAINER-KINDS-001 all three screens reflect whatever kinds the single definition returns', async () => {
    const customDefinition: ContainerKind[] = [
      {
        id: 'anthology',
        label: 'Anthology',
        category: 'grouping',
        icon: 'books',
        partStoryType: null,
        partLabel: null,
        partPluralLabel: null,
        preferredStoryType: null,
        preferredContainerKind: null,
      },
      {
        id: 'monograph',
        label: 'Monograph',
        category: 'work',
        icon: 'book',
        partStoryType: 'chapter',
        partLabel: 'Chapter',
        partPluralLabel: 'Chapters',
        preferredStoryType: null,
        preferredContainerKind: null,
      },
    ];
    mockTauriInvoke('list_container_kinds', customDefinition);

    // 1. CreateContainerModal
    const modalView = renderWithProviders(<CreateContainerModal onClose={vi.fn()} />);
    const modalField = screen.getByRole('combobox', { name: /container type/i });
    await waitFor(() =>
      expect(selectOptions(modalField)).toEqual([
        ['anthology', 'Anthology'],
        ['monograph', 'Monograph'],
      ]),
    );
    modalView.unmount();

    // 2. ContainerSettings
    useContainerKindsStore.setState({ kinds: [], isLoading: false, error: null });
    mockTauriInvoke('get_container', { ...savedContainer, containerType: 'anthology' });
    useNavigationStore.setState({
      currentRoute: { screen: 'container-settings', containerId: savedContainer.id },
    });
    const settingsView = renderWithProviders(<ContainerSettings />);
    const settingsField = await screen.findByRole('combobox', { name: /container type/i });
    expect(selectOptions(settingsField)).toEqual([
      ['anthology', 'Anthology'],
      ['monograph', 'Monograph'],
    ]);
    expect(settingsField).toHaveValue('anthology');
    settingsView.unmount();

    // 3. StoriesList container filter
    useContainerKindsStore.setState({ kinds: [], isLoading: false, error: null });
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
        ['anthology', 'Anthology'],
        ['monograph', 'Monograph'],
      ]),
    );
  });

  it('CONTAINER-KINDS-001 ContainerCard and ContainerView display kind labels from the definition rather than capitalizing ids', async () => {
    const customKinds: ContainerKind[] = [
      {
        id: 'story-arc',
        label: 'Story Arc Volume',
        category: 'grouping',
        icon: 'books',
        partStoryType: null,
        partLabel: null,
        partPluralLabel: null,
        preferredStoryType: null,
        preferredContainerKind: null,
      },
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
    const arc = createMockContainer({
      id: 'arc-1',
      universeId: universe.id,
      containerType: 'story-arc',
      title: 'Harbor Arc',
    });
    const novella = createMockContainer({
      id: 'novella-1',
      universeId: universe.id,
      parentContainerId: arc.id,
      containerType: 'short-book',
      title: 'Low Water',
    });

    // 1. ContainerCard badge reads label from the definition
    useContainerKindsStore.setState({ kinds: customKinds, isLoading: false, error: null });
    const cardView = renderWithProviders(
      <ContainerCard container={arc} onClick={vi.fn()} onDelete={vi.fn()} />,
    );
    expect(screen.getByText('Story Arc Volume')).toBeInTheDocument();
    expect(screen.queryByText('Story-arc')).not.toBeInTheDocument();
    cardView.unmount();

    // 2. ContainerView header badge and child container row badge read labels from the definition
    useContainerKindsStore.setState({ kinds: [], isLoading: false, error: null });
    useNavigationStore.setState({
      currentRoute: { screen: 'container-view', containerId: arc.id },
      history: [],
    });
    mockCommandHandler({
      list_universes: () => [universe],
      list_container_kinds: () => customKinds,
      get_container: () => arc,
      list_container_children: () => ({ containers: [novella], stories: [] }),
    });

    renderWithProviders(<ContainerView containerId={arc.id} />);
    expect(await screen.findByText('Story Arc Volume')).toBeInTheDocument();
    expect(screen.getByText('Novella Edition')).toBeInTheDocument();
    expect(screen.queryByText('Story-arc')).not.toBeInTheDocument();
    expect(screen.queryByText('Short-book')).not.toBeInTheDocument();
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
    expect(addButtons).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /add container/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add story/i })).not.toBeInTheDocument();

    await user.click(addButtons[0]);

    const dialog = screen.getByRole('dialog', { name: 'Add chapter' });
    expect(within(dialog).queryByRole('combobox', { name: /container/i })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('combobox', { name: /story type/i })).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText(/description/i)).not.toBeRequired();

    const titleInput = within(dialog).getByLabelText(/title/i);
    expect(titleInput).toBeRequired();
    await user.type(titleInput, '   ');
    await user.click(within(dialog).getByRole('button', { name: 'Add chapter' }));
    expect(within(dialog).getByText('Title is required')).toBeInTheDocument();
    expect(invoke).not.toHaveBeenCalledWith('create_story', expect.anything());

    await user.clear(titleInput);
    await user.type(titleInput, 'Chapter One');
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
    expect(screen.getAllByRole('button', { name: 'Add chapter' })).toHaveLength(1);
    expect(screen.getByText('Chapter One')).toBeInTheDocument();

    // Selecting the created part opens it in the editor
    await user.click(screen.getByText('Chapter One'));
    expect(useNavigationStore.getState().currentRoute).toEqual({
      screen: 'story-editor',
      storyId: 'ch-1',
    });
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
    expect(addButtons).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /add container/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add story/i })).not.toBeInTheDocument();

    await user.click(addButtons[0]);

    const dialog = screen.getByRole('dialog', { name: 'Add scene' });
    expect(within(dialog).queryByRole('combobox', { name: /container/i })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('combobox', { name: /story type/i })).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText(/description/i)).not.toBeRequired();
    await user.type(within(dialog).getByLabelText(/title/i), 'INT. DOCK - NIGHT');
    await user.click(within(dialog).getByRole('button', { name: 'Add scene' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(invoke).toHaveBeenCalledWith('create_story', {
      input: expect.objectContaining({
        containerId: 'script-1',
        storyType: 'scene',
        title: 'INT. DOCK - NIGHT',
        description: '',
      }),
    });
    expect(useNavigationStore.getState().currentRoute).toEqual({
      screen: 'container-view',
      containerId: 'script-1',
    });
    expect(await screen.findByRole('heading', { name: 'Scenes (1)' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Add scene' })).toHaveLength(1);
    expect(screen.getByText('INT. DOCK - NIGHT')).toBeInTheDocument();

    await user.click(screen.getByText('INT. DOCK - NIGHT'));
    expect(useNavigationStore.getState().currentRoute).toEqual({
      screen: 'story-editor',
      storyId: 'sc-1',
    });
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

    // Place novel last in the returned definition so Novel-first ordering is proven to come from the series preference.
    const novelLastKinds: ContainerKind[] = [
      definedKinds[3],
      definedKinds[1],
      definedKinds[2],
      definedKinds[0],
    ];

    mockCommandHandler({
      list_universes: () => [universe],
      list_container_kinds: () => novelLastKinds,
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

    // Empty grouping shows both buttons in the header and empty state (no dropdown menu on the button)
    const addStoryButtons = await screen.findAllByRole('button', { name: 'Add story' });
    expect(addStoryButtons).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Add container' })).toHaveLength(2);
    await user.click(addStoryButtons[0]);

    const storyDialog = screen.getByRole('dialog', { name: 'Add story' });
    const storyTypeSelect = within(storyDialog).getByRole('combobox', { name: /story type/i });
    const storyOptions = selectOptions(storyTypeSelect);
    expect(storyOptions[0]).toEqual(['episode', 'Episode']);
    expect(storyOptions).toHaveLength(8);
    expect(storyTypeSelect).toHaveValue('episode');
    expect(within(storyDialog).getByLabelText(/description/i)).not.toBeRequired();
    expect(within(storyDialog).queryByText(/more/i)).not.toBeInTheDocument();

    await user.type(within(storyDialog).getByLabelText(/title/i), 'Pilot');
    await user.click(within(storyDialog).getByRole('button', { name: 'Add story' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(invoke).toHaveBeenCalledWith('create_story', {
      input: expect.objectContaining({
        containerId: series.id,
        storyType: 'episode',
        title: 'Pilot',
        description: '',
      }),
    });

    // Once a child exists, each add button appears once in the header
    expect(screen.getAllByRole('button', { name: 'Add story' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Add container' })).toHaveLength(1);

    // Open Add container directly (no dropdown menu on the button); Novel is listed and preselected first despite being last in definition
    await user.click(screen.getByRole('button', { name: 'Add container' }));
    const containerDialog = screen.getByRole('dialog', { name: 'Create container' });
    const kindSelect = within(containerDialog).getByRole('combobox', { name: /container type/i });
    const kindOptions = selectOptions(kindSelect);
    expect(kindOptions[0]).toEqual(['novel', 'Novel']);
    expect(kindOptions).toHaveLength(4);
    expect(kindSelect).toHaveValue('novel');
    expect(within(containerDialog).getByLabelText(/description/i)).not.toBeRequired();
    expect(within(containerDialog).queryByText(/more/i)).not.toBeInTheDocument();

    await user.type(within(containerDialog).getByLabelText(/title/i), 'Book One');
    await user.click(within(containerDialog).getByRole('button', { name: 'Create container' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(invoke).toHaveBeenCalledWith('create_container', {
      input: expect.objectContaining({
        parentContainerId: series.id,
        containerType: 'novel',
        title: 'Book One',
        description: null,
      }),
    });

    // Stayed in the series and both lists are shown, containers first then stories
    expect(useNavigationStore.getState().currentRoute).toEqual({
      screen: 'container-view',
      containerId: series.id,
    });
    const containersHeading = await screen.findByRole('heading', { name: 'Containers (1)' });
    const storiesHeading = screen.getByRole('heading', { name: 'Stories (1)' });
    expect(
      Boolean(
        containersHeading.compareDocumentPosition(storiesHeading) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
    expect(screen.getByText('Book One')).toBeInTheDocument();
    expect(screen.getByText('Pilot')).toBeInTheDocument();

    // Selecting a child story opens it in the editor
    await user.click(screen.getByText('Pilot'));
    expect(useNavigationStore.getState().currentRoute).toEqual({
      screen: 'story-editor',
      storyId: 'ep-1',
    });
  });

  it('CONTAINER-VIEW-002 inside a collection lists every story type and container kind with nothing hidden behind More and stays on screen after creating', async () => {
    const user = userEvent.setup();
    const collection = createMockContainer({
      id: 'col-1',
      universeId: universe.id,
      containerType: 'collection',
      title: 'Harbor Sketches',
    });
    const childrenState: ContainerChildren = { containers: [], stories: [] };
    useNavigationStore.setState({
      currentRoute: { screen: 'container-view', containerId: collection.id },
      history: [],
    });

    mockCommandHandler({
      list_universes: () => [universe],
      list_container_kinds: () => definedKinds,
      get_container: () => collection,
      list_container_children: () => ({
        containers: [...childrenState.containers],
        stories: [...childrenState.stories],
      }),
      create_story: (args) => {
        const input = args?.input as CreateStoryInput;
        const storyType = input.storyType ?? 'short-story';
        childrenState.stories.push(
          createMockStorySummary({
            id: 'col-story-1',
            title: input.title,
            storyType,
            containerId: input.containerId,
          }),
        );
        return createMockStoryDetail({
          id: 'col-story-1',
          title: input.title,
          storyType,
          containerId: input.containerId,
        });
      },
      create_container: (args) => {
        const input = args?.input as CreateContainerInput;
        const created = createMockContainer({
          id: 'col-child-1',
          universeId: universe.id,
          parentContainerId: collection.id,
          containerType: input.containerType,
          title: input.title,
        });
        childrenState.containers.push(created);
        return created;
      },
    });

    renderWithProviders(<ContainerView containerId={collection.id} />);

    const addStoryButtons = await screen.findAllByRole('button', { name: 'Add story' });
    expect(addStoryButtons).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Add container' })).toHaveLength(2);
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
    expect(within(storyDialog).getByLabelText(/description/i)).not.toBeRequired();
    expect(within(storyDialog).queryByText(/more/i)).not.toBeInTheDocument();
    await user.type(within(storyDialog).getByLabelText(/title/i), 'Dock Sketch');
    await user.click(within(storyDialog).getByRole('button', { name: 'Add story' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(useNavigationStore.getState().currentRoute).toEqual({
      screen: 'container-view',
      containerId: collection.id,
    });
    expect(await screen.findByText('Dock Sketch')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Add container' }));
    const containerDialog = screen.getByRole('dialog', { name: 'Create container' });
    expect(
      selectOptions(within(containerDialog).getByRole('combobox', { name: /container type/i })),
    ).toEqual([
      ['novel', 'Novel'],
      ['screenplay', 'Screenplay'],
      ['series', 'Series'],
      ['collection', 'Collection'],
    ]);
    expect(within(containerDialog).getByLabelText(/description/i)).not.toBeRequired();
    expect(within(containerDialog).queryByText(/more/i)).not.toBeInTheDocument();
    await user.type(within(containerDialog).getByLabelText(/title/i), 'Side Volume');
    await user.click(within(containerDialog).getByRole('button', { name: 'Create container' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(useNavigationStore.getState().currentRoute).toEqual({
      screen: 'container-view',
      containerId: collection.id,
    });
    expect(await screen.findByText('Side Volume')).toBeInTheDocument();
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
    const book3 = createMockContainer({
      id: 'book-3',
      parentContainerId: series.id,
      containerType: 'novel',
      title: 'Book Three',
      order: 2,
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
    const ep3 = createMockStorySummary({
      id: 'ep-3',
      containerId: series.id,
      storyType: 'episode',
      title: 'Episode Three',
      order: 2,
    });

    let persisted: ContainerChildren = {
      containers: [book1, book2, book3],
      stories: [ep1, ep2, ep3],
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

    // Container down: [book-1, book-2, book-3] -> [book-2, book-1, book-3]
    await user.click(screen.getByRole('button', { name: 'Move Book One down' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('reorder_container_children', {
        parentId: 'series-1',
        childIds: ['book-2', 'book-1', 'book-3', 'ep-1', 'ep-2', 'ep-3'],
      }),
    );

    // Container up: [book-2, book-1, book-3] -> [book-2, book-3, book-1]
    await user.click(await screen.findByRole('button', { name: 'Move Book Three up' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('reorder_container_children', {
        parentId: 'series-1',
        childIds: ['book-2', 'book-3', 'book-1', 'ep-1', 'ep-2', 'ep-3'],
      }),
    );

    // Story down: [ep-1, ep-2, ep-3] -> [ep-2, ep-1, ep-3]
    await user.click(await screen.findByRole('button', { name: 'Move Episode One down' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('reorder_container_children', {
        parentId: 'series-1',
        childIds: ['book-2', 'book-3', 'book-1', 'ep-2', 'ep-1', 'ep-3'],
      }),
    );

    // Story up: [ep-2, ep-1, ep-3] -> [ep-2, ep-3, ep-1]
    await user.click(await screen.findByRole('button', { name: 'Move Episode Three up' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('reorder_container_children', {
        parentId: 'series-1',
        childIds: ['book-2', 'book-3', 'book-1', 'ep-2', 'ep-3', 'ep-1'],
      }),
    );

    first.unmount();
    useContainersStore.getState()._childrenCache.clear();

    renderWithProviders(<ContainerView containerId={series.id} />);
    await screen.findByText('Book Two');

    const rowHeadings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(rowHeadings).toEqual([
      'Book Two',
      'Book Three',
      'Book One',
      'Episode Two',
      'Episode Three',
      'Episode One',
    ]);
  });

  it('CONTAINER-KINDS-002 authored refusals reach every refusable screen word for word', async () => {
    const user = userEvent.setup();
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      // 1. CreateContainerModal surfaces tagged refusal word for word.
      // No sequence of clicks in one window reaches this refusal (the container screen offers
      // "Add container" only inside a grouping): this scene stands for a container changed
      // from a grouping to a novel in storage after the screen loaded.
      const containerRefusal = 'A Novel holds only chapters, not child containers.';
      useContainerKindsStore.setState({ kinds: definedKinds, isLoading: false, error: null });
      mockTauriInvoke('create_container', () =>
        Promise.reject({ kind: 'refusal', message: containerRefusal }),
      );

      const createContainerView = renderWithProviders(
        <CreateContainerModal
          parentContainer={{ id: 'novel-1', title: 'Sea Fog', universeId: universe.id }}
          onClose={vi.fn()}
        />,
      );
      await user.type(screen.getByLabelText(/title/i), 'Nested Book');
      await user.click(screen.getByRole('button', { name: 'Create container' }));
      expect((await screen.findByRole('alert')).textContent).toBe(containerRefusal);
      createContainerView.unmount();

      // 2. ContainerSettings surfaces tagged refusal in toast word for word
      const kindChangeRefusal =
        'Cannot change to Novel because this container holds child containers. A Novel holds only chapters.';
      useToastStore.setState({ toasts: [] });
      useNavigationStore.setState({
        currentRoute: { screen: 'container-settings', containerId: savedContainer.id },
      });
      mockTauriInvoke('get_container', savedContainer);
      mockTauriInvoke('update_container', () =>
        Promise.reject({ kind: 'refusal', message: kindChangeRefusal }),
      );

      const containerSettingsView = renderWithProviders(<ContainerSettings />);
      const kindField = await screen.findByRole('combobox', { name: /container type/i });
      await user.selectOptions(kindField, 'novel');
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() =>
        expect(
          useToastStore.getState().toasts.some((toast) => toast.message === kindChangeRefusal),
        ).toBe(true),
      );
      containerSettingsView.unmount();

      // 3. CreateStoryModal surfaces tagged refusal word for word.
      // No sequence of clicks in one window reaches this refusal: this scene stands for
      // a container changed from a series to a novel in storage after the screen loaded.
      const createStoryRefusal = 'A Novel holds only chapters.';
      mockTauriInvoke('create_story', () =>
        Promise.reject({ kind: 'refusal', message: createStoryRefusal }),
      );

      const createStoryView = renderWithProviders(
        <CreateStoryModal
          universeId={universe.id}
          containers={[savedContainer]}
          onClose={vi.fn()}
        />,
      );
      await user.selectOptions(
        screen.getByRole('combobox', { name: /container/i }),
        savedContainer.id,
      );
      await user.selectOptions(screen.getByRole('combobox', { name: /story type/i }), 'scene');
      await user.type(screen.getByLabelText(/title/i), 'Scene One');
      await user.click(screen.getByRole('button', { name: 'Create story' }));
      expect((await screen.findByRole('alert')).textContent).toBe(createStoryRefusal);
      expect(invoke).toHaveBeenCalledWith(
        'create_story',
        expect.objectContaining({
          input: expect.objectContaining({
            containerId: savedContainer.id,
            storyType: 'scene',
            title: 'Scene One',
          }),
        }),
      );
      createStoryView.unmount();

      // 4. StorySettings surfaces tagged refusal in toast word for word.
      // No sequence of clicks in one window reaches this refusal: this scene stands for
      // a container changed from a series to a novel in storage after the screen loaded.
      const updateStoryRefusal = 'A story inside a Novel must be a chapter.';
      useToastStore.setState({ toasts: [] });
      useNavigationStore.setState({
        currentRoute: { screen: 'story-settings', storyId: 'story-1' },
      });
      mockTauriInvoke(
        'get_story',
        createMockStoryDetail({
          id: 'story-1',
          storyType: 'chapter',
          containerId: savedContainer.id,
        }),
      );
      mockTauriInvoke('get_container', savedContainer);
      mockTauriInvoke('update_story', () =>
        Promise.reject({ kind: 'refusal', message: updateStoryRefusal }),
      );

      const storySettingsView = renderWithProviders(<StorySettings />);
      const storyTypeField = await screen.findByRole('combobox', { name: /story type/i });
      await user.selectOptions(storyTypeField, 'scene');
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() =>
        expect(
          useToastStore.getState().toasts.some((toast) => toast.message === updateStoryRefusal),
        ).toBe(true),
      );
      expect(invoke).toHaveBeenCalledWith(
        'update_story',
        expect.objectContaining({
          id: 'story-1',
          input: expect.objectContaining({
            storyType: 'scene',
          }),
        }),
      );
      storySettingsView.unmount();
    } finally {
      consoleSpy.mockRestore();
    }
  });

  // Refusals with no screen proof because no sequence of clicks in one window reaches them:
  // - "Title cannot be empty" on CreateContainerModal (the dialog stops a blank title first
  //   with "Title is required");
  // - an unknown container kind on CreateContainerModal (the dialog offers only defined kinds);
  // - the Screenplay forms of the work refusals ("A Screenplay holds only scenes, not child
  //   containers.", "A Screenplay holds only scenes.", and "A story inside a Screenplay must
  //   be a scene."), which are reachable only the stale-state way, like their Novel forms above.
  it('CONTAINER-KINDS-002 single-window author-reachable refusals reach CreateContainerModal and ContainerSettings word for word', async () => {
    const user = userEvent.setup();
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      useContainerKindsStore.setState({ kinds: definedKinds, isLoading: false, error: null });

      // 1. CreateContainerModal: title exceeding 255 characters
      const longTitle = 'A'.repeat(256);
      const longTitleRefusal = 'Title too long (max 255 characters)';
      mockTauriInvoke('create_container', () =>
        Promise.reject({ kind: 'refusal', message: longTitleRefusal }),
      );
      const longTitleView = renderWithProviders(<CreateContainerModal onClose={vi.fn()} />);
      await user.type(screen.getByLabelText(/title/i), longTitle);
      await user.click(screen.getByRole('button', { name: 'Create container' }));
      expect((await screen.findByRole('alert')).textContent).toBe(longTitleRefusal);
      expect(invoke).toHaveBeenCalledWith(
        'create_container',
        expect.objectContaining({
          input: expect.objectContaining({ title: longTitle }),
        }),
      );
      longTitleView.unmount();

      // 2. CreateContainerModal: maximum container nesting depth exceeded
      const depthRefusal =
        'Maximum container nesting depth of 10 levels exceeded. Current depth: 10';
      mockTauriInvoke('create_container', () =>
        Promise.reject({ kind: 'refusal', message: depthRefusal }),
      );
      const depthView = renderWithProviders(
        <CreateContainerModal
          parentContainer={{
            id: 'series-depth-10',
            title: 'Level 10 Series',
            universeId: universe.id,
          }}
          onClose={vi.fn()}
        />,
      );
      await user.type(screen.getByLabelText(/title/i), 'Nested Level 11');
      await user.click(screen.getByRole('button', { name: 'Create container' }));
      expect((await screen.findByRole('alert')).textContent).toBe(depthRefusal);
      expect(invoke).toHaveBeenCalledWith(
        'create_container',
        expect.objectContaining({
          input: expect.objectContaining({
            parentContainerId: 'series-depth-10',
            title: 'Nested Level 11',
          }),
        }),
      );
      depthView.unmount();

      // 3. ContainerSettings: legacy container saved without changing its invalid containerType
      const legacyContainer: Container = {
        ...savedContainer,
        id: 'legacy-saga-1',
        containerType: 'saga',
        title: 'Old Saga',
      };
      const invalidKindRefusal =
        'Invalid container type: saga. Must be one of: novel, screenplay, series, collection';
      useToastStore.setState({ toasts: [] });
      useNavigationStore.setState({
        currentRoute: { screen: 'container-settings', containerId: legacyContainer.id },
      });
      mockTauriInvoke('get_container', legacyContainer);
      mockTauriInvoke('update_container', () =>
        Promise.reject({ kind: 'refusal', message: invalidKindRefusal }),
      );
      const legacyView = renderWithProviders(<ContainerSettings />);
      await screen.findByRole('combobox', { name: /container type/i });
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() =>
        expect(
          useToastStore.getState().toasts.some((toast) => toast.message === invalidKindRefusal),
        ).toBe(true),
      );
      expect(invoke).toHaveBeenCalledWith(
        'update_container',
        expect.objectContaining({
          id: legacyContainer.id,
          input: expect.objectContaining({ containerType: 'saga' }),
        }),
      );
      legacyView.unmount();

      // 4. ContainerSettings: changing a grouping to Screenplay while it holds child containers
      const screenplayChildContainersRefusal =
        'Cannot change to Screenplay because this container holds child containers. A Screenplay holds only scenes.';
      useToastStore.setState({ toasts: [] });
      useNavigationStore.setState({
        currentRoute: { screen: 'container-settings', containerId: savedContainer.id },
      });
      mockTauriInvoke('get_container', savedContainer);
      mockTauriInvoke('update_container', () =>
        Promise.reject({ kind: 'refusal', message: screenplayChildContainersRefusal }),
      );
      const screenplayChildrenView = renderWithProviders(<ContainerSettings />);
      await user.selectOptions(
        await screen.findByRole('combobox', { name: /container type/i }),
        'screenplay',
      );
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() =>
        expect(
          useToastStore
            .getState()
            .toasts.some((toast) => toast.message === screenplayChildContainersRefusal),
        ).toBe(true),
      );
      screenplayChildrenView.unmount();

      // 5. ContainerSettings: changing a grouping to Novel while it holds non-chapter stories
      const novelStoriesRefusal =
        'Cannot change to Novel because this container holds stories other than chapters. A Novel holds only chapters.';
      useToastStore.setState({ toasts: [] });
      useNavigationStore.setState({
        currentRoute: { screen: 'container-settings', containerId: savedContainer.id },
      });
      mockTauriInvoke('get_container', savedContainer);
      mockTauriInvoke('update_container', () =>
        Promise.reject({ kind: 'refusal', message: novelStoriesRefusal }),
      );
      const novelStoriesView = renderWithProviders(<ContainerSettings />);
      await user.selectOptions(
        await screen.findByRole('combobox', { name: /container type/i }),
        'novel',
      );
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() =>
        expect(
          useToastStore.getState().toasts.some((toast) => toast.message === novelStoriesRefusal),
        ).toBe(true),
      );
      novelStoriesView.unmount();

      // 6. ContainerSettings: changing a grouping to Screenplay while it holds non-scene stories
      const screenplayStoriesRefusal =
        'Cannot change to Screenplay because this container holds stories other than scenes. A Screenplay holds only scenes.';
      useToastStore.setState({ toasts: [] });
      useNavigationStore.setState({
        currentRoute: { screen: 'container-settings', containerId: savedContainer.id },
      });
      mockTauriInvoke('get_container', savedContainer);
      mockTauriInvoke('update_container', () =>
        Promise.reject({ kind: 'refusal', message: screenplayStoriesRefusal }),
      );
      const screenplayStoriesView = renderWithProviders(<ContainerSettings />);
      await user.selectOptions(
        await screen.findByRole('combobox', { name: /container type/i }),
        'screenplay',
      );
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() =>
        expect(
          useToastStore
            .getState()
            .toasts.some((toast) => toast.message === screenplayStoriesRefusal),
        ).toBe(true),
      );
      screenplayStoriesView.unmount();
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it('CONTAINER-KINDS-002 technical failures show the action general sentence instead of raw backend text', async () => {
    const user = userEvent.setup();
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      useContainerKindsStore.setState({ kinds: definedKinds, isLoading: false, error: null });

      // 1. Missing row on reorder shows the general sentence (not raw rusqlite text)
      const book1 = createMockContainer({ id: 'b-1', title: 'Book One', containerType: 'novel' });
      const book2 = createMockContainer({ id: 'b-2', title: 'Book Two', containerType: 'novel' });
      useNavigationStore.setState({
        currentRoute: { screen: 'container-view', containerId: savedContainer.id },
      });
      mockTauriInvoke('list_universes', [universe]);
      mockTauriInvoke('get_container', savedContainer);
      mockTauriInvoke('list_container_children', { containers: [book1, book2], stories: [] });
      mockTauriInvoke('reorder_container_children', () => Promise.reject('Query returned no rows'));

      const containerView = renderWithProviders(<ContainerView containerId={savedContainer.id} />);
      await screen.findByText('Book One');
      await user.click(screen.getByRole('button', { name: 'Move Book One down' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Failed to reorder children');
      expect(screen.getByRole('alert')).not.toHaveTextContent('Query returned no rows');
      containerView.unmount();

      // 2. Missing row on load (container and story) shows the general sentence
      useToastStore.setState({ toasts: [] });
      useNavigationStore.setState({
        currentRoute: { screen: 'container-settings', containerId: 'missing-container' },
      });
      mockTauriInvoke('get_container', () => Promise.reject('Query returned no rows'));
      const missingContainerLoadView = renderWithProviders(<ContainerSettings />);
      await waitFor(() =>
        expect(
          useToastStore
            .getState()
            .toasts.some((toast) => toast.message === 'Failed to load container'),
        ).toBe(true),
      );
      expect(
        useToastStore
          .getState()
          .toasts.some((toast) => toast.message.includes('Query returned no rows')),
      ).toBe(false);
      missingContainerLoadView.unmount();

      useToastStore.setState({ toasts: [] });
      useNavigationStore.setState({
        currentRoute: { screen: 'story-settings', storyId: 'missing-story' },
      });
      mockTauriInvoke('get_story', () => Promise.reject('Query returned no rows'));
      const missingStoryLoadView = renderWithProviders(<StorySettings />);
      await waitFor(() =>
        expect(
          useToastStore.getState().toasts.some((toast) => toast.message === 'Failed to load story'),
        ).toBe(true),
      );
      expect(
        useToastStore
          .getState()
          .toasts.some((toast) => toast.message.includes('Query returned no rows')),
      ).toBe(false);
      missingStoryLoadView.unmount();

      // 3. Missing row on save (container and story) shows the general sentence
      useToastStore.setState({ toasts: [] });
      useNavigationStore.setState({
        currentRoute: { screen: 'container-settings', containerId: savedContainer.id },
      });
      mockTauriInvoke('get_container', savedContainer);
      mockTauriInvoke('update_container', () =>
        Promise.reject({ kind: 'internal', message: 'Query returned no rows' }),
      );
      const missingContainerSaveView = renderWithProviders(<ContainerSettings />);
      await screen.findByRole('combobox', { name: /container type/i });
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() =>
        expect(
          useToastStore
            .getState()
            .toasts.some((toast) => toast.message === 'Failed to update container settings'),
        ).toBe(true),
      );
      missingContainerSaveView.unmount();

      useToastStore.setState({ toasts: [] });
      useNavigationStore.setState({
        currentRoute: { screen: 'story-settings', storyId: 'story-1' },
      });
      mockTauriInvoke(
        'get_story',
        createMockStoryDetail({
          id: 'story-1',
          storyType: 'chapter',
          containerId: 'series-1',
        }),
      );
      mockTauriInvoke('get_container', savedContainer);
      mockTauriInvoke('update_story', () =>
        Promise.reject({ kind: 'internal', message: 'Query returned no rows' }),
      );
      const missingStorySaveView = renderWithProviders(<StorySettings />);
      await screen.findByRole('combobox', { name: /story type/i });
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() =>
        expect(
          useToastStore
            .getState()
            .toasts.some((toast) => toast.message === 'Failed to update story settings'),
        ).toBe(true),
      );
      missingStorySaveView.unmount();

      // 4. Foreign key failure on create (container and story) shows the general sentence
      mockTauriInvoke('create_container', () =>
        Promise.reject({ kind: 'internal', message: 'FOREIGN KEY constraint failed' }),
      );
      const fkContainerView = renderWithProviders(<CreateContainerModal onClose={vi.fn()} />);
      await user.type(screen.getByLabelText(/title/i), 'Orphan Novel');
      await user.click(screen.getByRole('button', { name: 'Create container' }));
      expect((await screen.findByRole('alert')).textContent).toBe('Failed to create container');
      fkContainerView.unmount();

      mockTauriInvoke('create_story', () =>
        Promise.reject({ kind: 'internal', message: 'FOREIGN KEY constraint failed' }),
      );
      const fkStoryView = renderWithProviders(
        <CreateStoryModal universeId={universe.id} containers={[]} onClose={vi.fn()} />,
      );
      await user.type(screen.getByLabelText(/title/i), 'Orphan Story');
      await user.click(screen.getByRole('button', { name: 'Create story' }));
      expect((await screen.findByRole('alert')).textContent).toBe('Failed to create story');
      fkStoryView.unmount();

      // 5. Tauri argument deserialization error (u32 overflow) shows the general sentence
      mockTauriInvoke('create_story', () =>
        Promise.reject(
          'invalid args `input` for command `create_story`: invalid value: integer `5000000000`, expected u32',
        ),
      );
      const argCreateStoryView = renderWithProviders(
        <CreateStoryModal universeId={universe.id} containers={[]} onClose={vi.fn()} />,
      );
      await user.type(screen.getByLabelText(/title/i), 'Too Many Words');
      await user.type(screen.getByLabelText(/target word count/i), '5000000000');
      await user.click(screen.getByRole('button', { name: 'Create story' }));
      expect((await screen.findByRole('alert')).textContent).toBe('Failed to create story');
      argCreateStoryView.unmount();

      useToastStore.setState({ toasts: [] });
      useNavigationStore.setState({
        currentRoute: { screen: 'story-settings', storyId: 'story-1' },
      });
      mockTauriInvoke(
        'get_story',
        createMockStoryDetail({
          id: 'story-1',
          storyType: 'chapter',
          containerId: 'series-1',
        }),
      );
      mockTauriInvoke('get_container', savedContainer);
      mockTauriInvoke('update_story', () =>
        Promise.reject(
          'invalid args `input` for command `update_story`: invalid value: integer `5000000000`, expected u32',
        ),
      );
      const argUpdateStoryView = renderWithProviders(<StorySettings />);
      const targetWordsInput = await screen.findByLabelText(/target word count/i);
      await user.clear(targetWordsInput);
      await user.type(targetWordsInput, '5000000000');
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() =>
        expect(
          useToastStore
            .getState()
            .toasts.some((toast) => toast.message === 'Failed to update story settings'),
        ).toBe(true),
      );
      expect(
        useToastStore.getState().toasts.some((toast) => toast.message.includes('invalid args')),
      ).toBe(false);
      argUpdateStoryView.unmount();
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it('CONTAINER-VIEW-001 / CONTAINER-VIEW-002 switching universe while a container is open leaves for the new universe stories list and child creation uses the parent universe', async () => {
    const user = userEvent.setup();
    const universeB: Universe = {
      ...universe,
      id: 'universe-2',
      name: 'Inland Peaks',
    };
    const seriesA = createMockContainer({
      id: 'series-a',
      universeId: universe.id,
      containerType: 'series',
      title: 'Coastal Chronicles',
    });

    useUniverseStore.setState({ currentUniverse: universe, universes: [universe, universeB] });
    useNavigationStore.setState({
      currentRoute: { screen: 'container-view', containerId: seriesA.id },
      history: [{ screen: 'stories-list' }],
    });

    mockCommandHandler({
      list_universes: () => [universe, universeB],
      list_container_kinds: () => definedKinds,
      get_container: () => seriesA,
      list_container_children: () => ({ containers: [], stories: [] }),
      list_stories_by_universe: () => [],
      list_containers: () => [],
    });

    const appView = renderWithProviders(<App />);
    expect(await screen.findByRole('heading', { name: 'Coastal Chronicles' })).toBeInTheDocument();

    const universeSelect = screen.getByRole('combobox');
    await user.selectOptions(universeSelect, universeB.id);

    await waitFor(() =>
      expect(useNavigationStore.getState().currentRoute).toEqual({ screen: 'stories-list' }),
    );
    expect(useUniverseStore.getState().currentUniverse?.id).toBe(universeB.id);
    appView.unmount();

    // Even if currentUniverse is universe B, creating a child inside a universe A parent sends universe A
    useUniverseStore.setState({ currentUniverse: universeB, universes: [universe, universeB] });
    useContainerKindsStore.setState({ kinds: definedKinds, isLoading: false, error: null });
    mockTauriInvoke(
      'create_container',
      createMockContainer({
        id: 'child-a',
        universeId: universe.id,
        parentContainerId: seriesA.id,
        title: 'Harbor Book',
      }),
    );

    renderWithProviders(
      <CreateContainerModal
        parentContainer={{ id: seriesA.id, title: seriesA.title, universeId: seriesA.universeId }}
        stayInContainer={true}
        onClose={vi.fn()}
      />,
    );
    await user.type(screen.getByLabelText(/title/i), 'Harbor Book');
    await user.click(screen.getByRole('button', { name: 'Create container' }));

    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('create_container', {
        input: expect.objectContaining({
          universeId: universe.id,
          parentContainerId: seriesA.id,
          title: 'Harbor Book',
        }),
      }),
    );
  });

  it('CONTAINER-VIEW-001 / CONTAINER-VIEW-002 ContainerView passes the open container universe to both creation dialogs', async () => {
    const user = userEvent.setup();
    const universeB: Universe = {
      ...universe,
      id: 'universe-2',
      name: 'Inland Peaks',
    };
    const novel = createMockContainer({
      id: 'novel-1',
      universeId: universe.id,
      containerType: 'novel',
      title: 'Sea Fog',
    });
    const series = createMockContainer({
      id: 'series-1',
      universeId: universe.id,
      containerType: 'series',
      title: 'The Tides',
    });

    // Keep currentUniverse on universeB while opening containers that belong to universe ('universe-1')
    useUniverseStore.setState({ currentUniverse: universeB, universes: [universe, universeB] });

    // 1. Inside a work, Add chapter sends the novel's universeId (not container.id or currentUniverse.id)
    useNavigationStore.setState({
      currentRoute: { screen: 'container-view', containerId: novel.id },
      history: [],
    });
    mockCommandHandler({
      list_universes: () => [universe, universeB],
      list_container_kinds: () => definedKinds,
      get_container: () => novel,
      list_container_children: () => ({ containers: [], stories: [] }),
      create_story: (args) => {
        const input = args?.input as CreateStoryInput;
        return createMockStoryDetail({
          id: 'ch-1',
          universeId: input.universeId,
          containerId: input.containerId,
          storyType: input.storyType ?? 'chapter',
          title: input.title,
        });
      },
    });

    const novelView = renderWithProviders(<ContainerView containerId={novel.id} />);
    const addChapterButtons = await screen.findAllByRole('button', { name: 'Add chapter' });
    await user.click(addChapterButtons[0]);
    const chapterDialog = screen.getByRole('dialog', { name: 'Add chapter' });
    await user.type(within(chapterDialog).getByLabelText(/title/i), 'Chapter One');
    await user.click(within(chapterDialog).getByRole('button', { name: 'Add chapter' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(invoke).toHaveBeenCalledWith('create_story', {
      input: expect.objectContaining({
        universeId: universe.id,
        containerId: novel.id,
        storyType: 'chapter',
        title: 'Chapter One',
      }),
    });
    novelView.unmount();

    // 2. Inside a grouping, Add story and Add container both send the series's universeId
    vi.mocked(invoke).mockClear();
    useContainersStore.getState()._childrenCache.clear();
    useNavigationStore.setState({
      currentRoute: { screen: 'container-view', containerId: series.id },
      history: [],
    });
    mockCommandHandler({
      list_universes: () => [universe, universeB],
      list_container_kinds: () => definedKinds,
      get_container: () => series,
      list_container_children: () => ({ containers: [], stories: [] }),
      create_story: (args) => {
        const input = args?.input as CreateStoryInput;
        return createMockStoryDetail({
          id: 'ep-1',
          universeId: input.universeId,
          containerId: input.containerId,
          storyType: input.storyType ?? 'episode',
          title: input.title,
        });
      },
      create_container: (args) => {
        const input = args?.input as CreateContainerInput;
        return createMockContainer({
          id: 'book-1',
          universeId: input.universeId,
          parentContainerId: input.parentContainerId ?? null,
          containerType: input.containerType,
          title: input.title,
        });
      },
    });

    renderWithProviders(<ContainerView containerId={series.id} />);
    const addStoryButtons = await screen.findAllByRole('button', { name: 'Add story' });
    await user.click(addStoryButtons[0]);
    const storyDialog = screen.getByRole('dialog', { name: 'Add story' });
    await user.type(within(storyDialog).getByLabelText(/title/i), 'Pilot');
    await user.click(within(storyDialog).getByRole('button', { name: 'Add story' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(invoke).toHaveBeenCalledWith('create_story', {
      input: expect.objectContaining({
        universeId: universe.id,
        containerId: series.id,
        title: 'Pilot',
      }),
    });

    const addContainerButtons = screen.getAllByRole('button', { name: 'Add container' });
    await user.click(addContainerButtons[0]);
    const containerDialog = screen.getByRole('dialog', { name: 'Create container' });
    await user.type(within(containerDialog).getByLabelText(/title/i), 'Book One');
    await user.click(within(containerDialog).getByRole('button', { name: 'Create container' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(invoke).toHaveBeenCalledWith('create_container', {
      input: expect.objectContaining({
        universeId: universe.id,
        parentContainerId: series.id,
        title: 'Book One',
      }),
    });
  });
});
