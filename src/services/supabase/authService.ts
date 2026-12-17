import type { User as SupabaseUser } from '@supabase/supabase-js';
import { appConfig } from '@/config/app';
import { supabase } from '@/lib/supabase';
import type {
  AuthService,
  AuthSessionChangePayload,
  AuthSessionRestoreResult,
} from '@/services/api';
import { resetDb, ServiceError, setStoredSessionUserId } from '@/services/mock/store';
import type { SafeUser, UserRole } from '@/types';

const ACCOUNT_SETUP_ERROR =
  'Your account is not set up or has been deactivated. Contact the owner.';
const SESSION_EXPIRED_ERROR = 'Your session has expired. Please sign in again.';
const INVALID_CREDENTIALS_ERROR = 'Invalid email or password.';
const RATE_LIMIT_ERROR =
  'Too many sign-in attempts. Please wait a moment and try again.';
const NETWORK_ERROR =
  'Unable to reach the authentication server. Check your connection and try again.';
const GENERIC_AUTH_ERROR =
  'Unable to sign in right now. Please try again or contact the owner.';

interface ProfileRow {
  id: string;
  full_name: string | null;
  email: string | null;
  role: string | null;
  is_active: boolean | null;
}

const ROLE_MAP: Record<string, UserRole> = {
  owner: 'owner',
  manager: 'manager',
  sales: 'sales',
  cashier: 'cashier',
  storekeeper: 'storekeeper',
};

function mapProfileRole(rawRole: unknown): UserRole | null {
  if (typeof rawRole !== 'string') return null;
  return ROLE_MAP[rawRole.trim()] ?? null;
}

function getErrorShape(err: unknown): {
  name?: string;
  code?: string;
  status?: number;
  message: string;
} {
  if (err && typeof err === 'object') {
    const obj = err as Record<string, unknown>;
    return {
      name: typeof obj.name === 'string' ? obj.name : undefined,
      code: typeof obj.code === 'string' ? obj.code : undefined,
      status: typeof obj.status === 'number' ? obj.status : undefined,
      message: typeof obj.message === 'string' ? obj.message : '',
    };
  }
  return { message: typeof err === 'string' ? err : '' };
}

function isNetworkError(err: unknown): boolean {
  if (err instanceof TypeError) return true;
  const { name, status, message } = getErrorShape(err);
  if (name === 'AuthRetryableFetchError' || status === 0) return true;
  return /failed to fetch|network|fetch|load failed|timed out|offline/i.test(message);
}

function mapSignInError(err: unknown): ServiceError {
  if (err instanceof ServiceError) return err;
  const { code, status, message } = getErrorShape(err);

  if (
    status === 429 ||
    code === 'over_request_rate_limit' ||
    /rate limit|too many requests/i.test(message)
  ) {
    return new ServiceError(RATE_LIMIT_ERROR, 429);
  }

  if (isNetworkError(err)) {
    return new ServiceError(NETWORK_ERROR, 503);
  }

  if (
    code === 'invalid_credentials' ||
    /invalid login credentials|invalid credentials/i.test(message) ||
    (status === 400 && /invalid/i.test(message))
  ) {
    return new ServiceError(INVALID_CREDENTIALS_ERROR, 401);
  }

  if (code === 'email_not_confirmed') {
    return new ServiceError(ACCOUNT_SETUP_ERROR, 403);
  }

  return new ServiceError(GENERIC_AUTH_ERROR, 500);
}

async function safeSignOut(): Promise<void> {
  try {
    await supabase.auth.signOut();
  } catch {
    // Best-effort cleanup; session state is cleared regardless
  }
}

let pendingOtpUser: SafeUser | null = null;
let manualSignOutInProgress = false;
let loginInFlight = false;
let hadAuthenticatedUser = false;

async function loadActiveProfileForUser(authUser: SupabaseUser): Promise<SafeUser> {
  let profile: ProfileRow | null = null;
  let profileError: unknown = null;

  try {
    const res = await supabase
      .from('profiles')
      .select('id, full_name, email, role, is_active')
      .eq('id', authUser.id)
      .maybeSingle<ProfileRow>();
    profile = res.data;
    profileError = res.error;
  } catch (err) {
    if (isNetworkError(err)) {
      throw new ServiceError(NETWORK_ERROR, 503);
    }
    await safeSignOut();
    throw new ServiceError(GENERIC_AUTH_ERROR, 500);
  }

  if (profileError) {
    if (isNetworkError(profileError)) {
      throw new ServiceError(NETWORK_ERROR, 503);
    }
    await safeSignOut();
    throw new ServiceError(ACCOUNT_SETUP_ERROR, 403);
  }

  const mappedRole = profile ? mapProfileRole(profile.role) : null;
  if (!profile || profile.is_active !== true || !mappedRole) {
    await safeSignOut();
    throw new ServiceError(ACCOUNT_SETUP_ERROR, 403);
  }

  const email = (profile.email || authUser.email || '').trim();
  const displayName = profile.full_name?.trim() || email || 'Staff Member';

  return {
    id: profile.id,
    name: displayName,
    email,
    username: (email.split('@')[0] || 'staff').toLowerCase(),
    phone: '',
    role: mappedRole,
    status: 'active',
    created_at: authUser.created_at ?? new Date().toISOString(),
    last_login_at: authUser.last_sign_in_at ?? new Date().toISOString(),
  };
}

export const supabaseAuthService: AuthService = {
  async login(email: string, password: string) {
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      throw new ServiceError(INVALID_CREDENTIALS_ERROR, 400);
    }

    loginInFlight = true;
    try {
      let data: Awaited<ReturnType<typeof supabase.auth.signInWithPassword>>['data'];
      let error: Awaited<ReturnType<typeof supabase.auth.signInWithPassword>>['error'];

      try {
        ({ data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        }));
      } catch (err) {
        throw mapSignInError(err);
      }

      if (error) {
        throw mapSignInError(error);
      }

      if (!data.user || !data.session) {
        throw new ServiceError(INVALID_CREDENTIALS_ERROR, 401);
      }

      const safeUser = await loadActiveProfileForUser(data.user);
      const requiresOtp =
        appConfig.enableOwnerManagerOtp &&
        (safeUser.role === 'owner' || safeUser.role === 'manager');

      if (requiresOtp) {
        pendingOtpUser = safeUser;
      } else {
        pendingOtpUser = null;
        hadAuthenticatedUser = true;
        setStoredSessionUserId(null);
      }

      return { user: safeUser, requiresOtp };
    } finally {
      loginInFlight = false;
    }
  },

  async verifyOtp(userId: string, otpCode: string) {
    if (otpCode.trim() !== appConfig.demoOtpCode) {
      throw new ServiceError('Invalid verification code. Try 123456 for demo.', 401);
    }
    if (!pendingOtpUser || pendingOtpUser.id !== userId) {
      throw new ServiceError('User session no longer active.', 401);
    }

    const {
      data: { user: authUser },
      error,
    } = await supabase.auth.getUser();

    if (error || !authUser || authUser.id !== userId) {
      pendingOtpUser = null;
      await safeSignOut();
      throw new ServiceError(SESSION_EXPIRED_ERROR, 401);
    }

    const verifiedUser = await loadActiveProfileForUser(authUser);
    pendingOtpUser = null;
    hadAuthenticatedUser = true;
    setStoredSessionUserId(null);
    return verifiedUser;
  },

  async logout() {
    manualSignOutInProgress = true;
    pendingOtpUser = null;
    hadAuthenticatedUser = false;
    setStoredSessionUserId(null);
    try {
      await supabase.auth.signOut();
    } finally {
      manualSignOutInProgress = false;
    }
  },

  async getCurrentUser() {
    const res = await this.restoreSession();
    return res.user;
  },

  async restoreSession(): Promise<AuthSessionRestoreResult> {
    // Clear any legacy local mock auth key; roles are never trusted from localStorage
    setStoredSessionUserId(null);

    let sessionData: Awaited<ReturnType<typeof supabase.auth.getSession>>['data'];
    let sessionError: Awaited<ReturnType<typeof supabase.auth.getSession>>['error'];

    try {
      ({ data: sessionData, error: sessionError } = await supabase.auth.getSession());
    } catch (err) {
      if (isNetworkError(err)) {
        return { user: null, errorMessage: NETWORK_ERROR };
      }
      await safeSignOut();
      return { user: null, sessionExpired: true, errorMessage: SESSION_EXPIRED_ERROR };
    }

    if (sessionError) {
      await safeSignOut();
      return { user: null, sessionExpired: true, errorMessage: SESSION_EXPIRED_ERROR };
    }

    let session = sessionData.session;
    if (!session) {
      pendingOtpUser = null;
      hadAuthenticatedUser = false;
      return { user: null };
    }

    if (pendingOtpUser && pendingOtpUser.id === session.user.id) {
      return { user: null };
    }

    if (typeof session.expires_at === 'number' && session.expires_at * 1000 <= Date.now()) {
      const { data: refreshData, error: refreshError } = await supabase.auth.refreshSession();
      if (refreshError || !refreshData.session) {
        await safeSignOut();
        hadAuthenticatedUser = false;
        return { user: null, sessionExpired: true, errorMessage: SESSION_EXPIRED_ERROR };
      }
      session = refreshData.session;
    }

    let authUser: SupabaseUser | null = null;
    let userError: unknown = null;
    try {
      const res = await supabase.auth.getUser();
      authUser = res.data.user;
      userError = res.error;
    } catch (err) {
      if (isNetworkError(err)) {
        return { user: null, errorMessage: NETWORK_ERROR };
      }
      await safeSignOut();
      hadAuthenticatedUser = false;
      return { user: null, sessionExpired: true, errorMessage: SESSION_EXPIRED_ERROR };
    }

    if (userError) {
      if (isNetworkError(userError)) {
        return { user: null, errorMessage: NETWORK_ERROR };
      }
      await safeSignOut();
      hadAuthenticatedUser = false;
      return { user: null, sessionExpired: true, errorMessage: SESSION_EXPIRED_ERROR };
    }

    if (!authUser) {
      await safeSignOut();
      hadAuthenticatedUser = false;
      return { user: null, sessionExpired: true, errorMessage: SESSION_EXPIRED_ERROR };
    }

    try {
      const safeUser = await loadActiveProfileForUser(authUser);
      hadAuthenticatedUser = true;
      return { user: safeUser };
    } catch (err) {
      hadAuthenticatedUser = false;
      return {
        user: null,
        errorMessage: err instanceof Error ? err.message : ACCOUNT_SETUP_ERROR,
      };
    }
  },

  onAuthStateChange(callback: (payload: AuthSessionChangePayload) => void): () => void {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'INITIAL_SESSION') {
        return;
      }

      if (event === 'SIGNED_OUT') {
        const wasActive = hadAuthenticatedUser;
        hadAuthenticatedUser = false;
        pendingOtpUser = null;
        setStoredSessionUserId(null);

        if (!manualSignOutInProgress && wasActive) {
          callback({
            reason: 'SESSION_EXPIRED',
            user: null,
            errorMessage: SESSION_EXPIRED_ERROR,
          });
        } else {
          callback({ reason: 'SIGNED_OUT', user: null });
        }
        return;
      }

      if (event === 'TOKEN_REFRESHED' && !session) {
        const wasActive = hadAuthenticatedUser;
        hadAuthenticatedUser = false;
        pendingOtpUser = null;
        if (!manualSignOutInProgress && wasActive) {
          callback({
            reason: 'SESSION_EXPIRED',
            user: null,
            errorMessage: SESSION_EXPIRED_ERROR,
          });
        } else {
          callback({ reason: 'SIGNED_OUT', user: null });
        }
        return;
      }

      if (!session?.user) {
        return;
      }

      if (pendingOtpUser && pendingOtpUser.id === session.user.id) {
        return;
      }

      if (event === 'SIGNED_IN' && loginInFlight) {
        return;
      }

      if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED' || event === 'SIGNED_IN') {
        try {
          const freshUser = await loadActiveProfileForUser(session.user);
          hadAuthenticatedUser = true;
          callback({
            reason: event === 'TOKEN_REFRESHED' ? 'TOKEN_REFRESHED' : 'SIGNED_IN',
            user: freshUser,
          });
        } catch (err) {
          hadAuthenticatedUser = false;
          callback({
            reason: 'PROFILE_INVALID',
            user: null,
            errorMessage: err instanceof Error ? err.message : ACCOUNT_SETUP_ERROR,
          });
        }
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  },

  async resetDemoData() {
    resetDb();
  },
};
