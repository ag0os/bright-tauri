/**
 * Filter Options Configuration
 *
 * Filter options typed against generated TypeScript domain types.
 * These options are used in dropdown filters across the application.
 *
 * Typing array entries against the generated types ensures:
 * - Invalid literal values fail at compile time when assigned directly
 * - Display labels are defined in one place
 * - Newly added Rust enum variants still require adding a matching entry here
 *
 * Type Safety Example:
 * ```typescript
 * // Valid: 'chapter' is a StoryType literal
 * const validOption: { value: StoryType; label: string } = { value: 'chapter', label: 'Chapter' };
 *
 * // Compile error: 'invalid' is not assignable to type 'StoryType'
 * // const invalidOption: { value: StoryType; label: string } = { value: 'invalid', label: 'Invalid' };
 * ```
 *
 * How to Update:
 * 1. Types are auto-generated from Rust using ts-rs (see AGENTS.md)
 * 2. Run: cd src-tauri && cargo test --lib
 * 3. Check src/types/StoryType.ts, StoryStatus.ts, ElementType.ts for changes
 * 4. Add or update the corresponding entries in the options arrays below
 */

import type { ElementType } from '@/types/ElementType';
import type { StoryStatus } from '@/types/StoryStatus';
import type { StoryType } from '@/types/StoryType';

// Story type filter options - derived from StoryType
export const STORY_TYPE_OPTIONS: { value: StoryType; label: string }[] = [
  { value: 'chapter', label: 'Chapter' },
  { value: 'short-story', label: 'Short Story' },
  { value: 'scene', label: 'Scene' },
  { value: 'episode', label: 'Episode' },
  { value: 'poem', label: 'Poem' },
  { value: 'outline', label: 'Outline' },
  { value: 'treatment', label: 'Treatment' },
  { value: 'script', label: 'Script' },
] as const;

// Story status filter options - derived from StoryStatus
export const STORY_STATUS_OPTIONS: { value: StoryStatus; label: string }[] = [
  { value: 'draft', label: 'Draft' },
  { value: 'inprogress', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
  { value: 'published', label: 'Published' },
  { value: 'archived', label: 'Archived' },
] as const;

// Element type filter options - derived from ElementType
export const ELEMENT_TYPE_OPTIONS: { value: ElementType; label: string }[] = [
  { value: 'character', label: 'Character' },
  { value: 'location', label: 'Location' },
  { value: 'vehicle', label: 'Vehicle' },
  { value: 'item', label: 'Item' },
  { value: 'organization', label: 'Organization' },
  { value: 'creature', label: 'Creature' },
  { value: 'event', label: 'Event' },
  { value: 'concept', label: 'Concept' },
  { value: 'custom', label: 'Custom' },
] as const;

export function orderStoryTypeOptions(
  preferredStoryType?: StoryType | null,
): { value: StoryType; label: string }[] {
  const preferred = STORY_TYPE_OPTIONS.find((option) => option.value === preferredStoryType);
  if (!preferred) {
    return STORY_TYPE_OPTIONS;
  }
  return [preferred, ...STORY_TYPE_OPTIONS.filter((option) => option.value !== preferred.value)];
}

export function getStoryTypeLabel(storyType: StoryType): string {
  return STORY_TYPE_OPTIONS.find((option) => option.value === storyType)?.label ?? storyType;
}

export function getStoryStatusLabel(status: StoryStatus): string {
  return STORY_STATUS_OPTIONS.find((option) => option.value === status)?.label ?? status;
}
