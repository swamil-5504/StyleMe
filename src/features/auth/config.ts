/** Public Supabase settings (safe to ship; row level security protects data). Never put a secret key here. */
export const supabaseConfig = {
  url: process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '',
  publishableKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '',
};

export const isSupabaseConfigured = Boolean(supabaseConfig.url && supabaseConfig.publishableKey);
