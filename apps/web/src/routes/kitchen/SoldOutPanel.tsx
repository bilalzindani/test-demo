import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminMenuCategoryDto } from '@tableflow/shared';
import { Sheet, Switch } from '../../components/ui';
import { useToast } from '../../components/toast';
import { errorMessage, request } from '../../lib/api';

/** 86 board: the kitchen flips a dish off and it disappears from every guest's phone at once. */
export function SoldOutPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [q, setQ] = useState('');
  const menu = useQuery({
    queryKey: ['admin-menu'],
    queryFn: () => request<{ categories: AdminMenuCategoryDto[] }>('/admin/menu'),
    enabled: open,
  });
  const set = useMutation({
    mutationFn: (v: { id: string; isAvailable: boolean }) =>
      request(`/staff/menu/items/${v.id}/availability`, { body: { isAvailable: v.isAvailable } }),
    onMutate: (v) =>
      qc.setQueryData<{ categories: AdminMenuCategoryDto[] }>(
        ['admin-menu'],
        (d) =>
          d && {
            categories: d.categories.map((c) => ({
              ...c,
              items: c.items.map((i) => (i.id === v.id ? { ...i, isAvailable: v.isAvailable } : i)),
            })),
          },
      ),
    onError: (err) => {
      toast.error(errorMessage(err));
      void qc.invalidateQueries({ queryKey: ['admin-menu'] });
    },
  });

  const cats = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (menu.data?.categories ?? [])
      .map((c) => ({
        ...c,
        items: c.items.filter((i) => i.isActive && (!needle || i.name.toLowerCase().includes(needle))),
      }))
      .filter((c) => c.items.length);
  }, [menu.data, q]);
  const offCount = (menu.data?.categories ?? [])
    .flatMap((c) => c.items)
    .filter((i) => i.isActive && !i.isAvailable).length;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Sold out"
      description={
        offCount
          ? `${offCount} dish${offCount > 1 ? 'es' : ''} switched off`
          : 'Switch a dish off when it runs out.'
      }
      dark
      size="lg"
      bottom={false}
    >
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Find a dish"
        aria-label="Find a dish"
        className="mb-3 h-10 w-full rounded-xl bg-zinc-800 px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
      />
      {menu.isPending && <p className="py-6 text-center text-sm text-zinc-500">Loading menu…</p>}
      {cats.map((c) => (
        <div key={c.id} className="mb-4">
          <p className="mb-1 text-xs font-semibold tracking-wide text-zinc-500 uppercase">{c.name}</p>
          <ul className="divide-y divide-zinc-800 rounded-xl bg-zinc-800/50">
            {c.items.map((i) => (
              <li key={i.id} className="flex items-center gap-3 px-3 py-2.5">
                <span className={i.isAvailable ? 'flex-1' : 'flex-1 text-zinc-500 line-through'}>
                  {i.name}
                </span>
                <span className="text-xs text-zinc-500">{i.isAvailable ? 'On' : 'Sold out'}</span>
                <Switch
                  label={`${i.name} available`}
                  checked={i.isAvailable}
                  onChange={(v) => set.mutate({ id: i.id, isAvailable: v })}
                />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Sheet>
  );
}
