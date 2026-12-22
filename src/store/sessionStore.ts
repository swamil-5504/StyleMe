import { useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { keyValueStore } from '@/services/storage/keyValueStore';

export type SessionMode = 'none' | 'guest' | 'account';

export type SessionState = {
  mode: SessionMode;
  /** Local user id: a generated id for guests, the Supabase user id for accounts. */
  userId: string | null;
  email: string | null;
  /** Kept after leaving guest mode so returning as a guest resumes the same on-device profile. */
  guestId: string | null;
  /** User ids that finished (or skipped) onboarding on this device. */
  onboarded: Record<string, true>;
  setGuest: (guestId: string) => void;
  setAccount: (userId: string, email: string) => void;
  markOnboarded: (userId: string) => void;
  clearSession: () => void;
};

export const useSessionStore = create<SessionState>()(
  persist(
    (set) => ({
      mode: 'none',
      userId: null,
      email: null,
      guestId: null,
      onboarded: {},
      setGuest: (guestId) => set({ mode: 'guest', userId: guestId, email: null, guestId }),
      setAccount: (userId, email) => set({ mode: 'account', userId, email }),
      markOnboarded: (userId) => set((s) => ({ onboarded: { ...s.onboarded, [userId]: true } })),
      clearSession: () => set({ mode: 'none', userId: null, email: null }),
    }),
    {
      name: 'styleme.session',
      version: 2,
      storage: createJSONStorage(() => keyValueStore),
      partialize: ({ mode, userId, email, guestId, onboarded }) => ({ mode, userId, email, guestId, onboarded }),
      // v1 (0.1.0) stored only { mode: 'guest' | 'none' } without a user id; such sessions restart at Welcome.
      migrate: (persisted, version) => {
        if (version < 2) return { mode: 'none', userId: null, email: null, guestId: null, onboarded: {} };
        return persisted as SessionState;
      },
    },
  ),
);

const subscribeHydration = (onChange: () => void) => useSessionStore.persist.onFinishHydration(onChange);
const getHydrated = () => useSessionStore.persist.hasHydrated();

/** True once the persisted session has been read from storage (sync or async backends). */
export function useSessionHydrated(): boolean {
  return useSyncExternalStore(subscribeHydration, getHydrated, getHydrated);
}

export type RouteAccess = 'signed-out' | 'onboarding' | 'app';

/** Which part of the app the current session may see. */
export function routeAccess(s: Pick<SessionState, 'mode' | 'userId' | 'onboarded'>): RouteAccess {
  if (s.mode === 'none' || !s.userId) return 'signed-out';
  return s.onboarded[s.userId] ? 'app' : 'onboarding';
}

export function useRouteAccess(): RouteAccess {
  return useSessionStore(routeAccess);
}
