/**
 * CreateContainerModal implementation tests. Contract tests live in
 * src/test/contract/containers.test.tsx.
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
  mockTauriInvoke,
  renderWithProviders,
  resetTauriMocks,
} from '@/test/utils';
import type { Universe } from '@/types';
import type { ContainerKind } from '@/types/ContainerKind';
import { CreateContainerModal } from './CreateContainerModal';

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

function getSelectOptions() {
  const field = screen.getByRole('combobox', { name: /container type/i });
  return within(field)
    .getAllByRole('option')
    .map((option) => [(option as HTMLOptionElement).value, option.textContent]);
}

describe('CreateContainerModal', () => {
  beforeEach(() => {
    resetTauriMocks();
    useContainerKindsStore.setState({ kinds: [], isLoading: false, error: null });
    useUniverseStore.setState({ currentUniverse: universe });
    useContainersStore.setState({ containers: [], isLoading: false, error: null });
    useNavigationStore.setState({ currentRoute: { screen: 'stories-list' }, history: [] });
  });

  it('offers the container types from the shared definition and skips reloading when cached', async () => {
    mockTauriInvoke('list_container_kinds', definedKinds);

    const { unmount } = renderWithProviders(<CreateContainerModal onClose={vi.fn()} />);

    const dialog = screen.getByRole('dialog', { name: 'Create container' });
    expect(dialog).not.toHaveAttribute('aria-describedby');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/description/i)).toHaveValue('');
    const field = screen.getByRole('combobox', { name: /container type/i });

    await waitFor(() =>
      expect(getSelectOptions()).toEqual([
        ['novel', 'Novel'],
        ['screenplay', 'Screenplay'],
        ['series', 'Series'],
        ['collection', 'Collection'],
      ]),
    );
    expect(field).toHaveValue('novel');
    expect(field).not.toBeDisabled();
    expect(screen.getByRole('button', { name: 'Create container' })).not.toBeDisabled();

    // Clearing the cached kinds triggers a reload via the effect dependency.
    vi.mocked(invoke).mockClear();
    await act(async () => {
      useContainerKindsStore.setState({ kinds: [] });
    });
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('list_container_kinds'));

    // Re-mounting when kinds are already cached must not re-fetch.
    vi.mocked(invoke).mockClear();
    unmount();
    renderWithProviders(<CreateContainerModal onClose={vi.fn()} />);
    expect(invoke).not.toHaveBeenCalledWith('list_container_kinds');
  });

  it('lists the preferred kind first and selects it by default', () => {
    useContainerKindsStore.setState({ kinds: definedKinds, isLoading: false, error: null });

    renderWithProviders(<CreateContainerModal onClose={vi.fn()} preferredKindId="screenplay" />);

    const field = screen.getByRole('combobox', { name: /container type/i });
    expect(getSelectOptions()).toEqual([
      ['screenplay', 'Screenplay'],
      ['novel', 'Novel'],
      ['series', 'Series'],
      ['collection', 'Collection'],
    ]);
    expect(field).toHaveValue('screenplay');
  });

  it('shows a loading state and disables submit while kinds are loading', () => {
    mockTauriInvoke('list_container_kinds', () => new Promise(() => {}));

    renderWithProviders(<CreateContainerModal onClose={vi.fn()} />);

    const field = screen.getByRole('combobox', { name: /container type/i });
    expect(field).toBeDisabled();
    expect(field).toHaveValue('');
    expect(getSelectOptions()).toEqual([['', 'Loading container types...']]);
    expect(screen.getByRole('button', { name: 'Create container' })).toBeDisabled();
  });

  it('shows an error banner and disables submit if loading kinds fails', async () => {
    mockTauriInvoke('list_container_kinds', () => Promise.reject('Backend unreachable'));

    renderWithProviders(<CreateContainerModal onClose={vi.fn()} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load container kinds');
    const field = screen.getByRole('combobox', { name: /container type/i });
    expect(field).toBeDisabled();
    expect(field).toHaveValue('');
    expect(getSelectOptions()).toEqual([['', 'Unavailable']]);
    expect(screen.getByRole('button', { name: 'Create container' })).toBeDisabled();

    // Even if form submission is fired directly while kinds are unavailable, it guards and shows an error.
    fireEvent.change(screen.getByLabelText(/title/i), { target: { value: 'Draft' } });
    fireEvent.submit(screen.getByLabelText(/title/i).closest('form') as HTMLFormElement);
    expect(screen.getByRole('alert')).toHaveTextContent('Failed to load container kinds');

    // Without a kindsError message, falls back to the default unavailable message.
    await act(async () => {
      useContainerKindsStore.setState({ kinds: [], error: null, isLoading: false });
    });
    fireEvent.submit(screen.getByLabelText(/title/i).closest('form') as HTMLFormElement);
    expect(await screen.findByRole('alert')).toHaveTextContent('Container types are unavailable');
  });

  it('submits trimmed fields, respects stayInContainer, and handles backdrop close', async () => {
    const user = userEvent.setup();
    useContainerKindsStore.setState({ kinds: definedKinds, isLoading: false, error: null });
    const created = createMockContainer({
      id: 'created-1',
      containerType: 'screenplay',
      title: 'Low Tide',
    });
    let resolveCreate!: (value: typeof created) => void;
    mockTauriInvoke(
      'create_container',
      () =>
        new Promise<typeof created>((resolve) => {
          resolveCreate = resolve;
        }),
    );

    const onClose = vi.fn();
    const first = renderWithProviders(<CreateContainerModal onClose={onClose} />);
    await user.selectOptions(
      screen.getByRole('combobox', { name: /container type/i }),
      'screenplay',
    );
    await user.type(screen.getByLabelText(/title/i), '  Low Tide  ');
    await user.type(screen.getByLabelText(/description/i), '  Coastal drama  ');
    const form = screen.getByLabelText(/title/i).closest('form') as HTMLFormElement;
    const submitEvent = new Event('submit', { bubbles: true, cancelable: true });
    act(() => {
      form.dispatchEvent(submitEvent);
    });
    expect(submitEvent.defaultPrevented).toBe(true);

    // While pending, button shows Creating... and select is disabled.
    expect(await screen.findByRole('button', { name: 'Creating...' })).toBeDisabled();
    expect(screen.getByRole('combobox', { name: /container type/i })).toBeDisabled();

    resolveCreate(created);

    await waitFor(() =>
      expect(useNavigationStore.getState().currentRoute).toEqual({
        screen: 'container-view',
        containerId: 'created-1',
      }),
    );
    expect(invoke).toHaveBeenCalledWith('create_container', {
      input: {
        universeId: 'universe-1',
        parentContainerId: null,
        containerType: 'screenplay',
        title: 'Low Tide',
        description: 'Coastal drama',
        order: null,
      },
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    first.unmount();

    // With parentContainer and stayInContainer, passes parentContainerId, null description when blank, and stays.
    mockTauriInvoke('create_container', created);
    useNavigationStore.setState({
      currentRoute: { screen: 'container-view', containerId: 'parent-1' },
    });
    const onCloseStay = vi.fn();
    renderWithProviders(
      <CreateContainerModal
        onClose={onCloseStay}
        parentContainer={{ id: 'parent-1', title: 'The Tides', universeId: 'universe-1' }}
        stayInContainer
      />,
    );
    const dialog = screen.getByRole('dialog', { name: 'Create container' });
    expect(dialog).toHaveAttribute('aria-describedby', 'create-container-modal-description');
    expect(screen.getByText('Adding to: The Tides')).toBeInTheDocument();

    // Clicking inside the dialog does not close it; clicking the backdrop does.
    fireEvent.mouseDown(screen.getByText('Adding to: The Tides'));
    expect(onCloseStay).not.toHaveBeenCalled();
    fireEvent.mouseDown(dialog);
    expect(onCloseStay).toHaveBeenCalledTimes(1);

    await user.type(screen.getByLabelText(/title/i), 'Book Two');
    await user.type(screen.getByLabelText(/description/i), '   ');
    await user.click(screen.getByRole('button', { name: 'Create container' }));

    await waitFor(() => expect(onCloseStay).toHaveBeenCalledTimes(2));
    expect(invoke).toHaveBeenLastCalledWith('create_container', {
      input: {
        universeId: 'universe-1',
        parentContainerId: 'parent-1',
        containerType: 'novel',
        title: 'Book Two',
        description: null,
        order: null,
      },
    });
    expect(useNavigationStore.getState().currentRoute).toEqual({
      screen: 'container-view',
      containerId: 'parent-1',
    });
  });

  it('validates title, missing universe, and backend errors on submit', async () => {
    const user = userEvent.setup();
    useContainerKindsStore.setState({ kinds: definedKinds, isLoading: false, error: null });
    useUniverseStore.setState({ currentUniverse: null });

    renderWithProviders(<CreateContainerModal onClose={vi.fn()} />);

    const titleInput = screen.getByLabelText(/title/i);
    const titleGroup = titleInput.closest('.input-group') as HTMLElement;
    expect(titleGroup.className).toBe('input-group input-5 ');
    expect(titleGroup.querySelector('.input-helper')).toBeNull();

    await user.type(titleInput, '   ');
    await user.click(screen.getByRole('button', { name: 'Create container' }));
    expect(await screen.findByText('Title is required')).toBeInTheDocument();
    expect(titleGroup.className).toContain('has-error');

    await user.clear(titleInput);
    await user.type(titleInput, 'Valid Title');
    await user.click(screen.getByRole('button', { name: 'Create container' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No universe selected');

    // Backend rejection shows tagged refusals verbatim and falls back for internal or null errors.
    useUniverseStore.setState({ currentUniverse: universe });
    mockTauriInvoke('create_container', () =>
      Promise.reject({
        kind: 'refusal',
        message: 'A Novel holds only chapters, not child containers.',
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Create container' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'A Novel holds only chapters, not child containers.',
    );
    expect(screen.getByRole('button', { name: 'Create container' })).not.toBeDisabled();

    mockTauriInvoke('create_container', () =>
      Promise.reject({ kind: 'internal', message: 'FOREIGN KEY constraint failed' }),
    );
    await user.click(screen.getByRole('button', { name: 'Create container' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to create container');

    mockTauriInvoke('create_container', () => Promise.reject(null));
    await user.click(screen.getByRole('button', { name: 'Create container' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to create container');

    // Next successful submit clears the previous error banner.
    const onClose = vi.fn();
    mockTauriInvoke('create_container', createMockContainer({ id: 'ok-1' }));
    await user.click(screen.getByRole('button', { name: 'Create container' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(onClose).not.toHaveBeenCalled();
  });
});
