/**
 * ContainerSettings implementation tests. Contract tests live in
 * src/test/contract/containers.test.tsx.
 */

import { invoke } from '@tauri-apps/api/core';
import { act, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useContainerKindsStore } from '@/shared/stores/useContainerKindsStore';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import { mockTauriInvoke, renderWithProviders, resetTauriMocks } from '@/test/utils';
import type { Container } from '@/types';
import type { ContainerKind } from '@/types/ContainerKind';
import { ContainerSettings } from './ContainerSettings';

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
    mockTauriInvoke('list_container_kinds', () => Promise.reject(new Error('Kinds failed')));

    renderWithProviders(<ContainerSettings />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Kinds failed');
    const field = screen.getByRole('combobox', { name: /container type/i });
    expect(field).toBeDisabled();
    const options = within(field)
      .getAllByRole('option')
      .map((option) => [(option as HTMLOptionElement).value, option.textContent]);
    expect(options).toEqual([['series', 'Series']]);
  });
});
