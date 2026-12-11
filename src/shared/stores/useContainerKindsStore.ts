/**
 * Container Kinds Store
 *
 * Loads and caches the single bundled container-kinds definition from the backend.
 */

import { create } from 'zustand';
import { listContainerKinds } from '@/shared/api/containerKinds';
import type { ContainerKind } from '@/types/ContainerKind';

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
      const message = error instanceof Error ? error.message : 'Failed to load container kinds';
      set({ error: message, isLoading: false });
      return [];
    }
  },
}));
