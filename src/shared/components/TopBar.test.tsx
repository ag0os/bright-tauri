/**
 * TopBar universe switching tests.
 */

import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { useUniverseStore } from '@/features/universe/stores/useUniverseStore';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import { mockTauriInvoke, renderWithProviders, resetTauriMocks } from '@/test/utils';
import type { Universe } from '@/types';
import { TopBar } from './TopBar';

const universeA: Universe = {
  id: 'universe-a',
  name: 'Harbor Towns',
  description: '',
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

const universeB: Universe = {
  ...universeA,
  id: 'universe-b',
  name: 'Inland Peaks',
};

describe('TopBar universe switcher', () => {
  beforeEach(() => {
    resetTauriMocks();
    mockTauriInvoke('list_universes', [universeA, universeB]);
    useUniverseStore.setState({
      currentUniverse: universeA,
      universes: [universeA, universeB],
    });
  });

  it('navigates to stories-list when switching to a different universe while viewing a container', async () => {
    const user = userEvent.setup();
    useNavigationStore.setState({
      currentRoute: { screen: 'container-view', containerId: 'series-1' },
      history: [{ screen: 'stories-list' }],
    });

    renderWithProviders(<TopBar />);

    await user.selectOptions(screen.getByRole('combobox'), universeB.id);

    expect(useUniverseStore.getState().currentUniverse?.id).toBe(universeB.id);
    expect(useNavigationStore.getState().currentRoute).toEqual({ screen: 'stories-list' });
  });

  it('does not navigate when re-selecting the current universe on container-view', async () => {
    const user = userEvent.setup();
    useNavigationStore.setState({
      currentRoute: { screen: 'container-view', containerId: 'series-1' },
      history: [{ screen: 'stories-list' }],
    });

    renderWithProviders(<TopBar />);

    await user.selectOptions(screen.getByRole('combobox'), universeA.id);

    expect(useNavigationStore.getState().currentRoute).toEqual({
      screen: 'container-view',
      containerId: 'series-1',
    });
  });

  it('does not change route when switching universes from universe-list', async () => {
    const user = userEvent.setup();
    useNavigationStore.setState({
      currentRoute: { screen: 'universe-list' },
      history: [],
    });

    renderWithProviders(<TopBar activeTab="universe" />);

    await user.selectOptions(screen.getByRole('combobox'), universeB.id);

    expect(useUniverseStore.getState().currentUniverse?.id).toBe(universeB.id);
    expect(useNavigationStore.getState().currentRoute).toEqual({ screen: 'universe-list' });
  });

  it('navigates to stories-list when selecting a universe from container-view with no currentUniverse set', async () => {
    const user = userEvent.setup();
    useUniverseStore.setState({
      currentUniverse: null,
      universes: [universeA, universeB],
    });
    useNavigationStore.setState({
      currentRoute: { screen: 'container-view', containerId: 'series-1' },
      history: [{ screen: 'stories-list' }],
    });

    renderWithProviders(<TopBar />);

    await user.selectOptions(screen.getByRole('combobox'), universeB.id);

    expect(useUniverseStore.getState().currentUniverse?.id).toBe(universeB.id);
    expect(useNavigationStore.getState().currentRoute).toEqual({ screen: 'stories-list' });
  });
});
