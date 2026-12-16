import { useState } from 'react';
import { ShieldAlert, ShieldCheck, ShieldOff, Search } from 'lucide-react';
import { appConfig } from '@/config/app';
import { formatDate } from '@/lib/format';
import { services } from '@/services';
import type { PublicWarrantyCheckDTO } from '@/types';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default function WarrantyCheckPage() {
  const [vin, setVin] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PublicWarrantyCheckDTO | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!appConfig.enableWarrantyCheck) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <Card className="p-8">
          <h1 className="font-heading text-xl font-bold">Warranty Check Unavailable</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Online warranty lookup is currently disabled. Contact our showroom for assistance.
          </p>
        </Card>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await services.public.checkWarranty(vin, phone);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check warranty.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-12 sm:px-6">
      <div className="space-y-2 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-ember-tint text-ember">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <h1 className="font-heading text-3xl font-bold tracking-tight">
          Public Warranty Check
        </h1>
        <p className="text-sm text-muted-foreground">
          Verify your motorcycle warranty status using your VIN and registered phone number.
          Personal customer details are never displayed.
        </p>
      </div>

      <Card className="shadow-card">
        <CardHeader>
          <CardTitle>Lookup Coverage</CardTitle>
          <CardDescription>
            Example demo lookup: VIN <span className="font-mono">ORNX26VLC250015</span> + Phone{' '}
            <span className="font-mono">+251911601101</span>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="w-vin">Motorcycle VIN *</Label>
                <Input
                  id="w-vin"
                  value={vin}
                  onChange={(e) => setVin(e.target.value)}
                  placeholder="ORNX26VLC250015"
                  className="font-mono uppercase"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="w-phone">Registered Phone *</Label>
                <Input
                  id="w-phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+251911601101"
                  required
                />
              </div>
            </div>
            {error && <p role="alert" className="text-xs font-medium text-danger">{error}</p>}
            <Button type="submit" className="w-full" size="lg" disabled={loading}>
              <Search className="h-4 w-4" />
              {loading ? 'Checking Registry...' : 'Verify Warranty'}
            </Button>
          </form>
        </CardContent>
      </Card>

      {result && (
        <Card className="shadow-card">
          <CardContent className="pt-6">
            {!result.found ? (
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-heading text-base font-bold">Warranty Record Not Found</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    No warranty matched that VIN and phone combination. Ensure your purchase is
                    fully paid and confirm both values.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    {result.status === 'Active' ? (
                      <ShieldCheck className="h-6 w-6 text-success" />
                    ) : result.status === 'Voided' ? (
                      <ShieldOff className="h-6 w-6 text-danger" />
                    ) : (
                      <ShieldAlert className="h-6 w-6 text-warning" />
                    )}
                    <div>
                      <p className="text-xs font-semibold uppercase text-muted-foreground">
                        Coverage Status
                      </p>
                      <h2 className="font-heading text-lg font-bold">{result.model_name}</h2>
                    </div>
                  </div>
                  <StatusBadge status={result.status ?? 'Expired'} />
                </div>

                <dl className="grid grid-cols-1 gap-3 rounded-input bg-slate-50 p-4 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-xs font-medium text-muted-foreground">Start Date</dt>
                    <dd className="font-semibold">{formatDate(result.start_date)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-muted-foreground">End Date</dt>
                    <dd className="font-semibold">{formatDate(result.end_date)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-muted-foreground">Days Remaining</dt>
                    <dd className="font-semibold tabular-nums">
                      {result.status === 'Active' ? `${result.days_remaining} days` : '0 days'}
                    </dd>
                  </div>
                </dl>

                {result.status === 'Voided' && result.void_reason && (
                  <p className="rounded-input border border-danger/30 bg-danger-tint px-3.5 py-2 text-xs font-medium text-danger">
                    {result.void_reason}
                  </p>
                )}

                {result.terms && (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    <strong className="text-foreground">Terms:</strong> {result.terms}
                  </p>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
