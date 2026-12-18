'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';

import { ItemGrid } from '@/components/item-card';
import { LocationManager } from '@/components/location-manager';
import { PhotoViewer } from '@/components/photo-viewer';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { useHousehold } from '@/lib/household-context';
import { kindIcon } from '@/lib/kind-icon';
import { useLocationContents } from '@/lib/queries';
import { useI18n } from '@/i18n/i18n-context';

export default function LocationPage() {
  const { t } = useI18n();
  const params = useParams<{ locationId: string }>();
  const { householdId } = useHousehold();

  const { data, isLoading, isError, refetch } = useLocationContents(householdId, params.locationId);

  if (isLoading) return <LoadingState />;
  if (isError) return <ErrorState onRetry={() => void refetch()} />;
  if (!data || !householdId) return null;

  return (
    <div className="space-y-6">
      <nav aria-label="Хлібні крихти" className="flex flex-wrap items-center gap-1 text-sm text-sage-200">
        <Link href="/rooms" className="hover:text-honey-500">
          {t('rooms.title')}
        </Link>
        {data.path.map((step, index) => (
          <span key={step.id} className="flex items-center gap-1">
            <span aria-hidden>/</span>
            {index === data.path.length - 1 ? (
              <span className="text-cream">{step.name}</span>
            ) : (
              <Link href={`/rooms/${step.id}`} className="hover:text-honey-500">
                {step.name}
              </Link>
            )}
          </span>
        ))}
      </nav>

      <header className="flex items-center gap-3">
        {data.location.photoUrl ? (
          <PhotoViewer
            photoUrl={data.location.photoUrl}
            thumbUrl={data.location.photoThumbUrl ?? data.location.photoUrl}
            name={data.location.name}
          />
        ) : (
          <span aria-hidden className="text-3xl">
            {data.location.icon ?? kindIcon(data.location.kind)}
          </span>
        )}
        <h1 className="min-w-0 break-words text-2xl font-semibold tracking-tight">{data.location.name}</h1>
      </header>

      <LocationManager
        householdId={householdId}
        location={data.location}
        parentId={data.path.length > 1 ? (data.path[data.path.length - 2]?.id ?? null) : null}
      />

      {data.children.length > 0 ? (
        <section>
          <h2 className="mb-3 text-lg font-medium">Усередині</h2>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {data.children.map((child) => (
              <li key={child.id} className="min-w-0">
                <Link href={`/rooms/${child.id}`} className="card flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-forest-700/40">
                  {child.photoUrl ? (
                    <img
                      src={child.photoThumbUrl ?? child.photoUrl}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      width={40}
                      height={40}
                      className="-my-1.5 h-10 w-10 shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <span aria-hidden className="text-xl">
                      {child.icon ?? kindIcon(child.kind)}
                    </span>
                  )}
                  <span className="flex-1 truncate">{child.name}</span>
                  {child.itemsCount > 0 ? (
                    <span className="chip shrink-0 tabular-nums">{child.itemsCount}</span>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section>
        <h2 className="mb-3 text-lg font-medium">
          Речі{' '}
          <span className="text-sm font-normal text-sage-200">
            (разом із тим, що лежить глибше)
          </span>
        </h2>

        {data.items.length > 0 ? (
          <ItemGrid items={data.items} householdId={householdId} showLocation={false} />
        ) : (
          <EmptyState
            icon="🕳️"
            title={t('rooms.empty')}
            action={
              <Link href="/items/new" className="btn-primary">
                + {t('nav.addItem')}
              </Link>
            }
          />
        )}
      </section>
    </div>
  );
}
