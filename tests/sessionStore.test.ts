import { useSessionStore } from '@/store/sessionStore';

jest.mock('@/services/storage/keyValueStore', () => {
  const mem = new Map<string, string>();
  return {
    keyValueStore: {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    },
  };
});

describe('sessionStore', () => {
  it('starts signed out and enters/leaves guest mode', () => {
    expect(useSessionStore.getState().mode).toBe('none');
    useSessionStore.getState().continueAsGuest();
    expect(useSessionStore.getState().mode).toBe('guest');
    useSessionStore.getState().signOut();
    expect(useSessionStore.getState().mode).toBe('none');
  });
});
