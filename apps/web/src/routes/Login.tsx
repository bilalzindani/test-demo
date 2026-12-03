import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { homePathFor, type MeResponse } from '@tableflow/shared';
import { errorMessage, request } from '../lib/api';
import { useMe } from '../lib/staff';
import { useDocumentTitle } from '../lib/hooks';
import { Button, Field, Input } from '../components/ui';
import { Logo } from '../components/Logo';

/** Only same-app paths are honoured, so ?next= cannot bounce a signed-in user to another site. */
function safeNext(next: string | null): string | null {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : null;
}

export default function Login() {
  useDocumentTitle('Staff sign in · TableFlow');
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const navigate = useNavigate();
  const qc = useQueryClient();
  const me = useMe();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const login = useMutation({
    mutationFn: () => request<MeResponse>('/auth/login', { body: { email: email.trim(), password } }),
    onSuccess: (data) => {
      qc.setQueryData(['me'], data);
      navigate(next ?? homePathFor(data.user.role), { replace: true });
    },
  });

  if (me.data && !login.isPending) return <Navigate to={next ?? homePathFor(me.data.user.role)} replace />;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    login.mutate();
  };

  return (
    <main className="grid min-h-dvh place-items-center bg-stone-100 p-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <Logo />
        </div>
        <form
          onSubmit={submit}
          className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm"
          noValidate
        >
          <h1 className="text-xl font-semibold">Staff sign in</h1>
          <p className="mt-1 text-sm text-stone-500">Kitchen, floor and management in one place.</p>
          <div className="mt-6 space-y-4">
            <Field label="Email">
              {(id) => (
                <Input
                  id={id}
                  type="email"
                  autoComplete="username"
                  inputMode="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              )}
            </Field>
            <Field label="Password">
              {(id) => (
                <Input
                  id={id}
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              )}
            </Field>
          </div>
          {login.isError && (
            <p role="alert" className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
              {errorMessage(login.error)}
            </p>
          )}
          <Button
            type="submit"
            size="lg"
            block
            className="mt-6"
            loading={login.isPending}
            disabled={!email || !password}
          >
            Sign in
          </Button>
        </form>
        <p className="mt-6 text-center text-xs text-stone-500">
          Guests don’t need an account: just scan the QR code on your table.
        </p>
      </div>
    </main>
  );
}
