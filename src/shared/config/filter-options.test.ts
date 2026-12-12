/**
 * Filter options helper tests.
 */

import { describe, expect, it } from 'vitest';
import type { StoryStatus } from '@/types/StoryStatus';
import type { StoryType } from '@/types/StoryType';
import {
  getStoryStatusLabel,
  getStoryTypeLabel,
  orderStoryTypeOptions,
  STORY_TYPE_OPTIONS,
} from './filter-options';

describe('filter-options helpers', () => {
  it('orders the preferred story type first while preserving all options', () => {
    const ordered = orderStoryTypeOptions('episode');
    expect(ordered[0]).toEqual({ value: 'episode', label: 'Episode' });
    expect(ordered).toHaveLength(STORY_TYPE_OPTIONS.length);
    expect(ordered.slice(1).map((o) => o.value)).toEqual([
      'chapter',
      'short-story',
      'scene',
      'poem',
      'outline',
      'treatment',
      'script',
    ]);
  });

  it('returns the default story type order when preferred is null, undefined, or unknown', () => {
    expect(orderStoryTypeOptions(null)).toBe(STORY_TYPE_OPTIONS);
    expect(orderStoryTypeOptions(undefined)).toBe(STORY_TYPE_OPTIONS);
    expect(orderStoryTypeOptions('unknown' as StoryType)).toBe(STORY_TYPE_OPTIONS);
  });

  it('returns human labels for known story types and statuses and falls back to raw value', () => {
    expect(getStoryTypeLabel('short-story')).toBe('Short Story');
    expect(getStoryTypeLabel('script')).toBe('Script');
    expect(getStoryTypeLabel('custom-type' as StoryType)).toBe('custom-type');

    expect(getStoryStatusLabel('inprogress')).toBe('In Progress');
    expect(getStoryStatusLabel('draft')).toBe('Draft');
    expect(getStoryStatusLabel('unknown-status' as StoryStatus)).toBe('unknown-status');
  });
});
