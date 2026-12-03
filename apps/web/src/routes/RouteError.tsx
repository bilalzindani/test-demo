import { isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { Button } from '../components/ui';

export function RouteError() {
  const err = useRouteError();
  // A new deploy replaced the chunk this tab was about to load: a reload picks up the new build.
  const staleChunk =
    err instanceof Error && /dynamically imported module|Importing a module script failed/i.test(err.message);
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="max-w-sm text-center">
        <p className="font-display text-3xl font-semibold">
          {staleChunk
            ? 'A new version is available'
            : isRouteErrorResponse(err) && err.status === 404
              ? 'Page not found'
              : 'Something went wrong'}
        </p>
        <p className="mt-2 text-sm text-stone-500">
          {staleChunk
            ? 'Reload to get the latest version.'
            : 'Please reload the page. If it keeps happening, let a member of staff know.'}
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <Button onClick={() => window.location.reload()}>Reload</Button>
          <Link
            to="/"
            className="inline-flex h-10 items-center rounded-xl px-4 text-sm font-medium text-stone-700 hover:bg-stone-100"
          >
            Home
          </Link>
        </div>
      </div>
    </main>
  );
}
