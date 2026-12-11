/**
 * StoryCard implementation tests.
 */

import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createMockStorySummary, renderWithProviders } from '@/test/utils';
import { StoryCard } from './StoryCard';

describe('StoryCard', () => {
  it('renders the script type label and film strip icon distinct from short-story', () => {
    const scriptStory = createMockStorySummary({
      id: 'story-script',
      title: 'Pilot Draft',
      storyType: 'script',
    });
    const shortStory = createMockStorySummary({
      id: 'story-short',
      title: 'Short Piece',
      storyType: 'short-story',
    });

    const scriptView = renderWithProviders(
      <StoryCard
        story={scriptStory}
        onClick={vi.fn()}
        onDelete={vi.fn()}
        onToggleFavorite={vi.fn()}
      />,
    );
    expect(screen.getByText('Script')).toBeInTheDocument();
    const scriptIconHtml = scriptView.container.querySelector('svg')?.innerHTML;
    scriptView.unmount();

    const shortView = renderWithProviders(
      <StoryCard
        story={shortStory}
        onClick={vi.fn()}
        onDelete={vi.fn()}
        onToggleFavorite={vi.fn()}
      />,
    );
    const shortIconHtml = shortView.container.querySelector('svg')?.innerHTML;

    expect(scriptIconHtml).toBeTruthy();
    expect(scriptIconHtml).not.toEqual(shortIconHtml);
  });
});
