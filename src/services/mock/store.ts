import { createSeedDatabase, type MockDatabase } from './seed';

export type { MockDatabase };

const STORAGE_KEY = 'ornix_mock_db_v1';
const SESSION_KEY = 'ornix_auth_session_v1';

export class ServiceError extends Error {
  public readonly status: number;
  public readonly code?: string;
  public readonly field?: string;
  constructor(message: string, status = 400, code?: string, field?: string) {
    super(message);
    this.name = 'ServiceError';
    this.status = status;
    this.code = code;
    this.field = field;
  }
}

let memoryDb: MockDatabase | null = null;

export function getDb(): MockDatabase {
  if (memoryDb) return memoryDb;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      memoryDb = JSON.parse(raw) as MockDatabase;
      return memoryDb;
    }
  } catch {
    // Fallback to fresh seed if localStorage is corrupted
  }
  memoryDb = createSeedDatabase();
  saveDb(memoryDb);
  return memoryDb;
}

export function saveDb(db: MockDatabase): void {
  memoryDb = db;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Ignore storage quota errors in constrained environments
  }
}

export function resetDb(): MockDatabase {
  const fresh = createSeedDatabase();
  saveDb(fresh);
  return fresh;
}

export function getStoredSessionUserId(): string | null {
  try {
    return localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

export function setStoredSessionUserId(userId: string | null): void {
  try {
    if (userId) localStorage.setItem(SESSION_KEY, userId);
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore
  }
}

/** Simulates realistic 200-450ms API latency */
export async function simulateLatency(min = 200, max = 420): Promise<void> {
  const ms = Math.floor(Math.random() * (max - min + 1)) + min;
  await new Promise((resolve) => setTimeout(resolve, ms));
}
