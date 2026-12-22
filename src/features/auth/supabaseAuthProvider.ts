import type { AuthError as SupabaseAuthError, SupabaseClient, User } from '@supabase/supabase-js';

import { AuthError, type AuthenticationProvider, type AuthUser } from '@/features/auth/types';
import { normalizeEmail } from '@/features/auth/validation';

function toAuthUser(user: User | null | undefined): AuthUser | null {
  if (!user?.id) return null;
  return { id: user.id, email: user.email ?? '' };
}

/** Maps Supabase errors to stable codes and user-facing messages. */
export function mapSupabaseError(error: Pick<SupabaseAuthError, 'message' | 'status'> & { code?: string }): AuthError {
  const code = error.code ?? '';
  const message = error.message.toLowerCase();
  if (code === 'invalid_credentials' || message.includes('invalid login credentials')) {
    return new AuthError('invalid-credentials', 'That email and password do not match.');
  }
  if (code === 'email_not_confirmed' || message.includes('email not confirmed')) {
    return new AuthError('email-not-confirmed', 'Confirm your email first. Check your inbox for the link.');
  }
  if (code === 'user_already_exists' || code === 'email_exists' || message.includes('already registered')) {
    return new AuthError('email-taken', 'An account with this email already exists. Try signing in.');
  }
  if (code === 'weak_password' || message.includes('password should')) {
    return new AuthError('weak-password', 'Choose a stronger password.');
  }
  if (code === 'otp_expired' || message.includes('token has expired') || message.includes('invalid otp')) {
    return new AuthError('invalid-code', 'That code is wrong or has expired. Request a new one.');
  }
  if (error.status === 429 || code.includes('rate_limit')) {
    return new AuthError('rate-limited', 'Too many attempts. Wait a minute and try again.');
  }
  if (message.includes('network') || message.includes('fetch')) {
    return new AuthError('network', 'No connection. Check your internet and try again.');
  }
  return new AuthError('unknown', 'Something went wrong. Please try again.');
}

export function createSupabaseAuthProvider(client: SupabaseClient): AuthenticationProvider {
  return {
    isConfigured: true,

    async signUp(email, password) {
      const { data, error } = await client.auth.signUp({ email: normalizeEmail(email), password });
      if (error) throw mapSupabaseError(error);
      // With "Confirm email" enabled (Supabase default) no session is returned until the link is opened.
      // Supabase also returns a user with no identities for an existing email, to avoid leaking accounts.
      if (data.user && data.user.identities?.length === 0) {
        throw new AuthError('email-taken', 'An account with this email already exists. Try signing in.');
      }
      const user = toAuthUser(data.session?.user);
      if (user) return { status: 'signed-in', user };
      return { status: 'confirmation-required', email: normalizeEmail(email) };
    },

    async signIn(email, password) {
      const { data, error } = await client.auth.signInWithPassword({ email: normalizeEmail(email), password });
      if (error) throw mapSupabaseError(error);
      const user = toAuthUser(data.user);
      if (!user) throw new AuthError('unknown', 'Sign-in did not return a user.');
      return user;
    },

    async signOut() {
      const { error } = await client.auth.signOut();
      if (error) throw mapSupabaseError(error);
    },

    async requestPasswordReset(email) {
      const { error } = await client.auth.resetPasswordForEmail(normalizeEmail(email));
      if (error) throw mapSupabaseError(error);
    },

    async completePasswordReset(email, code, newPassword) {
      const verified = await client.auth.verifyOtp({
        email: normalizeEmail(email),
        token: code.trim(),
        type: 'recovery',
      });
      if (verified.error) throw mapSupabaseError(verified.error);
      const updated = await client.auth.updateUser({ password: newPassword });
      if (updated.error) throw mapSupabaseError(updated.error);
      const user = toAuthUser(updated.data.user);
      if (!user) throw new AuthError('unknown', 'Password reset did not return a user.');
      return user;
    },

    async getCurrentUser() {
      const { data } = await client.auth.getSession();
      return toAuthUser(data.session?.user);
    },

    onAuthStateChange(listener) {
      const { data } = client.auth.onAuthStateChange((_event, session) => listener(toAuthUser(session?.user)));
      return () => data.subscription.unsubscribe();
    },
  };
}
