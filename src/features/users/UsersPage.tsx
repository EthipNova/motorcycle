import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Ban, KeyRound, Pencil, Plus, RotateCcw, Search, Shield } from 'lucide-react';
import { toast } from 'sonner';
import { isUsersSupabaseEnabled } from '@/config/app';
import { ROLE_LABELS } from '@/config/permissions';
import { usePortalUser } from '@/hooks/useAuth';
import { formatDateTime, isValidEthiopianPhone } from '@/lib/format';
import { getPasswordValidationError, isPasswordStrong } from '@/lib/password';
import { services } from '@/services';
import { ServiceError } from '@/services/mock/store';
import type { SafeUser, UserRole } from '@/types';
import { PageHeader } from '@/components/common/PageHeader';
import { ReasonDialog } from '@/components/common/ReasonDialog';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataTable } from '@/components/data-display/DataTable';
import { PasswordStrengthMeter } from '@/components/forms/PasswordStrengthMeter';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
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
const PAGE_SIZE = 15;

export default function UsersPage() {
  const actor = usePortalUser();
  const qc = useQueryClient();
  const isSupabase = isUsersSupabaseEnabled();

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'deactivated'>('all');
  const [pageIndex, setPageIndex] = useState(0);

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '',
    email: '',
    username: '',
    phone: '+251',
    role: 'sales' as UserRole,
    password: '',
  });
  const [createFieldErrors, setCreateFieldErrors] = useState<Record<string, string>>({});
  const [createFormError, setCreateFormError] = useState<string | null>(null);

  const [editTarget, setEditTarget] = useState<SafeUser | null>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    phone: '',
    role: 'sales' as UserRole,
  });
  const [editFieldErrors, setEditFieldErrors] = useState<Record<string, string>>({});
  const [editFormError, setEditFormError] = useState<string | null>(null);

  const [pwTarget, setPwTarget] = useState<SafeUser | null>(null);
  const [nextPw, setNextPw] = useState('');
  const [pwError, setPwError] = useState<string | null>(null);

  const [toggleTarget, setToggleTarget] = useState<{
    user: SafeUser;
    action: 'deactivate' | 'reactivate';
  } | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['users', 'paged', actor.id, search.trim(), roleFilter, statusFilter, pageIndex],
    queryFn: () =>
      services.users.listPaged(actor, {
        search: search.trim() || undefined,
        role: roleFilter === 'all' ? undefined : (roleFilter as UserRole),
        status: statusFilter,
        page: pageIndex,
        pageSize: PAGE_SIZE,
      }),
  });

  const users = data?.items ?? [];
  const totalCount = data?.totalCount ?? 0;

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['users'] });
    qc.invalidateQueries({ queryKey: ['audit-logs'] });
    qc.invalidateQueries({ queryKey: ['sale-reps'] });
  };

  const resetCreateDialog = () => {
    setCreateForm({
      name: '',
      email: '',
      username: '',
      phone: '+251',
      role: 'sales',
      password: '',
    });
    setCreateFieldErrors({});
    setCreateFormError(null);
  };

  const resetPwDialog = () => {
    setPwTarget(null);
    setNextPw('');
    setPwError(null);
  };

  const createMut = useMutation({
    mutationFn: () => {
      const nextErrors: Record<string, string> = {};
      if (!createForm.name.trim()) {
        nextErrors.full_name = 'Full name is required.';
      }
      if (!createForm.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(createForm.email.trim())) {
        nextErrors.email = 'Enter a valid email address.';
      }
      if (!isSupabase && !createForm.username.trim()) {
        nextErrors.username = 'Username is required.';
      }
      if (!isValidEthiopianPhone(createForm.phone)) {
        nextErrors.phone = 'Enter a valid +251 phone number.';
      }
      const passwordValidation = getPasswordValidationError(createForm.password);
      if (passwordValidation) {
        nextErrors.password = passwordValidation;
      }
      if (Object.keys(nextErrors).length > 0) {
        setCreateFieldErrors(nextErrors);
        throw new ServiceError('Please fix the highlighted fields.', 400);
      }

      return services.users.create(actor, {
        name: createForm.name.trim(),
        email: createForm.email.trim(),
        ...(isSupabase ? {} : { username: createForm.username.trim() }),
        phone: createForm.phone,
        role: createForm.role,
        password: createForm.password,
      });
    },
    onSuccess: (u) => {
      invalidate();
      setCreateOpen(false);
      resetCreateDialog();
      toast.success(`Staff account created for ${u.name}.`);
    },
    onError: (err) => {
      if (err instanceof ServiceError && err.field) {
        setCreateFieldErrors({ [err.field]: err.message });
        setCreateFormError(null);
      } else if (err instanceof Error && err.message !== 'Please fix the highlighted fields.') {
        setCreateFormError(err.message);
        toast.error(err.message);
      }
    },
  });

  const editMut = useMutation({
    mutationFn: () => {
      if (!editTarget) throw new Error('No user selected.');
      const nextErrors: Record<string, string> = {};
      if (!editForm.name.trim()) {
        nextErrors.full_name = 'Full name is required.';
      }
      if (!isValidEthiopianPhone(editForm.phone)) {
        nextErrors.phone = 'Enter a valid +251 phone number.';
      }
      if (Object.keys(nextErrors).length > 0) {
        setEditFieldErrors(nextErrors);
        throw new ServiceError('Please fix the highlighted fields.', 400);
      }
      return services.users.updateUser(actor, editTarget.id, {
        name: editForm.name.trim(),
        phone: editForm.phone,
        role: editTarget.id === actor.id ? editTarget.role : editForm.role,
      });
    },
    onSuccess: () => {
      invalidate();
      setEditTarget(null);
      setEditFieldErrors({});
      setEditFormError(null);
      toast.success('User account updated.');
    },
    onError: (err) => {
      if (err instanceof ServiceError && err.field) {
        setEditFieldErrors({ [err.field]: err.message });
        setEditFormError(null);
      } else if (err instanceof Error && err.message !== 'Please fix the highlighted fields.') {
        setEditFormError(err.message);
        toast.error(err.message);
      }
    },
  });

  const pwMut = useMutation({
    mutationFn: () => {
      const errMsg = getPasswordValidationError(nextPw);
      if (errMsg) {
        setPwError(errMsg);
        throw new ServiceError(errMsg, 400, '23514', 'password');
      }
      return services.users.resetPassword(actor, pwTarget!.id, nextPw);
    },
    onSuccess: (res) => {
      invalidate();
      resetPwDialog();
      if (res && res.audit_logged === false) {
        toast.warning('Password changed, but the audit entry could not be saved.');
      } else {
        toast.success('Password reset successfully.');
      }
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Password reset failed.';
      setPwError(msg);
      toast.error(msg);
    },
  });

  const toggleMut = useMutation({
    mutationFn: ({
      id,
      action,
      reason,
    }: {
      id: string;
      action: 'deactivate' | 'reactivate';
      reason: string;
    }) =>
      action === 'deactivate'
        ? services.users.deactivate(actor, id, reason)
        : services.users.reactivate(actor, id, reason || undefined),
    onSuccess: () => {
      invalidate();
      setToggleTarget(null);
      toast.success('User status updated.');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Action blocked.'),
  });

  const openEditDialog = (user: SafeUser) => {
    setEditTarget(user);
    setEditForm({
      name: user.name,
      phone: user.phone || '+251',
      role: user.role,
    });
    setEditFieldErrors({});
    setEditFormError(null);
  };

  const renderActions = (user: SafeUser) => {
    const isSelf = user.id === actor.id;
    return (
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant="outline" onClick={() => openEditDialog(user)}>
          {isSupabase ? <Pencil className="h-3.5 w-3.5" /> : <Shield className="h-3.5 w-3.5" />}
          {isSupabase ? 'Edit' : 'Role'}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setPwTarget(user);
            setNextPw('');
            setPwError(null);
          }}
        >
          <KeyRound className="h-3.5 w-3.5" />
          Reset PW
        </Button>
        {user.status === 'active' ? (
          <Button
            size="sm"
            variant="ghost"
            className="text-danger hover:text-danger"
            disabled={isSelf}
            title={isSelf ? 'You cannot deactivate your own account.' : undefined}
            onClick={() => setToggleTarget({ user, action: 'deactivate' })}
          >
            <Ban className="h-3.5 w-3.5" />
            Deactivate
          </Button>
        ) : (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setToggleTarget({ user, action: 'reactivate' })}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reactivate
          </Button>
        )}
      </div>
    );
  };

  const columns: ColumnDef<SafeUser, unknown>[] = [
    {
      id: 'user',
      enableSorting: false,
      header: 'Staff Member',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold">
            {row.original.name}
            {row.original.id === actor.id && (
              <span className="ml-1.5 text-xs font-normal text-muted-foreground">(You)</span>
            )}
          </p>
          <p className="text-xs text-muted-foreground">
            {row.original.email}
            {!isSupabase && row.original.username ? ` · @${row.original.username}` : ''}
          </p>
          {row.original.status === 'deactivated' && row.original.deactivation_reason && (
            <p className="mt-0.5 text-xs text-danger">
              Reason: {row.original.deactivation_reason}
            </p>
          )}
        </div>
      ),
    },
    {
      accessorKey: 'phone',
      enableSorting: false,
      header: 'Phone',
      cell: ({ row }) => <span className="text-xs">{row.original.phone || '—'}</span>,
    },
    {
      accessorKey: 'role',
      enableSorting: false,
      header: 'Role',
      cell: ({ row }) => <Badge variant="ember">{ROLE_LABELS[row.original.role]}</Badge>,
    },
    {
      accessorKey: 'status',
      enableSorting: false,
      header: 'Status',
      cell: ({ row }) => (
        <StatusBadge
          status={row.original.status === 'active' ? 'Active' : 'Deactivated'}
        />
      ),
    },
    ...(!isSupabase
      ? [
          {
            accessorKey: 'last_login_at',
            enableSorting: false,
            header: 'Last Login',
            cell: ({ row }: { row: { original: SafeUser } }) => (
              <span className="text-xs text-muted-foreground">
                {formatDateTime(row.original.last_login_at)}
              </span>
            ),
          } as ColumnDef<SafeUser, unknown>,
        ]
      : []),
    {
      id: 'actions',
      enableSorting: false,
      header: 'Actions',
      cell: ({ row }) => renderActions(row.original),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Staff Users & Roles"
        description="Owner-only access control. Every staff member has an individual account; the last active Owner cannot be deactivated."
        actions={
          <Button
            onClick={() => {
              resetCreateDialog();
              setCreateOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            New Staff User
          </Button>
        }
      />

      <Card className="p-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[200px] flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search name, email, phone..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPageIndex(0);
            }}
            className="pl-9"
            aria-label="Search staff users"
          />
        </div>
        <Select
          value={roleFilter}
          onValueChange={(v) => {
            setRoleFilter(v);
            setPageIndex(0);
          }}
        >
          <SelectTrigger className="w-[160px]" aria-label="Filter by role">
            <SelectValue placeholder="All Roles" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Roles</SelectItem>
            {ALL_ROLES.map((r) => (
              <SelectItem key={r} value={r}>
                {ROLE_LABELS[r]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={statusFilter}
          onValueChange={(v) => {
            setStatusFilter(v as 'all' | 'active' | 'deactivated');
            setPageIndex(0);
          }}
        >
          <SelectTrigger className="w-[150px]" aria-label="Filter by status">
            <SelectValue placeholder="All Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="deactivated">Deactivated</SelectItem>
          </SelectContent>
        </Select>
      </Card>

      <DataTable
        columns={columns}
        data={users}
        pageSize={PAGE_SIZE}
        isLoading={isLoading}
        isError={isError}
        errorMessage={error instanceof Error ? error.message : undefined}
        onRetry={() => refetch()}
        serverPagination={{
          pageIndex,
          totalCount,
          onPageChange: setPageIndex,
        }}
        renderMobileCard={(user) => (
          <Card className="p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-sm">
                  {user.name}
                  {user.id === actor.id && (
                    <span className="ml-1 text-xs font-normal text-muted-foreground">(You)</span>
                  )}
                </p>
                <p className="text-xs text-muted-foreground truncate">{user.email}</p>
                {user.phone && <p className="text-xs text-muted-foreground">{user.phone}</p>}
              </div>
              <div className="flex flex-col items-end gap-1 shrink-0">
                <Badge variant="ember">{ROLE_LABELS[user.role]}</Badge>
                <StatusBadge status={user.status === 'active' ? 'Active' : 'Deactivated'} />
              </div>
            </div>
            {user.status === 'deactivated' && user.deactivation_reason && (
              <p className="text-xs text-danger">Reason: {user.deactivation_reason}</p>
            )}
            <div className="pt-1 border-t border-border/60">{renderActions(user)}</div>
          </Card>
        )}
      />

      {/* Create User Dialog */}
      <Dialog
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) resetCreateDialog();
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Create Staff Account</DialogTitle>
            <DialogDescription>
              Create an individual staff login with a temporary password (10–72 characters, letter + number).
            </DialogDescription>
          </DialogHeader>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              setCreateFieldErrors({});
              setCreateFormError(null);
              createMut.mutate();
            }}
            className="space-y-3"
          >
            {createFormError && (
              <p role="alert" className="rounded-input bg-danger/10 px-3 py-2 text-xs font-medium text-danger">
                {createFormError}
              </p>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="cu-name">Full Name *</Label>
                <Input
                  id="cu-name"
                  aria-invalid={Boolean(createFieldErrors.full_name)}
                  value={createForm.name}
                  onChange={(e) => {
                    setCreateForm((p) => ({ ...p, name: e.target.value }));
                    if (createFieldErrors.full_name) {
                      setCreateFieldErrors((prev) => ({ ...prev, full_name: '' }));
                    }
                  }}
                />
                {createFieldErrors.full_name && (
                  <p role="alert" className="text-xs font-medium text-danger">
                    {createFieldErrors.full_name}
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="cu-role">Role *</Label>
                <Select
                  value={createForm.role}
                  onValueChange={(v) => {
                    setCreateForm((p) => ({ ...p, role: v as UserRole }));
                    if (createFieldErrors.role) {
                      setCreateFieldErrors((prev) => ({ ...prev, role: '' }));
                    }
                  }}
                >
                  <SelectTrigger id="cu-role" aria-invalid={Boolean(createFieldErrors.role)}>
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
                {createFieldErrors.role && (
                  <p role="alert" className="text-xs font-medium text-danger">
                    {createFieldErrors.role}
                  </p>
                )}
              </div>
              <div className={isSupabase ? 'space-y-1 sm:col-span-2' : 'space-y-1'}>
                <Label htmlFor="cu-email">Email *</Label>
                <Input
                  id="cu-email"
                  type="email"
                  aria-invalid={Boolean(createFieldErrors.email)}
                  value={createForm.email}
                  onChange={(e) => {
                    setCreateForm((p) => ({ ...p, email: e.target.value }));
                    if (createFieldErrors.email) {
                      setCreateFieldErrors((prev) => ({ ...prev, email: '' }));
                    }
                  }}
                />
                {createFieldErrors.email && (
                  <p role="alert" className="text-xs font-medium text-danger">
                    {createFieldErrors.email}
                  </p>
                )}
              </div>
              {!isSupabase && (
                <div className="space-y-1">
                  <Label htmlFor="cu-username">Username *</Label>
                  <Input
                    id="cu-username"
                    aria-invalid={Boolean(createFieldErrors.username)}
                    value={createForm.username}
                    onChange={(e) => {
                      setCreateForm((p) => ({ ...p, username: e.target.value }));
                      if (createFieldErrors.username) {
                        setCreateFieldErrors((prev) => ({ ...prev, username: '' }));
                      }
                    }}
                  />
                  {createFieldErrors.username && (
                    <p role="alert" className="text-xs font-medium text-danger">
                      {createFieldErrors.username}
                    </p>
                  )}
                </div>
              )}
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="cu-phone">Phone (+251) *</Label>
                <Input
                  id="cu-phone"
                  aria-invalid={Boolean(createFieldErrors.phone)}
                  value={createForm.phone}
                  onChange={(e) => {
                    setCreateForm((p) => ({ ...p, phone: e.target.value }));
                    if (createFieldErrors.phone) {
                      setCreateFieldErrors((prev) => ({ ...prev, phone: '' }));
                    }
                  }}
                />
                {createFieldErrors.phone && (
                  <p role="alert" className="text-xs font-medium text-danger">
                    {createFieldErrors.phone}
                  </p>
                )}
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="cu-pw">Temporary Password *</Label>
                <Input
                  id="cu-pw"
                  type="password"
                  autoComplete="new-password"
                  aria-invalid={Boolean(createFieldErrors.password)}
                  value={createForm.password}
                  onChange={(e) => {
                    setCreateForm((p) => ({ ...p, password: e.target.value }));
                    if (createFieldErrors.password) {
                      setCreateFieldErrors((prev) => ({ ...prev, password: '' }));
                    }
                  }}
                />
                {createFieldErrors.password && (
                  <p role="alert" className="text-xs font-medium text-danger">
                    {createFieldErrors.password}
                  </p>
                )}
              </div>
            </div>

            <PasswordStrengthMeter password={createForm.password} />

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setCreateOpen(false);
                  resetCreateDialog();
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createMut.isPending}>
                {createMut.isPending ? 'Creating...' : 'Create User'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit User Dialog */}
      <Dialog
        open={Boolean(editTarget)}
        onOpenChange={(o) => {
          if (!o) {
            setEditTarget(null);
            setEditFieldErrors({});
            setEditFormError(null);
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Staff User — {editTarget?.name}</DialogTitle>
            <DialogDescription>
              Email is read-only. Changes are applied as a minimal update and logged in the audit trail.
            </DialogDescription>
          </DialogHeader>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              setEditFieldErrors({});
              setEditFormError(null);
              editMut.mutate();
            }}
            className="space-y-3"
          >
            {editFormError && (
              <p role="alert" className="rounded-input bg-danger/10 px-3 py-2 text-xs font-medium text-danger">
                {editFormError}
              </p>
            )}
            <div className="space-y-1">
              <Label htmlFor="eu-email">Email (Read-Only)</Label>
              <Input id="eu-email" value={editTarget?.email ?? ''} disabled />
            </div>
            <div className="space-y-1">
              <Label htmlFor="eu-name">Full Name *</Label>
              <Input
                id="eu-name"
                aria-invalid={Boolean(editFieldErrors.full_name)}
                value={editForm.name}
                onChange={(e) => {
                  setEditForm((p) => ({ ...p, name: e.target.value }));
                  if (editFieldErrors.full_name) {
                    setEditFieldErrors((prev) => ({ ...prev, full_name: '' }));
                  }
                }}
              />
              {editFieldErrors.full_name && (
                <p role="alert" className="text-xs font-medium text-danger">
                  {editFieldErrors.full_name}
                </p>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="eu-phone">Phone (+251) *</Label>
              <Input
                id="eu-phone"
                aria-invalid={Boolean(editFieldErrors.phone)}
                value={editForm.phone}
                onChange={(e) => {
                  setEditForm((p) => ({ ...p, phone: e.target.value }));
                  if (editFieldErrors.phone) {
                    setEditFieldErrors((prev) => ({ ...prev, phone: '' }));
                  }
                }}
              />
              {editFieldErrors.phone && (
                <p role="alert" className="text-xs font-medium text-danger">
                  {editFieldErrors.phone}
                </p>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="eu-role">Assigned Role</Label>
              <Select
                value={editForm.role}
                disabled={editTarget?.id === actor.id}
                onValueChange={(v) => setEditForm((p) => ({ ...p, role: v as UserRole }))}
              >
                <SelectTrigger id="eu-role" aria-invalid={Boolean(editFieldErrors.role)}>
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
              {editTarget?.id === actor.id && (
                <p className="text-xs text-muted-foreground">You cannot change your own role.</p>
              )}
              {editFieldErrors.role && (
                <p role="alert" className="text-xs font-medium text-danger">
                  {editFieldErrors.role}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setEditTarget(null);
                  setEditFieldErrors({});
                  setEditFormError(null);
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={editMut.isPending}>
                {editMut.isPending ? 'Saving...' : 'Save Changes'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Reset Password Dialog */}
      <Dialog
        open={Boolean(pwTarget)}
        onOpenChange={(o) => {
          if (!o) resetPwDialog();
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reset Password — {pwTarget?.name}</DialogTitle>
            <DialogDescription>
              Set a new temporary password (10–72 characters, including a letter and a number).
            </DialogDescription>
          </DialogHeader>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              setPwError(null);
              pwMut.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="rp-pw">New Temporary Password *</Label>
              <Input
                id="rp-pw"
                type="password"
                autoComplete="new-password"
                aria-invalid={Boolean(pwError)}
                value={nextPw}
                onChange={(e) => {
                  setNextPw(e.target.value);
                  if (pwError) setPwError(null);
                }}
              />
              {pwError && (
                <p role="alert" className="text-xs font-medium text-danger">
                  {pwError}
                </p>
              )}
            </div>
            <PasswordStrengthMeter password={nextPw} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={resetPwDialog}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={pwMut.isPending || (!nextPw && !isPasswordStrong(nextPw))}
              >
                {pwMut.isPending ? 'Resetting...' : 'Reset Password'}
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
        description={
          toggleTarget?.action === 'deactivate'
            ? 'Accounts are deactivated with an audit reason rather than deleted.'
            : 'Reactivate this staff account so the user can sign in again. A note is optional.'
        }
        reasonRequired={toggleTarget?.action === 'deactivate'}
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
