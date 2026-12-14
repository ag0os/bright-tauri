/**
 * Shared CreateStoryModal implementation tests.
 * Contract tests live in src/test/contract/create-story-modal.test.tsx
 * and src/test/contract/containers.test.tsx.
 */

import { invoke } from '@tauri-apps/api/core';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useContainerKindsStore } from '@/shared/stores/useContainerKindsStore';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import {
  createMockContainer,
  createMockStoryDetail,
  mockTauriInvoke,
  renderWithProviders,
  resetTauriMocks,
} from '@/test/utils';
import type { ContainerKind } from '@/types/ContainerKind';
import { CreateStoryModal } from './CreateStoryModal';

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

describe('CreateStoryModal', () => {
  beforeEach(() => {
    resetTauriMocks();
    useContainerKindsStore.setState({ kinds: definedKinds, isLoading: false, error: null });
    useNavigationStore.setState({ currentRoute: { screen: 'stories-list' }, history: [] });
    mockTauriInvoke('list_containers', []);
    mockTauriInvoke('list_container_kinds', definedKinds);
  });

  it('offers the shared story types, starting on chapter, and skips fetching kinds when cached', () => {
    useContainerKindsStore.setState({
      kinds: definedKinds,
      isLoading: false,
      error: 'Stale error',
    });

    renderWithProviders(
      <CreateStoryModal universeId="universe-1" containers={[]} onClose={vi.fn()} />,
    );

    const dialog = screen.getByRole('dialog', { name: 'Create story' });
    expect(dialog).toBeInTheDocument();
    expect(dialog).not.toHaveAttribute('aria-describedby');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(invoke).not.toHaveBeenCalledWith('list_container_kinds');
    expect(invoke).not.toHaveBeenCalledWith('list_containers', expect.anything());

    const field = screen.getByRole('combobox', { name: /story type/i });
    const options = within(field)
      .getAllByRole('option')
      .map((option) => [(option as HTMLOptionElement).value, option.textContent]);

    expect(options).toEqual([
      ['chapter', 'Chapter'],
      ['short-story', 'Short Story'],
      ['scene', 'Scene'],
      ['episode', 'Episode'],
      ['poem', 'Poem'],
      ['outline', 'Outline'],
      ['treatment', 'Treatment'],
      ['script', 'Script'],
    ]);
    expect(field).toHaveValue('chapter');
  });

  it('resets a selected work to Standalone when switching to an incompatible story type, and keeps a grouping', async () => {
    const user = userEvent.setup();
    const novel = createMockContainer({ id: 'novel-1', title: 'Book One', containerType: 'novel' });
    const series = createMockContainer({
      id: 'series-1',
      title: 'The Tides',
      containerType: 'series',
    });
    mockTauriInvoke('create_story', createMockStoryDetail({ id: 'story-reset' }));

    // Place grouping first so a broken find() predicate matching containers[0] fails to reset novel-1.
    const first = renderWithProviders(
      <CreateStoryModal universeId="universe-1" containers={[series, novel]} onClose={vi.fn()} />,
    );

    const containerField = screen.getByRole('combobox', { name: /container/i });
    const storyTypeField = screen.getByRole('combobox', { name: /story type/i });

    // Changing story type while Standalone stays Standalone.
    await user.selectOptions(storyTypeField, 'poem');
    expect(containerField).toHaveValue('');
    await user.selectOptions(storyTypeField, 'chapter');

    // Selecting a novel then switching to scene resets containerId to '' and submits containerId: null.
    await user.selectOptions(containerField, 'novel-1');
    expect(containerField).toHaveValue('novel-1');
    await user.selectOptions(storyTypeField, 'scene');
    expect(containerField).toHaveValue('');
    await user.selectOptions(storyTypeField, 'chapter');
    expect(containerField).toHaveValue('');

    await user.type(screen.getByLabelText(/title/i), 'Reset To Standalone');
    await user.click(screen.getByRole('button', { name: 'Create story' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('create_story', {
        input: expect.objectContaining({
          title: 'Reset To Standalone',
          containerId: null,
        }),
      }),
    );
    first.unmount();

    const second = renderWithProviders(
      <CreateStoryModal universeId="universe-1" containers={[series, novel]} onClose={vi.fn()} />,
    );
    const containerField2 = screen.getByRole('combobox', { name: /container/i });
    const storyTypeField2 = screen.getByRole('combobox', { name: /story type/i });

    // If a selected container disappears before story type changes, it resets to ''.
    await user.selectOptions(containerField2, 'novel-1');
    second.rerender(
      <CreateStoryModal universeId="universe-1" containers={[series]} onClose={vi.fn()} />,
    );
    await user.selectOptions(storyTypeField2, 'scene');
    expect(containerField2).toHaveValue('');

    // Selecting a series then switching to short-story keeps the series selected and submits it.
    await user.selectOptions(containerField2, 'series-1');
    expect(containerField2).toHaveValue('series-1');
    await user.selectOptions(storyTypeField2, 'short-story');
    expect(containerField2).toHaveValue('series-1');

    await user.type(screen.getByLabelText(/title/i), 'Kept Grouping Story');
    await user.click(screen.getByRole('button', { name: 'Create story' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('create_story', {
        input: expect.objectContaining({
          title: 'Kept Grouping Story',
          storyType: 'short-story',
          containerId: 'series-1',
        }),
      }),
    );
  });

  it('supports locked work mode with fixed part type and stays in container', async () => {
    const user = userEvent.setup();
    const created = createMockStoryDetail({
      id: 'chapter-1',
      title: 'Opening',
      storyType: 'chapter',
      containerId: 'novel-1',
    });
    mockTauriInvoke('create_story', created);
    useNavigationStore.setState({
      currentRoute: { screen: 'container-view', containerId: 'novel-1' },
      history: [],
    });

    const onCreated = vi.fn();
    const onClose = vi.fn();
    renderWithProviders(
      <CreateStoryModal
        universeId="universe-1"
        lockedContainer={{ id: 'novel-1', title: 'Sea Fog' }}
        fixedStoryType="chapter"
        partLabel="Chapter"
        stayInContainer={true}
        onCreated={onCreated}
        onClose={onClose}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: 'Add chapter' });
    expect(dialog).toHaveAttribute('aria-describedby', 'create-story-modal-description');
    expect(within(dialog).getByText('In Sea Fog')).toBeInTheDocument();
    expect(within(dialog).queryByRole('combobox', { name: /container/i })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('combobox', { name: /story type/i })).not.toBeInTheDocument();
    // Locked container skips loading containers and kinds.
    expect(invoke).not.toHaveBeenCalledWith('list_containers', expect.anything());
    expect(invoke).not.toHaveBeenCalledWith('list_container_kinds');

    await user.type(within(dialog).getByLabelText(/title/i), 'Opening');
    await user.click(within(dialog).getByRole('button', { name: 'Add chapter' }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(invoke).toHaveBeenCalledWith('create_story', {
      input: expect.objectContaining({
        universeId: 'universe-1',
        containerId: 'novel-1',
        storyType: 'chapter',
        title: 'Opening',
        description: '',
      }),
    });
    expect(onCreated).toHaveBeenCalledWith(created);
    expect(useNavigationStore.getState().currentRoute).toEqual({
      screen: 'container-view',
      containerId: 'novel-1',
    });
  });

  it('supports locked grouping mode with preferred story type first and stays in container', async () => {
    const user = userEvent.setup();
    const created = createMockStoryDetail({
      id: 'story-2',
      title: 'Interlude',
      storyType: 'poem',
      containerId: 'series-1',
    });
    mockTauriInvoke('create_story', created);
    useNavigationStore.setState({
      currentRoute: { screen: 'container-view', containerId: 'series-1' },
      history: [],
    });

    const onCreated = vi.fn();
    const onClose = vi.fn();
    renderWithProviders(
      <CreateStoryModal
        universeId="universe-1"
        lockedContainer={{ id: 'series-1', title: 'The Tides' }}
        preferredStoryType="episode"
        stayInContainer={true}
        onCreated={onCreated}
        onClose={onClose}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: 'Add story' });
    expect(within(dialog).getByText('In The Tides')).toBeInTheDocument();
    expect(within(dialog).queryByRole('combobox', { name: /container/i })).not.toBeInTheDocument();

    const storyTypeSelect = within(dialog).getByRole('combobox', { name: /story type/i });
    const options = within(storyTypeSelect)
      .getAllByRole('option')
      .map((o) => (o as HTMLOptionElement).value);
    expect(options[0]).toBe('episode');
    expect(storyTypeSelect).toHaveValue('episode');

    await user.selectOptions(storyTypeSelect, 'poem');
    await user.type(within(dialog).getByLabelText(/title/i), 'Interlude');
    await user.click(within(dialog).getByRole('button', { name: 'Add story' }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(invoke).toHaveBeenCalledWith('create_story', {
      input: expect.objectContaining({
        containerId: 'series-1',
        storyType: 'poem',
        title: 'Interlude',
      }),
    });
    expect(onCreated).toHaveBeenCalledWith(created);
    expect(useNavigationStore.getState().currentRoute).toEqual({
      screen: 'container-view',
      containerId: 'series-1',
    });
  });

  it('recomputes story type order when preferredStoryType changes and falls back to Add story when partLabel or fixedStoryType is absent', () => {
    const view = renderWithProviders(
      <CreateStoryModal
        universeId="universe-1"
        lockedContainer={{ id: 'series-1', title: 'The Tides' }}
        preferredStoryType="episode"
        onClose={vi.fn()}
      />,
    );
    const select = screen.getByRole('combobox', { name: /story type/i });
    expect(within(select).getAllByRole('option')[0]).toHaveValue('episode');

    view.rerender(
      <CreateStoryModal
        universeId="universe-1"
        lockedContainer={{ id: 'series-1', title: 'The Tides' }}
        preferredStoryType="poem"
        onClose={vi.fn()}
      />,
    );
    expect(within(select).getAllByRole('option')[0]).toHaveValue('poem');

    // fixedStoryType set without partLabel falls back to "Add story".
    view.rerender(
      <CreateStoryModal
        universeId="universe-1"
        lockedContainer={{ id: 'novel-1', title: 'Sea Fog' }}
        fixedStoryType="chapter"
        partLabel={null}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole('dialog', { name: 'Add story' })).toBeInTheDocument();

    // partLabel set without fixedStoryType also falls back to "Add story".
    view.rerender(
      <CreateStoryModal
        universeId="universe-1"
        lockedContainer={{ id: 'series-1', title: 'The Tides' }}
        fixedStoryType={null}
        partLabel="Chapter"
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole('dialog', { name: 'Add story' })).toBeInTheDocument();
  });

  it('allows creating a story without description, uses custom onCreateStory, parses optional fields, and navigates to editor', async () => {
    const user = userEvent.setup();
    const series = createMockContainer({
      id: 'series-1',
      title: 'The Tides',
      containerType: 'series',
    });
    const created = createMockStoryDetail({
      id: 'story-new',
      title: 'Chapter One',
      containerId: 'series-1',
    });
    let resolveCreate!: (value: typeof created) => void;
    const onCreateStory = vi.fn(
      () =>
        new Promise<typeof created>((resolve) => {
          resolveCreate = resolve;
        }),
    );
    const onCreated = vi.fn();
    const onClose = vi.fn();

    renderWithProviders(
      <CreateStoryModal
        universeId="universe-1"
        containers={[series]}
        onCreateStory={onCreateStory}
        onCreated={onCreated}
        onClose={onClose}
      />,
    );

    const descriptionInput = screen.getByLabelText(/description/i);
    expect(descriptionInput).not.toBeRequired();

    await user.selectOptions(screen.getByRole('combobox', { name: /container/i }), 'series-1');
    await user.type(screen.getByLabelText(/title/i), '  Chapter One  ');
    await user.type(screen.getByLabelText(/target word count/i), '3500');
    await user.type(screen.getByLabelText(/tags/i), ' harbor, , storm ');

    const form = screen.getByLabelText(/title/i).closest('form') as HTMLFormElement;
    const submitEvent = new Event('submit', { bubbles: true, cancelable: true });
    act(() => {
      form.dispatchEvent(submitEvent);
    });
    expect(submitEvent.defaultPrevented).toBe(true);
    expect(await screen.findByRole('button', { name: 'Creating...' })).toBeDisabled();

    resolveCreate(created);

    await waitFor(() =>
      expect(useNavigationStore.getState().currentRoute).toEqual({
        screen: 'story-editor',
        storyId: 'story-new',
      }),
    );
    expect(onCreateStory).toHaveBeenCalledWith({
      universeId: 'universe-1',
      title: 'Chapter One',
      description: '',
      storyType: 'chapter',
      notes: null,
      outline: null,
      targetWordCount: 3500,
      tags: ['harbor', 'storm'],
      color: null,
      seriesName: null,
      containerId: 'series-1',
      variationType: null,
      parentVariationId: null,
    });
    expect(onCreated).toHaveBeenCalledWith(created);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('loads containers when omitted, ignores stale responses on universe change, and surfaces container-load errors cleanly', async () => {
    mockTauriInvoke('list_containers', () => Promise.reject('Query returned no rows'));
    const first = renderWithProviders(
      <CreateStoryModal universeId="universe-1" onClose={vi.fn()} />,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load containers');
    expect(invoke).toHaveBeenCalledWith('list_containers', { universeId: 'universe-1' });

    // Switching universeId clears prior containersError while the next request is pending.
    let resolveSecond!: (value: ReturnType<typeof createMockContainer>[]) => void;
    mockTauriInvoke(
      'list_containers',
      () =>
        new Promise((resolve) => {
          resolveSecond = resolve;
        }),
    );
    first.rerender(<CreateStoryModal universeId="universe-2" onClose={vi.fn()} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('combobox', { name: /container/i })).getAllByRole('option'),
    ).toHaveLength(1);
    await act(async () => {
      resolveSecond([
        createMockContainer({
          id: 'u2-series',
          universeId: 'universe-2',
          containerType: 'series',
          title: 'Second Universe',
        }),
      ]);
    });
    expect(await screen.findByRole('option', { name: 'Second Universe' })).toBeInTheDocument();
    first.unmount();

    mockTauriInvoke('list_containers', () => Promise.reject('Database locked'));
    const second = renderWithProviders(
      <CreateStoryModal universeId="universe-1" onClose={vi.fn()} />,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load containers');
    second.unmount();

    mockTauriInvoke('list_containers', () => Promise.reject(null));
    const third = renderWithProviders(
      <CreateStoryModal universeId="universe-1" onClose={vi.fn()} />,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load containers');
    third.unmount();

    // Switching universeId cancels an in-flight resolve AND an in-flight reject so stale results never overwrite current state.
    let resolveStale!: (value: ReturnType<typeof createMockContainer>[]) => void;
    let rejectStale!: (err: Error) => void;
    mockTauriInvoke(
      'list_containers',
      () =>
        new Promise((resolve) => {
          resolveStale = resolve;
        }),
    );
    const raceView = renderWithProviders(
      <CreateStoryModal universeId="universe-1" onClose={vi.fn()} />,
    );
    mockTauriInvoke('list_containers', [
      createMockContainer({
        id: 'u2-novel',
        universeId: 'universe-2',
        containerType: 'novel',
        title: 'Fresh Novel',
      }),
    ]);
    raceView.rerender(<CreateStoryModal universeId="universe-2" onClose={vi.fn()} />);
    expect(await screen.findByRole('option', { name: 'Fresh Novel' })).toBeInTheDocument();
    await act(async () => {
      resolveStale([
        createMockContainer({
          id: 'u1-stale',
          universeId: 'universe-2',
          containerType: 'novel',
          title: 'Stale Novel',
        }),
      ]);
    });
    expect(screen.queryByRole('option', { name: 'Stale Novel' })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Fresh Novel' })).toBeInTheDocument();

    mockTauriInvoke(
      'list_containers',
      () =>
        new Promise((_, reject) => {
          rejectStale = reject;
        }),
    );
    raceView.rerender(<CreateStoryModal universeId="universe-3" onClose={vi.fn()} />);
    mockTauriInvoke('list_containers', []);
    raceView.rerender(<CreateStoryModal universeId="universe-4" onClose={vi.fn()} />);
    await act(async () => {
      rejectStale(new Error('Stale container error'));
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    raceView.unmount();
  });

  it('validates title, missing universe, backdrop close, and surfaces kinds or submit errors', async () => {
    const user = userEvent.setup();
    useContainerKindsStore.setState({ kinds: [], isLoading: false, error: null });
    mockTauriInvoke('list_container_kinds', () => Promise.reject('Kinds failed'));

    const onClose = vi.fn();
    const { unmount } = renderWithProviders(
      <CreateStoryModal universeId="universe-1" containers={[]} onClose={onClose} />,
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load container kinds');
    const containerField = screen.getByRole('combobox', { name: /container/i });
    expect(within(containerField).getAllByRole('option')).toHaveLength(1);

    const dialog = screen.getByRole('dialog', { name: 'Create story' });
    fireEvent.mouseDown(screen.getByLabelText(/title/i));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.mouseDown(dialog);
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();

    // Validation & submit error handling when kinds are loaded.
    useContainerKindsStore.setState({ kinds: definedKinds, isLoading: false, error: null });
    mockTauriInvoke('list_container_kinds', definedKinds);

    const view = renderWithProviders(
      <CreateStoryModal universeId={null} containers={[]} onClose={vi.fn()} />,
    );

    const titleInput = screen.getByLabelText(/title/i);
    const titleGroup = titleInput.closest('.input-group') as HTMLElement;
    expect(titleGroup.className).toBe('input-group input-5 ');
    expect(titleGroup.querySelector('.input-helper')).toBeNull();

    await user.type(titleInput, '   ');
    await user.click(screen.getByRole('button', { name: 'Create story' }));
    expect(await screen.findByText('Title is required')).toBeInTheDocument();
    expect(titleGroup.className).toContain('has-error');

    await user.clear(titleInput);
    await user.type(titleInput, 'Standalone Tale');
    await user.type(screen.getByLabelText(/description/i), '  Trimmed summary  ');
    await user.click(screen.getByRole('button', { name: 'Create story' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No universe selected');

    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    view.rerender(<CreateStoryModal universeId="universe-1" containers={[]} onClose={vi.fn()} />);
    const workRefusal = { kind: 'refusal', message: 'A Novel holds only chapters.' };
    mockTauriInvoke('create_story', () => Promise.reject(workRefusal));
    await user.click(screen.getByRole('button', { name: 'Create story' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('A Novel holds only chapters.');
    expect(consoleSpy).toHaveBeenCalledWith('Failed to create story:', workRefusal);
    expect(screen.getByRole('button', { name: 'Create story' })).not.toBeDisabled();
    consoleSpy.mockRestore();

    mockTauriInvoke('create_story', () =>
      Promise.reject({ kind: 'internal', message: 'FOREIGN KEY constraint failed' }),
    );
    await user.click(screen.getByRole('button', { name: 'Create story' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to create story');

    mockTauriInvoke('create_story', () => Promise.reject(null));
    await user.click(screen.getByRole('button', { name: 'Create story' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to create story');

    mockTauriInvoke('create_story', createMockStoryDetail({ id: 'story-standalone' }));
    await user.click(screen.getByRole('button', { name: 'Create story' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenLastCalledWith('create_story', {
        input: expect.objectContaining({
          title: 'Standalone Tale',
          description: 'Trimmed summary',
          containerId: null,
          targetWordCount: null,
          tags: null,
        }),
      }),
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    // Clearing cached kinds triggers a reload via effect dependency.
    vi.mocked(invoke).mockClear();
    await act(async () => {
      useContainerKindsStore.setState({ kinds: [] });
    });
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('list_container_kinds'));
  });
});
