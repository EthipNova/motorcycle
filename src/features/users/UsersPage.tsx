import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Ban, KeyRound, Plus, RotateCcw, Shield } from 'lucide-react';
import { toast } from 'sonner';
import { ROLE_LABELS } from '@/config/permissions';
import { usePortalUser } from '@/hooks/useAuth';
import { formatDateTime, isValidEthiopianPhone } from '@/lib/format';
import { isPasswordStrong } from '@/lib/password';
import { services } from '@/services';
import type { SafeUser, UserRole } from '@/types';
import { PageHeader } from '@/components/common/PageHeader';
import { ReasonDialog } from '@/components/common/ReasonDialog';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataTable } from '@/components/data-display/DataTable';
import { PasswordStrengthMeter } from '@/components/forms/PasswordStrengthMeter';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const ALL_ROLES: UserRole[] = ['owner', 'manager', 'sales', 'cashier', 'storekeeper'];

export default function UsersPage() {
  const actor = usePortalUser();
  const qc = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '',
    email: '',
    username: '',
    phone: '+251',
    role: 'sales' as UserRole,
    password: '',
  });

  const [roleTarget, setRoleTarget] = useState<SafeUser | null>(null);
  const [nextRole, setNextRole] = useState<UserRole>('sales');

  const [pwTarget, setPwTarget] = useState<SafeUser | null>(null);
  const [nextPw, setNextPw] = useState('');

  const [toggleTarget, setToggleTarget] = useState<{
    user: SafeUser;
    action: 'deactivate' | 'reactivate';
  } | null>(null);

  const { data: users = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['users', actor.id],
    queryFn: () => services.users.list(actor),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['users'] });
    qc.invalidateQueries({ queryKey: ['audit-logs'] });
  };

  const createMut = useMutation({
    mutationFn: () => {
      if (!isValidEthiopianPhone(createForm.phone)) {
        throw new Error('Enter a valid +251 phone number.');
      }
      if (!isPasswordStrong(createForm.password)) {
        throw new Error('Temporary password must be Strong or Very Strong.');
      }
      return services.users.create(actor, createForm);
    },
    onSuccess: (u) => {
      invalidate();
      setCreateOpen(false);
      setCreateForm({
        name: '',
        email: '',
        username: '',
        phone: '+251',
        role: 'sales',
        password: '',
      });
      toast.success(`Staff account created for ${u.name}.`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Unable to create user.'),
  });

  const roleMut = useMutation({
    mutationFn: () => services.users.updateRole(actor, roleTarget!.id, nextRole, 'Owner updated role'),
    onSuccess: () => {
      invalidate();
      setRoleTarget(null);
      toast.success('Role updated.');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Role update blocked.'),
  });

  const pwMut = useMutation({
    mutationFn: () => services.users.resetPassword(actor, pwTarget!.id, nextPw),
    onSuccess: () => {
      invalidate();
      setPwTarget(null);
      setNextPw('');
      toast.success('Password reset successfully.');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Password reset failed.'),
  });

  const toggleMut = useMutation({
    mutationFn: ({ id, action, reason }: { id: string; action: 'deactivate' | 'reactivate'; reason: string }) =>
      action === 'deactivate'
        ? services.users.deactivate(actor, id, reason)
        : services.users.reactivate(actor, id, reason),
    onSuccess: () => {
      invalidate();
      setToggleTarget(null);
      toast.success('User status updated.');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Action blocked.'),
  });

  const columns: ColumnDef<SafeUser, unknown>[] = [
    {
      id: 'user',
      header: 'Staff Member',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold">{row.original.name}</p>
          <p className="text-xs text-muted-foreground">
            {row.original.email} · @{row.original.username}
          </p>
        </div>
      ),
    },
    {
      accessorKey: 'phone',
      header: 'Phone',
      cell: ({ row }) => <span className="text-xs">{row.original.phone}</span>,
    },
    {
      accessorKey: 'role',
      header: 'Role',
      cell: ({ row }) => <Badge variant="ember">{ROLE_LABELS[row.original.role]}</Badge>,
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => (
        <StatusBadge
          status={row.original.status === 'active' ? 'Active' : 'Deactivated'}
        />
      ),
    },
    {
      accessorKey: 'last_login_at',
      header: 'Last Login',
      cell: ({ row }) => (
        <span className="text-xs text-muted-foreground">
          {formatDateTime(row.original.last_login_at)}
        </span>
      ),
    },
    {
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1.5">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setRoleTarget(row.original);
              setNextRole(row.original.role);
            }}
          >
            <Shield className="h-3.5 w-3.5" />
            Role
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setPwTarget(row.original);
              setNextPw('');
            }}
          >
            <KeyRound className="h-3.5 w-3.5" />
            Reset PW
          </Button>
          {row.original.status === 'active' ? (
            <Button
              size="sm"
              variant="ghost"
              className="text-danger hover:text-danger"
              onClick={() =>
                setToggleTarget({ user: row.original, action: 'deactivate' })
              }
            >
              <Ban className="h-3.5 w-3.5" />
              Deactivate
            </Button>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                setToggleTarget({ user: row.original, action: 'reactivate' })
              }
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reactivate
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Staff Users & Roles"
        description="Owner-only access control. Every staff member has an individual account; the last active Owner cannot be deactivated."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            New Staff User
          </Button>
        }
      />

      <DataTable
        columns={columns}
        data={users}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => refetch()}
      />

      {/* Create User Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Create Staff Account</DialogTitle>
            <DialogDescription>
              Create an individual staff login with a strong temporary password.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createMut.mutate();
            }}
            className="space-y-3"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="cu-name">Full Name *</Label>
                <Input
                  id="cu-name"
                  value={createForm.name}
                  onChange={(e) => setCreateForm((p) => ({ ...p, name: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cu-role">Role *</Label>
                <Select
                  value={createForm.role}
                  onValueChange={(v) => setCreateForm((p) => ({ ...p, role: v as UserRole }))}
                >
                  <SelectTrigger id="cu-role">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ALL_ROLES.map((r) => (
                      <SelectItem key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="cu-email">Email *</Label>
                <Input
                  id="cu-email"
                  type="email"
                  value={createForm.email}
                  onChange={(e) => setCreateForm((p) => ({ ...p, email: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cu-username">Username *</Label>
                <Input
                  id="cu-username"
                  value={createForm.username}
                  onChange={(e) => setCreateForm((p) => ({ ...p, username: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="cu-phone">Phone (+251) *</Label>
                <Input
                  id="cu-phone"
                  value={createForm.phone}
                  onChange={(e) => setCreateForm((p) => ({ ...p, phone: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="cu-pw">Temporary Password *</Label>
                <Input
                  id="cu-pw"
                  type="password"
                  value={createForm.password}
                  onChange={(e) => setCreateForm((p) => ({ ...p, password: e.target.value }))}
                  required
                />
              </div>
            </div>

            <PasswordStrengthMeter password={createForm.password} />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!isPasswordStrong(createForm.password) || createMut.isPending}
              >
                {createMut.isPending ? 'Creating...' : 'Create User'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Role Dialog */}
      <Dialog open={Boolean(roleTarget)} onOpenChange={(o) => !o && setRoleTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Edit Role — {roleTarget?.name}</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              roleMut.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label>Assigned Role</Label>
              <Select value={nextRole} onValueChange={(v) => setNextRole(v as UserRole)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ALL_ROLES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRoleTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={roleMut.isPending}>
                Update Role
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Reset Password Dialog */}
      <Dialog open={Boolean(pwTarget)} onOpenChange={(o) => !o && setPwTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reset Password — {pwTarget?.name}</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              pwMut.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label>New Temporary Password *</Label>
              <Input
                type="password"
                value={nextPw}
                onChange={(e) => setNextPw(e.target.value)}
                required
              />
            </div>
            <PasswordStrengthMeter password={nextPw} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPwTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!isPasswordStrong(nextPw) || pwMut.isPending}>
                Reset Password
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Deactivate / Reactivate Dialog */}
      <ReasonDialog
        open={Boolean(toggleTarget)}
        onOpenChange={(o) => !o && setToggleTarget(null)}
        title={
          toggleTarget?.action === 'deactivate'
            ? `Deactivate ${toggleTarget.user.name}`
            : `Reactivate ${toggleTarget?.user.name ?? ''}`
        }
        description="Accounts are deactivated with an audit reason rather than deleted."
        confirmLabel={toggleTarget?.action === 'deactivate' ? 'Deactivate' : 'Reactivate'}
        confirmVariant={toggleTarget?.action === 'deactivate' ? 'destructive' : 'default'}
        isLoading={toggleMut.isPending}
        onConfirm={async (reason) => {
          if (!toggleTarget) return;
          await toggleMut.mutateAsync({
            id: toggleTarget.user.id,
            action: toggleTarget.action,
            reason,
          });
        }}
      />
    </div>
  );
}
