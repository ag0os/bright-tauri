import { describe, expect, it } from 'vitest';
import { getErrorMessage } from './errorMessage';

describe('getErrorMessage', () => {
  it('returns the message from an Error instance', () => {
    expect(getErrorMessage(new Error('Database error'), 'Fallback')).toBe('Database error');
  });

  it('returns a plain non-empty string rejection from Tauri commands', () => {
    expect(getErrorMessage('A Novel holds only chapters.', 'Fallback')).toBe(
      'A Novel holds only chapters.',
    );
  });

  it('returns the fallback for blank strings, blank Error messages, and non-string values', () => {
    expect(getErrorMessage('', 'Fallback')).toBe('Fallback');
    expect(getErrorMessage('   ', 'Fallback')).toBe('Fallback');
    expect(getErrorMessage(new Error(''), 'Fallback')).toBe('Fallback');
    expect(getErrorMessage(new Error('   '), 'Fallback')).toBe('Fallback');
    expect(getErrorMessage(null, 'Fallback')).toBe('Fallback');
    expect(getErrorMessage(undefined, 'Fallback')).toBe('Fallback');
    expect(getErrorMessage({ message: 'Not an Error instance' }, 'Fallback')).toBe('Fallback');
  });
});
