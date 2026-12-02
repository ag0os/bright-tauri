/**
 * CreateStoryModal implementation tests. Contract tests live in
 * src/test/contract/create-story-modal.test.tsx.
 */

import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/utils';
import { CreateStoryModal } from './CreateStoryModal';

describe('CreateStoryModal', () => {
  it('offers the shared story types, starting on chapter', () => {
    renderWithProviders(<CreateStoryModal onClose={vi.fn()} />);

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
      ['screenplay', 'Screenplay'],
    ]);
    expect(field).toHaveValue('chapter');
  });
});
