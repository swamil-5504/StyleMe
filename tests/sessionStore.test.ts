import { routeAccess, useSessionStore } from '@/store/sessionStore';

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

const reset = () => useSessionStore.setState({ mode: 'none', userId: null, email: null, guestId: null, onboarded: {} });

describe('sessionStore', () => {
  beforeEach(reset);

  it('routes guests through onboarding once', () => {
    const s = useSessionStore.getState();
    expect(routeAccess(useSessionStore.getState())).toBe('signed-out');
    s.setGuest('guest-1');
    expect(routeAccess(useSessionStore.getState())).toBe('onboarding');
    useSessionStore.getState().markOnboarded('guest-1');
    expect(routeAccess(useSessionStore.getState())).toBe('app');
  });

  it('keeps the guest id after leaving guest mode so the profile can be resumed', () => {
    useSessionStore.getState().setGuest('guest-1');
    useSessionStore.getState().clearSession();
    const s = useSessionStore.getState();
    expect(s).toMatchObject({ mode: 'none', userId: null, guestId: 'guest-1' });
  });

  it('tracks onboarding per user', () => {
    const s = useSessionStore.getState();
    s.setGuest('guest-1');
    s.markOnboarded('guest-1');
    useSessionStore.getState().setAccount('acct-1', 'a@b.co');
    expect(routeAccess(useSessionStore.getState())).toBe('onboarding');
  });

  it('discards v1 persisted sessions that had no user id', async () => {
    const migrate = useSessionStore.persist.getOptions().migrate!;
    expect(await migrate({ mode: 'guest' }, 1)).toMatchObject({ mode: 'none', userId: null });
  });
});
