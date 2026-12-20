import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { m } from 'motion/react';
import {
  BarChart3,
  Bike,
  CheckSquare,
  ChevronRight,
  ClipboardList,
  CreditCard,
  ExternalLink,
  History,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  PackageCheck,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  RotateCcw,
  ShieldCheck,
  Truck,
  UserCog,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { appConfig } from '@/config/app';
import { getMenuForRole, type NavItemConfig } from '@/config/navigation';
import { ROLE_LABELS } from '@/config/permissions';
import { strings } from '@/config/strings';
import { useAuth } from '@/hooks/useAuth';
import { PortalNavigationGuardContext } from '@/hooks/usePortalNavigationGuard';
import { pageTransition } from '@/lib/motion';
import { services } from '@/services';
import type { UserRole } from '@/types';
import { LeaveConfirmDialog } from '@/components/common/LeaveConfirmDialog';
import { Logo } from '@/components/common/Logo';
import { PageSkeleton } from '@/components/common/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { TooltipProvider } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

const ICON_MAP: Record<NavItemConfig['icon'], React.ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  Bike,
  Layers,
  UserPlus,
  Users,
  Receipt,
  CreditCard,
  CheckSquare,
  RotateCcw,
  ShieldCheck,
  Truck,
  ClipboardList,
  PackageCheck,
  Wallet,
  BarChart3,
  UserCog,
  History,
};

function buildBreadcrumbs(
  pathname: string,
  role: UserRole,
): { label: string; to?: string }[] {
  const clean = pathname.replace(/^\/portal\/?/, '');
  if (!clean) return [{ label: 'Dashboard' }];
  const parts = clean.split('/');
  const labelMap: Record<string, string> = {
    inventory: 'Inventory',
    new: 'New',
    models: 'Models',
    leads: 'Leads',
    customers: 'Customers',
    sales: role === 'sales' ? 'My Sales' : 'Sales',
    'my-sales': 'My Sales',
    payments: 'Payments',
    approvals: 'Approvals',
    returns: 'Returns',
    warranty: 'Warranty',
    suppliers: 'Suppliers',
    'purchase-orders': 'Purchase Orders',
    receiving: 'Receiving',
    expenses: 'Expenses',
    reports: 'Reports',
    users: 'Users',
    'audit-log': 'Audit Log',
  };

  return parts.map((part, idx) => {
    const isNewSaleWizard = parts[0] === 'sales' && part === 'new';
    const label = isNewSaleWizard
      ? 'New Sale'
      : (labelMap[part] ?? (part.length > 14 ? `${part.slice(0, 10)}…` : part));
    let to: string | undefined;
    if (idx < parts.length - 1) {
      to =
        part === 'sales' && role === 'sales'
          ? '/portal/my-sales'
          : `/portal/${parts.slice(0, idx + 1).join('/')}`;
    }
    return { label, to };
  });
}

export function PortalLayout() {
  const { user, initialized, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const hasUnsavedRef = useRef(false);
  const [pendingNavTo, setPendingNavTo] = useState<string | null>(null);

  const setHasUnsavedChanges = useCallback((dirty: boolean) => {
    hasUnsavedRef.current = dirty;
  }, []);

  const requestGuardedNavigate = useCallback(
    (to: string) => {
      if (hasUnsavedRef.current) {
        setPendingNavTo(to);
        return;
      }
      navigate(to);
    },
    [navigate],
  );

  const guardValue = useMemo(
    () => ({ setHasUnsavedChanges, requestGuardedNavigate }),
    [setHasUnsavedChanges, requestGuardedNavigate],
  );

  const breadcrumbs = useMemo(
    () => (user ? buildBreadcrumbs(location.pathname, user.role) : []),
    [location.pathname, user],
  );
  const pageTitleLabel = breadcrumbs[breadcrumbs.length - 1]?.label ?? 'Portal';

  useEffect(() => {
    if (user) {
      document.title = `${pageTitleLabel} | ${appConfig.brand.name}`;
    }
  }, [user, pageTitleLabel]);

  if (!initialized) {
    return (
      <div className="min-h-screen bg-surface p-6">
        <PageSkeleton rows={6} />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/portal/login" replace />;
  }

  const menuItems = getMenuForRole(user.role);
  const isSalesAreaRoute =
    location.pathname === '/portal/sales' || location.pathname.startsWith('/portal/sales/');

  const handleSignOut = async () => {
    hasUnsavedRef.current = false;
    await logout();
    queryClient.clear();
    toast.success('Signed out.');
    navigate('/portal/login', { replace: true });
  };

  const handleResetDemo = async () => {
    await services.auth.resetDemoData();
    queryClient.invalidateQueries();
    toast.success('Demo data reset to initial state.');
  };

  const renderNavLinks = (isCollapsed: boolean, onNavigate?: () => void) => (
    <nav aria-label="Portal navigation" className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3">
      {menuItems.map((item) => {
        const Icon = ICON_MAP[item.icon];
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/portal'}
            onClick={(e) => {
              if (hasUnsavedRef.current) {
                e.preventDefault();
                setMobileDrawerOpen(false);
                setPendingNavTo(item.to);
                return;
              }
              onNavigate?.();
            }}
            title={isCollapsed ? item.label : undefined}
            className={({ isActive }) => {
              const active =
                isActive ||
                (user.role === 'sales' && item.key === 'mySales' && isSalesAreaRoute);
              return cn(
                'group flex min-h-[42px] items-center gap-3 rounded-input px-3 py-2 text-sm font-medium transition-colors',
                active
                  ? 'bg-ember text-white shadow-sm'
                  : 'text-slate-300 hover:bg-graphite-700/80 hover:text-white',
                isCollapsed && 'justify-center px-2',
              );
            }}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {!isCollapsed && (
              <span className="flex flex-1 items-center justify-between gap-2 truncate">
                <span className="truncate">{item.label}</span>
                {item.badgeNote && (
                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-normal text-slate-200">
                    {item.badgeNote}
                  </span>
                )}
              </span>
            )}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <PortalNavigationGuardContext.Provider value={guardValue}>
    <TooltipProvider delayDuration={120}>
    <div className="flex min-h-screen bg-surface text-foreground">
      {/* Desktop / Tablet Sidebar */}
      <aside
        className={cn(
          'no-print hidden shrink-0 flex-col border-r border-graphite-800 bg-graphite-900 text-white transition-all duration-sidebar ease-ornix md:flex',
          collapsed ? 'w-[72px]' : 'w-[248px]',
        )}
      >
        <div
          className={cn(
            'flex h-16 items-center border-b border-graphite-800 px-4',
            collapsed ? 'justify-center' : 'justify-between',
          )}
        >
          <Link
            to="/"
            aria-label={`${appConfig.brand.name} Public Website`}
            onClick={(e) => {
              if (hasUnsavedRef.current) {
                e.preventDefault();
                setPendingNavTo('/');
              }
            }}
          >
            <Logo variant={collapsed ? 'icon' : 'full'} tone="dark" />
          </Link>
        </div>

        {renderNavLinks(collapsed)}

        <div className="border-t border-graphite-800 p-3">
          {!collapsed && (
            <div className="rounded-input bg-graphite-800 px-3 py-2 text-xs text-slate-300">
              <p className="font-medium text-white truncate">{user.name}</p>
              <p className="text-[11px] text-slate-400">{ROLE_LABELS[user.role]}</p>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      <Sheet open={mobileDrawerOpen} onOpenChange={setMobileDrawerOpen}>
        <SheetContent
          side="left"
          className="border-graphite-800 bg-graphite-900 p-0 text-white"
        >
          <SheetHeader className="border-graphite-800 px-4 py-4">
            <SheetTitle className="text-white">
              <Logo variant="full" tone="dark" />
            </SheetTitle>
          </SheetHeader>
          {renderNavLinks(false, () => setMobileDrawerOpen(false))}
        </SheetContent>
      </Sheet>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="portal-topbar sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border bg-white/95 px-4 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {/* Mobile drawer trigger */}
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Open navigation menu"
              onClick={() => setMobileDrawerOpen(true)}
              className="md:hidden min-h-[44px] min-w-[44px]"
            >
              <Menu className="h-5 w-5" />
            </Button>

            {/* Desktop collapse toggle */}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => setCollapsed((prev) => !prev)}
              className="hidden md:inline-flex"
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </Button>

            {/* Breadcrumbs */}
            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
              <span className="hidden text-muted-foreground sm:inline">Portal</span>
              {breadcrumbs.map((crumb, idx) => (
                <div key={idx} className="flex min-w-0 items-center gap-1.5">
                  <ChevronRight className="hidden h-3.5 w-3.5 shrink-0 text-muted-foreground sm:inline" />
                  {crumb.to ? (
                    <Link
                      to={crumb.to}
                      onClick={(e) => {
                        if (hasUnsavedRef.current && crumb.to) {
                          e.preventDefault();
                          setPendingNavTo(crumb.to);
                        }
                      }}
                      className="truncate text-muted-foreground hover:text-foreground"
                    >
                      {crumb.label}
                    </Link>
                  ) : (
                    <span className="truncate font-heading font-semibold text-foreground">
                      {crumb.label}
                    </span>
                  )}
                </div>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
              <Link
                to="/"
                onClick={(e) => {
                  if (hasUnsavedRef.current) {
                    e.preventDefault();
                    setPendingNavTo('/');
                  }
                }}
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Public Site
              </Link>
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="gap-2 pl-2.5 pr-3">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-graphite-900 text-xs font-bold text-white">
                    {user.name.charAt(0)}
                  </span>
                  <span className="hidden max-w-[130px] truncate text-xs font-medium sm:inline">
                    {user.name}
                  </span>
                  <Badge variant="ember" className="text-[10px]">
                    {ROLE_LABELS[user.role]}
                  </Badge>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>
                  <div className="flex flex-col">
                    <span className="text-sm font-semibold text-foreground">{user.name}</span>
                    <span className="text-xs font-normal text-muted-foreground">{user.email}</span>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {appConfig.enableDemoTools && (
                  <>
                    <DropdownMenuItem onClick={handleResetDemo}>
                      <RotateCcw className="h-4 w-4 text-muted-foreground" />
                      {strings.auth.resetDemoData}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </>
                )}
                <DropdownMenuItem onClick={handleSignOut} className="text-danger focus:text-danger">
                  <LogOut className="h-4 w-4" />
                  Sign Out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-7">
          <m.div
            key={location.pathname}
            initial={pageTransition.initial}
            animate={pageTransition.animate}
            transition={pageTransition.transition}
            className="mx-auto max-w-7xl space-y-6"
          >
            <Outlet />
          </m.div>
        </main>
      </div>
    </div>
    <LeaveConfirmDialog
      open={Boolean(pendingNavTo)}
      onOpenChange={(open) => !open && setPendingNavTo(null)}
      onConfirmLeave={() => {
        const dest = pendingNavTo;
        setPendingNavTo(null);
        hasUnsavedRef.current = false;
        if (dest) navigate(dest);
      }}
    />
    </TooltipProvider>
    </PortalNavigationGuardContext.Provider>
  );
}
