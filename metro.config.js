// Learn more: https://docs.expo.dev/guides/customizing-metro/
const http = require('node:http');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// expo-sqlite on web runs SQLite as WebAssembly and needs SharedArrayBuffer (cross-origin isolation).
// Native iOS/Android builds are unaffected by these settings.
if (!config.resolver.assetExts.includes('wasm')) {
  config.resolver.assetExts.push('wasm');
}

// Development only: forwards /styleme-processing/* to the local photo-processing server (npm run server), so the
// phone can reach it over the same connection that serves the app (Wi-Fi or tunnel) even when it cannot reach the
// PC's port 8765 directly (Windows Firewall, iOS Local Network permission, guest Wi-Fi). The processing server
// still checks the pairing code on every request.
const PROCESSING_PREFIX = '/styleme-processing';
const PROCESSING_PORT = Number(process.env.STYLEME_PROCESSING_PORT || 8765);

function proxyProcessing(req, res) {
  const path = req.url.slice(PROCESSING_PREFIX.length) || '/';
  const upstream = http.request(
    {
      host: '127.0.0.1',
      port: PROCESSING_PORT,
      method: req.method,
      path,
      headers: { ...req.headers, host: `127.0.0.1:${PROCESSING_PORT}` },
    },
    (upstreamRes) => {
      res.writeHead(upstreamRes.statusCode || 502, upstreamRes.headers);
      upstreamRes.pipe(res);
    },
  );
  upstream.setTimeout(240000, () => upstream.destroy(new Error('timeout')));
  upstream.on('error', () => {
    if (res.headersSent) return res.end();
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'unreachable', message: 'The processing server is not running on the PC (npm run server).' }));
  });
  req.pipe(upstream);
}

const enhanceMiddleware = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (middleware, metroServer) => {
  const enhanced = enhanceMiddleware ? enhanceMiddleware(middleware, metroServer) : middleware;
  return (req, res, next) => {
    if (req.url && req.url.startsWith(`${PROCESSING_PREFIX}/`)) return proxyProcessing(req, res);
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    return enhanced(req, res, next);
  };
};

module.exports = config;
