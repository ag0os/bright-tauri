/**
 * RichTextEditor implementation tests. Contract tests live in
 * src/test/contract/rich-text-editor.test.tsx.
 */

import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/utils';
import { RichTextEditor } from './RichTextEditor';

type ErrorEvents = 'uncaughtException' | 'unhandledRejection';
type Listener = (error: unknown) => void;
// Vitest runs in Node; the app tsconfig carries no Node types.
const nodeProcess = (
  globalThis as unknown as {
    process: {
      on: (event: ErrorEvents, listener: Listener) => void;
      off: (event: ErrorEvents, listener: Listener) => void;
    };
  }
).process;

const uncaught: unknown[] = [];
const record: Listener = (error) => {
  uncaught.push(error);
};

describe('RichTextEditor', () => {
  afterEach(() => {
    nodeProcess.off('uncaughtException', record);
    nodeProcess.off('unhandledRejection', record);
    uncaught.length = 0;
  });

  it('mounts before any selection exists without an uncaught error', async () => {
    // Lexical commits updates in a microtask, so a throwing listener escapes
    // every assertion unless the test listens for it.
    nodeProcess.on('uncaughtException', record);
    nodeProcess.on('unhandledRejection', record);

    renderWithProviders(<RichTextEditor onChange={() => {}} />);
    expect(await screen.findByRole('button', { name: 'Bullet List' })).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(uncaught).toEqual([]);
  });
});
