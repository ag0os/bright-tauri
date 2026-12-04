/**
 * Contract tests for Story History (docs/contracts/story-history.md).
 */

import { invoke } from '@tauri-apps/api/core';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StoryHistory } from '@/features/stories/views/StoryHistory';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import { mockTauriInvoke, renderWithProviders } from '@/test/utils';
import type { StoryDetail, StorySnapshot } from '@/types';

const snapshots: StorySnapshot[] = [
  {
    id: 'snapshot-2',
    versionId: 'version-1',
    content: '{"root":{"children":[{"children":[{"text":"The storm came at dusk."}]}]}}',
    createdAt: '2026-01-20T14:30:00Z',
  },
  {
    id: 'snapshot-1',
    versionId: 'version-1',
    content: '{"root":{"children":[{"children":[{"text":"The storm came."}]}]}}',
    createdAt: '2026-01-20T10:00:00Z',
  },
];

const story: StoryDetail = {
  id: 'story-1',
  universeId: 'universe-1',
  title: 'The Lighthouse',
  description: 'A keeper and a storm',
  createdAt: '2026-01-20T10:00:00Z',
  updatedAt: '2026-01-20T14:30:00Z',
  storyType: 'chapter',
  status: 'draft',
  wordCount: 5,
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
  lastEditedAt: '2026-01-20T14:30:00Z',
  version: 1,
  variationGroupId: 'group-1',
  variationType: 'original',
  parentVariationId: null,
  activeVersionId: 'version-1',
  activeSnapshotId: 'snapshot-2',
  activeVersion: {
    id: 'version-1',
    storyId: 'story-1',
    name: 'Original',
    createdAt: '2026-01-20T10:00:00Z',
    updatedAt: '2026-01-20T10:00:00Z',
  },
  activeSnapshot: snapshots[0],
};

function restoreCalls() {
  return vi.mocked(invoke).mock.calls.filter(([command]) => command === 'switch_story_snapshot');
}

describe('StoryHistory Contract', () => {
  beforeEach(() => {
    useNavigationStore.setState({ currentRoute: { screen: 'story-history', storyId: story.id } });
    mockTauriInvoke('get_story', story);
    mockTauriInvoke('list_story_snapshots', snapshots);
    mockTauriInvoke('switch_story_snapshot', story);
  });

  it('STORY-HISTORY-001 Restore asks first and restores only after the writer confirms', async () => {
    const user = userEvent.setup();
    renderWithProviders(<StoryHistory />);

    await user.click(await screen.findByRole('button', { name: /restore this snapshot/i }));
    expect(restoreCalls()).toHaveLength(0);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Restore this snapshot?');

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(restoreCalls()).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: /restore this snapshot/i }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Restore' }));

    await waitFor(() => expect(restoreCalls()).toHaveLength(1));
    expect(restoreCalls()[0][1]).toMatchObject({ storyId: story.id, snapshotId: 'snapshot-1' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('heading', { name: 'Snapshots' })).toBeInTheDocument();
  });
});
