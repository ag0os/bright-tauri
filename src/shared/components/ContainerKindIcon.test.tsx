/**
 * ContainerKindIcon implementation tests.
 */

import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useContainerKindsStore } from '@/shared/stores/useContainerKindsStore';
import type { ContainerKind } from '@/types/ContainerKind';
import { ContainerKindIcon } from './ContainerKindIcon';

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

describe('ContainerKindIcon', () => {
  beforeEach(() => {
    useContainerKindsStore.setState({ kinds: definedKinds, isLoading: false, error: null });
  });

  it('renders distinct icons from the container kinds definition', () => {
    const novel = render(<ContainerKindIcon kindId="novel" className="icon-novel" size={24} />);
    const novelSvg = novel.container.querySelector('svg');
    const novelHtml = novelSvg?.innerHTML;
    expect(novelSvg).toHaveAttribute('class', 'icon-novel');
    expect(novelSvg).toHaveAttribute('width', '24');
    novel.unmount();

    const screenplay = render(<ContainerKindIcon kindId="screenplay" size={20} />);
    const screenplayHtml = screenplay.container.querySelector('svg')?.innerHTML;
    screenplay.unmount();

    const series = render(<ContainerKindIcon kindId="series" />);
    const seriesHtml = series.container.querySelector('svg')?.innerHTML;
    series.unmount();

    const collection = render(<ContainerKindIcon kindId="collection" />);
    const collectionHtml = collection.container.querySelector('svg')?.innerHTML;
    collection.unmount();

    expect(novelHtml).toBeTruthy();
    expect(screenplayHtml).toBeTruthy();
    expect(seriesHtml).toBeTruthy();
    expect(collectionHtml).toBeTruthy();
    expect(new Set([novelHtml, screenplayHtml, seriesHtml, collectionHtml]).size).toBe(4);
  });

  it('resolves icons for custom kind ids from the definition and falls back to FolderOpen', () => {
    const booksRef = render(<ContainerKindIcon kindId="series" />);
    const booksHtml = booksRef.container.querySelector('svg')?.innerHTML;
    booksRef.unmount();

    const folderRef = render(<ContainerKindIcon kindId="collection" />);
    const folderHtml = folderRef.container.querySelector('svg')?.innerHTML;
    folderRef.unmount();

    useContainerKindsStore.setState({
      kinds: [
        {
          id: 'anthology',
          label: 'Anthology',
          category: 'grouping',
          icon: 'books',
          partStoryType: null,
          partLabel: null,
          partPluralLabel: null,
          preferredStoryType: null,
          preferredContainerKind: null,
        },
        {
          id: 'custom-unknown-icon',
          label: 'Custom',
          category: 'grouping',
          icon: 'not-a-known-icon',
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

    const anthology = render(<ContainerKindIcon kindId="anthology" />);
    expect(anthology.container.querySelector('svg')?.innerHTML).toEqual(booksHtml);
    anthology.unmount();

    const unknownIcon = render(<ContainerKindIcon kindId="custom-unknown-icon" />);
    expect(unknownIcon.container.querySelector('svg')?.innerHTML).toEqual(folderHtml);
    unknownIcon.unmount();

    // Unloaded store falls back to FolderOpen even for a known kind id
    useContainerKindsStore.setState({ kinds: [], isLoading: false, error: null });
    const unloaded = render(<ContainerKindIcon kindId="novel" />);
    expect(unloaded.container.querySelector('svg')?.innerHTML).toEqual(folderHtml);
    unloaded.unmount();
  });
});
