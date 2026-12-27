/**
 * Core-functionality regression suite. Renders the REAL routes in src/app with expo-router's testing
 * library, backed by a real in-memory SQLite database, and walks the flows every release must keep working:
 * startup, welcome, guest mode, the five tabs, home, profile, leaving guest mode and local persistence.
 *
 * If a change breaks one of these tests, fix the change, not the test. See CI_CD.md.
 */
import { act, fireEvent, renderRouter, screen, testRouter, type RenderRouterResult } from 'expo-router/testing-library';
import { router } from 'expo-router';
import { Alert } from 'react-native';

import { migrateDatabase, type MigratableDatabase } from '@/database/migrations';
import { createProfileRepository } from '@/database/repositories/profileRepository';
import { useSessionStore } from '@/store/sessionStore';

import { createTestDatabase } from '../helpers/nodeSqlite';

// In-memory key-value store standing in for expo-sqlite/kv-store, so the session really persists between "launches".
// The map lives inside the factory because the session store reads storage while imports are still running.
jest.mock('@/services/storage/keyValueStore', () => {
  const store = new Map<string, string>();
  return {
    store,
    keyValueStore: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
  };
});
const mockKv: Map<string, string> = jest.requireMock('@/services/storage/keyValueStore').store;
// Supabase's auth storage polyfill needs the native SQLite module; the regression suite runs without cloud auth.
jest.mock('expo-sqlite/localStorage/install', () => ({}));
jest.mock('@/services/images/imageStore', () => ({ deleteImageFiles: jest.fn() }));
jest.mock('expo-crypto', () => ({ randomUUID: jest.fn(() => 'regression-uuid') }));

let mockDb: ReturnType<typeof createTestDatabase>;
jest.mock('@/database/database', () => ({ getDatabase: async () => mockDb }));

jest.setTimeout(60_000);

const APP_DIR = './src/app';
const GUEST_ID = 'guest-regression-uuid';
const TABS = ['/home', '/closet', '/stylist', '/saved', '/profile'] as const;

/**
 * expo-router's testing library runs on Jest fake timers: redirects, focus effects and async storage work only
 * progress when timers and promises are flushed. Call after every render or interaction.
 */
async function settle() {
  for (let i = 0; i < 10; i++) {
    await act(async () => {
      await jest.runOnlyPendingTimersAsync();
    });
  }
}

let app: RenderRouterResult;

async function launchApp(initialUrl = '/') {
  app = await renderRouter(APP_DIR, { initialUrl });
  await settle();
  if (app.getPathname() === '/') await reenterEntryGate();
}

async function press(text: string) {
  await act(async () => {
    fireEvent.press(screen.getByText(text));
  });
  await settle();
}

/** Simulates a cold start: in-memory state is wiped and the session is read back from storage, as on a device. */
async function relaunchFromStorage() {
  const persisted = mockKv.get('styleme.session');
  useSessionStore.setState({ mode: 'none', userId: null, email: null, guestId: null, onboarded: {} });
  if (persisted !== undefined) mockKv.set('styleme.session', persisted); // setState above wrote the reset through
  await act(async () => {
    await useSessionStore.persist.rehydrate();
  });
}

/**
 * When a guard change sends the stack back to the entry route, the entry route's <Redirect> runs on a native
 * focus event that Jest's mocked native stack does not emit. Re-entering '/' is the same decision on a fresh
 * mount, so the gate's choice is still what the test sees.
 */
async function reenterEntryGate() {
  expect(screen).toHavePathname('/');
  await act(async () => router.replace('/'));
  await settle();
}

async function startAsOnboardedGuest() {
  await launchApp();
  await press('Continue as guest');
  useSessionStore.getState().markOnboarded(GUEST_ID);
  // Same as Welcome does after a guest session starts: the entry gate decides where to go.
  await act(async () => router.replace('/'));
  await settle();
}

beforeEach(async () => {
  mockKv.clear();
  mockDb = createTestDatabase();
  await migrateDatabase(mockDb as unknown as MigratableDatabase);
  useSessionStore.setState({ mode: 'none', userId: null, email: null, guestId: null, onboarded: {} });
});

afterEach(() => {
  // Each test is a fresh app launch: drop timers and renders left over from the previous one.
  jest.clearAllTimers();
  jest.restoreAllMocks();
});

describe('regression: startup and welcome', () => {
  it('starts on the welcome screen when nobody is signed in', async () => {
    await launchApp();
    expect(await screen.findByText('StyleMe')).toBeTruthy();
    expect(screen).toHavePathname('/welcome');
    expect(screen.getByText('Your personal stylist')).toBeTruthy();
    expect(screen.getByText('Continue as guest')).toBeTruthy();
  });

  it('protects app routes from signed-out users', async () => {
    await launchApp('/home');
    expect(screen).toHavePathname('/welcome');
    expect(screen.queryByText('Shortcuts')).toBeNull(); // no home content leaks to a signed-out user
    expect(screen.getByText('Continue as guest')).toBeTruthy();
  });
});

describe('regression: guest mode', () => {
  it('continue as guest creates a local guest user and opens onboarding', async () => {
    await launchApp();
    await press('Continue as guest');
    expect(useSessionStore.getState()).toMatchObject({ mode: 'guest', userId: GUEST_ID, guestId: GUEST_ID });
    expect(screen).toHavePathname('/onboarding');
    const profile = await createProfileRepository(mockDb).getProfile(GUEST_ID);
    expect(profile?.user.isGuest).toBe(true);
  });

  it('keeps the guest session across an app restart', async () => {
    await startAsOnboardedGuest();
    expect(mockKv.get('styleme.session')).toContain(GUEST_ID);

    await relaunchFromStorage();
    expect(useSessionStore.getState()).toMatchObject({ mode: 'guest', userId: GUEST_ID });
    await launchApp();
    expect(await screen.findByText("Today's outfit")).toBeTruthy();
    expect(screen).toHavePathname('/home');
  });
});

describe('regression: tabs', () => {
  it('opens every one of the five tabs', async () => {
    await startAsOnboardedGuest();
    const expectations: Record<(typeof TABS)[number], string> = {
      '/home': 'Shortcuts',
      '/closet': 'Start your closet',
      '/stylist': 'AI Stylist',
      '/saved': 'Saved outfits',
      '/profile': 'Profile',
    };
    for (const tab of TABS) {
      await testRouter.navigate(tab);
      await settle();
      expect(screen).toHavePathname(tab);
      expect((await screen.findAllByText(expectations[tab])).length).toBeGreaterThan(0);
    }
  });

  it('renders the home screen for an empty closet', async () => {
    await startAsOnboardedGuest();
    expect(screen).toHavePathname('/home');
    expect(await screen.findByText('Nothing to style yet')).toBeTruthy();
    expect(screen.getAllByText('Add clothing').length).toBeGreaterThan(0);
    expect(screen.getAllByText('My Closet').length).toBeGreaterThan(0);
    expect(screen.getByText('Shortcuts')).toBeTruthy();
  });

  it('renders the guest profile', async () => {
    await startAsOnboardedGuest();
    await testRouter.navigate('/profile');
    await settle();
    expect(await screen.findByText('Guest')).toBeTruthy();
    expect(screen.getByText('Guest · stored on this device')).toBeTruthy();
    expect(screen.getByText('Style preferences')).toBeTruthy();
    expect(screen.getByText('Settings')).toBeTruthy();
  });
});

describe('regression: leaving guest mode', () => {
  it('returns to welcome and keeps guest data for next time', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
      buttons?.find((b) => b.style === 'destructive')?.onPress?.();
    });
    await startAsOnboardedGuest();
    await testRouter.push('/settings');
    await settle();
    await press('Leave guest mode');

    expect(useSessionStore.getState()).toMatchObject({ mode: 'none', userId: null, guestId: GUEST_ID });
    expect(screen.queryByText('Leave guest mode')).toBeNull(); // settings are no longer reachable
    await reenterEntryGate();
    expect(await screen.findByText('Continue as guest')).toBeTruthy();
    // Guest profile survives and is resumed.
    expect(await createProfileRepository(mockDb).getProfile(GUEST_ID)).not.toBeNull();
    await press('Continue as guest');
    expect(useSessionStore.getState().userId).toBe(GUEST_ID);
    expect(screen).toHavePathname('/home'); // already onboarded: straight back in
  });
});

describe('regression: copy look', () => {
  it('opens and asks to connect the PC when it is not paired', async () => {
    await startAsOnboardedGuest();
    await act(async () => router.navigate('/copy-look'));
    await settle();
    expect(screen).toHavePathname('/copy-look');
    expect(screen.getByText('Connect your PC')).toBeTruthy();
  });
});
