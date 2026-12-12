/**
 * ContainerKindIcon implementation tests.
 */

import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ContainerKindIcon } from './ContainerKindIcon';

describe('ContainerKindIcon', () => {
  it('renders distinct icons for novel, screenplay, series, and collection/fallback', () => {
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

    const unknown = render(<ContainerKindIcon kindId="anthology" />);
    const unknownHtml = unknown.container.querySelector('svg')?.innerHTML;
    unknown.unmount();

    expect(novelHtml).toBeTruthy();
    expect(screenplayHtml).toBeTruthy();
    expect(seriesHtml).toBeTruthy();
    expect(collectionHtml).toBeTruthy();

    expect(new Set([novelHtml, screenplayHtml, seriesHtml, collectionHtml]).size).toBe(4);
    expect(unknownHtml).toEqual(collectionHtml);
  });
});
