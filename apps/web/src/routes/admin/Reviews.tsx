import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { LOW_RATING_THRESHOLD, type ReviewDto } from '@tableflow/shared';
import {
  Badge,
  Card,
  cn,
  EmptyState,
  ErrorNotice,
  PageSpinner,
  Segmented,
  Switch,
} from '../../components/ui';
import { useToast } from '../../components/toast';
import { errorMessage, request } from '../../lib/api';
import { dateTime } from '../../lib/format';
import { useStaff } from '../../lib/staff';
import { PageHeader } from './common';

type Filter = 'all' | 'low' | 'high';

export default function Reviews() {
  const { restaurant } = useStaff();
  const qc = useQueryClient();
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>('all');
  const reviews = useQuery({
    queryKey: ['reviews'],
    queryFn: () => request<{ reviews: ReviewDto[] }>('/admin/reviews'),
  });
  const setPublic = useMutation({
    mutationFn: (v: { id: string; isPublic: boolean }) =>
      request(`/admin/reviews/${v.id}`, { method: 'PATCH', body: { isPublic: v.isPublic } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['reviews'] }),
    onError: (err) => toast.error(errorMessage(err)),
  });

  const all = useMemo(() => reviews.data?.reviews ?? [], [reviews.data]);
  const shown = all.filter((r) =>
    filter === 'low'
      ? r.rating <= LOW_RATING_THRESHOLD
      : filter === 'high'
        ? r.rating > LOW_RATING_THRESHOLD
        : true,
  );
  const avg = all.length ? all.reduce((s, r) => s + r.rating, 0) / all.length : null;
  const lowCount = all.filter((r) => r.rating <= LOW_RATING_THRESHOLD).length;

  return (
    <>
      <PageHeader
        title="Reviews"
        description={
          avg !== null ? (
            <>
              Average <strong className="text-stone-800">{avg.toFixed(2)}</strong> from {all.length} reviews.
              Low ratings alert the manager on WhatsApp the moment they come in.
            </>
          ) : (
            'Guests are invited to rate their visit after they’re served.'
          )
        }
        actions={
          <Segmented
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: 'All' },
              { value: 'low', label: `Needs attention${lowCount ? ` (${lowCount})` : ''}` },
              { value: 'high', label: 'Happy guests' },
            ]}
          />
        }
      />
      {reviews.isPending && <PageSpinner />}
      {reviews.isError && (
        <ErrorNotice message={errorMessage(reviews.error)} onRetry={() => void reviews.refetch()} />
      )}
      {reviews.data && shown.length === 0 && (
        <Card>
          <EmptyState icon={<Star className="size-5" />} title="No reviews here yet" />
        </Card>
      )}
      <div className="grid gap-3 lg:grid-cols-2">
        {shown.map((r) => (
          <Card key={r.id} className={cn('p-4', r.rating <= LOW_RATING_THRESHOLD && 'border-red-200')}>
            <div className="flex items-start gap-3">
              <div className="flex" aria-label={`${r.rating} out of 5`}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star
                    key={n}
                    className={cn(
                      'size-4',
                      n <= r.rating ? 'fill-amber-400 text-amber-400' : 'text-stone-200',
                    )}
                    aria-hidden
                  />
                ))}
              </div>
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-medium">
                  {r.guestName ?? 'Guest'}{' '}
                  {r.tableLabel && <span className="font-normal text-stone-500">· Table {r.tableLabel}</span>}
                </p>
                <p className="text-xs text-stone-500">{dateTime(r.createdAt, restaurant.timezone)}</p>
              </div>
              <label
                className="flex items-center gap-2 text-xs text-stone-500"
                title="Show on the public rating summary"
              >
                Public{' '}
                <Switch
                  checked={r.isPublic}
                  onChange={(v) => setPublic.mutate({ id: r.id, isPublic: v })}
                  label="Show publicly"
                />
              </label>
            </div>
            {r.comment && <p className="mt-3 text-sm text-stone-700">“{r.comment}”</p>}
            {r.compliments.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1">
                {r.compliments.map((c) => (
                  <Badge key={c} tone="green">
                    {c}
                  </Badge>
                ))}
              </div>
            )}
          </Card>
        ))}
      </div>
    </>
  );
}
