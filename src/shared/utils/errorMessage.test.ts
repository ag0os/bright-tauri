import { describe, expect, it } from 'vitest';
import { getErrorMessage } from './errorMessage';

describe('getErrorMessage', () => {
  it('returns the message from a tagged backend refusal', () => {
    expect(
      getErrorMessage({ kind: 'refusal', message: 'A Novel holds only chapters.' }, 'Fallback'),
    ).toBe('A Novel holds only chapters.');
  });

  it('returns the fallback for tagged internal errors and raw technical strings', () => {
    expect(
      getErrorMessage({ kind: 'internal', message: 'Query returned no rows' }, 'Fallback'),
    ).toBe('Fallback');
    expect(
      getErrorMessage({ kind: 'internal', message: 'FOREIGN KEY constraint failed' }, 'Fallback'),
    ).toBe('Fallback');
    expect(getErrorMessage('Query returned no rows', 'Fallback')).toBe('Fallback');
    expect(
      getErrorMessage(
        'invalid args `input` for command `update_story`: invalid value: integer `5000000000`, expected u32',
        'Fallback',
      ),
    ).toBe('Fallback');
    expect(getErrorMessage('Story s-1 has no active_version_id', 'Fallback')).toBe('Fallback');
  });

  it('returns the fallback for blank refusal messages, Error instances, and other non-refusal values', () => {
    expect(getErrorMessage({ kind: 'refusal', message: '' }, 'Fallback')).toBe('Fallback');
    expect(getErrorMessage({ kind: 'refusal', message: '   ' }, 'Fallback')).toBe('Fallback');
    expect(getErrorMessage({ kind: 'refusal', message: 42 }, 'Fallback')).toBe('Fallback');
    expect(getErrorMessage({ kind: 'refusal' }, 'Fallback')).toBe('Fallback');
    expect(getErrorMessage(new Error('Database error'), 'Fallback')).toBe('Fallback');
    expect(getErrorMessage('', 'Fallback')).toBe('Fallback');
    expect(getErrorMessage(null, 'Fallback')).toBe('Fallback');
    expect(getErrorMessage(undefined, 'Fallback')).toBe('Fallback');
    expect(getErrorMessage({ message: 'Missing kind' }, 'Fallback')).toBe('Fallback');
  });
});
