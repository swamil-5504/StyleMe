import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { watchAuthSession } from '@/features/auth/session';
import { useRouteAccess, useSessionHydrated } from '@/store/sessionStore';
import { colors } from '@/theme/tokens';

void SplashScreen.preventAutoHideAsync();

const stackedHeader = {
  headerShown: true,
  headerShadowVisible: false,
  headerBackButtonDisplayMode: 'minimal',
  headerTintColor: colors.text,
  headerStyle: { backgroundColor: colors.background },
} as const;

export default function RootLayout() {
  const hydrated = useSessionHydrated();
  const access = useRouteAccess();
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } }));

  useEffect(() => {
    if (hydrated) void SplashScreen.hideAsync();
  }, [hydrated]);

  useEffect(() => watchAuthSession(), []);

  return (
    <QueryClientProvider client={queryClient}>
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.background }}>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
          <Stack.Screen name="index" />
          <Stack.Protected guard={access === 'signed-out'}>
            <Stack.Screen name="welcome" options={{ animation: 'fade' }} />
            <Stack.Screen name="(auth)" />
          </Stack.Protected>
          <Stack.Protected guard={access === 'onboarding'}>
            <Stack.Screen name="onboarding" options={{ animation: 'fade', gestureEnabled: false }} />
          </Stack.Protected>
          <Stack.Protected guard={access === 'app'}>
            <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
            <Stack.Screen name="saved" options={{ ...stackedHeader, title: '' }} />
            <Stack.Screen name="trend/[id]" options={{ ...stackedHeader, title: '' }} />
            <Stack.Screen name="preferences" options={stackedHeader} />
            <Stack.Screen name="settings" options={{ ...stackedHeader, title: 'Settings' }} />
            <Stack.Screen name="processing" options={{ ...stackedHeader, title: 'Photo processing' }} />
            <Stack.Screen
              name="clothing/add"
              options={{ presentation: 'formSheet', sheetAllowedDetents: [0.7, 0.9], sheetGrabberVisible: true }}
            />
            <Stack.Screen name="clothing/camera" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
            <Stack.Screen
              name="clothing/new"
              options={{ ...stackedHeader, presentation: 'modal', title: 'Add details' }}
            />
            <Stack.Screen name="clothing/[id]/index" options={{ ...stackedHeader, title: '' }} />
            <Stack.Screen
              name="clothing/[id]/edit"
              options={{ ...stackedHeader, presentation: 'modal', title: 'Edit details' }}
            />
            <Stack.Screen name="outfit/[signature]" options={{ ...stackedHeader, title: 'Outfit' }} />
            <Stack.Screen name="look/[id]" options={{ ...stackedHeader, title: 'Look' }} />
            <Stack.Screen name="shop-setup" options={{ ...stackedHeader, title: 'Shop connections' }} />
            <Stack.Screen
              name="stylist-filters"
              options={{ presentation: 'formSheet', sheetAllowedDetents: [0.85, 1], sheetGrabberVisible: true }}
            />
            <Stack.Screen
              name="clothing/filters"
              options={{ presentation: 'formSheet', sheetAllowedDetents: [0.75, 1], sheetGrabberVisible: true }}
            />
          </Stack.Protected>
        </Stack>
      </GestureHandlerRootView>
    </QueryClientProvider>
  );
}
