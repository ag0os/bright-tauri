/**
 * Settings view implementation tests.
 */

import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/utils';
import { Settings } from './Settings';

describe('Settings', () => {
  it('offers the character threshold presets', () => {
    renderWithProviders(<Settings />);

    const field = screen.getByRole('combobox', { name: /character threshold/i });
    const options = within(field)
      .getAllByRole('option')
      .map((option) => [(option as HTMLOptionElement).value, option.textContent]);

    expect(options).toEqual([
      ['250', '250 characters'],
      ['500', '500 characters'],
      ['1000', '1,000 characters'],
      ['2000', '2,000 characters'],
    ]);
  });
});
