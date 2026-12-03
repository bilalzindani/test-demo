import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { CircleCheck, CircleX, Hourglass } from 'lucide-react';
import type { PaymentDto } from '@tableflow/shared';
import { Spinner } from '../../components/ui';
import { request } from '../../lib/api';
import { lastTable, loadGuestAuth } from '../../lib/guest-store';
import { useDocumentTitle } from '../../lib/hooks';

type State = 'checking' | 'succeeded' | 'failed' | 'cancelled' | 'slow' | 'unknown';

/**
 * Stripe sends the guest back here. The redirect itself proves nothing: we wait for the
 * signature-verified webhook to mark the payment, by polling its status.
 */
export default function PayReturn() {
  useDocumentTitle('Payment');
  const [params] = useSearchParams();
  const paymentId = params.get('payment');
  const qrToken = lastTable();
  const token = qrToken ? loadGuestAuth(qrToken)?.token : null;
  const [state, setState] = useState<State>(params.get('cancelled') ? 'cancelled' : 'checking');
  const back = qrToken ? `/t/${qrToken}?tab=bill` : '/';

  useEffect(() => {
    if (state !== 'checking') return;
    if (!paymentId || !token) {
      setState('unknown');
      return;
    }
    let stopped = false;
    const started = Date.now();
    const tick = async () => {
      try {
        const { payment } = await request<{ payment: PaymentDto }>(`/guest/payments/${paymentId}`, { token });
        if (stopped) return;
        if (payment.status === 'SUCCEEDED') return setState('succeeded');
        if (payment.status === 'FAILED' || payment.status === 'CANCELLED') return setState('failed');
      } catch {
        /* keep polling through blips */
      }
      if (Date.now() - started > 45_000) return setState('slow');
      setTimeout(() => !stopped && void tick(), 1500);
    };
    void tick();
    return () => {
      stopped = true;
    };
  }, [state, paymentId, token]);

  const content = {
    checking: {
      icon: <Spinner />,
      title: 'Confirming your payment…',
      body: 'This usually takes a few seconds.',
    },
    succeeded: {
      icon: <CircleCheck className="size-12 text-emerald-600" />,
      title: 'Payment received',
      body: 'Thank you! Your table’s bill has been updated.',
    },
    failed: {
      icon: <CircleX className="size-12 text-red-600" />,
      title: 'Payment didn’t go through',
      body: 'You have not been charged. You can try again or pay the waiter.',
    },
    cancelled: {
      icon: <CircleX className="size-12 text-stone-400" />,
      title: 'Payment cancelled',
      body: 'No problem: nothing was charged.',
    },
    slow: {
      icon: <Hourglass className="size-12 text-amber-500" />,
      title: 'Still confirming',
      body: 'Your bank is taking a little longer. The bill updates by itself as soon as it’s confirmed.',
    },
    unknown: {
      icon: <Hourglass className="size-12 text-stone-400" />,
      title: 'Back to your table',
      body: 'Open your table to see the latest bill.',
    },
  }[state];

  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div className="flex max-w-sm flex-col items-center">
        {content.icon}
        <h1 className="mt-4 font-display text-2xl font-semibold">{content.title}</h1>
        <p className="mt-2 text-sm text-stone-600">{content.body}</p>
        {state !== 'checking' && (
          <Link
            to={back}
            className="mt-6 inline-flex h-12 items-center rounded-xl bg-stone-900 px-6 font-medium text-white"
          >
            Back to the bill
          </Link>
        )}
      </div>
    </main>
  );
}
