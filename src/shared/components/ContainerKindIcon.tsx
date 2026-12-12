/**
 * Shared icon mapping for container kinds.
 *
 * Keeps container icons consistent across ContainerCard, ContainerView,
 * and any future surface that renders a container kind.
 */

import { Book, Books, FilmSlate, FolderOpen } from '@phosphor-icons/react';

interface ContainerKindIconProps {
  kindId: string;
  className?: string;
  size?: number;
}

export function ContainerKindIcon({ kindId, className, size }: ContainerKindIconProps) {
  switch (kindId) {
    case 'novel':
      return <Book className={className} size={size} />;
    case 'screenplay':
      return <FilmSlate className={className} size={size} />;
    case 'series':
      return <Books className={className} size={size} />;
    default:
      return <FolderOpen className={className} size={size} />;
  }
}
