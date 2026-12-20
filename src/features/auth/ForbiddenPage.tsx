import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { ROLE_LANDING_ROUTES, ROLE_LABELS } from '@/config/permissions';
import { strings } from '@/config/strings';
import { useAuth } from '@/hooks/useAuth';
import { Logo } from '@/components/common/Logo';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export default function ForbiddenPage() {
  const { user } = useAuth();
  const homePath = user ? ROLE_LANDING_ROUTES[user.role] : '/';

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-4">
      <Card className="max-w-md p-8 text-center shadow-card">
        <div className="mb-5 flex justify-center">
          <Logo variant="full" tone="light" />
        </div>
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-danger-tint text-danger">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <h1 className="font-heading text-xl font-bold text-foreground">
          {strings.auth.forbiddenTitle}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {strings.auth.forbiddenBody}
          {user && (
            <>
              {' '}
              Signed in as <strong className="text-foreground">{ROLE_LABELS[user.role]}</strong>.
            </>
          )}
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <Button asChild>
            <Link to={homePath}>Go to My Workspace</Link>
          </Button>
        </div>
      </Card>
    </div>
  );
}
