import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { secureStore } from '@/services/storage/secureStore';
import { devServerRoute } from '@/services/processing/devServer';
import type { ProcessingConfig, ProcessingFinish, ProcessingQuality } from '@/services/processing/types';

/** How the phone reaches the server: straight over Wi-Fi, or through the app's dev-server connection. */
export type ProcessingRoute = 'direct' | 'dev-server';

type ProcessingSettings = {
  url: string | null;
  token: string | null;
  route: ProcessingRoute;
  quality: ProcessingQuality;
  enhance: boolean;
  finish: ProcessingFinish;
  straighten: boolean;
  pair: (url: string, token: string, route: ProcessingRoute) => void;
  unpair: () => void;
  update: (patch: Partial<Pick<ProcessingSettings, 'quality' | 'enhance' | 'finish' | 'straighten'>>) => void;
};

/**
 * Pairing with the user's own processing server. Pairing is the user's explicit consent to send photos to that PC;
 * without it, photos never leave the phone.
 */
export const useProcessingSettings = create<ProcessingSettings>()(
  persist(
    (set) => ({
      url: null,
      token: null,
      route: 'direct',
      quality: 'fast',
      enhance: true,
      finish: 'standard',
      straighten: true,
      pair: (url, token, route) => set({ url, token, route }),
      unpair: () => set({ url: null, token: null }),
      update: (patch) => set(patch),
    }),
    {
      name: 'styleme.processing',
      version: 1,
      storage: createJSONStorage(() => secureStore),
      partialize: ({ url, token, route, quality, enhance, finish, straighten }) => ({
        url,
        token,
        route,
        quality,
        enhance,
        finish,
        straighten,
      }),
    },
  ),
);

type ConfigSource = Pick<
  ProcessingSettings,
  'url' | 'token' | 'route' | 'quality' | 'enhance' | 'finish' | 'straighten'
>;

/** The effective connection; the dev-server route follows wherever the app is currently served from. */
export function processingConfig(s: ConfigSource): ProcessingConfig | null {
  if (!s.url || !s.token) return null;
  const via = s.route === 'dev-server' ? devServerRoute() : null;
  return {
    url: via?.url ?? s.url,
    token: s.token,
    quality: s.quality,
    enhance: s.enhance,
    finish: s.finish,
    straighten: s.straighten,
  };
}

export function useProcessingConfig(): ProcessingConfig | null {
  const url = useProcessingSettings((s) => s.url);
  const token = useProcessingSettings((s) => s.token);
  const route = useProcessingSettings((s) => s.route);
  const quality = useProcessingSettings((s) => s.quality);
  const enhance = useProcessingSettings((s) => s.enhance);
  const finish = useProcessingSettings((s) => s.finish);
  const straighten = useProcessingSettings((s) => s.straighten);
  return processingConfig({ url, token, route, quality, enhance, finish, straighten });
}
