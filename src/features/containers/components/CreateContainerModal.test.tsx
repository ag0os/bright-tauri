/**
 * CreateContainerModal implementation tests.
 */

import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/utils';
import { CreateContainerModal } from './CreateContainerModal';

describe('CreateContainerModal', () => {
  it('offers the container types', () => {
    renderWithProviders(<CreateContainerModal onClose={vi.fn()} />);

    const field = screen.getByRole('combobox', { name: /container type/i });
    const options = within(field)
      .getAllByRole('option')
      .map((option) => [(option as HTMLOptionElement).value, option.textContent]);

    expect(options).toEqual([
      ['novel', 'Novel'],
      ['series', 'Series'],
      ['collection', 'Collection'],
    ]);
  });
});
