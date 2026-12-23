import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { secureStore } from '@/services/storage/secureStore';
import type { ProcessingConfig, ProcessingQuality } from '@/services/processing/types';

type ProcessingSettings = {
  url: string | null;
  token: string | null;
  quality: ProcessingQuality;
  enhance: boolean;
  straighten: boolean;
  pair: (url: string, token: string) => void;
  unpair: () => void;
  update: (patch: Partial<Pick<ProcessingSettings, 'quality' | 'enhance' | 'straighten'>>) => void;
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
      quality: 'fast',
      enhance: true,
      straighten: true,
      pair: (url, token) => set({ url, token }),
      unpair: () => set({ url: null, token: null }),
      update: (patch) => set(patch),
    }),
    {
      name: 'styleme.processing',
      version: 1,
      storage: createJSONStorage(() => secureStore),
      partialize: ({ url, token, quality, enhance, straighten }) => ({ url, token, quality, enhance, straighten }),
    },
  ),
);

export function processingConfig(
  s: Pick<ProcessingSettings, 'url' | 'token' | 'quality' | 'enhance' | 'straighten'>,
): ProcessingConfig | null {
  return s.url && s.token
    ? { url: s.url, token: s.token, quality: s.quality, enhance: s.enhance, straighten: s.straighten }
    : null;
}

export function useProcessingConfig(): ProcessingConfig | null {
  const url = useProcessingSettings((s) => s.url);
  const token = useProcessingSettings((s) => s.token);
  const quality = useProcessingSettings((s) => s.quality);
  const enhance = useProcessingSettings((s) => s.enhance);
  const straighten = useProcessingSettings((s) => s.straighten);
  return processingConfig({ url, token, quality, enhance, straighten });
}
