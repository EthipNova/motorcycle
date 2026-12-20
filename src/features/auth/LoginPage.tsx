import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { appConfig } from '@/config/app';
import { ROLE_LANDING_ROUTES, ROLE_LABELS } from '@/config/permissions';
import { strings } from '@/config/strings';
import { useAuth } from '@/hooks/useAuth';
import { services } from '@/services';
import type { SafeUser, UserRole } from '@/types';
import { Logo } from '@/components/common/Logo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const DEMO_ACCOUNTS: { role: UserRole; email: string; hint: string }[] = [
  { role: 'owner', email: 'owner@ornix.et', hint: 'Full access, profit, users, audit log' },
  { role: 'manager', email: 'manager@ornix.et', hint: 'Operations, approvals, leads, no expenses/users' },
  { role: 'sales', email: 'sales@ornix.et', hint: 'In-stock/reserved bikes, customers, my sales' },
  { role: 'cashier', email: 'cashier@ornix.et', hint: 'Payments, expenses, supplier pay, financials' },
  { role: 'storekeeper', email: 'store@ornix.et', hint: 'Inventory, receiving, return inspection (no prices)' },
];

export default function LoginPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, initialized, sessionExpiredMessage, setUser, clearSessionExpiredMessage } =
    useAuth();

  const passwordInputRef = useRef<HTMLInputElement>(null);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [otpPendingUser, setOtpPendingUser] = useState<SafeUser | null>(null);
  const [otpCode, setOtpCode] = useState('');

  useEffect(() => {
    document.title = `Sign In | ${appConfig.brand.name}`;
  }, []);

  if (initialized && user) {
    return <Navigate to={ROLE_LANDING_ROUTES[user.role]} replace />;
  }

  const displayedError = error ?? sessionExpiredMessage;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    clearSessionExpiredMessage();
    setLoading(true);
    try {
      const res = await services.auth.login(identifier, password);
      if (res.requiresOtp) {
        setOtpPendingUser(res.user);
        toast.info(`Demo OTP enabled: enter ${appConfig.demoOtpCode}`);
      } else {
        setUser(res.user);
        queryClient.clear();
        toast.success(`Signed in as ${res.user.name} (${ROLE_LABELS[res.user.role]})`);
        navigate(ROLE_LANDING_ROUTES[res.user.role], { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpPendingUser) return;
    setError(null);
    setLoading(true);
    try {
      const verified = await services.auth.verifyOtp(otpPendingUser.id, otpCode);
      setUser(verified);
      queryClient.clear();
      toast.success(`Signed in as ${verified.name}`);
      navigate(ROLE_LANDING_ROUTES[verified.role], { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetDemo = async () => {
    await services.auth.resetDemoData();
    queryClient.clear();
    toast.success('Demo database restored to initial seed data.');
  };

  return (
    <div className="min-h-screen bg-surface flex flex-col justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <div className="flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            {strings.auth.backToWebsite}
          </Link>
          <Logo variant="full" tone="light" />
        </div>

        <div className={appConfig.enableDemoTools ? 'grid grid-cols-1 gap-6 lg:grid-cols-12' : 'mx-auto max-w-md'}>
          {/* Login Card */}
          <Card className={appConfig.enableDemoTools ? 'lg:col-span-6 shadow-elevated' : 'shadow-elevated'}>
            <CardHeader className="space-y-2 pb-4">
              <div className="inline-flex w-fit items-center gap-1.5 rounded-full bg-ember-tint px-3 py-1 text-xs font-semibold text-ember">
                <Lock className="h-3.5 w-3.5" />
                Private Staff Portal
              </div>
              <CardTitle className="text-2xl">
                {otpPendingUser ? strings.auth.otpTitle : strings.auth.loginTitle}
              </CardTitle>
              <CardDescription>
                {otpPendingUser ? strings.auth.otpSubtitle : strings.auth.loginSubtitle}
              </CardDescription>
            </CardHeader>

            <CardContent>
              {displayedError && (
                <div
                  role="alert"
                  className="mb-4 rounded-input border border-danger/30 bg-danger-tint px-3.5 py-2.5 text-sm font-medium text-danger"
                >
                  {displayedError}
                </div>
              )}

              {!otpPendingUser ? (
                <form onSubmit={handleLogin} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="login-identifier">{strings.auth.emailOrUsername}</Label>
                    <Input
                      id="login-identifier"
                      type="email"
                      autoComplete="email"
                      placeholder="staff@ornix.et"
                      value={identifier}
                      onChange={(e) => {
                        setIdentifier(e.target.value);
                        if (sessionExpiredMessage) clearSessionExpiredMessage();
                      }}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="login-password">{strings.auth.password}</Label>
                    <div className="relative">
                      <Input
                        ref={passwordInputRef}
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        placeholder="Enter your password"
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          if (sessionExpiredMessage) clearSessionExpiredMessage();
                        }}
                        className="pr-10"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <Button type="submit" className="w-full" size="lg" disabled={loading}>
                    {loading ? strings.auth.signingIn : strings.auth.signIn}
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="space-y-4">
                  <div className="rounded-input bg-slate-50 p-3 text-sm">
                    <p className="font-medium text-foreground">
                      Verifying {otpPendingUser.name} ({ROLE_LABELS[otpPendingUser.role]})
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Demo code: <span className="font-mono font-semibold">{appConfig.demoOtpCode}</span>
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="otp-code">6-Digit Code</Label>
                    <Input
                      id="otp-code"
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      placeholder="123456"
                      maxLength={6}
                      className="font-mono tracking-widest"
                      required
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setOtpPendingUser(null);
                        setOtpCode('');
                      }}
                    >
                      Back
                    </Button>
                    <Button type="submit" className="flex-1" disabled={loading}>
                      <ShieldCheck className="h-4 w-4" />
                      {loading ? 'Verifying...' : strings.auth.verifyOtp}
                    </Button>
                  </div>
                </form>
              )}
            </CardContent>
          </Card>

          {/* Clearly Labeled DEMO Panel (gated by appConfig.enableDemoTools) */}
          {appConfig.enableDemoTools && (
            <Card className="lg:col-span-6 border-graphite-700/20 bg-graphite-900 text-white shadow-elevated">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge variant="ember" className="font-mono uppercase tracking-wider">
                  DEMO PANEL
                </Badge>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleResetDemo}
                  className="text-slate-300 hover:bg-graphite-700 hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {strings.auth.resetDemoData}
                </Button>
              </div>
              <CardTitle className="text-white pt-1">{strings.auth.demoPanelTitle}</CardTitle>
              <CardDescription className="text-slate-300">
                {strings.auth.demoPanelHint}
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-2.5">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.role}
                  type="button"
                  onClick={() => {
                    setIdentifier(acc.email);
                    setPassword('');
                    setError(null);
                    clearSessionExpiredMessage();
                    setOtpPendingUser(null);
                    passwordInputRef.current?.focus();
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-input border border-graphite-700 bg-graphite-800/80 px-3.5 py-2.5 text-left transition-colors hover:border-ember/60 hover:bg-graphite-700"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-heading text-sm font-semibold text-white">
                        {ROLE_LABELS[acc.role]}
                      </span>
                      <span className="font-mono text-xs text-slate-400 truncate">
                        {acc.email}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-400 truncate">{acc.hint}</p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-ember/15 px-2.5 py-1 text-xs font-medium text-ember">
                    <KeyRound className="h-3 w-3" />
                    Fill
                  </span>
                </button>
              ))}
              <p className="pt-1 text-[11px] text-slate-400">
                Each staff member has an individual login. Shared accounts are disabled.
              </p>
            </CardContent>
          </Card>
          )}
        </div>
      </div>
    </div>
  );
}
