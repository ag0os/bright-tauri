import { invoke } from '@tauri-apps/api/core';
import type { CreateStoryInput, StoryDetail } from '@/types';

export function createStory(input: CreateStoryInput): Promise<StoryDetail> {
  return invoke<StoryDetail>('create_story', { input });
}
