/**
 * StoryHistory restore dialog implementation tests: copy and processing state.
 * The confirm obligation itself is STORY-HISTORY-001 in
 * src/test/contract/story-history.test.tsx.
 */

import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { useSettingsStore } from '@/features/settings/stores/useSettingsStore';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import { mockTauriInvoke, renderWithProviders } from '@/test/utils';
import type { StoryDetail, StorySnapshot } from '@/types';
import { StoryHistory } from './StoryHistory';

const snapshots: StorySnapshot[] = [
  {
    id: 'snapshot-2',
    versionId: 'version-1',
    content: '{"root":{"children":[]}}',
    createdAt: '2026-01-20T14:00:00Z',
  },
  {
    id: 'snapshot-1',
    versionId: 'version-1',
    content: '{"root":{"children":[]}}',
    createdAt: '2026-01-20T12:00:00Z',
  },
];

const story = {
  id: 'story-1',
  title: 'The Lighthouse',
  activeVersionId: 'version-1',
  activeSnapshotId: 'snapshot-2',
} as StoryDetail;

const limitSentence = /limit of \d+ snapshots, so the oldest will be removed/;

async function openRestoreDialog() {
  const user = userEvent.setup();
  renderWithProviders(<StoryHistory />);
  await user.click(await screen.findByRole('button', { name: /restore this snapshot/i }));
  return { user, dialog: screen.getByRole('dialog') };
}

describe('StoryHistory restore dialog', () => {
  beforeEach(() => {
    useNavigationStore.setState({ currentRoute: { screen: 'story-history', storyId: story.id } });
    useSettingsStore.setState({ maxSnapshotsPerVersion: 50 });
    mockTauriInvoke('get_story', story);
    mockTauriInvoke('list_story_snapshots', snapshots);
  });

  it('names the snapshot time and says the current text stays in history', async () => {
    const { dialog } = await openRestoreDialog();

    expect(dialog).toHaveTextContent(
      /^Restore this snapshot\?Your current text stays in history\. The story will open at the snapshot from Jan 2\d, 2026,? \d{1,2}:\d{2} [AP]M\.Cancel/,
    );
    expect(dialog).not.toHaveTextContent(limitSentence);
  });

  it('warns that the oldest snapshot goes when the version is at its limit', async () => {
    useSettingsStore.setState({ maxSnapshotsPerVersion: 2 });
    const { dialog } = await openRestoreDialog();

    expect(dialog).toHaveTextContent(
      "You're at your limit of 2 snapshots, so the oldest will be removed.",
    );
  });

  it('does not warn about the limit below it', async () => {
    useSettingsStore.setState({ maxSnapshotsPerVersion: 3 });
    const { dialog } = await openRestoreDialog();

    expect(dialog).not.toHaveTextContent(limitSentence);
  });

  it('locks the dialog while the restore runs', async () => {
    mockTauriInvoke('switch_story_snapshot', () => new Promise(() => {}));
    const { user, dialog } = await openRestoreDialog();

    await user.click(within(dialog).getByRole('button', { name: 'Restore' }));

    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Processing...' })).toBeDisabled();
  });
});
