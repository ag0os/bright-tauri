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

// Two older snapshots beyond the fixture, for histories above the limit.
const olderSnapshots: StorySnapshot[] = ['2026-01-19T12:00:00Z', '2026-01-18T12:00:00Z'].map(
  (createdAt, index) => ({
    id: `snapshot-older-${index}`,
    versionId: 'version-1',
    content: '{"root":{"children":[]}}',
    createdAt,
  }),
);

// The selected snapshot's time, localized the way the view formats it.
const selectedTime = new Date(snapshots[1].createdAt).toLocaleString('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

function dialogText(limitWarning = '') {
  return `Restore this snapshot?Your current text stays in history. The story will open at the snapshot from ${selectedTime}.${limitWarning}CancelRestore`;
}

async function openRestoreDialog() {
  const user = userEvent.setup();
  renderWithProviders(<StoryHistory />);
  // The first Restore button belongs to snapshot-1, the newest one that is not current.
  const [restore] = await screen.findAllByRole('button', { name: /restore this snapshot/i });
  await user.click(restore);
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

    expect(dialog.textContent).toBe(dialogText());
  });

  it('warns that the oldest snapshot goes when the version is at its limit', async () => {
    useSettingsStore.setState({ maxSnapshotsPerVersion: 2 });
    const { dialog } = await openRestoreDialog();

    expect(dialog.textContent).toBe(
      dialogText("You're at your limit of 2 snapshots, so the oldest will be removed."),
    );
  });

  it('says how many snapshots go when the version is above its limit', async () => {
    // Four snapshots and a limit of 2: the restore adds one, then keeps 2, so 3 go.
    mockTauriInvoke('list_story_snapshots', [...snapshots, ...olderSnapshots]);
    useSettingsStore.setState({ maxSnapshotsPerVersion: 2 });
    const { dialog } = await openRestoreDialog();

    expect(dialog.textContent).toBe(
      dialogText("You're over your limit of 2 snapshots, so the 3 oldest will be removed."),
    );
  });

  it('does not warn about the limit below it', async () => {
    useSettingsStore.setState({ maxSnapshotsPerVersion: 3 });
    const { dialog } = await openRestoreDialog();

    expect(dialog.textContent).toBe(dialogText());
  });

  it('locks the dialog while the restore runs', async () => {
    mockTauriInvoke('switch_story_snapshot', () => new Promise(() => {}));
    const { user, dialog } = await openRestoreDialog();

    await user.click(within(dialog).getByRole('button', { name: 'Restore' }));

    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Processing...' })).toBeDisabled();
  });
});
