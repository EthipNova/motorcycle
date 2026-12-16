import { useAuth } from '@/hooks/useAuth';
import type { UserRole } from '@/types';

interface PermissionGateProps {
  allowed?: boolean;
  roles?: readonly UserRole[];
  fallback?: React.ReactNode;
  children: React.ReactNode;
}

export function PermissionGate({
  allowed,
  roles,
  fallback = null,
  children,
}: PermissionGateProps) {
  const { role } = useAuth();
  if (!role) return <>{fallback}</>;
  if (roles && !roles.includes(role)) return <>{fallback}</>;
  if (allowed === false) return <>{fallback}</>;
  return <>{children}</>;
}
