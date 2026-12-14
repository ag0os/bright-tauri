/**
 * Shared icon mapping for container kinds.
 *
 * Keeps container icons consistent across ContainerCard, ContainerView,
 * and any future surface that renders a container kind.
 */

import { Book, Books, FilmSlate, FolderOpen } from '@phosphor-icons/react';
import { findContainerKind, useContainerKindsStore } from '@/shared/stores/useContainerKindsStore';

interface ContainerKindIconProps {
  kindId: string;
  className?: string;
  size?: number;
}

export function ContainerKindIcon({ kindId, className, size }: ContainerKindIconProps) {
  const kinds = useContainerKindsStore((state) => state.kinds);
  const icon = findContainerKind(kinds, kindId)?.icon;

  switch (icon) {
    case 'book':
      return <Book className={className} size={size} />;
    case 'film-slate':
      return <FilmSlate className={className} size={size} />;
    case 'books':
      return <Books className={className} size={size} />;
    default:
      return <FolderOpen className={className} size={size} />;
  }
}
