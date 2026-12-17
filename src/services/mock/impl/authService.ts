import { appConfig } from '@/config/app';
import type { AuthService } from '@/services/api';
import type { SafeUser, User } from '@/types';
import {
  getDb,
  getStoredSessionUserId,
  resetDb,
  saveDb,
  ServiceError,
  setStoredSessionUserId,
  simulateLatency,
} from '../store';

function toSafeUser(u: User): SafeUser {
  const { password_hash: _pw, ...safe } = u;
  return safe;
}

export const mockAuthService: AuthService = {
  async login(identifier: string, password: string) {
    await simulateLatency(220, 400);
    const db = getDb();
    const cleanId = identifier.trim().toLowerCase();
    const user = db.users.find(
      (u) => u.email.toLowerCase() === cleanId || u.username.toLowerCase() === cleanId,
    );

    if (!user || user.password_hash !== password) {
      throw new ServiceError('Invalid email/username or password.', 401);
    }

    if (user.status !== 'active') {
      throw new ServiceError(
        `This account has been deactivated${user.deactivation_reason ? `: ${user.deactivation_reason}` : '.'}`,
        403,
      );
    }

    const requiresOtp =
      appConfig.enableOwnerManagerOtp &&
      (user.role === 'owner' || user.role === 'manager');

    if (!requiresOtp) {
      user.last_login_at = new Date().toISOString();
      saveDb(db);
      setStoredSessionUserId(user.id);
    }

    return {
      user: toSafeUser(user),
      requiresOtp,
    };
  },

  async verifyOtp(userId: string, otpCode: string) {
    await simulateLatency(200, 350);
    if (otpCode.trim() !== appConfig.demoOtpCode) {
      throw new ServiceError('Invalid verification code. Try 123456 for demo.', 401);
    }
    const db = getDb();
    const user = db.users.find((u) => u.id === userId && u.status === 'active');
    if (!user) throw new ServiceError('User session no longer active.', 401);
    user.last_login_at = new Date().toISOString();
    saveDb(db);
    setStoredSessionUserId(user.id);
    return toSafeUser(user);
  },

  async logout() {
    await simulateLatency(120, 200);
    setStoredSessionUserId(null);
  },

  async getCurrentUser() {
    const userId = getStoredSessionUserId();
    if (!userId) return null;
    const db = getDb();
    const user = db.users.find((u) => u.id === userId && u.status === 'active');
    if (!user) {
      setStoredSessionUserId(null);
      return null;
    }
    return toSafeUser(user);
  },

  async restoreSession() {
    const user = await this.getCurrentUser();
    return { user };
  },

  onAuthStateChange() {
    return () => {};
  },

  async resetDemoData() {
    await simulateLatency(200, 320);
    resetDb();
  },
};
