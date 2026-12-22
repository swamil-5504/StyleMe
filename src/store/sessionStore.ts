import { useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { keyValueStore } from '@/services/storage/keyValueStore';

export type SessionMode = 'none' | 'guest';

type SessionState = {
  mode: SessionMode;
  continueAsGuest: () => void;
  signOut: () => void;
};

/**
 * App session. v0.1 supports local guest mode only; email accounts arrive in v0.2
 * behind the AuthenticationProvider interface.
 */
export const useSessionStore = create<SessionState>()(
  persist(
    (set) => ({
      mode: 'none',
      continueAsGuest: () => set({ mode: 'guest' }),
      signOut: () => set({ mode: 'none' }),
    }),
    {
      name: 'styleme.session',
      version: 1,
      storage: createJSONStorage(() => keyValueStore),
      partialize: (s) => ({ mode: s.mode }),
    },
  ),
);

const subscribeHydration = (onChange: () => void) => useSessionStore.persist.onFinishHydration(onChange);
const getHydrated = () => useSessionStore.persist.hasHydrated();

/** True once the persisted session has been read from storage (sync or async backends). */
export function useSessionHydrated(): boolean {
  return useSyncExternalStore(subscribeHydration, getHydrated, getHydrated);
}
