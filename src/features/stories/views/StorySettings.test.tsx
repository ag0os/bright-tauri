/**
 * StorySettings implementation tests. Contract tests live in
 * src/test/contract/story-settings.test.tsx.
 */

import { invoke } from '@tauri-apps/api/core';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useContainerKindsStore } from '@/shared/stores/useContainerKindsStore';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import { useToastStore } from '@/shared/stores/useToastStore';
import {
  createMockContainer,
  createMockStory,
  createMockStoryDetail,
  mockTauriInvoke,
  renderWithProviders,
  resetTauriMocks,
} from '@/test/utils';
import type { ContainerKind } from '@/types/ContainerKind';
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
];

describe('StorySettings', () => {
  beforeEach(() => {
    resetTauriMocks();
    useToastStore.setState({ toasts: [] });
    useContainerKindsStore.setState({ kinds: [], isLoading: false, error: null });
    useNavigationStore.setState({
      currentRoute: { screen: 'story-settings', storyId: 'missing-story' },
      history: [{ screen: 'stories-list' }],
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
    mockTauriInvoke('get_story', () => Promise.reject('Query returned no rows'));

    renderWithProviders(<StorySettings />);

    expect(await screen.findByText('Story not found')).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(uncaught).toEqual([]);
    expect(
      useToastStore.getState().toasts.some((toast) => toast.message === 'Failed to load story'),
    ).toBe(true);
  });

  it('saves without requiring a description and uses cached container kinds when already loaded', async () => {
    const user = userEvent.setup();
    useContainerKindsStore.setState({ kinds: definedKinds, isLoading: false, error: null });
    const story = createMockStoryDetail({
      id: 'story-1',
      title: 'Chapter 1',
      description: 'Old summary',
      storyType: 'chapter',
      containerId: 'novel-1',
    });
    const novel = createMockContainer({ id: 'novel-1', containerType: 'novel' });
    mockTauriInvoke('get_story', story);
    mockTauriInvoke('get_container', novel);
    mockTauriInvoke('update_story', createMockStory({ id: 'story-1', description: '' }));
    useNavigationStore.setState({
      currentRoute: { screen: 'story-settings', storyId: 'story-1' },
      history: [{ screen: 'stories-list' }],
    });

    renderWithProviders(<StorySettings />);

    const descriptionInput = await screen.findByLabelText(/description/i);
    expect(descriptionInput).not.toBeRequired();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /story type/i })).not.toBeDisabled();
    expect(invoke).toHaveBeenCalledWith('get_container', { id: 'novel-1' });
    // Kinds were already cached, so list_container_kinds was not called.
    expect(invoke).not.toHaveBeenCalledWith('list_container_kinds');

    await user.clear(descriptionInput);
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('update_story', {
        id: 'story-1',
        input: expect.objectContaining({
          title: 'Chapter 1',
          description: '',
          storyType: 'chapter',
          targetWordCount: 5000,
        }),
      }),
    );
  });

  it('shows an error banner and locks Story type to the saved value if loading parent container fails', async () => {
    const story = createMockStoryDetail({
      id: 'story-2',
      storyType: 'chapter',
      containerId: 'novel-1',
    });
    mockTauriInvoke('get_story', story);
    mockTauriInvoke('get_container', () => Promise.reject('Query returned no rows'));
    mockTauriInvoke('list_container_kinds', definedKinds);
    useNavigationStore.setState({
      currentRoute: { screen: 'story-settings', storyId: 'story-2' },
    });

    const first = renderWithProviders(<StorySettings />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load parent container');
    const field = screen.getByRole('combobox', { name: /story type/i });
    expect(field).toBeDisabled();
    expect(
      within(field)
        .getAllByRole('option')
        .map((option) => (option as HTMLOptionElement).value),
    ).toEqual(['chapter']);
    first.unmount();

    // Raw string and null rejections both show the general parent-load sentence.
    mockTauriInvoke('get_container', () => Promise.reject('Database locked'));
    const second = renderWithProviders(<StorySettings />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load parent container');
    second.unmount();

    mockTauriInvoke('get_container', () => Promise.reject(null));
    const secondFallback = renderWithProviders(<StorySettings />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load parent container');
    secondFallback.unmount();

    // Failure loading container kinds also locks Story type and surfaces the kinds error.
    useContainerKindsStore.setState({ kinds: [], isLoading: false, error: null });
    mockTauriInvoke(
      'get_container',
      createMockContainer({ id: 'novel-1', containerType: 'novel' }),
    );
    mockTauriInvoke('list_container_kinds', () => Promise.reject('Kinds unavailable'));
    const third = renderWithProviders(<StorySettings />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load container kinds');
    expect(screen.getByRole('combobox', { name: /story type/i })).toBeDisabled();
    third.unmount();

    // Empty kinds response with no error message falls back to default kinds error.
    useContainerKindsStore.setState({ kinds: [], isLoading: false, error: null });
    mockTauriInvoke('list_container_kinds', []);
    renderWithProviders(<StorySettings />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load container kinds');
    expect(screen.getByRole('combobox', { name: /story type/i })).toBeDisabled();
  });

  it('resets parent container restriction and errors when switching to another story, and handles unknown or partless kinds', async () => {
    useContainerKindsStore.setState({ kinds: definedKinds, isLoading: false, error: null });
    mockTauriInvoke(
      'get_story',
      createMockStoryDetail({ id: 'story-work', storyType: 'chapter', containerId: 'novel-1' }),
    );
    mockTauriInvoke(
      'get_container',
      createMockContainer({ id: 'novel-1', containerType: 'novel' }),
    );
    useNavigationStore.setState({
      currentRoute: { screen: 'story-settings', storyId: 'story-work' },
    });

    renderWithProviders(<StorySettings />);
    const initialField = await screen.findByRole('combobox', { name: /story type/i });
    expect(within(initialField).getAllByRole('option')).toHaveLength(1);

    // Switching to a container error story sets the alert.
    mockTauriInvoke(
      'get_story',
      createMockStoryDetail({ id: 'story-err', storyType: 'chapter', containerId: 'broken-1' }),
    );
    mockTauriInvoke('get_container', () => Promise.reject('Query returned no rows'));
    await act(async () => {
      useNavigationStore.setState({
        currentRoute: { screen: 'story-settings', storyId: 'story-err' },
      });
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load parent container');

    // Switching to a standalone story clears both the work lock and the previous container error.
    mockTauriInvoke(
      'get_story',
      createMockStoryDetail({ id: 'story-standalone', storyType: 'script', containerId: null }),
    );
    await act(async () => {
      useNavigationStore.setState({
        currentRoute: { screen: 'story-settings', storyId: 'story-standalone' },
      });
    });
    const standaloneField = await screen.findByRole('combobox', { name: /story type/i });
    await waitFor(() => expect(within(standaloneField).getAllByRole('option')).toHaveLength(8));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    // Unknown parent container kind does not crash and leaves all story types available.
    mockTauriInvoke(
      'get_story',
      createMockStoryDetail({ id: 'story-unknown', storyType: 'poem', containerId: 'c-unknown' }),
    );
    mockTauriInvoke(
      'get_container',
      createMockContainer({ id: 'c-unknown', containerType: 'mystery' }),
    );
    await act(async () => {
      useNavigationStore.setState({
        currentRoute: { screen: 'story-settings', storyId: 'story-unknown' },
      });
    });
    const unknownField = await screen.findByRole('combobox', { name: /story type/i });
    await waitFor(() => expect(unknownField).toHaveValue('poem'));
    expect(within(unknownField).getAllByRole('option')).toHaveLength(8);

    // A work kind with null partStoryType does not lock options to empty.
    useContainerKindsStore.setState({
      kinds: [
        {
          id: 'partless-work',
          label: 'Partless',
          category: 'work',
          icon: 'book',
          partStoryType: null,
          partLabel: null,
          partPluralLabel: null,
          preferredStoryType: null,
          preferredContainerKind: null,
        },
      ],
      isLoading: false,
      error: null,
    });
    mockTauriInvoke(
      'get_story',
      createMockStoryDetail({ id: 'story-partless', storyType: 'outline', containerId: 'c-part' }),
    );
    mockTauriInvoke(
      'get_container',
      createMockContainer({ id: 'c-part', containerType: 'partless-work' }),
    );
    await act(async () => {
      useNavigationStore.setState({
        currentRoute: { screen: 'story-settings', storyId: 'story-partless' },
      });
    });
    const partlessField = await screen.findByRole('combobox', { name: /story type/i });
    await waitFor(() => expect(partlessField).toHaveValue('outline'));
    expect(within(partlessField).getAllByRole('option')).toHaveLength(8);
  });

  it('waits until parent container and kinds finish loading before rendering the Story type field', async () => {
    let resolveContainer!: (value: ReturnType<typeof createMockContainer>) => void;
    const story = createMockStoryDetail({
      id: 'story-3',
      storyType: 'chapter',
      containerId: 'novel-1',
    });
    mockTauriInvoke('get_story', story);
    mockTauriInvoke(
      'get_container',
      () =>
        new Promise((resolve) => {
          resolveContainer = resolve;
        }),
    );
    mockTauriInvoke('list_container_kinds', definedKinds);
    useNavigationStore.setState({
      currentRoute: { screen: 'story-settings', storyId: 'story-3' },
    });

    renderWithProviders(<StorySettings />);
    expect(screen.getByText('Loading story settings...')).toBeInTheDocument();
    await waitFor(() => expect(resolveContainer).toBeDefined());
    expect(screen.getByText('Loading story settings...')).toBeInTheDocument();

    resolveContainer(createMockContainer({ id: 'novel-1', containerType: 'novel' }));
    const field = await screen.findByRole('combobox', { name: /story type/i });
    expect(
      within(field)
        .getAllByRole('option')
        .map((option) => (option as HTMLOptionElement).value),
    ).toEqual(['chapter']);
  });

  it('surfaces authored refusals and general fallbacks when loading or saving a story fails', async () => {
    const user = userEvent.setup();
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    useContainerKindsStore.setState({ kinds: definedKinds, isLoading: false, error: null });

    try {
      mockTauriInvoke('get_story', () => Promise.reject('Query returned no rows'));
      const loadStr = renderWithProviders(<StorySettings />);
      expect(await screen.findByText('Story not found')).toBeInTheDocument();
      expect(
        useToastStore.getState().toasts.some((toast) => toast.message === 'Failed to load story'),
      ).toBe(true);
      loadStr.unmount();

      useToastStore.setState({ toasts: [] });
      mockTauriInvoke('get_story', () => Promise.reject(null));
      const loadFallback = renderWithProviders(<StorySettings />);
      expect(await screen.findByText('Story not found')).toBeInTheDocument();
      expect(
        useToastStore.getState().toasts.some((toast) => toast.message === 'Failed to load story'),
      ).toBe(true);
      loadFallback.unmount();

      useToastStore.setState({ toasts: [] });
      mockTauriInvoke(
        'get_story',
        createMockStoryDetail({ id: 'story-1', storyType: 'chapter', containerId: null }),
      );
      mockTauriInvoke('update_story', () =>
        Promise.reject({
          kind: 'refusal',
          message: 'A story inside a Novel must be a chapter.',
        }),
      );
      useNavigationStore.setState({
        currentRoute: { screen: 'story-settings', storyId: 'story-1' },
      });
      renderWithProviders(<StorySettings />);
      await screen.findByRole('combobox', { name: /story type/i });
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() =>
        expect(
          useToastStore
            .getState()
            .toasts.some((toast) => toast.message === 'A story inside a Novel must be a chapter.'),
        ).toBe(true),
      );

      useToastStore.setState({ toasts: [] });
      mockTauriInvoke('update_story', () =>
        Promise.reject({ kind: 'internal', message: 'Query returned no rows' }),
      );
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() =>
        expect(
          useToastStore
            .getState()
            .toasts.some((toast) => toast.message === 'Failed to update story settings'),
        ).toBe(true),
      );

      useToastStore.setState({ toasts: [] });
      mockTauriInvoke('update_story', () => Promise.reject(null));
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() =>
        expect(
          useToastStore
            .getState()
            .toasts.some((toast) => toast.message === 'Failed to update story settings'),
        ).toBe(true),
      );
    } finally {
      consoleSpy.mockRestore();
    }
  });
});
