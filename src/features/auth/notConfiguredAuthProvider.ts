import { AuthError, type AuthenticationProvider } from '@/features/auth/types';

const fail = async (): Promise<never> => {
  throw new AuthError('not-configured', 'Email accounts are not set up in this build. Continue as a guest.');
};

/** Used when no Supabase credentials are configured: the app runs in guest-only mode. */
export const notConfiguredAuthProvider: AuthenticationProvider = {
  isConfigured: false,
  signUp: fail,
  signIn: fail,
  signOut: async () => {},
  requestPasswordReset: fail,
  completePasswordReset: fail,
  getCurrentUser: async () => null,
  onAuthStateChange: () => () => {},
};
