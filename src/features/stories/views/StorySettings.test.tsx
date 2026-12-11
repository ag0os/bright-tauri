/**
 * StorySettings implementation tests. Contract tests live in
 * src/test/contract/story-settings.test.tsx.
 */

import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import { useToastStore } from '@/shared/stores/useToastStore';
import { mockTauriInvoke, renderWithProviders } from '@/test/utils';
import { StorySettings } from './StorySettings';

describe('StorySettings', () => {
  beforeEach(() => {
    useToastStore.setState({ toasts: [] });
    useNavigationStore.setState({
      currentRoute: { screen: 'story-settings', storyId: 'missing-story' },
    });
  });

  it('shows a not-found state when loading the story fails', async () => {
    mockTauriInvoke('get_story', () => Promise.reject(new Error('Not found')));

    renderWithProviders(<StorySettings />);

    expect(await screen.findByText('Story not found')).toBeInTheDocument();
    expect(useToastStore.getState().toasts.some((toast) => toast.message === 'Not found')).toBe(
      true,
    );
  });
});
