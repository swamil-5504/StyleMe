import { Redirect } from 'expo-router';

import { useRouteAccess, useSessionHydrated } from '@/store/sessionStore';

/** Entry gate: sends the user to welcome, onboarding or home depending on the session. */
export default function Index() {
  const hydrated = useSessionHydrated();
  const access = useRouteAccess();
  if (!hydrated) return null;
  if (access === 'signed-out') return <Redirect href="/welcome" />;
  if (access === 'onboarding') return <Redirect href="/onboarding" />;
  return <Redirect href="/home" />;
}
