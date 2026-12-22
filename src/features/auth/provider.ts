import 'expo-sqlite/localStorage/install';

import { createClient } from '@supabase/supabase-js';

import { isSupabaseConfigured, supabaseConfig } from '@/features/auth/config';
import { notConfiguredAuthProvider } from '@/features/auth/notConfiguredAuthProvider';
import { createSupabaseAuthProvider } from '@/features/auth/supabaseAuthProvider';
import type { AuthenticationProvider } from '@/features/auth/types';

function createProvider(): AuthenticationProvider {
  if (!isSupabaseConfigured) return notConfiguredAuthProvider;
  const client = createClient(supabaseConfig.url, supabaseConfig.publishableKey, {
    auth: {
      // expo-sqlite/localStorage persists the session on the device so users stay signed in across launches.
      // (undefined only while the web build pre-renders pages, where Supabase falls back to memory.)
      storage: globalThis.localStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  });
  return createSupabaseAuthProvider(client);
}

/** The app-wide authentication provider, chosen from build-time configuration. */
export const authProvider: AuthenticationProvider = createProvider();
