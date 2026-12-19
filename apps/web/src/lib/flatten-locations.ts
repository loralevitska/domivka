import type { LocationNode } from './types';

export interface FlatLocation {
  id: string;
  name: string;
  icon: string | null;
  depth: number;
  label: string;
  path: string;
}

export function flattenLocations(nodes: LocationNode[], ancestors: string[] = []): FlatLocation[] {
  return nodes.flatMap((node) => {
    const depth = ancestors.length;
    const names = [...ancestors, node.name];
    const indent = depth > 0 ? `${'\u00a0'.repeat(2 * depth)}└ ` : '';

    return [
      {
        id: node.id,
        name: node.name,
        icon: node.icon,
        depth,
        label: `${indent}${node.icon || '·'} ${node.name}`,
        path: names.join(' › '),
      },
      ...flattenLocations(node.children, names),
    ];
  });
}
