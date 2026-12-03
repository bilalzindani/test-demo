import { Link } from 'react-router';

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <p className="font-display text-6xl font-semibold text-stone-300">404</p>
        <p className="mt-3 text-lg font-medium">This page does not exist.</p>
        <p className="mt-1 text-sm text-stone-500">
          If you scanned a table QR code, ask a member of staff for help.
        </p>
        <Link
          to="/"
          className="mt-6 inline-flex h-10 items-center rounded-xl bg-stone-900 px-4 text-sm font-medium text-white"
        >
          Go home
        </Link>
      </div>
    </main>
  );
}
