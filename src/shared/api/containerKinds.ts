import { invoke } from '@tauri-apps/api/core';
import type { ContainerKind } from '@/types/ContainerKind';

export function listContainerKinds(): Promise<ContainerKind[]> {
  return invoke<ContainerKind[]>('list_container_kinds');
}
