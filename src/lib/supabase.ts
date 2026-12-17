import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const globalForSupabase = globalThis as typeof globalThis & {
  __ornixSupabaseClient?: SupabaseClient;
};

/** Validates required Supabase client environment configuration */
export function assertSupabaseEnv(
  url: string | undefined,
  anonKey: string | undefined,
): { url: string; anonKey: string } {
  const cleanUrl = url?.trim();
  const cleanKey = anonKey?.trim();
  const missing: string[] = [];
  if (!cleanUrl) missing.push('VITE_SUPABASE_URL');
  if (!cleanKey) missing.push('VITE_SUPABASE_ANON_KEY');
  if (missing.length > 0 || !cleanUrl || !cleanKey) {
    throw new Error(
      `Missing required Supabase environment variable(s): ${missing.join(', ')}. Define them in your .env file (see .env.example).`,
    );
  }
  return { url: cleanUrl, anonKey: cleanKey };
}

function getOrCreateSupabaseClient(): SupabaseClient {
  if (globalForSupabase.__ornixSupabaseClient) {
    return globalForSupabase.__ornixSupabaseClient;
  }

  const { url, anonKey } = assertSupabaseEnv(
    import.meta.env.VITE_SUPABASE_URL,
    import.meta.env.VITE_SUPABASE_ANON_KEY,
  );

  const client = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  globalForSupabase.__ornixSupabaseClient = client;
  return client;
}

/** Single shared Supabase client instance (reused across HMR reloads) */
export const supabase: SupabaseClient = getOrCreateSupabaseClient();
