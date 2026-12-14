/**
 * ContainerCard implementation tests.
 */

import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useContainerKindsStore } from '@/shared/stores/useContainerKindsStore';
import { createMockContainer, renderWithProviders } from '@/test/utils';
import type { ContainerKind } from '@/types/ContainerKind';
import { ContainerCard } from './ContainerCard';

const screenplayKind: ContainerKind = {
  id: 'screenplay',
  label: 'Screenplay',
  category: 'work',
  icon: 'film-slate',
  partStoryType: 'scene',
  partLabel: 'Scene',
  partPluralLabel: 'Scenes',
  preferredStoryType: null,
  preferredContainerKind: null,
};

const seriesKind: ContainerKind = {
  id: 'series',
  label: 'Series',
  category: 'grouping',
  icon: 'books',
  partStoryType: null,
  partLabel: null,
  partPluralLabel: null,
  preferredStoryType: 'episode',
  preferredContainerKind: 'novel',
};

const collectionKind: ContainerKind = {
  id: 'collection',
  label: 'Collection',
  category: 'grouping',
  icon: 'folder-open',
  partStoryType: null,
  partLabel: null,
  partPluralLabel: null,
  preferredStoryType: null,
  preferredContainerKind: null,
};

describe('ContainerCard', () => {
  beforeEach(() => {
    useContainerKindsStore.setState({ kinds: [], isLoading: false, error: null });
  });

  it('renders screenplay label and film slate icon distinct from collection and series', () => {
    useContainerKindsStore.setState({
      kinds: [screenplayKind, seriesKind, collectionKind],
      isLoading: false,
      error: null,
    });

    const screenplay = createMockContainer({
      id: 'c-screenplay',
      title: 'Low Tide',
      containerType: 'screenplay',
    });
    const collection = createMockContainer({
      id: 'c-collection',
      title: 'Archive',
      containerType: 'collection',
    });
    const series = createMockContainer({
      id: 'c-series',
      title: 'The Tides',
      containerType: 'series',
    });

    const screenplayView = renderWithProviders(
      <ContainerCard container={screenplay} onClick={vi.fn()} onDelete={vi.fn()} />,
    );
    expect(screen.getByText('Screenplay')).toBeInTheDocument();
    const screenplayIconHtml = screenplayView.container.querySelector('svg')?.innerHTML;
    screenplayView.unmount();

    const collectionView = renderWithProviders(
      <ContainerCard container={collection} onClick={vi.fn()} onDelete={vi.fn()} />,
    );
    const collectionIconHtml = collectionView.container.querySelector('svg')?.innerHTML;
    collectionView.unmount();

    const seriesView = renderWithProviders(
      <ContainerCard container={series} onClick={vi.fn()} onDelete={vi.fn()} />,
    );
    const seriesIconHtml = seriesView.container.querySelector('svg')?.innerHTML;

    expect(screenplayIconHtml).toBeTruthy();
    expect(screenplayIconHtml).not.toEqual(collectionIconHtml);
    expect(screenplayIconHtml).not.toEqual(seriesIconHtml);
  });

  it('falls back to capitalizing the kind slug when kinds are not loaded yet', () => {
    const screenplay = createMockContainer({
      id: 'c-fallback',
      title: 'Untitled Script',
      containerType: 'screenplay',
    });

    renderWithProviders(
      <ContainerCard container={screenplay} onClick={vi.fn()} onDelete={vi.fn()} />,
    );

    expect(screen.getByText('Screenplay')).toBeInTheDocument();
  });
});
