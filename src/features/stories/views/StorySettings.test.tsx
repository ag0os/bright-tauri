/**
 * StorySettings implementation tests. Contract tests live in
 * src/test/contract/story-settings.test.tsx.
 */

import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import { useToastStore } from '@/shared/stores/useToastStore';
import { mockTauriInvoke, renderWithProviders } from '@/test/utils';
import { StorySettings } from './StorySettings';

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

describe('StorySettings', () => {
  beforeEach(() => {
    useToastStore.setState({ toasts: [] });
    useNavigationStore.setState({
      currentRoute: { screen: 'story-settings', storyId: 'missing-story' },
    });
  });

  afterEach(() => {
    nodeProcess.off('uncaughtException', record);
    nodeProcess.off('unhandledRejection', record);
    uncaught.length = 0;
  });

  it('shows a not-found state when loading the story fails', async () => {
    nodeProcess.on('uncaughtException', record);
    nodeProcess.on('unhandledRejection', record);
    mockTauriInvoke('get_story', () => Promise.reject(new Error('Not found')));

    renderWithProviders(<StorySettings />);

    expect(await screen.findByText('Story not found')).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(uncaught).toEqual([]);
    expect(useToastStore.getState().toasts.some((toast) => toast.message === 'Not found')).toBe(
      true,
    );
  });
});
