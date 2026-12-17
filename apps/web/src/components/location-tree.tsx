'use client';

import Link from 'next/link';
import { useState } from 'react';

import type { LocationNode } from '@/lib/types';

export function LocationTree({ nodes, level = 0 }: { nodes: LocationNode[]; level?: number }) {
  if (nodes.length === 0) return null;

  return (
    <ul className={level === 0 ? 'space-y-2' : 'mt-1 space-y-1 border-l border-forest-700 pl-3'}>
      {nodes.map((node) => (
        <li key={node.id}>
          <LocationBranch node={node} level={level} />
        </li>
      ))}
    </ul>
  );
}

function LocationBranch({ node, level }: { node: LocationNode; level: number }) {
  const [open, setOpen] = useState(level < 1);

  const hasChildren = node.children.length > 0;

  const totalInside = countItems(node);

  return (
    <div>
      <div className="flex items-center gap-1">
        {hasChildren ? (
          <button
            type="button"
            onClick={() => setOpen((previous) => !previous)}
            aria-expanded={open}
            aria-label={open ? `Згорнути ${node.name}` : `Розгорнути ${node.name}`}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sage-200 hover:bg-forest-800"
          >
            <span aria-hidden className={`transition-transform ${open ? 'rotate-90' : ''}`}>
              ▸
            </span>
          </button>
        ) : (
          <span className="h-9 w-9 shrink-0" />
        )}

        <Link
          href={`/rooms/${node.id}`}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl px-2 hover:bg-forest-800/70"
        >
          {node.photoUrl ? (
            <img
              src={node.photoThumbUrl ?? node.photoUrl}
              alt=""
              loading="lazy"
              decoding="async"
              width={36}
              height={36}
              className="h-9 w-9 shrink-0 rounded-lg object-cover"
            />
          ) : (
            <span aria-hidden className="text-lg">
              {node.icon ?? kindIcon(node.kind)}
            </span>
          )}
          <span className="flex-1 truncate">{node.name}</span>

          {totalInside > 0 ? (
            <span className="chip shrink-0 tabular-nums">{totalInside}</span>
          ) : null}
        </Link>
      </div>

      {open && hasChildren ? <LocationTree nodes={node.children} level={level + 1} /> : null}
    </div>
  );
}

function countItems(node: LocationNode): number {
  return node.itemsCount + node.children.reduce((sum, child) => sum + countItems(child), 0);
}

function kindIcon(kind: LocationNode['kind']): string {
  const icons: Record<LocationNode['kind'], string> = {
    room: '🚪',
    furniture: '🗄️',
    container: '📦',
  };
  return icons[kind];
}
