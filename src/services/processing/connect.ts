import { checkServer } from '@/services/processing/client';
import { devServerRoute, type DevServerRoute } from '@/services/processing/devServer';
import type { ProcessingRoute } from '@/services/processing/settingsStore';
import { ProcessingError, type ServerHealth } from '@/services/processing/types';

export type ConnectResult = { route: ProcessingRoute; health: ServerHealth };

type Deps = {
  check?: typeof checkServer;
  devRoute?: () => DevServerRoute | null;
  /** Asked before photos would travel through an internet tunnel; return false to stay on Wi-Fi only. */
  allowTunnel: () => Promise<boolean>;
};

/**
 * Finds a working way to the processing server: straight over Wi-Fi first, then through the connection that
 * already serves the app (the Metro dev server forwards /styleme-processing to the PC's server). That second route
 * works when the phone cannot open the PC's port directly (Windows Firewall, iOS Local Network permission,
 * separate guest Wi-Fi, or tunnel mode).
 */
export async function connectToServer(url: string, token: string, deps: Deps): Promise<ConnectResult> {
  const check = deps.check ?? checkServer;
  let directError: unknown;
  try {
    return { route: 'direct', health: await check({ url, token }, 5000) };
  } catch (e) {
    if (e instanceof ProcessingError && e.code === 'unauthorised') throw e;
    directError = e;
  }

  const via = (deps.devRoute ?? devServerRoute)();
  if (!via) throw directError;
  if (via.viaTunnel && !(await deps.allowTunnel())) {
    throw new ProcessingError(
      'unreachable',
      'The phone cannot reach your PC over Wi-Fi. Start the app with "npm start" on the same Wi-Fi, or allow the tunnel.',
    );
  }
  try {
    return { route: 'dev-server', health: await check({ url: via.url, token }, 15000) };
  } catch (e) {
    if (e instanceof ProcessingError && e.code === 'unauthorised') throw e;
    throw new ProcessingError(
      'unreachable',
      'Could not reach the processing server. Check that "npm run server" is running on the PC and says "Models ready".',
    );
  }
}
