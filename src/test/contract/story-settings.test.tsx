/**
 * Contract tests for Story Settings (docs/contracts/story-settings.md).
 */

import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { StorySettings } from '@/features/stories/views/StorySettings';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import { mockTauriInvoke, renderWithProviders } from '@/test/utils';
import type { StoryDetail } from '@/types';

const story: StoryDetail = {
  id: 'story-1',
  universeId: 'universe-1',
  title: 'The Lighthouse',
  description: 'A keeper and a storm',
  createdAt: '2026-01-20T10:00:00Z',
  updatedAt: '2026-01-20T10:00:00Z',
  storyType: 'scene',
  status: 'draft',
  wordCount: 0,
  targetWordCount: null,
  notes: null,
  outline: null,
  order: null,
  tags: null,
  color: null,
  favorite: null,
  relatedElementIds: null,
  containerId: null,
  seriesName: null,
  lastEditedAt: '2026-01-20T10:00:00Z',
  version: 1,
  variationGroupId: 'group-1',
  variationType: 'original',
  parentVariationId: null,
  activeVersionId: 'version-1',
  activeSnapshotId: 'snapshot-1',
  activeVersion: {
    id: 'version-1',
    storyId: 'story-1',
    name: 'Original',
    createdAt: '2026-01-20T10:00:00Z',
    updatedAt: '2026-01-20T10:00:00Z',
  },
  activeSnapshot: {
    id: 'snapshot-1',
    versionId: 'version-1',
    content: '',
    createdAt: '2026-01-20T10:00:00Z',
  },
};

// The backend StoryType enum (src-tauri/src/models/story.rs), kebab-case.
const backendStoryTypes = [
  'chapter',
  'scene',
  'short-story',
  'episode',
  'poem',
  'outline',
  'treatment',
  'screenplay',
];

describe('StorySettings Contract', () => {
  beforeEach(() => {
    useNavigationStore.setState({ currentRoute: { screen: 'story-settings', storyId: story.id } });
    mockTauriInvoke('get_story', story);
  });

  it('STORY-SETTINGS-001 the Story Type field offers exactly the backend story types', async () => {
    renderWithProviders(<StorySettings />);

    const field = await screen.findByRole('combobox', { name: /story type/i });
    const values = within(field)
      .getAllByRole('option')
      .map((option) => (option as HTMLOptionElement).value);

    expect([...values].sort()).toEqual([...backendStoryTypes].sort());
    expect(field).toHaveValue('scene');
  });
});
