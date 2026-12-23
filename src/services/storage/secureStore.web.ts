import type { StateStorage } from 'zustand/middleware';

/** Browser preview: no keychain, so localStorage (development only). */
export const secureStore: StateStorage = {
  getItem: (name) => globalThis.localStorage?.getItem(name) ?? null,
  setItem: (name, value) => globalThis.localStorage?.setItem(name, value),
  removeItem: (name) => globalThis.localStorage?.removeItem(name),
};
