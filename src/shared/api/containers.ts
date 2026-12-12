import { invoke } from '@tauri-apps/api/core';
import type { Container } from '@/types';

export function getContainer(id: string): Promise<Container> {
  return invoke<Container>('get_container', { id });
}

export function listContainers(universeId: string): Promise<Container[]> {
  return invoke<Container[]>('list_containers', { universeId });
}
