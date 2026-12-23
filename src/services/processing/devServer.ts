import Constants from 'expo-constants';

export type DevServerRoute = {
  /** Base URL of the processing proxy on the Metro dev server. */
  url: string;
  /** True when Metro is reached through an internet tunnel (photos would pass through the tunnel provider). */
  viaTunnel: boolean;
};

const PRIVATE_HOST = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/;

/** Pure helper (tested): builds the proxy route from Expo's hostUri ("192.168.1.5:8081" or "abc.exp.direct"). */
export function routeFromHostUri(hostUri: string | null | undefined): DevServerRoute | null {
  if (!hostUri) return null;
  const host = hostUri.replace(/^[a-z]+:\/\//i, '').split('/')[0];
  if (!host) return null;
  const hostname = host.split(':')[0];
  const local = PRIVATE_HOST.test(hostname) || hostname.endsWith('.local');
  return { url: `${local ? 'http' : 'https'}://${host}/styleme-processing`, viaTunnel: !local };
}

/** The dev server that serves the app right now (null in production builds). */
export function devServerRoute(): DevServerRoute | null {
  return __DEV__ ? routeFromHostUri(Constants.expoConfig?.hostUri) : null;
}
