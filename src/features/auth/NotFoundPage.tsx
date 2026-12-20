import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { ROLE_LANDING_ROUTES } from '@/config/permissions';
import { strings } from '@/config/strings';
import { useAuth } from '@/hooks/useAuth';
import { Logo } from '@/components/common/Logo';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export default function NotFoundPage({ inPortal = false }: { inPortal?: boolean }) {
  const { user } = useAuth();
  const fallbackRoute = inPortal && user ? ROLE_LANDING_ROUTES[user.role] : '/';

  return (
    <div className="flex min-h-[65vh] items-center justify-center p-4">
      <Card className="max-w-md p-8 text-center shadow-card">
        <div className="mb-5 flex justify-center">
          <Logo variant="full" tone="light" />
        </div>
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Compass className="h-7 w-7" />
        </div>
        <h1 className="font-heading text-xl font-bold text-foreground">
          {strings.auth.notFoundTitle}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {strings.auth.notFoundBody}
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <Button asChild>
            <Link to={fallbackRoute}>
              {inPortal ? 'Return to Portal' : 'Return Home'}
            </Link>
          </Button>
        </div>
      </Card>
    </div>
  );
}
