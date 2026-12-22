import * as Crypto from 'expo-crypto';

import { getDatabase } from '@/database/database';
import { createProfileRepository } from '@/database/repositories/profileRepository';
import { createWardrobeRepository } from '@/database/repositories/wardrobeRepository';
import { authProvider } from '@/features/auth/provider';
import type { AuthUser, SignUpResult } from '@/features/auth/types';
import { deleteImageFiles } from '@/services/images/imageStore';
import { useSessionStore } from '@/store/sessionStore';

/**
 * Session orchestration: keeps the auth provider, the local SQLite user row and the persisted session store
 * consistent. Screens call these functions instead of touching the provider or the store directly.
 */
async function profiles() {
  return createProfileRepository(await getDatabase());
}

async function enterAccount(user: AuthUser): Promise<void> {
  await (await profiles()).ensureUser({ id: user.id, email: user.email || null, isGuest: false });
  useSessionStore.getState().setAccount(user.id, user.email);
}

export async function startGuestSession(): Promise<void> {
  const guestId = useSessionStore.getState().guestId ?? `guest-${Crypto.randomUUID()}`;
  await (await profiles()).ensureUser({ id: guestId, email: null, isGuest: true });
  useSessionStore.getState().setGuest(guestId);
}

export async function signIn(email: string, password: string): Promise<void> {
  await enterAccount(await authProvider.signIn(email, password));
}

export async function signUp(email: string, password: string): Promise<SignUpResult> {
  const result = await authProvider.signUp(email, password);
  if (result.status === 'signed-in') await enterAccount(result.user);
  return result;
}

export async function completePasswordReset(email: string, code: string, newPassword: string): Promise<void> {
  await enterAccount(await authProvider.completePasswordReset(email, code, newPassword));
}

export async function signOut(): Promise<void> {
  const { mode } = useSessionStore.getState();
  // Clear locally first so a network failure can never leave the user stuck signed in on this device.
  useSessionStore.getState().clearSession();
  if (mode === 'account') {
    try {
      await authProvider.signOut();
    } catch (error) {
      console.warn('[auth] remote sign-out failed; local session already cleared', error);
    }
  }
}

export function completeOnboarding(): void {
  const { userId, markOnboarded } = useSessionStore.getState();
  if (userId) markOnboarded(userId);
}

/**
 * Keeps an account session valid: if Supabase reports no session (expired, revoked, signed out elsewhere)
 * while the app thinks it is signed in, return to the welcome screen. Returns an unsubscribe function.
 */
export function watchAuthSession(): () => void {
  if (!authProvider.isConfigured) return () => {};
  const check = (user: AuthUser | null) => {
    const s = useSessionStore.getState();
    if (s.mode === 'account' && (!user || user.id !== s.userId)) s.clearSession();
  };
  void authProvider.getCurrentUser().then(check, (e: unknown) => console.warn('[auth] session check failed', e));
  return authProvider.onAuthStateChange(check);
}

/**
 * Deletes the current user's on-device data (profile, preferences, wardrobe items and their photos)
 * and ends the session. Cloud accounts themselves are not deleted.
 */
export async function deleteLocalDataAndSignOut(): Promise<void> {
  const { userId, mode } = useSessionStore.getState();
  if (userId) {
    const paths = await createWardrobeRepository(await getDatabase()).allImagePaths(userId);
    await (await profiles()).deleteUser(userId); // cascades to preferences, clothing items and jobs
    deleteImageFiles(paths);
  }
  if (mode === 'guest') useSessionStore.setState({ guestId: null });
  if (userId) {
    useSessionStore.setState((s) => {
      const { [userId]: _removed, ...rest } = s.onboarded;
      return { onboarded: rest };
    });
  }
  await signOut();
}
