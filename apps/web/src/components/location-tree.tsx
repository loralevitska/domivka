'use client';

import Link from 'next/link';
import { useState } from 'react';

import type { LocationNode } from '@/lib/types';

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  ДЕРЕВО МІСЦЬ: Кухня → Тумбочка права нижня → Біла коробка
 *
 *  Компонент рекурсивний: він рендерить сам себе для дітей. У React це
 *  цілком нормально — головне, щоб дані гарантовано мали кінець.
 *  Цикл у даних (A всередині B, B всередині A) призвів би до нескінченної
 *  рекурсії й білого екрана, тому інваріант «без циклів» тримається на
 *  бекенді: apps/api/src/locations/locations.service.ts → update().
 *  Ще один приклад правила «інваріанти перевіряй якнайближче до даних».
 *
 *  ── ПРО СТАН РОЗГОРТАННЯ ──────────────────────────────────────────────────
 *  `open` — локальний стан кожного вузла. Це свідомо: розгорнута гілка
 *  нікого, крім цього вузла, не цікавить, а глобальний стан довелося б
 *  синхронізувати й чистити.
 *
 *  ⚠️ Але саме тому тут КРИТИЧНО важливі стабільні key: якби ми взяли
 *  key={index}, то після видалення кімнати «розгорнутість» переїхала б
 *  на сусідню гілку. Класична демонстрація того, чому ключі — не формальність.
 * ─────────────────────────────────────────────────────────────────────────────
 */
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
  // Верхні два рівні відкриті одразу: людина має побачити структуру,
  // а не тицяти в кожну стрілочку. Глибше — згорнуто, щоб не було полотна.
  const [open, setOpen] = useState(level < 1);

  const hasChildren = node.children.length > 0;

  /*
   * ⚠️ ТУТ НАВМИСНО НЕМАЄ useMemo.
   *
   * Спокуса написати:
   *     const total = useMemo(() => countAll(node), [node]);
   * велика, але шкідлива. useMemo не безкоштовний: він зберігає значення
   * й масив залежностей, і на кожному рендері порівнює залежності.
   * Для підрахунку кількох чисел це дорожче, ніж просто порахувати.
   *
   * ПРАВИЛО: спочатку профайлер (React DevTools Profiler), потім мемоізація.
   * useMemo реально потрібен у трьох випадках:
   *   1. обчислення справді дороге (тисячі елементів, складна фільтрація);
   *   2. значення передається як проп у React.memo-компонент — інакше новий
   *      обʼєкт щоразу ламає всю мемоізацію дочірнього;
   *   3. значення стоїть у масиві залежностей іншого хука.
   * Тут — жоден із трьох.
   */
  const totalInside = countItems(node);

  return (
    <div>
      <div className="flex items-center gap-1">
        {hasChildren ? (
          <button
            type="button"
            onClick={() => setOpen((previous) => !previous)}
            // aria-expanded — саме так скрінрідер розуміє, що це розкривач
            // і в якому він стані. Стрілочка ▸/▾ для нього невидима.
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
          className="flex min-h-11 flex-1 items-center gap-2 rounded-xl px-2 hover:bg-forest-800/70"
        >
          <span aria-hidden className="text-lg">
            {node.icon ?? kindIcon(node.kind)}
          </span>
          <span className="flex-1 truncate">{node.name}</span>

          {totalInside > 0 ? (
            <span className="chip shrink-0 tabular-nums">{totalInside}</span>
          ) : null}
        </Link>
      </div>

      {/* Умовний рендер, а не CSS-приховування: згорнута гілка не має
          навіть існувати в DOM. Інакше дерево на 500 вузлів рендериться
          повністю, хоча видно з нього десять. */}
      {open && hasChildren ? <LocationTree nodes={node.children} level={level + 1} /> : null}
    </div>
  );
}

/** Скільки речей у вузлі разом з усім, що лежить глибше. */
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
