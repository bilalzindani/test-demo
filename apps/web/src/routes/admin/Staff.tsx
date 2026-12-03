import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Pencil, Plus } from 'lucide-react';
import { canManageRole, ROLE_LABELS, ROLES, type Role, type StaffUserDto } from '@tableflow/shared';
import {
  Badge,
  Button,
  Card,
  ErrorNotice,
  Field,
  Input,
  PageSpinner,
  Select,
  Sheet,
  Switch,
} from '../../components/ui';
import { useToast } from '../../components/toast';
import { errorMessage, fieldErrors, request } from '../../lib/api';
import { ago } from '../../lib/format';
import { useNow } from '../../lib/hooks';
import { useStaff } from '../../lib/staff';
import { PageHeader } from './common';

const ROLE_HELP: Record<Role, string> = {
  OWNER: 'Everything, including settings and the audit log',
  MANAGER: 'Menu, tables, staff, reports and force-closing tables',
  KITCHEN: 'Kitchen display and sold-out board',
  WAITER: 'Floor view, guest requests and taking payment',
  CASHIER: 'Floor view and taking payment',
};

export default function Staff() {
  const { user: me } = useStaff();
  const now = useNow(60_000);
  const [editing, setEditing] = useState<StaffUserDto | 'new' | null>(null);
  const [resetting, setResetting] = useState<StaffUserDto | null>(null);
  const staff = useQuery({
    queryKey: ['staff'],
    queryFn: () => request<{ staff: StaffUserDto[] }>('/admin/staff'),
  });

  return (
    <>
      <PageHeader
        title="Staff"
        description="Everyone signs in with their own account, so every action in the audit log has a name on it."
        actions={
          <Button onClick={() => setEditing('new')}>
            <Plus className="size-4" /> Add staff
          </Button>
        }
      />
      {staff.isPending && <PageSpinner />}
      {staff.isError && (
        <ErrorNotice message={errorMessage(staff.error)} onRetry={() => void staff.refetch()} />
      )}
      {staff.data && (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-stone-200 text-left text-xs text-stone-500 uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="px-4 py-3 font-medium">Last sign-in</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {staff.data.staff.map((s) => {
                const manageable = canManageRole(me.role, s.role) && s.id !== me.id;
                return (
                  <tr key={s.id} className={s.isActive ? '' : 'text-stone-400'}>
                    <td className="px-4 py-3">
                      <p className="font-medium">
                        {s.name}{' '}
                        {s.id === me.id && <span className="text-xs font-normal text-stone-400">(you)</span>}
                      </p>
                      <p className="text-xs text-stone-500">{s.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={s.role === 'OWNER' ? 'dark' : s.role === 'MANAGER' ? 'violet' : 'neutral'}>
                        {ROLE_LABELS[s.role]}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-stone-500">
                      {s.lastLoginAt ? ago(s.lastLoginAt, now) : 'Never'}
                    </td>
                    <td className="px-4 py-3">
                      {s.isActive ? <Badge tone="green">Active</Badge> : <Badge>Deactivated</Badge>}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {manageable && (
                        <>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setResetting(s)}
                            aria-label={`Reset password for ${s.name}`}
                          >
                            <KeyRound className="size-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setEditing(s)}
                            aria-label={`Edit ${s.name}`}
                          >
                            <Pencil className="size-4" />
                          </Button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
      {editing && <StaffForm user={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {resetting && <ResetPassword user={resetting} onClose={() => setResetting(null)} />}
    </>
  );
}

function StaffForm({ user, onClose }: { user: StaffUserDto | null; onClose: () => void }) {
  const { user: me } = useStaff();
  const qc = useQueryClient();
  const toast = useToast();
  const [f, setF] = useState({
    name: user?.name ?? '',
    email: user?.email ?? '',
    role: user?.role ?? ('WAITER' as Role),
    password: '',
    isActive: user?.isActive ?? true,
  });
  const roles = ROLES.filter((r) => canManageRole(me.role, r));
  const save = useMutation({
    mutationFn: () =>
      user
        ? request(`/admin/staff/${user.id}`, {
            method: 'PATCH',
            body: { name: f.name, role: f.role, isActive: f.isActive },
          })
        : request('/admin/staff', {
            body: { name: f.name, email: f.email, role: f.role, password: f.password },
          }),
    onSuccess: () => {
      toast.success(user ? 'Saved' : `${f.name} can now sign in`);
      void qc.invalidateQueries({ queryKey: ['staff'] });
      onClose();
    },
  });
  const errs = fieldErrors(save.error);
  return (
    <Sheet
      open
      onClose={onClose}
      bottom={false}
      title={user ? `Edit ${user.name}` : 'Add a staff member'}
      footer={
        <div className="flex justify-end pb-1">
          <Button variant="dark" loading={save.isPending} onClick={() => save.mutate()}>
            {user ? 'Save' : 'Create account'}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label="Full name" error={errs.name}>
          {(id) => <Input id={id} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}
        </Field>
        {!user && (
          <>
            <Field label="Email" error={errs.email}>
              {(id) => (
                <Input
                  id={id}
                  type="email"
                  autoComplete="off"
                  value={f.email}
                  onChange={(e) => setF({ ...f, email: e.target.value })}
                />
              )}
            </Field>
            <Field
              label="Temporary password"
              hint="At least 10 characters. Share it privately; they can’t change it yet, so reset it if it leaks."
              error={errs.password}
            >
              {(id) => (
                <Input
                  id={id}
                  type="text"
                  autoComplete="new-password"
                  value={f.password}
                  onChange={(e) => setF({ ...f, password: e.target.value })}
                />
              )}
            </Field>
          </>
        )}
        <Field label="Role" hint={ROLE_HELP[f.role]} error={errs.role}>
          {(id) => (
            <Select id={id} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>
              {roles.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {user && (
          <label className="flex items-center justify-between gap-3 text-sm font-medium">
            Can sign in
            <Switch checked={f.isActive} onChange={(v) => setF({ ...f, isActive: v })} label="Active" />
          </label>
        )}
        {user && !f.isActive && (
          <p className="text-xs text-stone-500">Deactivating signs them out everywhere immediately.</p>
        )}
        {save.isError && !Object.keys(errs).length && (
          <p className="text-sm text-red-600">{errorMessage(save.error)}</p>
        )}
      </div>
    </Sheet>
  );
}

function ResetPassword({ user, onClose }: { user: StaffUserDto; onClose: () => void }) {
  const toast = useToast();
  const [password, setPassword] = useState('');
  const reset = useMutation({
    mutationFn: () => request(`/admin/staff/${user.id}/reset-password`, { body: { password } }),
    onSuccess: () => {
      toast.success(`Password reset. ${user.name} has been signed out of all devices.`);
      onClose();
    },
  });
  const errs = fieldErrors(reset.error);
  return (
    <Sheet
      open
      onClose={onClose}
      bottom={false}
      title={`Reset password for ${user.name}`}
      footer={
        <div className="flex justify-end pb-1">
          <Button
            variant="dark"
            loading={reset.isPending}
            disabled={password.length < 10}
            onClick={() => reset.mutate()}
          >
            Reset password
          </Button>
        </div>
      }
    >
      <Field
        label="New password"
        hint="At least 10 characters."
        error={errs.password ?? (reset.isError && !errs.password ? errorMessage(reset.error) : undefined)}
      >
        {(id) => (
          <Input
            id={id}
            type="text"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        )}
      </Field>
    </Sheet>
  );
}
