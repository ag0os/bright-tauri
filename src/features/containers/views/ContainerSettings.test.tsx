/**
 * ContainerSettings implementation tests. Contract tests live in
 * src/test/contract/containers.test.tsx.
 */

import { invoke } from '@tauri-apps/api/core';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useContainerKindsStore } from '@/shared/stores/useContainerKindsStore';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import { useToastStore } from '@/shared/stores/useToastStore';
import { mockTauriInvoke, renderWithProviders, resetTauriMocks } from '@/test/utils';
import type { Container } from '@/types';
import type { ContainerKind } from '@/types/ContainerKind';
import { ContainerSettings } from './ContainerSettings';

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

const container: Container = {
  id: 'series-1',
  universeId: 'universe-1',
  parentContainerId: null,
  containerType: 'series',
  title: 'The Tides',
  description: null,
  order: 0,
  createdAt: '2026-01-20T10:00:00Z',
  updatedAt: '2026-01-20T10:00:00Z',
};

describe('ContainerSettings', () => {
  beforeEach(() => {
    resetTauriMocks();
    useContainerKindsStore.setState({ kinds: [], isLoading: false, error: null });
    useNavigationStore.setState({
      currentRoute: { screen: 'container-settings', containerId: container.id },
    });
    mockTauriInvoke('get_container', container);
  });

  it('offers the container types from the shared definition and opens on the saved one', async () => {
    mockTauriInvoke('list_container_kinds', definedKinds);

    const { unmount } = renderWithProviders(<ContainerSettings />);

    const field = await screen.findByRole('combobox', { name: /container type/i });
    const options = within(field)
      .getAllByRole('option')
      .map((option) => [(option as HTMLOptionElement).value, option.textContent]);

    expect(options).toEqual([
      ['novel', 'Novel'],
      ['screenplay', 'Screenplay'],
      ['series', 'Series'],
      ['collection', 'Collection'],
    ]);
    expect(field).toHaveValue('series');
    expect(field).not.toBeDisabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    // Clearing kinds in store re-triggers loadKinds through the effect dependencies.
    vi.mocked(invoke).mockClear();
    await act(async () => {
      useContainerKindsStore.setState({ kinds: [] });
    });
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('list_container_kinds'));

    // Re-mounting while kinds are already cached (even if kindsLoading is true) renders without blocking or re-fetching.
    vi.mocked(invoke).mockClear();
    useContainerKindsStore.setState({ kinds: definedKinds, isLoading: true, error: null });
    unmount();
    renderWithProviders(<ContainerSettings />);
    expect(await screen.findByRole('combobox', { name: /container type/i })).toHaveValue('series');
    expect(invoke).not.toHaveBeenCalledWith('list_container_kinds');
  });

  it('stays in loading state until container kinds finish loading', async () => {
    let resolveKinds!: (value: ContainerKind[]) => void;
    mockTauriInvoke(
      'list_container_kinds',
      () =>
        new Promise<ContainerKind[]>((resolve) => {
          resolveKinds = resolve;
        }),
    );

    renderWithProviders(<ContainerSettings />);

    expect(screen.getByText('Loading container settings...')).toBeInTheDocument();
    await waitFor(() => expect(resolveKinds).toBeDefined());
    expect(screen.getByText('Loading container settings...')).toBeInTheDocument();

    resolveKinds(definedKinds);
    expect(await screen.findByRole('combobox', { name: /container type/i })).toHaveValue('series');
  });

  it('shows the error banner and disables container type selection when loading kinds fails', async () => {
    mockTauriInvoke('list_container_kinds', () => Promise.reject('Kinds failed'));

    renderWithProviders(<ContainerSettings />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load container kinds');
    const field = screen.getByRole('combobox', { name: /container type/i });
    expect(field).toBeDisabled();
    const options = within(field)
      .getAllByRole('option')
      .map((option) => [(option as HTMLOptionElement).value, option.textContent]);
    expect(options).toEqual([['series', 'Series']]);
  });

  it('surfaces authored refusals and general fallbacks when loading or saving fails', async () => {
    const user = userEvent.setup();
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    useToastStore.setState({ toasts: [] });
    mockTauriInvoke('list_container_kinds', definedKinds);

    try {
      // Load failure with raw backend string and null both show the general sentence
      mockTauriInvoke('get_container', () => Promise.reject('Query returned no rows'));
      const loadErr = renderWithProviders(<ContainerSettings />);
      expect(await screen.findByText('Container not found')).toBeInTheDocument();
      expect(
        useToastStore
          .getState()
          .toasts.some((toast) => toast.message === 'Failed to load container'),
      ).toBe(true);
      loadErr.unmount();

      useToastStore.setState({ toasts: [] });
      mockTauriInvoke('get_container', () => Promise.reject(null));
      const loadFallback = renderWithProviders(<ContainerSettings />);
      expect(await screen.findByText('Container not found')).toBeInTheDocument();
      expect(
        useToastStore
          .getState()
          .toasts.some((toast) => toast.message === 'Failed to load container'),
      ).toBe(true);
      loadFallback.unmount();

      // Update failure shows tagged refusal verbatim and general sentence for internal or null errors
      useToastStore.setState({ toasts: [] });
      mockTauriInvoke('get_container', container);
      mockTauriInvoke('update_container', () =>
        Promise.reject({
          kind: 'refusal',
          message:
            'Cannot change to Novel because this container holds child containers. A Novel holds only chapters.',
        }),
      );
      renderWithProviders(<ContainerSettings />);
      await screen.findByRole('combobox', { name: /container type/i });
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() =>
        expect(
          useToastStore
            .getState()
            .toasts.some(
              (toast) =>
                toast.message ===
                'Cannot change to Novel because this container holds child containers. A Novel holds only chapters.',
            ),
        ).toBe(true),
      );

      useToastStore.setState({ toasts: [] });
      mockTauriInvoke('update_container', () =>
        Promise.reject({ kind: 'internal', message: 'Query returned no rows' }),
      );
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() =>
        expect(
          useToastStore
            .getState()
            .toasts.some((toast) => toast.message === 'Failed to update container settings'),
        ).toBe(true),
      );

      useToastStore.setState({ toasts: [] });
      mockTauriInvoke('update_container', () => Promise.reject(null));
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() =>
        expect(
          useToastStore
            .getState()
            .toasts.some((toast) => toast.message === 'Failed to update container settings'),
        ).toBe(true),
      );
    } finally {
      consoleSpy.mockRestore();
    }
  });
});
