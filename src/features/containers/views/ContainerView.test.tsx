/**
 * ContainerView implementation tests.
 * Contract tests live in src/test/contract/containers.test.tsx.
 */

import { invoke } from '@tauri-apps/api/core';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useContainersStore } from '@/features/containers/stores/useContainersStore';
import { useUniverseStore } from '@/features/universe/stores/useUniverseStore';
import { useContainerKindsStore } from '@/shared/stores/useContainerKindsStore';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import {
  createMockContainer,
  createMockStorySummary,
  mockTauriInvoke,
  renderWithProviders,
  resetTauriMocks,
} from '@/test/utils';
import type { Container, Universe } from '@/types';
import type { ContainerKind } from '@/types/ContainerKind';
import { ContainerView } from './ContainerView';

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

describe('ContainerView', () => {
  beforeEach(() => {
    resetTauriMocks();
    useUniverseStore.setState({ currentUniverse: universe, universes: [universe] });
    useContainerKindsStore.setState({ kinds: definedKinds, isLoading: false, error: null });
    useContainersStore.getState()._childrenCache.clear();
    useContainersStore.setState({
      containers: [],
      isLoading: false,
      error: null,
      childrenLoading: {},
    });
    useNavigationStore.setState({
      currentRoute: { screen: 'container-view', containerId: 'novel-1' },
      history: [{ screen: 'stories-list' }],
    });
    mockTauriInvoke('list_container_kinds', definedKinds);
    mockTauriInvoke('list_universes', [universe]);
  });

  it('shows loading state while container or kinds load, and shows not found with Go back on failure', async () => {
    const user = userEvent.setup();
    let resolveContainer!: (value: Container) => void;
    let resolveKinds!: (value: ContainerKind[]) => void;
    useContainerKindsStore.setState({ kinds: [], isLoading: false, error: null });
    mockTauriInvoke(
      'list_container_kinds',
      () =>
        new Promise<ContainerKind[]>((resolve) => {
          resolveKinds = resolve;
        }),
    );
    mockTauriInvoke(
      'get_container',
      () =>
        new Promise<Container>((resolve) => {
          resolveContainer = resolve;
        }),
    );
    mockTauriInvoke('list_container_children', { containers: [], stories: [] });

    const first = renderWithProviders(<ContainerView containerId="novel-1" />);
    expect(screen.getByText('Loading container...')).toBeInTheDocument();

    // Resolve container while kinds are still loading (none cached) -> stays on loading screen.
    await act(async () => {
      resolveContainer(
        createMockContainer({ id: 'novel-1', title: 'Sea Fog', containerType: 'novel' }),
      );
    });
    expect(screen.getByText('Loading container...')).toBeInTheDocument();

    await act(async () => {
      resolveKinds(definedKinds);
    });
    expect(await screen.findByRole('heading', { name: 'Sea Fog' })).toBeInTheDocument();
    first.unmount();

    // Missing container shows error, logs to console, and Go back button works.
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockTauriInvoke('get_container', () => Promise.reject(new Error('Not found')));
    renderWithProviders(<ContainerView containerId="missing-1" />);

    expect(await screen.findByText('Container not found')).toBeInTheDocument();
    expect(consoleSpy).toHaveBeenCalledWith('Failed to load container:', expect.any(Error));
    await user.click(screen.getByRole('button', { name: 'Go back' }));
    expect(useNavigationStore.getState().currentRoute).toEqual({ screen: 'stories-list' });
    consoleSpy.mockRestore();
  });

  it('reloads when containerId changes, cancels stale loads, and does not block on background kind refresh', async () => {
    let resolveFirst!: (value: Container) => void;
    let resolveSecond!: (value: Container) => void;
    let calls = 0;
    mockTauriInvoke('get_container', () => {
      calls += 1;
      if (calls === 1) {
        return new Promise<Container>((resolve) => {
          resolveFirst = resolve;
        });
      }
      return new Promise<Container>((resolve) => {
        resolveSecond = resolve;
      });
    });
    mockTauriInvoke('list_container_children', { containers: [], stories: [] });

    const view = renderWithProviders(<ContainerView containerId="novel-1" />);
    expect(screen.getByText('Loading container...')).toBeInTheDocument();

    // Switch containerId while first request is still pending.
    view.rerender(<ContainerView containerId="series-2" />);
    expect(screen.getByText('Loading container...')).toBeInTheDocument();

    // First (stale) request settles while second is still pending -> stays on loading screen.
    await act(async () => {
      resolveFirst(
        createMockContainer({ id: 'novel-1', title: 'Stale Novel', containerType: 'novel' }),
      );
    });
    expect(screen.getByText('Loading container...')).toBeInTheDocument();

    // Second (current) request settles -> displays current container even if kinds are refreshing in background.
    useContainerKindsStore.setState({
      kinds: definedKinds,
      isLoading: true,
      error: 'Stale kinds error',
    });
    await act(async () => {
      resolveSecond(
        createMockContainer({
          id: 'series-2',
          title: 'Current Series',
          containerType: 'series',
          description: null,
        }),
      );
    });
    expect(await screen.findByRole('heading', { name: 'Current Series' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(view.container.querySelector('.container-view-description')).toBeNull();

    // A third request followed by a fourth that resolves first: when the stale third settles afterwards, it must not overwrite the fourth.
    let resolveThird!: (value: Container) => void;
    let resolveFourth!: (value: Container) => void;
    let extraCalls = 0;
    mockTauriInvoke('get_container', () => {
      extraCalls += 1;
      if (extraCalls === 1) {
        return new Promise<Container>((resolve) => {
          resolveThird = resolve;
        });
      }
      return new Promise<Container>((resolve) => {
        resolveFourth = resolve;
      });
    });
    view.rerender(<ContainerView containerId="series-3" />);
    view.rerender(<ContainerView containerId="series-4" />);
    await act(async () => {
      resolveFourth(
        createMockContainer({ id: 'series-4', title: 'Fourth Series', containerType: 'series' }),
      );
    });
    expect(await screen.findByRole('heading', { name: 'Fourth Series' })).toBeInTheDocument();
    await act(async () => {
      resolveThird(
        createMockContainer({ id: 'series-3', title: 'Third Stale', containerType: 'series' }),
      );
    });
    expect(screen.getByRole('heading', { name: 'Fourth Series' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Third Stale' })).not.toBeInTheDocument();

    // Clearing cached kinds triggers a reload via effect dependency.
    vi.mocked(invoke).mockClear();
    await act(async () => {
      useContainerKindsStore.setState({ kinds: [], isLoading: false, error: null });
    });
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('list_container_kinds'));

    // Switching to a missing containerId clears previous container state so "Container not found" renders.
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockTauriInvoke('get_container', () => Promise.reject(new Error('Missing')));
    view.rerender(<ContainerView containerId="missing-2" />);
    expect(await screen.findByText('Container not found')).toBeInTheDocument();
    consoleSpy.mockRestore();
  });

  it('renders work empty state, header actions, settings, back, and tabs cleanly', async () => {
    const user = userEvent.setup();
    const novel = createMockContainer({
      id: 'novel-1',
      title: 'Sea Fog',
      containerType: 'novel',
      description: 'A maritime mystery',
    });
    mockTauriInvoke('get_container', novel);
    mockTauriInvoke('list_container_children', { containers: [], stories: [] });

    renderWithProviders(<ContainerView containerId={novel.id} />);

    expect(await screen.findByRole('heading', { name: 'Sea Fog' })).toBeInTheDocument();
    expect(screen.getByText('Novel')).toBeInTheDocument();
    expect(screen.getByText('A maritime mystery')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'No chapters yet' })).toBeInTheDocument();
    expect(screen.getByText('Start writing by adding your first chapter.')).toBeInTheDocument();
    // Kinds were cached, so mount does not re-fetch.
    expect(invoke).not.toHaveBeenCalledWith('list_container_kinds');

    // Empty state Add chapter opens the shared story dialog.
    const addButtons = screen.getAllByRole('button', { name: 'Add chapter' });
    expect(addButtons).toHaveLength(2);
    await user.click(addButtons[1]);
    expect(screen.getByRole('dialog', { name: 'Add chapter' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Container settings button navigates to container-settings.
    await user.click(screen.getByRole('button', { name: 'Container settings' }));
    expect(useNavigationStore.getState().currentRoute).toEqual({
      screen: 'container-settings',
      containerId: 'novel-1',
    });

    // Back button returns to previous route.
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(useNavigationStore.getState().currentRoute).toEqual({
      screen: 'container-view',
      containerId: 'novel-1',
    });

    // Tab navigation switches between Universe and Stories.
    await user.click(screen.getByRole('button', { name: /universe/i }));
    expect(useNavigationStore.getState().currentRoute).toEqual({ screen: 'universe-list' });
    await user.click(screen.getByRole('button', { name: /stories/i }));
    expect(useNavigationStore.getState().currentRoute).toEqual({ screen: 'stories-list' });
  });

  it('hides empty sections in a grouping, displays row type badges, and handles keyboard and click navigation', async () => {
    const user = userEvent.setup();
    const series = createMockContainer({
      id: 'series-1',
      title: 'The Tides',
      containerType: 'series',
    });
    const book = createMockContainer({
      id: 'book-1',
      parentContainerId: series.id,
      title: 'Book One',
      containerType: 'novel',
      description: 'First volume',
    });
    const episode = createMockStorySummary({
      id: 'ep-1',
      containerId: series.id,
      title: 'Pilot',
      storyType: 'episode',
      wordCount: 2400,
      status: 'inprogress',
    });

    // Containers-only grouping hides Stories section and empty state.
    mockTauriInvoke('get_container', series);
    mockTauriInvoke('list_container_children', {
      containers: [
        book,
        createMockContainer({
          id: 'book-no-desc',
          parentContainerId: series.id,
          title: 'Book Without Description',
          containerType: 'novel',
          description: null,
        }),
      ],
      stories: [],
    });

    const onlyContainers = renderWithProviders(<ContainerView containerId={series.id} />);
    expect(await screen.findByRole('heading', { name: 'Containers (2)' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /^Stories/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'No items yet' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Novel')).toHaveLength(2);
    expect(screen.getByText('First volume')).toBeInTheDocument();
    const rowDescriptions = onlyContainers.container.querySelectorAll(
      '.container-view-row-description',
    );
    expect(rowDescriptions).toHaveLength(1);
    expect(rowDescriptions[0]).toHaveTextContent('First volume');

    // Non-Enter/Space key and bubbling keydown from inner button do not navigate.
    const containerRow = screen.getByText('Book One').closest('[role="button"]') as HTMLElement;
    fireEvent.keyDown(containerRow, { key: 'Escape' });
    const moveUpBtn = within(containerRow).getByRole('button', { name: 'Move Book One up' });
    fireEvent.keyDown(moveUpBtn, { key: 'Enter' });
    expect(useNavigationStore.getState().currentRoute).toEqual({
      screen: 'container-view',
      containerId: 'novel-1',
    });

    // Space key activates the container row and prevents default scroll.
    const spaceEvent = new KeyboardEvent('keydown', {
      key: ' ',
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      containerRow.dispatchEvent(spaceEvent);
    });
    expect(spaceEvent.defaultPrevented).toBe(true);
    expect(useNavigationStore.getState().currentRoute).toEqual({
      screen: 'container-view',
      containerId: 'book-1',
    });

    // Click activates the container row.
    useNavigationStore.setState({ currentRoute: { screen: 'stories-list' }, history: [] });
    await user.click(containerRow);
    expect(useNavigationStore.getState().currentRoute).toEqual({
      screen: 'container-view',
      containerId: 'book-1',
    });
    onlyContainers.unmount();

    // Stories-only grouping hides Containers section and shows story type + human status + words.
    useContainersStore.getState()._childrenCache.clear();
    mockTauriInvoke('list_container_children', { containers: [], stories: [episode] });
    renderWithProviders(<ContainerView containerId={series.id} />);

    expect(await screen.findByRole('heading', { name: 'Stories (1)' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /^Containers/ })).not.toBeInTheDocument();
    expect(screen.getByText('Episode')).toBeInTheDocument();
    expect(screen.getByText('2,400 words')).toBeInTheDocument();
    expect(screen.getByText('In Progress')).toBeInTheDocument();

    // Enter key activates story row; click activates story row.
    const storyRow = screen.getByText('Pilot').closest('[role="button"]') as HTMLElement;
    fireEvent.keyDown(storyRow, { key: 'Enter' });
    expect(useNavigationStore.getState().currentRoute).toEqual({
      screen: 'story-editor',
      storyId: 'ep-1',
    });

    useNavigationStore.setState({ currentRoute: { screen: 'stories-list' }, history: [] });
    await user.click(storyRow);
    expect(useNavigationStore.getState().currentRoute).toEqual({
      screen: 'story-editor',
      storyId: 'ep-1',
    });
  });

  it('omits redundant story type badge inside a work and handles empty grouping buttons', async () => {
    const user = userEvent.setup();
    const novel = createMockContainer({
      id: 'novel-1',
      title: 'Sea Fog',
      containerType: 'novel',
    });
    const chapter = createMockStorySummary({
      id: 'ch-1',
      containerId: novel.id,
      title: 'Chapter One',
      storyType: 'chapter',
      wordCount: 1200,
      status: 'draft',
    });

    mockTauriInvoke('get_container', novel);
    mockTauriInvoke('list_container_children', { containers: [], stories: [chapter] });

    const workView = renderWithProviders(<ContainerView containerId={novel.id} />);
    expect(await screen.findByRole('heading', { name: 'Chapters (1)' })).toBeInTheDocument();
    expect(screen.queryByText('Chapter')).not.toBeInTheDocument();
    expect(screen.getByText('1,200 words')).toBeInTheDocument();
    expect(screen.getByText('Draft')).toBeInTheDocument();
    workView.unmount();

    // Empty grouping shows empty-state Add story and Add container buttons that open dialogs.
    const collection = createMockContainer({
      id: 'col-1',
      title: 'Harbor Sketches',
      containerType: 'collection',
    });
    mockTauriInvoke('get_container', collection);
    mockTauriInvoke('list_container_children', { containers: [], stories: [] });

    renderWithProviders(<ContainerView containerId={collection.id} />);
    expect(await screen.findByRole('heading', { name: 'No items yet' })).toBeInTheDocument();
    expect(screen.getByText('Add a story or container to start organizing.')).toBeInTheDocument();

    const addStoryBtns = screen.getAllByRole('button', { name: 'Add story' });
    expect(addStoryBtns).toHaveLength(2);
    await user.click(addStoryBtns[1]);
    expect(screen.getByRole('dialog', { name: 'Add story' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    const addContainerBtns = screen.getAllByRole('button', { name: 'Add container' });
    expect(addContainerBtns).toHaveLength(2);
    await user.click(addContainerBtns[1]);
    const containerDialog = screen.getByRole('dialog', { name: 'Create container' });
    expect(within(containerDialog).getByText('Adding to: Harbor Sketches')).toBeInTheDocument();
    await user.click(within(containerDialog).getByRole('button', { name: 'Cancel' }));
  });

  it('reorders up/down in both directions without triggering row navigation and rolls back with an alert on backend error', async () => {
    const user = userEvent.setup();
    const series = createMockContainer({
      id: 'series-1',
      title: 'The Tides',
      containerType: 'series',
    });
    const book1 = createMockContainer({ id: 'b-1', title: 'Book One', containerType: 'novel' });
    const book2 = createMockContainer({ id: 'b-2', title: 'Book Two', containerType: 'novel' });
    const ep1 = createMockStorySummary({ id: 'e-1', title: 'Ep One', storyType: 'episode' });
    const ep2 = createMockStorySummary({ id: 'e-2', title: 'Ep Two', storyType: 'episode' });

    useNavigationStore.setState({
      currentRoute: { screen: 'container-view', containerId: series.id },
      history: [],
    });

    mockTauriInvoke('get_container', series);
    mockTauriInvoke('list_container_children', {
      containers: [book1, book2],
      stories: [ep1, ep2],
    });
    mockTauriInvoke('reorder_container_children', undefined);

    renderWithProviders(<ContainerView containerId={series.id} />);
    await screen.findByText('Book One');

    expect(screen.getByRole('button', { name: 'Move Book One up' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move Book Two down' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move Ep One up' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move Ep Two down' })).toBeDisabled();

    // Move Book Two up -> ['b-2', 'b-1', 'e-1', 'e-2'], staying on container-view (stopPropagation).
    await user.click(screen.getByRole('button', { name: 'Move Book Two up' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('reorder_container_children', {
        parentId: 'series-1',
        childIds: ['b-2', 'b-1', 'e-1', 'e-2'],
      }),
    );
    expect(useNavigationStore.getState().currentRoute).toEqual({
      screen: 'container-view',
      containerId: series.id,
    });

    // Move Book One down -> stays on container-view.
    await user.click(screen.getByRole('button', { name: 'Move Book One down' }));
    expect(useNavigationStore.getState().currentRoute).toEqual({
      screen: 'container-view',
      containerId: series.id,
    });

    // Move Ep One down -> ['b-1', 'b-2', 'e-2', 'e-1'], staying on container-view.
    await user.click(screen.getByRole('button', { name: 'Move Ep One down' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('reorder_container_children', {
        parentId: 'series-1',
        childIds: ['b-1', 'b-2', 'e-2', 'e-1'],
      }),
    );
    expect(useNavigationStore.getState().currentRoute).toEqual({
      screen: 'container-view',
      containerId: series.id,
    });

    // Move Ep Two up -> stays on container-view.
    await user.click(screen.getByRole('button', { name: 'Move Ep Two up' }));
    expect(useNavigationStore.getState().currentRoute).toEqual({
      screen: 'container-view',
      containerId: series.id,
    });

    // Failed container and story reorders surface alert without crashing.
    mockTauriInvoke('reorder_container_children', () => Promise.reject('Query returned no rows'));
    await user.click(screen.getByRole('button', { name: 'Move Book One down' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to reorder children');

    await user.click(screen.getByRole('button', { name: 'Move Ep Two up' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to reorder children');
  });

  it('surfaces kinds load error or unknown kind in an alert and omits add buttons while keeping children browsable', async () => {
    const series = createMockContainer({
      id: 'series-1',
      title: 'The Tides',
      containerType: 'series',
    });
    const ep1 = createMockStorySummary({ id: 'e-1', title: 'Ep One', storyType: 'episode' });

    useContainerKindsStore.setState({ kinds: [], isLoading: false, error: null });
    mockTauriInvoke('list_container_kinds', () => Promise.reject('Kinds unavailable'));
    mockTauriInvoke('get_container', series);
    mockTauriInvoke('list_container_children', { containers: [], stories: [ep1] });

    const failedKinds = renderWithProviders(<ContainerView containerId={series.id} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load container kinds');
    expect(screen.getByText('Ep One')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add story/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add container/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Container settings' })).toBeInTheDocument();
    failedKinds.unmount();

    // Unknown container kind from DB shows alert, omits add buttons and empty description.
    const unknown = createMockContainer({
      id: 'u-1',
      title: 'Legacy Box',
      containerType: 'mystery-box',
    });
    useContainerKindsStore.setState({ kinds: definedKinds, isLoading: false, error: null });
    mockTauriInvoke('list_container_kinds', definedKinds);
    mockTauriInvoke('get_container', unknown);
    mockTauriInvoke('list_container_children', { containers: [], stories: [] });

    const unknownView = renderWithProviders(<ContainerView containerId={unknown.id} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Unknown container kind: mystery-box',
    );
    expect(screen.getByRole('heading', { name: 'No items yet' })).toBeInTheDocument();
    expect(
      screen.queryByText('Add a story or container to start organizing.'),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add/i })).not.toBeInTheDocument();
    unknownView.unmount();

    // Empty kinds with no error does not show Unknown container kind alert.
    useContainerKindsStore.setState({ kinds: [], isLoading: false, error: null });
    mockTauriInvoke('list_container_kinds', []);
    const emptyKindsView = renderWithProviders(<ContainerView containerId={unknown.id} />);
    expect(await screen.findByRole('heading', { name: 'Legacy Box' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    emptyKindsView.unmount();

    // Work kind missing partStoryType is not offered an add button; work kind with partStoryType but null labels falls back cleanly.
    const partlessWork: ContainerKind = {
      id: 'broken-work',
      label: 'Broken Work',
      category: 'work',
      icon: 'book',
      partStoryType: null,
      partLabel: null,
      partPluralLabel: null,
      preferredStoryType: null,
      preferredContainerKind: null,
    };
    const labelessWork: ContainerKind = {
      id: 'labelless-work',
      label: 'Labeless Work',
      category: 'work',
      icon: 'book',
      partStoryType: 'chapter',
      partLabel: null,
      partPluralLabel: null,
      preferredStoryType: null,
      preferredContainerKind: null,
    };
    useContainerKindsStore.setState({
      kinds: [partlessWork, labelessWork],
      isLoading: false,
      error: null,
    });
    mockTauriInvoke(
      'get_container',
      createMockContainer({ id: 'bw-1', title: 'BW', containerType: 'broken-work' }),
    );
    const bwView = renderWithProviders(<ContainerView containerId="bw-1" />);
    expect(await screen.findByRole('heading', { name: 'BW' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add/i })).not.toBeInTheDocument();
    bwView.unmount();

    mockTauriInvoke(
      'get_container',
      createMockContainer({ id: 'lw-1', title: 'LW', containerType: 'labelless-work' }),
    );
    renderWithProviders(<ContainerView containerId="lw-1" />);
    expect(await screen.findByRole('heading', { name: 'LW' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Add story' })).toHaveLength(2);
    expect(screen.getByRole('heading', { name: 'No items yet' })).toBeInTheDocument();
  });

  it('shows Loading children indicator while hiding cached children, and ignores stale container responses after unmount', async () => {
    const novel = createMockContainer({
      id: 'novel-1',
      title: 'Sea Fog',
      containerType: 'novel',
    });
    const chapter = createMockStorySummary({
      id: 'ch-1',
      containerId: novel.id,
      title: 'Chapter One',
      storyType: 'chapter',
    });
    let resolveChildren: (() => void) | undefined;
    mockTauriInvoke('get_container', novel);
    mockTauriInvoke(
      'list_container_children',
      () =>
        new Promise((resolve) => {
          resolveChildren = () => resolve({ containers: [], stories: [chapter] });
        }),
    );

    const view = renderWithProviders(<ContainerView containerId={novel.id} />);
    await waitFor(() => expect(resolveChildren).toBeDefined());
    await act(async () => {
      resolveChildren?.();
    });
    expect(await screen.findByRole('heading', { name: 'Chapters (1)' })).toBeInTheDocument();
    await act(async () => {
      useContainersStore.setState({ childrenLoading: { 'novel-1': true } });
    });
    expect(screen.getByText('Loading children...')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Chapters (1)' })).not.toBeInTheDocument();
    view.unmount();

    // Unmounting while get_container is still pending must not throw or leak state.
    let resolveSlow!: (value: Container) => void;
    mockTauriInvoke(
      'get_container',
      () =>
        new Promise<Container>((resolve) => {
          resolveSlow = resolve;
        }),
    );
    const pending = renderWithProviders(<ContainerView containerId="slow-1" />);
    pending.unmount();
    resolveSlow(createMockContainer({ id: 'slow-1', title: 'Late Container' }));
  });

  it('passes the parent container universe when creating a child container even if currentUniverse differs', async () => {
    const user = userEvent.setup();
    const otherUniverse: Universe = {
      ...universe,
      id: 'universe-other',
      name: 'Other Universe',
    };
    const series = createMockContainer({
      id: 'series-parent',
      universeId: universe.id,
      title: 'The Tides',
      containerType: 'series',
    });
    useUniverseStore.setState({
      currentUniverse: otherUniverse,
      universes: [universe, otherUniverse],
    });
    mockTauriInvoke('list_universes', [universe, otherUniverse]);
    mockTauriInvoke('get_container', series);
    mockTauriInvoke('list_container_children', { containers: [], stories: [] });
    mockTauriInvoke(
      'create_container',
      createMockContainer({
        id: 'child-1',
        universeId: universe.id,
        parentContainerId: series.id,
        title: 'Book One',
      }),
    );

    renderWithProviders(<ContainerView containerId={series.id} />);

    const addContainerButtons = await screen.findAllByRole('button', { name: 'Add container' });
    await user.click(addContainerButtons[0]);
    const dialog = screen.getByRole('dialog', { name: 'Create container' });
    await user.type(within(dialog).getByLabelText(/title/i), 'Book One');
    await user.click(within(dialog).getByRole('button', { name: 'Create container' }));

    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('create_container', {
        input: expect.objectContaining({
          universeId: universe.id,
          parentContainerId: series.id,
          title: 'Book One',
        }),
      }),
    );
  });
});
