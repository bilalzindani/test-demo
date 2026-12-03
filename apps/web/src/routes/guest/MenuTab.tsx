import { useEffect, useMemo, useRef, useState } from 'react';
import { Leaf, Plus, Search } from 'lucide-react';
import { ALLERGENS, type MenuCategoryDto, type MenuItemDto } from '@tableflow/shared';
import { cn, EmptyState } from '../../components/ui';
import { money } from '../../lib/format';
import type { CartLine } from '../../lib/guest-store';
import { Spice, Tags, VegMark, capitalize } from './bits';
import { priceFrom } from './menu-utils';

interface Props {
  categories: MenuCategoryDto[];
  currency: string;
  canOrder: boolean;
  cart: CartLine[];
  onOpenItem: (item: MenuItemDto) => void;
  onQuickAdd: (item: MenuItemDto) => void;
}

export function MenuTab({ categories, currency, canOrder, cart, onOpenItem, onQuickAdd }: Props) {
  const [query, setQuery] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [avoid, setAvoid] = useState<string[]>([]);
  const [showFilters, setShowFilters] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const sectionRefs = useRef(new Map<string, HTMLElement>());
  const navRef = useRef<HTMLDivElement>(null);

  const inCart = useMemo(() => {
    const m = new Map<string, number>();
    cart.forEach((l) => m.set(l.menuItemId, (m.get(l.menuItemId) ?? 0) + l.quantity));
    return m;
  }, [cart]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return categories
      .map((c) => ({
        ...c,
        items: c.items.filter(
          (i) =>
            (!vegOnly || i.isVeg) &&
            !i.allergens.some((a) => avoid.includes(a)) &&
            (!q || i.name.toLowerCase().includes(q) || (i.description ?? '').toLowerCase().includes(q)),
        ),
      }))
      .filter((c) => c.items.length > 0);
  }, [categories, query, vegOnly, avoid]);

  // Scroll-spy: highlight the category whose section is at the top of the viewport.
  useEffect(() => {
    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setActive(visible.target.getAttribute('data-category'));
      },
      { rootMargin: '-120px 0px -60% 0px' },
    );
    sectionRefs.current.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, [filtered]);

  useEffect(() => {
    if (!active) return;
    navRef.current
      ?.querySelector(`[data-nav="${active}"]`)
      ?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [active]);

  const jump = (id: string) => {
    const el = sectionRefs.current.get(id);
    if (el)
      window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 112, behavior: 'smooth' });
  };

  const filterCount = (vegOnly ? 1 : 0) + avoid.length;

  return (
    <div>
      <div className="sticky top-[52px] z-20 border-b border-stone-200/70 bg-stone-50/95 backdrop-blur">
        <div className="flex items-center gap-2 px-4 pt-3">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-stone-400"
              aria-hidden
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search the menu"
              aria-label="Search the menu"
              className="h-10 w-full rounded-xl border border-stone-200 bg-white pr-3 pl-9 text-sm focus:border-stone-400 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            className={cn(
              'h-10 rounded-xl border px-3 text-sm font-medium',
              filterCount
                ? 'border-brand bg-brand/10 text-brand'
                : 'border-stone-200 bg-white text-stone-700',
            )}
          >
            Filters{filterCount ? ` · ${filterCount}` : ''}
          </button>
        </div>
        {showFilters && (
          <div className="space-y-2 px-4 pt-3">
            <button
              type="button"
              aria-pressed={vegOnly}
              onClick={() => setVegOnly((v) => !v)}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm',
                vegOnly ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-stone-200 bg-white',
              )}
            >
              <Leaf className="size-3.5" /> Vegetarian only
            </button>
            <div>
              <p className="mb-1.5 text-xs font-medium text-stone-500">Hide dishes containing</p>
              <div className="flex flex-wrap gap-1.5">
                {ALLERGENS.map((a) => {
                  const on = avoid.includes(a);
                  return (
                    <button
                      key={a}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setAvoid((xs) => (on ? xs.filter((x) => x !== a) : [...xs, a]))}
                      className={cn(
                        'h-7 rounded-full border px-2.5 text-xs',
                        on
                          ? 'border-red-300 bg-red-50 text-red-700 line-through'
                          : 'border-stone-200 bg-white text-stone-700',
                      )}
                    >
                      {capitalize(a)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
        <div ref={navRef} className="scrollbar-none flex gap-1 overflow-x-auto px-4 py-2.5">
          {filtered.map((c) => (
            <button
              key={c.id}
              type="button"
              data-nav={c.id}
              onClick={() => jump(c.id)}
              className={cn(
                'h-8 shrink-0 rounded-full px-3.5 text-sm font-medium transition',
                active === c.id ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-200/60',
              )}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 && (
        <EmptyState icon={<Search className="size-5" />} title="Nothing matches">
          <button
            type="button"
            className="font-medium text-brand underline-offset-2 hover:underline"
            onClick={() => {
              setQuery('');
              setVegOnly(false);
              setAvoid([]);
            }}
          >
            Clear search and filters
          </button>
        </EmptyState>
      )}

      <div className="px-4 pb-32">
        {filtered.map((c) => (
          <section
            key={c.id}
            data-category={c.id}
            ref={(el) => {
              if (el) sectionRefs.current.set(c.id, el);
              else sectionRefs.current.delete(c.id);
            }}
            className="pt-6"
            aria-labelledby={`cat-${c.id}`}
          >
            <h2 id={`cat-${c.id}`} className="font-display text-2xl font-semibold">
              {c.name}
            </h2>
            {c.description && <p className="mt-0.5 text-sm text-stone-500">{c.description}</p>}
            <ul className="mt-3 space-y-3">
              {c.items.map((item) => (
                <MenuItemRow
                  key={item.id}
                  item={item}
                  currency={currency}
                  canOrder={canOrder}
                  count={inCart.get(item.id) ?? 0}
                  onOpen={() => onOpenItem(item)}
                  onQuickAdd={() => onQuickAdd(item)}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

function MenuItemRow({
  item,
  currency,
  canOrder,
  count,
  onOpen,
  onQuickAdd,
}: {
  item: MenuItemDto;
  currency: string;
  canOrder: boolean;
  count: number;
  onOpen: () => void;
  onQuickAdd: () => void;
}) {
  const { amount, varies } = priceFrom(item);
  const soldOut = !item.isAvailable;
  return (
    <li
      className={cn(
        'relative flex gap-3 rounded-2xl border bg-white p-3.5 transition',
        count ? 'border-brand/40 ring-1 ring-brand/20' : 'border-stone-200',
        soldOut && 'opacity-60',
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        className={cn('min-w-0 flex-1 text-left', !item.imageUrl && 'pr-10')}
        aria-label={`${item.name}, ${money(amount, currency)}${soldOut ? ', sold out' : ''}`}
      >
        <span className="flex items-center gap-1.5">
          <span className="font-semibold">{item.name}</span>
          <VegMark veg={item.isVeg} />
          <Spice level={item.spiceLevel} />
        </span>
        {item.description && (
          <span className="mt-0.5 line-clamp-2 block text-sm text-stone-500">{item.description}</span>
        )}
        <span className="mt-2 flex flex-wrap items-center gap-2">
          <span className="tabular text-sm font-semibold">
            {varies && <span className="font-normal text-stone-500">from </span>}
            {money(amount, currency)}
          </span>
          <Tags tags={item.tags} />
        </span>
      </button>
      {item.imageUrl && (
        <img src={item.imageUrl} alt="" loading="lazy" className="size-24 shrink-0 rounded-xl object-cover" />
      )}
      <div className="absolute right-3 bottom-3">
        {soldOut ? (
          <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-medium text-stone-600">
            Sold out
          </span>
        ) : (
          canOrder && (
            <button
              type="button"
              onClick={item.modifierGroups.length ? onOpen : onQuickAdd}
              aria-label={`Add ${item.name}`}
              className="relative grid size-9 place-items-center rounded-full bg-brand text-brand-ink shadow-md transition active:scale-95"
            >
              <Plus className="size-5" />
              {count > 0 && (
                <span className="tabular absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-stone-900 text-[11px] font-semibold text-white ring-2 ring-white">
                  {count}
                </span>
              )}
            </button>
          )
        )}
      </div>
    </li>
  );
}
