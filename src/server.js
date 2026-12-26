'use strict';

const crypto = require('node:crypto');
const fsp = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');

const { DEMO_SPECS } = require('./demos');

const MIME_TYPES = Object.freeze({
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.yaml': 'application/yaml; charset=utf-8',
  '.yml': 'application/yaml; charset=utf-8',
});

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: http: https:",
  "font-src 'self' data:",
  'connect-src http: https: ws: wss:',
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const BASE_HEADERS = Object.freeze({
  'Content-Security-Policy': CONTENT_SECURITY_POLICY,
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Cache-Control': 'no-store',
});

function contentTypeFor(filePath) {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

function safeTokenEquals(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string') {
    return false;
  }
  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);
  return (
    providedBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(providedBuffer, expectedBuffer)
  );
}

/**
 * Resolve a URL path relative to a root directory, rejecting anything that
 * would escape the root (including encoded traversal segments).
 */
function resolveWithinRoot(rootDir, relativePath) {
  if (typeof relativePath !== 'string' || relativePath.includes('\0')) {
    return null;
  }

  const normalized = relativePath.replace(/\\/g, '/');
  if (normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized)) {
    return null;
  }

  const segments = normalized
    .split('/')
    .filter((segment) => segment.length > 0 && segment !== '.');

  if (segments.length === 0 || segments.some((segment) => segment === '..')) {
    return null;
  }

  const resolvedRoot = path.resolve(rootDir);
  const candidate = path.resolve(resolvedRoot, ...segments);
  const relative = path.relative(resolvedRoot, candidate);

  if (
    relative === '' ||
    relative === '..' ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  ) {
    return null;
  }

  return candidate;
}

async function resolveRealFileInsideRoot(rootDir, relativePath) {
  const candidate = resolveWithinRoot(rootDir, relativePath);
  if (!candidate) {
    return null;
  }

  try {
    const [realRoot, realFile] = await Promise.all([
      fsp.realpath(rootDir),
      fsp.realpath(candidate),
    ]);
    const relative = path.relative(realRoot, realFile);

    if (
      relative === '' ||
      relative === '..' ||
      relative.startsWith(`..${path.sep}`) ||
      path.isAbsolute(relative)
    ) {
      return null;
    }

    const stat = await fsp.stat(realFile);
    return stat.isFile() ? realFile : null;
  } catch {
    return null;
  }
}

function send(res, statusCode, headers, body, isHead = false) {
  const responseHeaders = {
    ...BASE_HEADERS,
    'Content-Length': Buffer.byteLength(body),
    ...headers,
  };

  res.writeHead(statusCode, responseHeaders);
  if (isHead) {
    res.end();
  } else {
    res.end(body);
  }
}

function sendText(res, statusCode, message, isHead = false, extraHeaders = {}) {
  send(
    res,
    statusCode,
    { 'Content-Type': 'text/plain; charset=utf-8', ...extraHeaders },
    message,
    isHead,
  );
}

/**
 * Create the loopback HTTP server used by the renderer.
 *
 * Only a small, explicit allowlist of shell assets is exposed, plus local
 * OpenAPI documents registered in `roots` and reachable through a random
 * session token. The server is meant to be bound to 127.0.0.1 only.
 */
function createAppServer({
  token,
  rendererDir,
  swaggerDistDir,
  codeMirrorDir,
  roots,
  sampleDir,
}) {
  if (!token || typeof token !== 'string') {
    throw new TypeError('Un server token è obbligatorio.');
  }
  if (!(roots instanceof Map)) {
    throw new TypeError('roots deve essere una Map.');
  }

  let port = null;
  const allowedSampleFiles = new Set(DEMO_SPECS.map((demo) => demo.fileName));
  const resolvedCodeMirrorDir =
    codeMirrorDir || path.dirname(require.resolve('codemirror/package.json'));

  const staticRoutes = new Map([
    ['/assets/app.js', path.join(rendererDir, 'app.js')],
    ['/assets/app.css', path.join(rendererDir, 'app.css')],
    [
      '/assets/openapi-syntax.js',
      path.join(rendererDir, 'openapi-syntax.js'),
    ],
    ['/vendor/codemirror/codemirror.css', path.join(resolvedCodeMirrorDir, 'lib', 'codemirror.css')],
    ['/vendor/codemirror/codemirror.js', path.join(resolvedCodeMirrorDir, 'lib', 'codemirror.js')],
    ['/vendor/codemirror/mode-yaml.js', path.join(resolvedCodeMirrorDir, 'mode', 'yaml', 'yaml.js')],
    [
      '/vendor/codemirror/mode-javascript.js',
      path.join(resolvedCodeMirrorDir, 'mode', 'javascript', 'javascript.js'),
    ],
    ['/vendor/swagger-ui.css', path.join(swaggerDistDir, 'swagger-ui.css')],
    ['/vendor/swagger-ui-bundle.js', path.join(swaggerDistDir, 'swagger-ui-bundle.js')],
    [
      '/vendor/swagger-ui-standalone-preset.js',
      path.join(swaggerDistDir, 'swagger-ui-standalone-preset.js'),
    ],
    ['/vendor/favicon-16x16.png', path.join(swaggerDistDir, 'favicon-16x16.png')],
    ['/vendor/favicon-32x32.png', path.join(swaggerDistDir, 'favicon-32x32.png')],
    ['/oauth2-redirect.html', path.join(swaggerDistDir, 'oauth2-redirect.html')],
    ['/oauth2-redirect.js', path.join(swaggerDistDir, 'oauth2-redirect.js')],
  ]);

  async function serveFile(res, filePath, isHead) {
    try {
      const body = await fsp.readFile(filePath);
      send(res, 200, { 'Content-Type': contentTypeFor(filePath) }, body, isHead);
    } catch {
      sendText(res, 404, 'Risorsa non trovata.', isHead);
    }
  }

  async function handleRequest(req, res) {
    const isHead = req.method === 'HEAD';

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendText(res, 405, 'Metodo non consentito.', isHead, { Allow: 'GET, HEAD' });
      return;
    }

    // Reject requests whose Host header is not our loopback listener. This
    // mitigates DNS-rebinding attacks against the local server.
    const host = String(req.headers.host || '').toLowerCase();
    const allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
    if (!allowedHosts.has(host)) {
      sendText(res, 403, 'Host non consentito.', isHead);
      return;
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(req.url, `http://127.0.0.1:${port}`);
    } catch {
      sendText(res, 400, 'Richiesta non valida.', isHead);
      return;
    }

    const { pathname } = parsedUrl;

    if (
      pathname === '/' ||
      pathname === '/index.html' ||
      /^\/render\/\d+$/.test(pathname)
    ) {
      const indexPath = path.join(rendererDir, 'index.html');
      try {
        const body = await fsp.readFile(indexPath);
        send(res, 200, { 'Content-Type': 'text/html; charset=utf-8' }, body, isHead);
      } catch {
        sendText(res, 500, 'Interfaccia non disponibile.', isHead);
      }
      return;
    }

    const staticFile = staticRoutes.get(pathname);
    if (staticFile) {
      await serveFile(res, staticFile, isHead);
      return;
    }

    // Local OpenAPI documents (and their relative $ref files):
    // /s/<token>/file/<rootId>/<relative-path>
    const localMatch = pathname.match(/^\/s\/([^/]+)\/file\/([^/]+)\/(.+)$/);
    if (localMatch) {
      let providedToken;
      let rootId;
      let relativePath;
      try {
        providedToken = decodeURIComponent(localMatch[1]);
        rootId = decodeURIComponent(localMatch[2]);
        relativePath = decodeURIComponent(localMatch[3]);
      } catch {
        sendText(res, 400, 'Percorso non valido.', isHead);
        return;
      }

      if (!safeTokenEquals(providedToken, token)) {
        sendText(res, 404, 'Risorsa non trovata.', isHead);
        return;
      }

      const rootDir = roots.get(rootId);
      if (!rootDir) {
        sendText(res, 404, 'Risorsa non trovata.', isHead);
        return;
      }

      const realFile = await resolveRealFileInsideRoot(rootDir, relativePath);
      if (!realFile) {
        sendText(res, 404, 'Risorsa non trovata.', isHead);
        return;
      }

      await serveFile(res, realFile, isHead);
      return;
    }

    // Convenience route for bundled demo specifications without a root id.
    const sampleMatch = pathname.match(/^\/s\/([^/]+)\/sample\/([^/]+)$/);
    if (sampleMatch) {
      let providedToken;
      let fileName;
      try {
        providedToken = decodeURIComponent(sampleMatch[1]);
        fileName = decodeURIComponent(sampleMatch[2]);
      } catch {
        sendText(res, 400, 'Percorso non valido.', isHead);
        return;
      }

      if (!safeTokenEquals(providedToken, token)) {
        sendText(res, 404, 'Risorsa non trovata.', isHead);
        return;
      }

      if (!allowedSampleFiles.has(fileName)) {
        sendText(res, 404, 'Risorsa non trovata.', isHead);
        return;
      }

      const realFile = await resolveRealFileInsideRoot(sampleDir, fileName);
      if (!realFile) {
        sendText(res, 404, 'Risorsa non trovata.', isHead);
        return;
      }
      await serveFile(res, realFile, isHead);
      return;
    }

    sendText(res, 404, 'Risorsa non trovata.', isHead);
  }

  const server = http.createServer((req, res) => {
    handleRequest(req, res).catch((error) => {
      console.error('[server] Errore durante la richiesta:', error);
      if (!res.headersSent) {
        sendText(res, 500, 'Errore interno del server.');
      } else {
        res.destroy();
      }
    });
  });

  server.on('clientError', (error, socket) => {
    if (socket.writable) {
      socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    }
  });

  server.on('listening', () => {
    const address = server.address();
    port = typeof address === 'object' && address ? address.port : null;
  });

  return server;
}

function startAppServer(options) {
  const requestedPort = Number(options && options.port);
  const preferredPort =
    Number.isInteger(requestedPort) && requestedPort > 0 && requestedPort < 65536
      ? requestedPort
      : 0;

  return new Promise((resolve, reject) => {
    const server = createAppServer(options);
    let retryingOnRandomPort = false;

    const onError = (error) => {
      if (!retryingOnRandomPort && preferredPort > 0 && error && error.code === 'EADDRINUSE') {
        retryingOnRandomPort = true;
        server.listen(0, '127.0.0.1');
        return;
      }
      server.removeListener('listening', onListening);
      reject(error);
    };

    const onListening = () => {
      server.removeListener('error', onError);
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : null;
      if (!port) {
        server.close();
        reject(new Error('Impossibile determinare la porta del server locale.'));
        return;
      }

      resolve({
        server,
        port,
        baseUrl: `http://127.0.0.1:${port}`,
        close: () =>
          new Promise((closeResolve) => {
            if (typeof server.closeAllConnections === 'function') {
              server.closeAllConnections();
            }
            server.close(() => closeResolve());
          }),
      });
    };

    server.on('error', onError);
    server.once('listening', onListening);
    server.listen(preferredPort, '127.0.0.1');
  });
}

module.exports = {
  CONTENT_SECURITY_POLICY,
  MIME_TYPES,
  contentTypeFor,
  createAppServer,
  resolveRealFileInsideRoot,
  resolveWithinRoot,
  safeTokenEquals,
  startAppServer,
};
