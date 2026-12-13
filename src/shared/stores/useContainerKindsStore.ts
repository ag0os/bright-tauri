/**
 * Container Kinds Store
 *
 * Loads and caches the single bundled container-kinds definition from the backend.
 */

import { create } from 'zustand';
import { listContainerKinds } from '@/shared/api/containerKinds';
import { getErrorMessage } from '@/shared/utils/errorMessage';
import type { ContainerKind } from '@/types/ContainerKind';
import type { StoryType } from '@/types/StoryType';

interface ContainerKindsState {
  kinds: ContainerKind[];
  isLoading: boolean;
  error: string | null;
  loadKinds: () => Promise<ContainerKind[]>;
}

export function findContainerKind(
  kinds: readonly ContainerKind[],
  kindId: string,
): ContainerKind | undefined {
  return kinds.find((kind) => kind.id === kindId);
}

export function getContainerKindLabel(kinds: readonly ContainerKind[], kindId: string): string {
  const found = findContainerKind(kinds, kindId);
  if (found) {
    return found.label;
  }
  return kindId.charAt(0).toUpperCase() + kindId.slice(1);
}

export function orderContainerKinds(
  kinds: readonly ContainerKind[],
  preferredKindId?: string | null,
): ContainerKind[] {
  const preferred = kinds.find((kind) => kind.id === preferredKindId);
  if (!preferred) {
    return [...kinds];
  }
  return [preferred, ...kinds.filter((kind) => kind.id !== preferredKindId)];
}

export function canContainerHoldStoryType(
  kinds: readonly ContainerKind[],
  containerType: string,
  storyType: StoryType,
): boolean {
  const kind = findContainerKind(kinds, containerType);
  if (!kind) {
    return false;
  }
  if (kind.category === 'grouping') {
    return true;
  }
  return kind.partStoryType === storyType;
}

export const useContainerKindsStore = create<ContainerKindsState>((set) => ({
  kinds: [],
  isLoading: false,
  error: null,

  loadKinds: async () => {
    set({ isLoading: true, error: null });
    try {
      const kinds = await listContainerKinds();
      set({ kinds, isLoading: false });
      return kinds;
    } catch (error) {
      const message = getErrorMessage(error, 'Failed to load container kinds');
      set({ error: message, isLoading: false });
      return [];
    }
  },
}));
