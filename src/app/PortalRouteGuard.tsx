import { Navigate } from 'react-router-dom';
import { canAccessRoute, type PortalRouteKey } from '@/config/permissions';
import { useAuth } from '@/hooks/useAuth';
import ForbiddenPage from '@/features/auth/ForbiddenPage';
import { PageSkeleton } from '@/components/common/StateViews';

interface PortalRouteGuardProps {
  routeKey: PortalRouteKey;
  children: React.ReactNode;
}

export function PortalRouteGuard({ routeKey, children }: PortalRouteGuardProps) {
  const { user, initialized } = useAuth();

  if (!initialized) {
    return (
      <div className="p-6">
        <PageSkeleton rows={5} />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/portal/login" replace />;
  }

  if (!canAccessRoute(user.role, routeKey)) {
    return <ForbiddenPage />;
  }

  return <>{children}</>;
}
