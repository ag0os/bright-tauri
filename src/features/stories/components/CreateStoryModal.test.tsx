/**
 * CreateStoryModal implementation tests. Contract tests live in
 * src/test/contract/create-story-modal.test.tsx.
 */

import { invoke } from '@tauri-apps/api/core';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useContainersStore } from '@/features/containers/stores/useContainersStore';
import { useStoriesStore } from '@/features/stories/stores/useStoriesStore';
import { useUniverseStore } from '@/features/universe/stores/useUniverseStore';
import { useContainerKindsStore } from '@/shared/stores/useContainerKindsStore';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import {
  createMockContainer,
  createMockStoryDetail,
  mockTauriInvoke,
  renderWithProviders,
  resetTauriMocks,
} from '@/test/utils';
import type { Universe } from '@/types';
import type { ContainerKind } from '@/types/ContainerKind';
import { CreateStoryModal } from './CreateStoryModal';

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

describe('CreateStoryModal', () => {
  beforeEach(() => {
    resetTauriMocks();
    useUniverseStore.setState({ currentUniverse: universe });
    useContainersStore.setState({ containers: [], isLoading: false, error: null });
    useStoriesStore.setState({ stories: [], isLoading: false, error: null });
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

    renderWithProviders(<CreateStoryModal onClose={vi.fn()} />);

    const dialog = screen.getByRole('dialog', { name: 'Create story' });
    expect(dialog).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(invoke).not.toHaveBeenCalledWith('list_container_kinds');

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
    // Place grouping first so a broken find() predicate matching containers[0] fails to reset novel-1.
    useContainersStore.setState({ containers: [series, novel] });
    mockTauriInvoke('create_story', createMockStoryDetail({ id: 'story-reset' }));

    const onCloseReset = vi.fn();
    const first = renderWithProviders(<CreateStoryModal onClose={onCloseReset} />);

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

    renderWithProviders(<CreateStoryModal onClose={vi.fn()} />);
    const containerField2 = screen.getByRole('combobox', { name: /container/i });
    const storyTypeField2 = screen.getByRole('combobox', { name: /story type/i });

    // If a selected container disappears from the store before story type changes, it resets to ''.
    await user.selectOptions(containerField2, 'novel-1');
    await act(async () => {
      useContainersStore.setState({ containers: [series] });
    });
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

  it('does not reset a pre-locked containerId prop when story type changes', async () => {
    const user = userEvent.setup();
    const novel = createMockContainer({
      id: 'novel-1',
      title: 'Book One',
      containerType: 'novel',
    });
    useContainersStore.setState({ containers: [novel] });
    mockTauriInvoke('create_story', createMockStoryDetail({ id: 'story-locked' }));

    renderWithProviders(<CreateStoryModal onClose={vi.fn()} containerId="novel-1" />);

    const containerField = screen.getByRole('combobox', { name: /container/i });
    expect(containerField).toBeDisabled();
    expect(containerField).toHaveValue('novel-1');

    await user.selectOptions(screen.getByRole('combobox', { name: /story type/i }), 'episode');
    await user.type(screen.getByLabelText(/title/i), 'Locked Story');
    await user.click(screen.getByRole('button', { name: 'Create story' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('create_story', {
        input: expect.objectContaining({
          containerId: 'novel-1',
          storyType: 'episode',
        }),
      }),
    );
  });

  it('allows creating a story without a description, parses optional fields, and navigates to editor', async () => {
    const user = userEvent.setup();
    const series = createMockContainer({
      id: 'series-1',
      title: 'The Tides',
      containerType: 'series',
    });
    useContainersStore.setState({ containers: [series] });
    useContainersStore.getState()._childrenCache.set('series-1', { containers: [], stories: [] });

    const created = createMockStoryDetail({ id: 'story-new', title: 'Chapter One' });
    let resolveCreate!: (value: typeof created) => void;
    mockTauriInvoke(
      'create_story',
      () =>
        new Promise<typeof created>((resolve) => {
          resolveCreate = resolve;
        }),
    );

    const onClose = vi.fn();
    renderWithProviders(<CreateStoryModal onClose={onClose} />);

    // Description is optional (not required).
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
    expect(invoke).toHaveBeenCalledWith('create_story', {
      input: {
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
      },
    });
    expect(useContainersStore.getState().getContainerChildren('series-1')).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('validates title, missing universe, backdrop close, and surfaces kinds or submit errors', async () => {
    const user = userEvent.setup();
    useContainerKindsStore.setState({ kinds: [], isLoading: false, error: null });
    mockTauriInvoke('list_container_kinds', () => Promise.reject(new Error('Kinds failed')));

    const onClose = vi.fn();
    const { unmount } = renderWithProviders(<CreateStoryModal onClose={onClose} />);

    // Error loading kinds is displayed, while Standalone remains offered.
    expect(await screen.findByRole('alert')).toHaveTextContent('Kinds failed');
    const containerField = screen.getByRole('combobox', { name: /container/i });
    expect(within(containerField).getAllByRole('option')).toHaveLength(1);

    // Backdrop click closes modal; click inside does not.
    const dialog = screen.getByRole('dialog', { name: 'Create story' });
    fireEvent.mouseDown(screen.getByLabelText(/title/i));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.mouseDown(dialog);
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();

    // Validation & submit error handling when kinds are loaded.
    useContainerKindsStore.setState({ kinds: definedKinds, isLoading: false, error: null });
    useUniverseStore.setState({ currentUniverse: null });
    mockTauriInvoke('list_container_kinds', definedKinds);

    renderWithProviders(<CreateStoryModal onClose={vi.fn()} />);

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

    useUniverseStore.setState({ currentUniverse: universe });
    mockTauriInvoke('create_story', () => Promise.reject(new Error('Work rejects story type')));
    await user.click(screen.getByRole('button', { name: 'Create story' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Work rejects story type');
    expect(screen.getByRole('button', { name: 'Create story' })).not.toBeDisabled();

    mockTauriInvoke('create_story', () => Promise.reject('raw failure'));
    await user.click(screen.getByRole('button', { name: 'Create story' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to create story');

    // Successful standalone submit clears prior alert, does not invalidate container cache, and sends null containerId.
    const invalidateSpy = vi.spyOn(useContainersStore.getState(), 'invalidateChildren');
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
    expect(invalidateSpy).not.toHaveBeenCalled();
    invalidateSpy.mockRestore();

    // Clearing cached kinds triggers a reload via effect dependency.
    vi.mocked(invoke).mockClear();
    await act(async () => {
      useContainerKindsStore.setState({ kinds: [] });
    });
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('list_container_kinds'));
  });
});
