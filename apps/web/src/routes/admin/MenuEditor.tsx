import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Archive, ArchiveRestore, Clock, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  ALLERGENS,
  currencyExponent,
  ITEM_TAGS,
  toMinor,
  type AdminMenuCategoryDto,
  type AdminMenuItemDto,
  type Station,
} from '@tableflow/shared';
import {
  Badge,
  Button,
  Card,
  cn,
  EmptyState,
  ErrorNotice,
  Field,
  Input,
  PageSpinner,
  Select,
  Sheet,
  Switch,
  Textarea,
} from '../../components/ui';
import { useToast } from '../../components/toast';
import { errorMessage, fieldErrors, request } from '../../lib/api';
import { money, plural } from '../../lib/format';
import { useStaff } from '../../lib/staff';
import { capitalize, Spice, VegMark } from '../guest/bits';
import { majorString, PageHeader } from './common';

const KEY = ['admin-menu'];

export default function MenuEditor() {
  const { restaurant } = useStaff();
  const qc = useQueryClient();
  const toast = useToast();
  const [editingCat, setEditingCat] = useState<AdminMenuCategoryDto | 'new' | null>(null);
  const [editingItem, setEditingItem] = useState<{
    item: AdminMenuItemDto | null;
    categoryId: string;
  } | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const menu = useQuery({
    queryKey: KEY,
    queryFn: () => request<{ categories: AdminMenuCategoryDto[] }>('/admin/menu'),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: KEY });
  const fail = (err: unknown) => toast.error(errorMessage(err));

  const patchItem = useMutation({
    mutationFn: (v: { id: string; body: Record<string, unknown> }) =>
      request(`/admin/items/${v.id}`, { method: 'PATCH', body: v.body }),
    onSuccess: refresh,
    onError: fail,
  });
  const archiveItem = useMutation({
    mutationFn: (id: string) => request(`/admin/items/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Item archived. Past orders keep their history.');
      void refresh();
    },
    onError: fail,
  });
  const reorder = useMutation({
    mutationFn: (changes: { path: string; id: string; sortOrder: number }[]) =>
      Promise.all(
        changes.map((c) =>
          request(`/admin/${c.path}/${c.id}`, { method: 'PATCH', body: { sortOrder: c.sortOrder } }),
        ),
      ),
    onSettled: refresh,
    onError: fail,
  });

  const move = <T extends { id: string }>(
    list: T[],
    index: number,
    dir: -1 | 1,
    path: 'items' | 'categories',
  ) => {
    const next = [...list];
    const j = index + dir;
    if (j < 0 || j >= next.length) return;
    [next[index], next[j]] = [next[j]!, next[index]!];
    reorder.mutate(next.map((x, i) => ({ path, id: x.id, sortOrder: i })));
  };

  const cats = menu.data?.categories ?? [];
  const totalItems = cats.reduce((n, c) => n + c.items.filter((i) => i.isActive).length, 0);

  return (
    <>
      <PageHeader
        title="Menu"
        description={`${cats.length} categories · ${totalItems} dishes. Changes reach every guest’s phone immediately.`}
        actions={
          <>
            <label className="mr-2 inline-flex items-center gap-2 text-sm text-stone-600">
              <Switch checked={showArchived} onChange={setShowArchived} label="Show archived dishes" /> Show
              archived
            </label>
            <Button variant="outline" onClick={() => setEditingCat('new')}>
              <Plus className="size-4" /> Category
            </Button>
          </>
        }
      />
      {menu.isPending && <PageSpinner />}
      {menu.isError && <ErrorNotice message={errorMessage(menu.error)} onRetry={() => void menu.refetch()} />}
      {menu.data && cats.length === 0 && (
        <Card>
          <EmptyState
            title="Your menu is empty"
            action={<Button onClick={() => setEditingCat('new')}>Add the first category</Button>}
          >
            Start with a category such as “Starters”, then add dishes to it.
          </EmptyState>
        </Card>
      )}

      <div className="space-y-5">
        {cats.map((c, ci) => {
          const items = c.items.filter((i) => showArchived || i.isActive);
          return (
            <Card key={c.id} className={cn(!c.isActive && 'opacity-70')}>
              <div className="flex flex-wrap items-center gap-2 border-b border-stone-100 px-4 py-3">
                <h2 className="text-lg font-semibold">{c.name}</h2>
                {c.station === 'BAR' && <Badge tone="blue">Bar</Badge>}
                {c.availableFrom && c.availableTo && (
                  <Badge>
                    <Clock className="size-3" /> {c.availableFrom}–{c.availableTo}
                  </Badge>
                )}
                {!c.isActive && <Badge tone="red">Hidden</Badge>}
                <div className="ml-auto flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Move category up"
                    disabled={ci === 0}
                    onClick={() => move(cats, ci, -1, 'categories')}
                  >
                    <ArrowUp className="size-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Move category down"
                    disabled={ci === cats.length - 1}
                    onClick={() => move(cats, ci, 1, 'categories')}
                  >
                    <ArrowDown className="size-4" />
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setEditingCat(c)}>
                    <Pencil className="size-4" /> Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="dark"
                    onClick={() => setEditingItem({ item: null, categoryId: c.id })}
                  >
                    <Plus className="size-4" /> Dish
                  </Button>
                </div>
              </div>
              {items.length === 0 ? (
                <p className="px-4 py-6 text-center text-sm text-stone-400">
                  No dishes in this category yet.
                </p>
              ) : (
                <ul className="divide-y divide-stone-100">
                  {items.map((i, ii) => (
                    <li
                      key={i.id}
                      className={cn(
                        'flex flex-wrap items-center gap-3 px-4 py-3',
                        !i.isActive && 'bg-stone-50 text-stone-400',
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 font-medium">
                          {i.name} <VegMark veg={i.isVeg} /> <Spice level={i.spiceLevel} />
                          {i.modifierGroups.length > 0 && (
                            <Badge>{plural(i.modifierGroups.length, 'option group')}</Badge>
                          )}
                          {!i.isActive && <Badge>Archived</Badge>}
                        </p>
                        {i.description && <p className="truncate text-sm text-stone-500">{i.description}</p>}
                      </div>
                      <span className="tabular w-24 text-right text-sm font-semibold">
                        {money(i.price, restaurant.currency)}
                      </span>
                      <span className="w-14 text-right text-xs text-stone-500">{i.prepMinutes} min</span>
                      <label
                        className="flex items-center gap-2 text-xs text-stone-500"
                        title="Available today"
                      >
                        <Switch
                          checked={i.isAvailable}
                          disabled={!i.isActive}
                          onChange={(v) => patchItem.mutate({ id: i.id, body: { isAvailable: v } })}
                          label={`${i.name} available`}
                        />
                        <span className="w-14">{i.isAvailable ? 'In stock' : 'Sold out'}</span>
                      </label>
                      <div className="flex items-center">
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label="Move up"
                          disabled={ii === 0}
                          onClick={() => move(items, ii, -1, 'items')}
                        >
                          <ArrowUp className="size-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label="Move down"
                          disabled={ii === items.length - 1}
                          onClick={() => move(items, ii, 1, 'items')}
                        >
                          <ArrowDown className="size-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Edit ${i.name}`}
                          onClick={() => setEditingItem({ item: i, categoryId: c.id })}
                        >
                          <Pencil className="size-4" />
                        </Button>
                        {i.isActive ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Archive ${i.name}`}
                            onClick={() => archiveItem.mutate(i.id)}
                          >
                            <Archive className="size-4" />
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Restore ${i.name}`}
                            onClick={() => patchItem.mutate({ id: i.id, body: { isActive: true } })}
                          >
                            <ArchiveRestore className="size-4" />
                          </Button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          );
        })}
      </div>

      {editingCat && (
        <CategoryForm
          category={editingCat === 'new' ? null : editingCat}
          nextSort={cats.length}
          onClose={() => setEditingCat(null)}
          onSaved={refresh}
        />
      )}
      {editingItem && (
        <ItemForm
          item={editingItem.item}
          categoryId={editingItem.categoryId}
          categories={cats}
          currency={restaurant.currency}
          nextSort={cats.find((c) => c.id === editingItem.categoryId)?.items.length ?? 0}
          onClose={() => setEditingItem(null)}
          onSaved={refresh}
        />
      )}
    </>
  );
}

function CategoryForm({
  category,
  nextSort,
  onClose,
  onSaved,
}: {
  category: AdminMenuCategoryDto | null;
  nextSort: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [f, setF] = useState({
    name: category?.name ?? '',
    description: category?.description ?? '',
    station: (category?.station ?? 'KITCHEN') as Station,
    timed: Boolean(category?.availableFrom),
    availableFrom: category?.availableFrom ?? '08:00',
    availableTo: category?.availableTo ?? '12:00',
    isActive: category?.isActive ?? true,
  });
  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: f.name,
        description: f.description,
        station: f.station,
        availableFrom: f.timed ? f.availableFrom : null,
        availableTo: f.timed ? f.availableTo : null,
        isActive: f.isActive,
        ...(category ? {} : { sortOrder: nextSort }),
      };
      return category
        ? request(`/admin/categories/${category.id}`, { method: 'PATCH', body })
        : request('/admin/categories', { body });
    },
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });
  const del = useMutation({
    mutationFn: () => request(`/admin/categories/${category!.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Category deleted');
      onSaved();
      onClose();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const errs = fieldErrors(save.error);

  return (
    <Sheet
      open
      onClose={onClose}
      bottom={false}
      title={category ? `Edit “${category.name}”` : 'New category'}
      footer={
        <div className="flex gap-2 pb-1">
          {category && (
            <Button
              variant="ghost"
              className="text-red-600"
              loading={del.isPending}
              onClick={() => del.mutate()}
            >
              <Trash2 className="size-4" /> Delete
            </Button>
          )}
          <Button
            variant="dark"
            className="ml-auto"
            loading={save.isPending}
            disabled={!f.name.trim()}
            onClick={() => save.mutate()}
          >
            Save
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label="Name" error={errs.name}>
          {(id) => (
            <Input
              id={id}
              value={f.name}
              maxLength={60}
              onChange={(e) => setF({ ...f, name: e.target.value })}
            />
          )}
        </Field>
        <Field label="Description" hint="Shown under the category name, e.g. “Served 8am to noon”.">
          {(id) => (
            <Input
              id={id}
              value={f.description}
              maxLength={300}
              onChange={(e) => setF({ ...f, description: e.target.value })}
            />
          )}
        </Field>
        <Field label="Prepared at" hint="Bar tickets can be shown on their own screen.">
          {(id) => (
            <Select
              id={id}
              value={f.station}
              onChange={(e) => setF({ ...f, station: e.target.value as Station })}
            >
              <option value="KITCHEN">Kitchen</option>
              <option value="BAR">Bar</option>
            </Select>
          )}
        </Field>
        <div className="rounded-xl border border-stone-200 p-3">
          <label className="flex items-center justify-between gap-3 text-sm font-medium">
            Only available at certain times
            <Switch checked={f.timed} onChange={(v) => setF({ ...f, timed: v })} label="Time window" />
          </label>
          {f.timed && (
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Field label="From">
                {(id) => (
                  <Input
                    id={id}
                    type="time"
                    value={f.availableFrom}
                    onChange={(e) => setF({ ...f, availableFrom: e.target.value })}
                  />
                )}
              </Field>
              <Field label="Until" error={errs.availableTo}>
                {(id) => (
                  <Input
                    id={id}
                    type="time"
                    value={f.availableTo}
                    onChange={(e) => setF({ ...f, availableTo: e.target.value })}
                  />
                )}
              </Field>
              <p className="col-span-2 text-xs text-stone-500">
                Uses the restaurant’s timezone. Windows past midnight (e.g. 22:00–02:00) work too.
              </p>
            </div>
          )}
        </div>
        <label className="flex items-center justify-between gap-3 text-sm font-medium">
          Visible to guests
          <Switch checked={f.isActive} onChange={(v) => setF({ ...f, isActive: v })} label="Visible" />
        </label>
        {save.isError && !Object.keys(errs).length && (
          <p className="text-sm text-red-600">{errorMessage(save.error)}</p>
        )}
      </div>
    </Sheet>
  );
}

interface GroupForm {
  name: string;
  minSelect: number;
  maxSelect: number;
  options: { name: string; priceDelta: string; isAvailable: boolean }[];
}

function ItemForm({
  item,
  categoryId,
  categories,
  currency,
  nextSort,
  onClose,
  onSaved,
}: {
  item: AdminMenuItemDto | null;
  categoryId: string;
  categories: AdminMenuCategoryDto[];
  currency: string;
  nextSort: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const exp = currencyExponent(currency);
  const [f, setF] = useState({
    categoryId: item?.categoryId ?? categoryId,
    name: item?.name ?? '',
    description: item?.description ?? '',
    price: item ? majorString(item.price, exp) : '',
    imageUrl: item?.imageUrl ?? '',
    isVeg: item?.isVeg ?? false,
    spiceLevel: item?.spiceLevel ?? 0,
    allergens: item?.allergens ?? [],
    tags: item?.tags ?? [],
    prepMinutes: String(item?.prepMinutes ?? 15),
    isAvailable: item?.isAvailable ?? true,
  });
  const [groups, setGroups] = useState<GroupForm[]>(
    () =>
      item?.modifierGroups.map((g) => ({
        name: g.name,
        minSelect: g.minSelect,
        maxSelect: g.maxSelect,
        options: g.options.map((o) => ({
          name: o.name,
          priceDelta: majorString(o.priceDelta, exp),
          isAvailable: o.isAvailable,
        })),
      })) ?? [],
  );
  const [localError, setLocalError] = useState<string | null>(null);
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));
  const toggleIn = (list: string[], v: string) =>
    list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
  const setGroup = (gi: number, patch: Partial<GroupForm>) =>
    setGroups((gs) => gs.map((g, i) => (i === gi ? { ...g, ...patch } : g)));

  const save = useMutation({
    mutationFn: () => {
      let price: number;
      let modifierGroups;
      try {
        price = toMinor(f.price || '0', currency);
        modifierGroups = groups.map((g) => ({
          name: g.name,
          minSelect: g.minSelect,
          maxSelect: g.maxSelect,
          options: g.options.map((o) => ({
            name: o.name,
            priceDelta: toMinor(o.priceDelta || '0', currency),
            isAvailable: o.isAvailable,
          })),
        }));
      } catch {
        throw new Error('Check the prices: use numbers like 1250 or 1250.50.');
      }
      const body = {
        categoryId: f.categoryId,
        name: f.name,
        description: f.description,
        price,
        imageUrl: f.imageUrl.trim() || null,
        isVeg: f.isVeg,
        spiceLevel: f.spiceLevel,
        allergens: f.allergens,
        tags: f.tags,
        prepMinutes: Number.parseInt(f.prepMinutes, 10) || 15,
        isAvailable: f.isAvailable,
        modifierGroups,
        ...(item ? {} : { sortOrder: nextSort }),
      };
      return item
        ? request(`/admin/items/${item.id}`, { method: 'PATCH', body })
        : request('/admin/items', { body });
    },
    onMutate: () => setLocalError(null),
    onSuccess: () => {
      onSaved();
      onClose();
    },
    onError: (err) => setLocalError(errorMessage(err)),
  });
  const errs = fieldErrors(save.error);
  const preview = useMemo(() => {
    try {
      return money(toMinor(f.price || '0', currency), currency);
    } catch {
      return '';
    }
  }, [f.price, currency]);

  return (
    <Sheet
      open
      onClose={onClose}
      bottom={false}
      size="lg"
      title={item ? `Edit “${item.name}”` : 'New dish'}
      footer={
        <div className="flex items-center gap-3 pb-1">
          {localError && <p className="flex-1 text-sm text-red-600">{localError}</p>}
          <Button
            variant="dark"
            className="ml-auto"
            loading={save.isPending}
            disabled={!f.name.trim() || !f.price}
            onClick={() => save.mutate()}
          >
            Save dish
          </Button>
        </div>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" error={errs.name} className="sm:col-span-2">
          {(id) => (
            <Input id={id} value={f.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} />
          )}
        </Field>
        <Field label="Description" className="sm:col-span-2">
          {(id) => (
            <Textarea
              id={id}
              value={f.description}
              maxLength={500}
              onChange={(e) => set({ description: e.target.value })}
            />
          )}
        </Field>
        <Field label={`Price (${currency})`} hint={preview} error={errs.price}>
          {(id) => (
            <Input
              id={id}
              inputMode="decimal"
              value={f.price}
              onChange={(e) => set({ price: e.target.value.replace(/[^\d.]/g, '') })}
            />
          )}
        </Field>
        <Field label="Category">
          {(id) => (
            <Select id={id} value={f.categoryId} onChange={(e) => set({ categoryId: e.target.value })}>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Prep time (minutes)" hint="Feeds the guest’s ETA.">
          {(id) => (
            <Input
              id={id}
              inputMode="numeric"
              value={f.prepMinutes}
              onChange={(e) => set({ prepMinutes: e.target.value.replace(/\D/g, '') })}
            />
          )}
        </Field>
        <Field label="Spice level">
          {(id) => (
            <Select
              id={id}
              value={f.spiceLevel}
              onChange={(e) => set({ spiceLevel: Number(e.target.value) })}
            >
              <option value={0}>Not spicy</option>
              <option value={1}>Mild</option>
              <option value={2}>Spicy</option>
              <option value={3}>Very spicy</option>
            </Select>
          )}
        </Field>
        <Field
          label="Photo URL"
          hint="Optional. An https link to the dish photo."
          error={errs.imageUrl}
          className="sm:col-span-2"
        >
          {(id) => (
            <Input
              id={id}
              type="url"
              value={f.imageUrl}
              placeholder="https://…"
              onChange={(e) => set({ imageUrl: e.target.value })}
            />
          )}
        </Field>
        <div className="flex flex-wrap gap-6 sm:col-span-2">
          <label className="flex items-center gap-2 text-sm font-medium">
            <Switch checked={f.isVeg} onChange={(v) => set({ isVeg: v })} label="Vegetarian" /> Vegetarian
          </label>
          <label className="flex items-center gap-2 text-sm font-medium">
            <Switch checked={f.isAvailable} onChange={(v) => set({ isAvailable: v })} label="In stock" /> In
            stock
          </label>
        </div>
        <div className="sm:col-span-2">
          <p className="text-sm font-medium text-stone-700">Allergens</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {ALLERGENS.map((a) => (
              <Chip
                key={a}
                on={f.allergens.includes(a)}
                onClick={() => set({ allergens: toggleIn(f.allergens, a) })}
              >
                {capitalize(a)}
              </Chip>
            ))}
          </div>
        </div>
        <div className="sm:col-span-2">
          <p className="text-sm font-medium text-stone-700">Highlights</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {ITEM_TAGS.map((t) => (
              <Chip key={t} on={f.tags.includes(t)} onClick={() => set({ tags: toggleIn(f.tags, t) })}>
                {capitalize(t.replace('-', ' '))}
              </Chip>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-6 border-t border-stone-100 pt-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="font-semibold">Options</p>
            <p className="text-sm text-stone-500">
              Sizes, spice level, add-ons… Prices are added to the dish price.
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setGroups((gs) => [
                ...gs,
                {
                  name: '',
                  minSelect: 1,
                  maxSelect: 1,
                  options: [{ name: '', priceDelta: '0', isAvailable: true }],
                },
              ])
            }
          >
            <Plus className="size-4" /> Group
          </Button>
        </div>
        <div className="mt-3 space-y-3">
          {groups.map((g, gi) => (
            <div key={gi} className="rounded-xl border border-stone-200 p-3">
              <div className="flex flex-wrap items-end gap-2">
                <Field label="Group name" className="min-w-40 flex-1">
                  {(id) => (
                    <Input
                      id={id}
                      value={g.name}
                      placeholder="e.g. Size"
                      onChange={(e) => setGroup(gi, { name: e.target.value })}
                    />
                  )}
                </Field>
                <Field label="Rule" className="w-56">
                  {(id) => (
                    <Select
                      id={id}
                      value={`${g.minSelect}-${g.maxSelect}`}
                      onChange={(e) => {
                        const [min, max] = e.target.value.split('-').map(Number);
                        setGroup(gi, { minSelect: min!, maxSelect: max! });
                      }}
                    >
                      <option value="1-1">Required, pick one</option>
                      <option value="0-1">Optional, at most one</option>
                      {g.options.length > 1 && (
                        <option value={`0-${g.options.length}`}>Optional, any number</option>
                      )}
                      {g.options.length > 1 && (
                        <option value={`1-${g.options.length}`}>Required, at least one</option>
                      )}
                      {![`1-1`, `0-1`, `0-${g.options.length}`, `1-${g.options.length}`].includes(
                        `${g.minSelect}-${g.maxSelect}`,
                      ) && (
                        <option value={`${g.minSelect}-${g.maxSelect}`}>
                          Pick {g.minSelect}–{g.maxSelect}
                        </option>
                      )}
                    </Select>
                  )}
                </Field>
                <Button
                  size="sm"
                  variant="ghost"
                  className="mb-1 text-red-600"
                  aria-label="Remove group"
                  onClick={() => setGroups((gs) => gs.filter((_, i) => i !== gi))}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
              <ul className="mt-3 space-y-2">
                {g.options.map((o, oi) => (
                  <li key={oi} className="flex items-center gap-2">
                    <Input
                      aria-label="Option name"
                      placeholder="Option"
                      value={o.name}
                      onChange={(e) =>
                        setGroup(gi, {
                          options: g.options.map((x, i) => (i === oi ? { ...x, name: e.target.value } : x)),
                        })
                      }
                    />
                    <Input
                      aria-label="Extra price"
                      className="w-28"
                      inputMode="decimal"
                      placeholder="+0"
                      value={o.priceDelta}
                      onChange={(e) =>
                        setGroup(gi, {
                          options: g.options.map((x, i) =>
                            i === oi ? { ...x, priceDelta: e.target.value.replace(/[^\d.-]/g, '') } : x,
                          ),
                        })
                      }
                    />
                    <Switch
                      checked={o.isAvailable}
                      onChange={(v) =>
                        setGroup(gi, {
                          options: g.options.map((x, i) => (i === oi ? { ...x, isAvailable: v } : x)),
                        })
                      }
                      label={`${o.name || 'Option'} available`}
                    />
                    <button
                      type="button"
                      aria-label="Remove option"
                      disabled={g.options.length === 1}
                      className="grid size-8 place-items-center rounded-lg text-stone-400 hover:bg-stone-100 disabled:opacity-30"
                      onClick={() => {
                        const options = g.options.filter((_, i) => i !== oi);
                        setGroup(gi, {
                          options,
                          maxSelect: Math.min(g.maxSelect, options.length),
                          minSelect: Math.min(g.minSelect, options.length),
                        });
                      }}
                    >
                      <X className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
              <Button
                size="sm"
                variant="ghost"
                className="mt-2"
                onClick={() =>
                  setGroup(gi, { options: [...g.options, { name: '', priceDelta: '0', isAvailable: true }] })
                }
              >
                <Plus className="size-4" /> Option
              </Button>
            </div>
          ))}
        </div>
      </div>
    </Sheet>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        'h-8 rounded-full border px-3 text-sm transition',
        on
          ? 'border-stone-900 bg-stone-900 text-white'
          : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300',
      )}
    >
      {children}
    </button>
  );
}
