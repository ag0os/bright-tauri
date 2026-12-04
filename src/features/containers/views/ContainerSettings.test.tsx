/**
 * ContainerSettings implementation tests.
 */

import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import { mockTauriInvoke, renderWithProviders } from '@/test/utils';
import type { Container } from '@/types';
import { ContainerSettings } from './ContainerSettings';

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
    useNavigationStore.setState({
      currentRoute: { screen: 'container-settings', containerId: container.id },
    });
    mockTauriInvoke('get_container', container);
  });

  it('offers the container types and opens on the saved one', async () => {
    renderWithProviders(<ContainerSettings />);

    const field = await screen.findByRole('combobox', { name: /container type/i });
    const options = within(field)
      .getAllByRole('option')
      .map((option) => [(option as HTMLOptionElement).value, option.textContent]);

    expect(options).toEqual([
      ['novel', 'Novel'],
      ['series', 'Series'],
      ['collection', 'Collection'],
    ]);
    expect(field).toHaveValue('series');
  });
});
