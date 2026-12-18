import type { LocationKind } from './types';

export function kindIcon(kind: LocationKind): string {
  const icons: Record<LocationKind, string> = {
    room: '🚪',
    furniture: '🗄️',
    container: '📦',
  };
  return icons[kind];
}
