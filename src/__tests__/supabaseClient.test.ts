import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const createClientMock = vi.fn(() => ({ mockClient: true }));

vi.mock('@supabase/supabase-js', () => ({
  createClient: createClientMock,
}));

describe('Supabase client singleton and env validation', () => {
  beforeEach(() => {
    vi.resetModules();
    createClientMock.mockClear();
    delete (globalThis as Record<string, unknown>).__ornixSupabaseClient;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    delete (globalThis as Record<string, unknown>).__ornixSupabaseClient;
  });

  it('fails with a clear developer-facing error when env variables are missing', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');

    await expect(import('@/lib/supabase')).rejects.toThrow(
      /VITE_SUPABASE_URL.*VITE_SUPABASE_ANON_KEY/,
    );
  });

  it('creates one client with persistent session and auto token refresh and reuses existing singleton', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'sb_publishable_test_key');

    const mod1 = await import('@/lib/supabase');
    expect(createClientMock).toHaveBeenCalledTimes(1);
    expect(createClientMock).toHaveBeenCalledWith(
      'https://example.supabase.co',
      'sb_publishable_test_key',
      {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      },
    );

    vi.resetModules();
    const mod2 = await import('@/lib/supabase');
    expect(createClientMock).toHaveBeenCalledTimes(1);
    expect(mod2.supabase).toBe(mod1.supabase);
  });
});
