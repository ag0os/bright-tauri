/**
 * Contract tests for Story Settings (docs/contracts/story-settings.md).
 */

import { invoke } from '@tauri-apps/api/core';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { StorySettings } from '@/features/stories/views/StorySettings';
import { useContainerKindsStore } from '@/shared/stores/useContainerKindsStore';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import { mockTauriInvoke, renderWithProviders, resetTauriMocks } from '@/test/utils';
import type { Container, StoryDetail } from '@/types';
import type { ContainerKind } from '@/types/ContainerKind';

const definedKinds: ContainerKind[] = [
  {
    id: 'novel',
    label: 'Novel',
    category: 'work',
    icon: 'book',
    partStoryType: 'chapter',
    partLabel: 'Chapter',
    partPluralLabel: 'Chapters',
    preferredStoryType: null,
    preferredContainerKind: null,
  },
  {
    id: 'screenplay',
    label: 'Screenplay',
    category: 'work',
    icon: 'film-slate',
    partStoryType: 'scene',
    partLabel: 'Scene',
    partPluralLabel: 'Scenes',
    preferredStoryType: null,
    preferredContainerKind: null,
  },
  {
    id: 'series',
    label: 'Series',
    category: 'grouping',
    icon: 'books',
    partStoryType: null,
    partLabel: null,
    partPluralLabel: null,
    preferredStoryType: 'episode',
    preferredContainerKind: 'novel',
  },
  {
    id: 'collection',
    label: 'Collection',
    category: 'grouping',
    icon: 'folder-open',
    partStoryType: null,
    partLabel: null,
    partPluralLabel: null,
    preferredStoryType: null,
    preferredContainerKind: null,
  },
];

function makeStory(overrides: Partial<StoryDetail> = {}): StoryDetail {
  return {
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
    ...overrides,
  };
}

function makeContainer(id: string, containerType: string): Container {
  return {
    id,
    universeId: 'universe-1',
    parentContainerId: null,
    containerType,
    title: 'Container',
    description: null,
    order: 0,
    createdAt: '2026-01-20T10:00:00Z',
    updatedAt: '2026-01-20T10:00:00Z',
  };
}

// The backend StoryType enum (src-tauri/src/models/story.rs), kebab-case.
const backendStoryTypes = [
  'chapter',
  'scene',
  'short-story',
  'episode',
  'poem',
  'outline',
  'treatment',
  'script',
];

describe('StorySettings Contract', () => {
  beforeEach(() => {
    resetTauriMocks();
    useContainerKindsStore.setState({ kinds: [], isLoading: false, error: null });
    useNavigationStore.setState({ currentRoute: { screen: 'story-settings', storyId: 'story-1' } });
    mockTauriInvoke('list_container_kinds', definedKinds);
  });

  it('STORY-SETTINGS-001 the Story Type field offers exactly the backend story types (with script in place of screenplay) for standalone stories', async () => {
    mockTauriInvoke('get_story', makeStory({ storyType: 'scene', containerId: null }));

    renderWithProviders(<StorySettings />);

    const field = await screen.findByRole('combobox', { name: /story type/i });
    const values = within(field)
      .getAllByRole('option')
      .map((option) => (option as HTMLOptionElement).value);

    expect([...values].sort()).toEqual([...backendStoryTypes].sort());
    expect(field).toHaveValue('scene');
  });

  it('STORY-SETTINGS-001 for a story inside a work the Story Type field offers only the work part', async () => {
    mockTauriInvoke('get_story', makeStory({ storyType: 'chapter', containerId: 'novel-1' }));
    mockTauriInvoke('get_container', makeContainer('novel-1', 'novel'));

    const novelView = renderWithProviders(<StorySettings />);
    const novelField = await screen.findByRole('combobox', { name: /story type/i });
    const novelValues = within(novelField)
      .getAllByRole('option')
      .map((option) => (option as HTMLOptionElement).value);
    expect(novelValues).toEqual(['chapter']);
    expect(novelField).toHaveValue('chapter');
    novelView.unmount();

    mockTauriInvoke('get_story', makeStory({ storyType: 'scene', containerId: 'screenplay-1' }));
    mockTauriInvoke('get_container', makeContainer('screenplay-1', 'screenplay'));

    renderWithProviders(<StorySettings />);
    const screenplayField = await screen.findByRole('combobox', { name: /story type/i });
    const screenplayValues = within(screenplayField)
      .getAllByRole('option')
      .map((option) => (option as HTMLOptionElement).value);
    expect(screenplayValues).toEqual(['scene']);
    expect(screenplayField).toHaveValue('scene');
  });

  it('STORY-SETTINGS-001 for a story inside a grouping the Story Type field offers all backend story types', async () => {
    mockTauriInvoke('get_story', makeStory({ storyType: 'episode', containerId: 'series-1' }));
    mockTauriInvoke('get_container', makeContainer('series-1', 'series'));

    renderWithProviders(<StorySettings />);

    const field = await screen.findByRole('combobox', { name: /story type/i });
    const values = within(field)
      .getAllByRole('option')
      .map((option) => (option as HTMLOptionElement).value);
    expect([...values].sort()).toEqual([...backendStoryTypes].sort());
    expect(field).toHaveValue('episode');
  });

  it('STORY-SETTINGS-001 for an older story inside a work with a mismatched saved type opens on that saved type alongside the work part and submits what it shows', async () => {
    const user = userEvent.setup();
    const legacyScene = makeStory({
      id: 'legacy-scene-1',
      title: 'Old Scene',
      storyType: 'scene',
      containerId: 'novel-1',
    });
    mockTauriInvoke('get_story', legacyScene);
    mockTauriInvoke('get_container', makeContainer('novel-1', 'novel'));
    mockTauriInvoke('update_story', {
      ...legacyScene,
      title: 'Old Scene Revised',
      storyType: 'scene',
    });
    useNavigationStore.setState({
      currentRoute: { screen: 'story-settings', storyId: legacyScene.id },
      history: [{ screen: 'stories-list' }],
    });

    const first = renderWithProviders(<StorySettings />);
    const field = await screen.findByRole('combobox', { name: /story type/i });
    const values = within(field)
      .getAllByRole('option')
      .map((option) => (option as HTMLOptionElement).value);
    expect(values).toEqual(['chapter', 'scene']);
    expect(field).toHaveValue('scene');

    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('update_story', {
        id: legacyScene.id,
        input: expect.objectContaining({
          storyType: 'scene',
        }),
      }),
    );
    first.unmount();

    // The author can also correct the older story to the work's part on the same screen.
    mockTauriInvoke('update_story', {
      ...legacyScene,
      storyType: 'chapter',
    });
    useNavigationStore.setState({
      currentRoute: { screen: 'story-settings', storyId: legacyScene.id },
      history: [{ screen: 'stories-list' }],
    });

    renderWithProviders(<StorySettings />);
    const secondField = await screen.findByRole('combobox', { name: /story type/i });
    await user.selectOptions(secondField, 'chapter');
    expect(secondField).toHaveValue('chapter');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('update_story', {
        id: legacyScene.id,
        input: expect.objectContaining({
          storyType: 'chapter',
        }),
      }),
    );
  });

  it('STORY-SETTINGS-001 disables Story Type and shows only the saved type when loading the parent container or kinds fails', async () => {
    const storyInContainer = makeStory({
      id: 'story-err-1',
      storyType: 'episode',
      containerId: 'series-1',
    });
    mockTauriInvoke('get_story', storyInContainer);
    mockTauriInvoke('get_container', () => Promise.reject('Parent lookup failed'));
    useNavigationStore.setState({
      currentRoute: { screen: 'story-settings', storyId: storyInContainer.id },
    });

    const parentFailedView = renderWithProviders(<StorySettings />);
    const parentFailedField = await screen.findByRole('combobox', { name: /story type/i });
    expect(parentFailedField).toBeDisabled();
    expect(
      within(parentFailedField)
        .getAllByRole('option')
        .map((option) => (option as HTMLOptionElement).value),
    ).toEqual(['episode']);
    expect(parentFailedField).toHaveValue('episode');
    parentFailedView.unmount();

    useContainerKindsStore.setState({ kinds: [], isLoading: false, error: null });
    mockTauriInvoke('get_container', makeContainer('series-1', 'series'));
    mockTauriInvoke('list_container_kinds', () => Promise.reject('Kinds load failed'));

    renderWithProviders(<StorySettings />);
    const kindsFailedField = await screen.findByRole('combobox', { name: /story type/i });
    expect(kindsFailedField).toBeDisabled();
    expect(
      within(kindsFailedField)
        .getAllByRole('option')
        .map((option) => (option as HTMLOptionElement).value),
    ).toEqual(['episode']);
    expect(kindsFailedField).toHaveValue('episode');
  });
});
