import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { m } from 'motion/react';
import { Menu, Phone, ShieldCheck, ArrowUpRight } from 'lucide-react';
import { appConfig } from '@/config/app';
import { ROLE_LANDING_ROUTES } from '@/config/permissions';
import { strings } from '@/config/strings';
import { useAuth } from '@/hooks/useAuth';
import { pageTransition } from '@/lib/motion';
import { Logo } from '@/components/common/Logo';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const Sheet = lazy(() =>
  import('@/components/ui/sheet').then((mod) => ({ default: mod.Sheet })),
);
const SheetContent = lazy(() =>
  import('@/components/ui/sheet').then((mod) => ({ default: mod.SheetContent })),
);
const SheetHeader = lazy(() =>
  import('@/components/ui/sheet').then((mod) => ({ default: mod.SheetHeader })),
);
const SheetTitle = lazy(() =>
  import('@/components/ui/sheet').then((mod) => ({ default: mod.SheetTitle })),
);

export function PublicLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user } = useAuth();
  const location = useLocation();

  useEffect(() => {
    const p = location.pathname;
    const pageTitle =
      p === '/'
        ? 'Showroom'
        : p.startsWith('/motorcycles/')
          ? 'Motorcycle Details'
          : p.startsWith('/motorcycles')
            ? 'Available Motorcycles'
            : p.startsWith('/warranty-check')
              ? 'Warranty Check'
              : p.startsWith('/contact')
                ? 'Contact'
                : 'Page Not Found';
    document.title = `${pageTitle} | ${appConfig.brand.name}`;
  }, [location.pathname]);

  const navItems = [
    { label: strings.publicNav.home, to: '/', end: true },
    { label: strings.publicNav.motorcycles, to: '/motorcycles', end: false },
    ...(appConfig.enableWarrantyCheck
      ? [{ label: strings.publicNav.warrantyCheck, to: '/warranty-check', end: true }]
      : []),
    { label: strings.publicNav.contact, to: '/contact', end: true },
  ];

  const portalTarget = user ? ROLE_LANDING_ROUTES[user.role] : '/portal/login';

  return (
    <div className="flex min-h-screen flex-col bg-surface text-foreground">
      {/* Header */}
      <header className="public-header sticky top-0 z-40 border-b border-border/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link to="/" aria-label={`${appConfig.brand.name} Home`}>
            <Logo variant="full" tone="light" />
          </Link>

          <nav aria-label="Public navigation" className="hidden items-center gap-1 md:flex">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'rounded-input px-3.5 py-2 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-ember-tint text-[#C23D12]'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <Button asChild size="sm" variant="secondary" className="hidden sm:inline-flex">
              <Link to={portalTarget}>
                {user ? 'Open Portal' : strings.publicNav.staffPortal}
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </Button>

            {/* Mobile Hamburger */}
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Open menu"
              onClick={() => setMobileOpen(true)}
              className="md:hidden min-h-[44px] min-w-[44px]"
            >
              <Menu className="h-5 w-5" />
            </Button>

            {mobileOpen && (
              <Suspense fallback={null}>
                <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
                  <SheetContent side="right" className="w-[300px]">
                    <SheetHeader>
                      <SheetTitle>
                        <Logo variant="full" tone="light" />
                      </SheetTitle>
                    </SheetHeader>
                    <nav className="flex flex-col gap-1.5 p-4">
                      {navItems.map((item) => (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          end={item.end}
                          onClick={() => setMobileOpen(false)}
                          className={({ isActive }) =>
                            cn(
                              'flex min-h-[44px] items-center rounded-input px-3.5 py-2.5 text-sm font-medium',
                              isActive
                                ? 'bg-ember-tint text-[#C23D12]'
                                : 'text-foreground hover:bg-muted',
                            )
                          }
                        >
                          {item.label}
                        </NavLink>
                      ))}
                      <div className="pt-4">
                        <Button asChild className="w-full" size="lg" variant="secondary">
                          <Link to={portalTarget} onClick={() => setMobileOpen(false)}>
                            {user ? 'Open Staff Portal' : strings.publicNav.staffPortal}
                          </Link>
                        </Button>
                      </div>
                    </nav>
                  </SheetContent>
                </Sheet>
              </Suspense>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        <m.div
          key={location.pathname}
          initial={pageTransition.initial}
          animate={pageTransition.animate}
          transition={pageTransition.transition}
        >
          <Outlet />
        </m.div>
      </main>

      {/* Footer */}
      <footer className="public-footer border-t border-graphite-800 bg-graphite-900 text-slate-300">
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-4 lg:px-8">
          <div className="space-y-3">
            <Logo variant="full" tone="dark" />
            <p className="text-sm leading-relaxed text-slate-400">
              {appConfig.dealershipTagline}. Verified motorcycles with transparent dealership warranty coverage.
            </p>
          </div>

          <div>
            <h3 className="font-heading text-sm font-semibold text-white">Showroom</h3>
            <p className="mt-3 text-sm text-slate-400">{appConfig.dealershipAddress}</p>
            <p className="mt-2 inline-flex items-center gap-1.5 text-sm text-slate-300">
              <Phone className="h-3.5 w-3.5 text-ember" />
              {appConfig.dealershipPhone}
            </p>
            <p className="mt-1 text-xs text-slate-400">{appConfig.dealershipEmail}</p>
          </div>

          <div>
            <h3 className="font-heading text-sm font-semibold text-white">Opening Hours</h3>
            <ul className="mt-3 space-y-1.5 text-sm text-slate-400">
              {appConfig.openingHours.map((row) => (
                <li key={row.days} className="flex justify-between gap-3">
                  <span>{row.days}</span>
                  <span className="text-slate-200">{row.hours}</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="font-heading text-sm font-semibold text-white">Quick Links</h3>
            <ul className="mt-3 space-y-2 text-sm">
              <li>
                <Link to="/motorcycles" className="text-slate-400 hover:text-white">
                  Browse Available Motorcycles
                </Link>
              </li>
              {appConfig.enableWarrantyCheck && (
                <li>
                  <Link to="/warranty-check" className="inline-flex items-center gap-1.5 text-slate-400 hover:text-white">
                    <ShieldCheck className="h-3.5 w-3.5 text-ember" />
                    Verify Warranty Status
                  </Link>
                </li>
              )}
              <li>
                <Link to="/contact" className="text-slate-400 hover:text-white">
                  Book a Showroom Visit
                </Link>
              </li>
              <li>
                <Link to={portalTarget} className="text-ember hover:underline">
                  {strings.publicNav.staffPortal}
                </Link>
              </li>
            </ul>
          </div>
        </div>
        <div className="border-t border-graphite-800 px-4 py-4 text-center text-xs text-slate-500">
          © {new Date().getFullYear()} {appConfig.dealershipFullName}. All rights reserved.
        </div>
      </footer>
    </div>
  );
}
