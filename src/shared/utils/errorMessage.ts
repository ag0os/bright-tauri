import type { CommandError } from '@/types/CommandError';

function isRefusalError(error: unknown): error is Extract<CommandError, { kind: 'refusal' }> {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const candidate = error as { kind?: unknown; message?: unknown };
  return candidate.kind === 'refusal' && typeof candidate.message === 'string';
}

/**
 * Return the backend refusal message when a Tauri command rejects with a tagged
 * `{ kind: 'refusal', message }` error, or the action's general fallback message
 * for any other failure (internal errors, database errors, argument errors).
 */
export function getErrorMessage(error: unknown, fallback: string): string {
  if (isRefusalError(error) && error.message.trim().length > 0) {
    return error.message;
  }
  return fallback;
}
