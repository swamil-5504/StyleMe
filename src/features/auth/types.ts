export type AuthUser = { id: string; email: string };

export type SignUpResult = { status: 'signed-in'; user: AuthUser } | { status: 'confirmation-required'; email: string };

export type AuthErrorCode =
  | 'invalid-credentials'
  | 'email-not-confirmed'
  | 'email-taken'
  | 'weak-password'
  | 'invalid-code'
  | 'rate-limited'
  | 'network'
  | 'not-configured'
  | 'unknown';

export class AuthError extends Error {
  constructor(
    readonly code: AuthErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'AuthError';
  }
}

/** Email/password authentication. Implementations: Supabase (cloud) or "not configured" (guest-only builds). */
export interface AuthenticationProvider {
  readonly isConfigured: boolean;
  signUp(email: string, password: string): Promise<SignUpResult>;
  signIn(email: string, password: string): Promise<AuthUser>;
  signOut(): Promise<void>;
  /** Emails a one-time recovery code. */
  requestPasswordReset(email: string): Promise<void>;
  /** Verifies the emailed code and sets a new password; leaves the user signed in. */
  completePasswordReset(email: string, code: string, newPassword: string): Promise<AuthUser>;
  getCurrentUser(): Promise<AuthUser | null>;
  /** Calls back with the signed-in user, or null after sign-out or session expiry. Returns an unsubscribe. */
  onAuthStateChange(listener: (user: AuthUser | null) => void): () => void;
}
