import { migrateDatabase, type MigratableDatabase } from '@/database/migrations';
import { createProfileRepository } from '@/database/repositories/profileRepository';
import {
  deleteLocalDataAndSignOut,
  signIn,
  signOut,
  startGuestSession,
  watchAuthSession,
} from '@/features/auth/session';
import type { AuthenticationProvider, AuthUser } from '@/features/auth/types';
import { useSessionStore } from '@/store/sessionStore';

import { createTestDatabase } from './helpers/nodeSqlite';

jest.mock('@/services/storage/keyValueStore', () => ({
  keyValueStore: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
}));
jest.mock('@/services/images/imageStore', () => ({ deleteImageFiles: jest.fn() }));
jest.mock('expo-crypto', () => ({ randomUUID: jest.fn(() => 'uuid-1') }));

let mockDb: ReturnType<typeof createTestDatabase>;
jest.mock('@/database/database', () => ({ getDatabase: async () => mockDb }));

let authListener: ((u: AuthUser | null) => void) | null = null;
const mockProvider: jest.Mocked<AuthenticationProvider> = {
  isConfigured: true,
  signUp: jest.fn(),
  signIn: jest.fn(),
  signOut: jest.fn(),
  requestPasswordReset: jest.fn(),
  completePasswordReset: jest.fn(),
  getCurrentUser: jest.fn(async () => null),
  onAuthStateChange: jest.fn((l) => {
    authListener = l;
    return () => {};
  }),
};
// Getter: the factory runs before mockProvider is initialised; imports read it lazily at call time.
jest.mock('@/features/auth/provider', () => ({
  get authProvider() {
    return mockProvider;
  },
}));

beforeEach(async () => {
  mockDb = createTestDatabase();
  await migrateDatabase(mockDb as unknown as MigratableDatabase);
  useSessionStore.setState({ mode: 'none', userId: null, email: null, guestId: null, onboarded: {} });
  jest.clearAllMocks();
});

describe('session orchestration', () => {
  it('creates a guest user row and resumes the same guest later', async () => {
    await startGuestSession();
    expect(useSessionStore.getState()).toMatchObject({ mode: 'guest', userId: 'guest-uuid-1' });
    await signOut();
    await startGuestSession();
    expect(useSessionStore.getState().userId).toBe('guest-uuid-1');
    const profile = await createProfileRepository(mockDb).getProfile('guest-uuid-1');
    expect(profile?.user.isGuest).toBe(true);
  });

  it('signs in, creating the local account row', async () => {
    mockProvider.signIn.mockResolvedValue({ id: 'acct-1', email: 'a@b.co' });
    await signIn('a@b.co', 'password1');
    expect(useSessionStore.getState()).toMatchObject({ mode: 'account', userId: 'acct-1', email: 'a@b.co' });
    expect((await createProfileRepository(mockDb).getProfile('acct-1'))?.user.email).toBe('a@b.co');
  });

  it('does not change the session when sign-in fails', async () => {
    mockProvider.signIn.mockRejectedValue(new Error('bad'));
    await expect(signIn('a@b.co', 'x')).rejects.toThrow('bad');
    expect(useSessionStore.getState().mode).toBe('none');
  });

  it('clears the local session even if remote sign-out fails', async () => {
    useSessionStore.getState().setAccount('acct-1', 'a@b.co');
    mockProvider.signOut.mockRejectedValue(new Error('offline'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    await signOut();
    expect(useSessionStore.getState().mode).toBe('none');
    warn.mockRestore();
  });

  it('signs out locally when the cloud session disappears', async () => {
    useSessionStore.getState().setAccount('acct-1', 'a@b.co');
    watchAuthSession();
    await Promise.resolve();
    expect(useSessionStore.getState().mode).toBe('none'); // getCurrentUser() returned null
    useSessionStore.getState().setAccount('acct-1', 'a@b.co');
    authListener?.({ id: 'acct-1', email: 'a@b.co' });
    expect(useSessionStore.getState().mode).toBe('account');
    authListener?.(null);
    expect(useSessionStore.getState().mode).toBe('none');
  });

  it('deletes guest data and forgets the guest', async () => {
    await startGuestSession();
    useSessionStore.getState().markOnboarded('guest-uuid-1');
    await deleteLocalDataAndSignOut();
    expect(useSessionStore.getState()).toMatchObject({ mode: 'none', guestId: null, onboarded: {} });
    expect(await createProfileRepository(mockDb).getProfile('guest-uuid-1')).toBeNull();
  });
});
