/**
 * Extract an author-facing error message from a rejected Tauri command or Error.
 *
 * Tauri commands returning `Result<_, String>` reject with a plain string rather
 * than an `Error` instance, so both shapes must be surfaced before falling back.
 */
export function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  if (typeof error === 'string' && error.trim().length > 0) {
    return error;
  }
  return fallback;
}
