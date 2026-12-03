import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BellRing,
  ChartColumnBig,
  ChefHat,
  CreditCard,
  MessageCircleHeart,
  QrCode,
  ShieldCheck,
  Smartphone,
  Split,
  Star,
  Timer,
} from 'lucide-react';
import { ROLE_LABELS, type Role } from '@tableflow/shared';
import { request } from '../lib/api';
import { useDocumentTitle } from '../lib/hooks';
import { Logo } from '../components/Logo';

interface DemoInfo {
  restaurant: { name: string; tagline: string | null; slug: string };
  tables: { label: string; area: string | null; qrToken: string }[];
  logins: { role: Role; email: string; name: string }[];
}

const FEATURES = [
  {
    icon: QrCode,
    title: 'Scan and order',
    body: 'A QR on every table opens the live menu. No app, no sign-up, no waiting for a waiter to bring a card.',
  },
  {
    icon: ChefHat,
    title: 'Kitchen display',
    body: 'Orders land on the kitchen screen instantly, split by station. The chef accepts with an ETA the guest can see.',
  },
  {
    icon: BellRing,
    title: 'Call the waiter',
    body: 'Water, the bill or a waiter in one tap. Requests queue on the floor screen until someone picks them up.',
  },
  {
    icon: Split,
    title: 'Shared tab, split bill',
    body: 'Friends order from their own phones onto one table tab, then split equally or pay their share.',
  },
  {
    icon: CreditCard,
    title: 'Pay at the table',
    body: 'Card payments through Stripe Checkout, or cash and counter payments confirmed by staff.',
  },
  {
    icon: MessageCircleHeart,
    title: 'Reviews that help',
    body: 'Every guest is invited to review. Low ratings alert the manager on WhatsApp while the guest is still there.',
  },
  {
    icon: ChartColumnBig,
    title: 'Owner dashboard',
    body: 'Revenue, best sellers, peak hours, prep times and ratings, plus a daily report on WhatsApp at closing.',
  },
  {
    icon: Timer,
    title: 'Menus that keep time',
    body: 'Breakfast disappears at noon, sold-out dishes vanish from every phone the moment the kitchen flags them.',
  },
  {
    icon: ShieldCheck,
    title: 'Built to run a business',
    body: 'Role-based staff access, audit log, idempotent orders, verified payment webhooks and rotating QR codes.',
  },
];

export default function Landing() {
  useDocumentTitle('TableFlow · QR ordering for restaurants');
  const demo = useQuery({
    queryKey: ['demo'],
    queryFn: () => request<DemoInfo>('/public/demo'),
    retry: false,
    staleTime: Infinity,
  });

  return (
    <div className="min-h-dvh bg-stone-50">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Logo />
        <Link
          to="/login"
          className="inline-flex h-9 items-center rounded-xl px-3 text-sm font-medium text-stone-700 hover:bg-stone-200/60"
        >
          Staff sign in
        </Link>
      </header>

      <section className="mx-auto max-w-6xl px-5 pt-10 pb-16 sm:pt-20">
        <div className="max-w-3xl">
          <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-xs font-medium text-stone-600 ring-1 ring-stone-200">
            <Smartphone className="size-3.5" /> From the QR code to the owner’s dashboard
          </p>
          <h1 className="mt-5 font-display text-5xl leading-[1.05] font-semibold tracking-tight text-balance sm:text-6xl">
            Every table, <span className="text-orange-700">one flow.</span>
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-pretty text-stone-600">
            Guests scan, order and pay from their phones. The kitchen sees tickets the second they are placed,
            waiters get pinged when a table needs them, and owners get the numbers every night.
          </p>
        </div>

        {demo.data && (
          <div className="mt-12 overflow-hidden rounded-3xl bg-stone-900 text-stone-100 shadow-xl">
            <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-[1.2fr_1fr]">
              <div>
                <p className="text-xs font-semibold tracking-widest text-orange-400 uppercase">Live demo</p>
                <h2 className="mt-2 font-display text-3xl font-semibold">{demo.data.restaurant.name}</h2>
                {demo.data.restaurant.tagline && (
                  <p className="mt-1 text-stone-400">{demo.data.restaurant.tagline}</p>
                )}
                <p className="mt-6 text-sm text-stone-300">
                  Pick a table to sit at. Each one is what a guest sees after scanning its QR code.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {demo.data.tables.map((t) => (
                    <Link
                      key={t.qrToken}
                      to={`/t/${t.qrToken}`}
                      className="group inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-medium ring-1 ring-white/10 transition hover:bg-white hover:text-stone-900"
                    >
                      Table {t.label}
                      {t.area && (
                        <span className="text-xs text-stone-400 group-hover:text-stone-500">{t.area}</span>
                      )}
                    </Link>
                  ))}
                </div>
                <p className="mt-6 text-sm text-stone-400">
                  Tip: open the kitchen display in a second window, place an order, and watch it arrive.
                </p>
              </div>
              {demo.data.logins.length > 0 && (
                <div className="rounded-2xl bg-white/5 p-5 ring-1 ring-white/10">
                  <p className="text-sm font-medium">Staff logins</p>
                  <p className="mt-1 text-xs text-stone-400">
                    Password: the deployment’s <code className="rounded bg-white/10 px-1">SEED_PASSWORD</code>{' '}
                    (default <code className="rounded bg-white/10 px-1">ember-demo-2026</code>)
                  </p>
                  <ul className="mt-4 divide-y divide-white/10 text-sm">
                    {demo.data.logins.map((l) => (
                      <li key={l.email} className="flex items-center justify-between gap-3 py-2">
                        <span className="w-20 shrink-0 text-stone-400">{ROLE_LABELS[l.role]}</span>
                        <span className="min-w-0 flex-1 truncate font-mono text-xs text-stone-200">
                          {l.email}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <Link
                    to="/login"
                    className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-orange-300 hover:text-orange-200"
                  >
                    Sign in <ArrowRight className="size-4" />
                  </Link>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      <section className="border-t border-stone-200 bg-white">
        <div className="mx-auto max-w-6xl px-5 py-16">
          <h2 className="font-display text-3xl font-semibold tracking-tight">What it does</h2>
          <div className="mt-10 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title}>
                <f.icon className="size-6 text-orange-700" aria-hidden />
                <h3 className="mt-3 font-semibold">{f.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-stone-600">{f.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-8 text-sm text-stone-500">
        <Logo className="opacity-70" />
        <span className="inline-flex items-center gap-1">
          <Star className="size-3.5" aria-hidden /> Made for restaurants that would rather cook than chase
          paperwork.
        </span>
      </footer>
    </div>
  );
}
