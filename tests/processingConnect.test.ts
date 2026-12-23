import { connectToServer } from '@/services/processing/connect';
import { routeFromHostUri } from '@/services/processing/devServer';
import { ProcessingError } from '@/services/processing/types';

jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: null } }));

const health = { ok: true, version: '0.4.0', ready: true, error: null };
const lan = { url: 'http://192.168.1.5:8081/styleme-processing', viaTunnel: false };
const tunnel = { url: 'https://abc-anonymous-8081.exp.direct/styleme-processing', viaTunnel: true };

describe('routeFromHostUri', () => {
  it('uses http on the local network and https through a tunnel', () => {
    expect(routeFromHostUri('192.168.1.5:8081')).toEqual(lan);
    expect(routeFromHostUri('abc-anonymous-8081.exp.direct')).toEqual(tunnel);
    expect(routeFromHostUri(null)).toBeNull();
  });
});

describe('connectToServer', () => {
  const unreachable = () => Promise.reject(new ProcessingError('unreachable', 'no'));

  it('prefers the direct Wi-Fi route', async () => {
    const check = jest.fn().mockResolvedValue(health);
    const result = await connectToServer('http://192.168.1.5:8765', 't', {
      check,
      devRoute: () => lan,
      allowTunnel: jest.fn(),
    });
    expect(result.route).toBe('direct');
    expect(check).toHaveBeenCalledTimes(1);
  });

  it('falls back to the dev-server route when the PC port is unreachable', async () => {
    const check = jest.fn().mockImplementationOnce(unreachable).mockResolvedValueOnce(health);
    const allowTunnel = jest.fn();
    const result = await connectToServer('http://192.168.1.5:8765', 't', { check, devRoute: () => lan, allowTunnel });
    expect(result.route).toBe('dev-server');
    expect(check.mock.calls[1][0].url).toBe(lan.url);
    expect(allowTunnel).not.toHaveBeenCalled(); // local network: no consent needed
  });

  it('asks before routing photos through a tunnel and respects a refusal', async () => {
    const check = jest.fn().mockImplementation(unreachable);
    const allowTunnel = jest.fn().mockResolvedValue(false);
    await expect(connectToServer('http://x:8765', 't', { check, devRoute: () => tunnel, allowTunnel })).rejects.toThrow(
      ProcessingError,
    );
    expect(allowTunnel).toHaveBeenCalled();
    expect(check).toHaveBeenCalledTimes(1); // never sent anything through the tunnel
  });

  it('does not retry another route with a wrong pairing code', async () => {
    const check = jest.fn().mockRejectedValue(new ProcessingError('unauthorised', 'bad code'));
    await expect(
      connectToServer('http://x:8765', 'bad', { check, devRoute: () => lan, allowTunnel: jest.fn() }),
    ).rejects.toMatchObject({ code: 'unauthorised' });
    expect(check).toHaveBeenCalledTimes(1);
  });
});
