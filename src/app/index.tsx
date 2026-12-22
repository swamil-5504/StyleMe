import { Redirect } from 'expo-router';

import { useSessionHydrated, useSessionStore } from '@/store/sessionStore';

/** Entry gate: routes to the tabs when a session exists, otherwise to the welcome screen. */
export default function Index() {
  const hydrated = useSessionHydrated();
  const mode = useSessionStore((s) => s.mode);
  if (!hydrated) return null;
  return <Redirect href={mode === 'none' ? '/welcome' : '/home'} />;
}
