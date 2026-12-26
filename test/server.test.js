'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { after, before, test } = require('node:test');

const { DEMO_SPECS } = require('../src/demos');
const {
  resolveRealFileInsideRoot,
  resolveWithinRoot,
  startAppServer,
} = require('../src/server');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const TOKEN = 'test-token-0123456789abcdef';
const ROOT_ID = 'root1';

let tempDir;
let specsDir;
let outsideDir;
let serverInfo;
let baseUrl;
let roots;

function rawRequest(urlPath, { method = 'GET', headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const request = http.request(
      `${baseUrl}${urlPath}`,
      { method, headers },
      (response) => {
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () => {
          resolve({
            status: response.statusCode,
            headers: response.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    request.on('error', reject);
    request.end();
  });
}

before(async () => {
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'swagger-ui-desktop-test-'));
  specsDir = path.join(tempDir, 'specs');
  outsideDir = path.join(tempDir, 'outside');
  await fs.mkdir(path.join(specsDir, 'sub'), { recursive: true });
  await fs.mkdir(outsideDir, { recursive: true });

  await fs.writeFile(
    path.join(specsDir, 'openapi.yaml'),
    'openapi: 3.0.3\ninfo:\n  title: Test API\n  version: 1.0.0\npaths: {}\n',
  );
  await fs.writeFile(
    path.join(specsDir, 'sub', 'schemas.yaml'),
    'components:\n  schemas:\n    Item:\n      type: object\n',
  );
  await fs.writeFile(path.join(outsideDir, 'secret.yaml'), 'secret: true\n');
  await fs.writeFile(path.join(specsDir, 'notes.txt'), 'not a spec\n');

  try {
    await fs.symlink(
      path.join(outsideDir, 'secret.yaml'),
      path.join(specsDir, 'escape.yaml'),
    );
  } catch {
    // Symlinks may not be available on every platform; the test below skips.
  }

  roots = new Map([[ROOT_ID, await fs.realpath(specsDir)]]);

  serverInfo = await startAppServer({
    token: TOKEN,
    rendererDir: path.join(PROJECT_ROOT, 'src', 'renderer'),
    swaggerDistDir: path.dirname(require.resolve('swagger-ui-dist/package.json')),
    roots,
    sampleDir: path.join(PROJECT_ROOT, 'assets', 'sample'),
  });
  baseUrl = serverInfo.baseUrl;
});

after(async () => {
  if (serverInfo) {
    await serverInfo.close();
  }
  if (tempDir) {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

test('resolveWithinRoot accetta percorsi relativi e blocca traversal e path assoluti', () => {
  assert.equal(
    resolveWithinRoot(specsDir, 'sub/schemas.yaml'),
    path.join(specsDir, 'sub', 'schemas.yaml'),
  );
  assert.equal(resolveWithinRoot(specsDir, '../outside/secret.yaml'), null);
  assert.equal(resolveWithinRoot(specsDir, 'sub/../../outside/secret.yaml'), null);
  assert.equal(resolveWithinRoot(specsDir, '/etc/passwd'), null);
  assert.equal(resolveWithinRoot(specsDir, 'C:/Windows/win.ini'), null);
  assert.equal(resolveWithinRoot(specsDir, 'file\0.yaml'), null);
  assert.equal(resolveWithinRoot(specsDir, '.'), null);
});

test('resolveRealFileInsideRoot segue i file normali e blocca i symlink esterni', async () => {
  const realFile = await resolveRealFileInsideRoot(specsDir, 'openapi.yaml');
  assert.equal(realFile, await fs.realpath(path.join(specsDir, 'openapi.yaml')));

  const symlinkPath = path.join(specsDir, 'escape.yaml');
  const symlinkExists = await fs
    .lstat(symlinkPath)
    .then(() => true)
    .catch(() => false);

  if (symlinkExists) {
    assert.equal(await resolveRealFileInsideRoot(specsDir, 'escape.yaml'), null);
  }

  assert.equal(await resolveRealFileInsideRoot(specsDir, 'missing.yaml'), null);
  assert.equal(await resolveRealFileInsideRoot(specsDir, 'sub/../openapi.yaml'), null);
  assert.equal(await resolveRealFileInsideRoot(outsideDir, 'secret.yaml'), await fs.realpath(path.join(outsideDir, 'secret.yaml')));
});

test('serve la shell dell app e gli asset di Swagger UI con header di sicurezza', async () => {
  const index = await rawRequest('/');
  assert.equal(index.status, 200);
  assert.match(index.headers['content-type'], /^text\/html/);
  assert.match(index.headers['content-security-policy'], /default-src 'self'/);
  assert.equal(index.headers['x-content-type-options'], 'nosniff');
  assert.equal(index.headers['x-frame-options'], 'DENY');
  assert.equal(index.headers['cache-control'], 'no-store');
  assert.match(index.body, /Swagger UI Desktop/);
  assert.match(index.body, /swagger-ui-bundle\.js/);

  const head = await rawRequest('/', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.body, '');
  assert.ok(Number(head.headers['content-length']) > 1000);

  const appJs = await rawRequest('/assets/app.js');
  assert.equal(appJs.status, 200);
  assert.match(appJs.headers['content-type'], /^text\/javascript/);
  assert.match(appJs.body, /SwaggerUIBundle/);

  const appCss = await rawRequest('/assets/app.css');
  assert.equal(appCss.status, 200);
  assert.match(appCss.headers['content-type'], /^text\/css/);

  const swaggerJs = await rawRequest('/vendor/swagger-ui-bundle.js');
  assert.equal(swaggerJs.status, 200);
  assert.match(swaggerJs.headers['content-type'], /^text\/javascript/);
  assert.ok(swaggerJs.body.length > 100_000);

  const standalone = await rawRequest('/vendor/swagger-ui-standalone-preset.js');
  assert.equal(standalone.status, 200);
  assert.ok(standalone.body.length > 10_000);

  const swaggerCss = await rawRequest('/vendor/swagger-ui.css');
  assert.equal(swaggerCss.status, 200);
  assert.match(swaggerCss.headers['content-type'], /^text\/css/);

  const codeMirrorJs = await rawRequest('/vendor/codemirror/codemirror.js');
  assert.equal(codeMirrorJs.status, 200);
  assert.match(codeMirrorJs.headers['content-type'], /^text\/javascript/);
  assert.ok(codeMirrorJs.body.length > 100_000);

  const codeMirrorCss = await rawRequest('/vendor/codemirror/codemirror.css');
  assert.equal(codeMirrorCss.status, 200);
  assert.match(codeMirrorCss.headers['content-type'], /^text\/css/);

  const yamlMode = await rawRequest('/vendor/codemirror/mode-yaml.js');
  assert.equal(yamlMode.status, 200);
  assert.match(yamlMode.headers['content-type'], /^text\/javascript/);

  const javascriptMode = await rawRequest('/vendor/codemirror/mode-javascript.js');
  assert.equal(javascriptMode.status, 200);
  assert.match(javascriptMode.headers['content-type'], /^text\/javascript/);
});

test('rifiuta metodi non consentiti, Host estranei e percorsi sconosciuti', async () => {
  const post = await rawRequest('/', { method: 'POST' });
  assert.equal(post.status, 405);
  assert.equal(post.headers.allow, 'GET, HEAD');

  const badHost = await rawRequest('/', { headers: { Host: 'evil.example' } });
  assert.equal(badHost.status, 403);

  const localhostHost = await rawRequest('/', {
    headers: { Host: `localhost:${serverInfo.port}` },
  });
  assert.equal(localhostHost.status, 200);

  const missing = await rawRequest('/non-esiste');
  assert.equal(missing.status, 404);

  const renderRoute = await rawRequest('/render/2');
  assert.equal(renderRoute.status, 200);
  assert.match(renderRoute.headers['content-type'], /^text\/html/);
  assert.match(renderRoute.body, /Swagger UI Desktop/);

  const invalidRenderRoute = await rawRequest('/render/not-a-number');
  assert.equal(invalidRenderRoute.status, 404);
});

test('serve specifiche locali e $ref relativi solo con token e root validi', async () => {
  const spec = await rawRequest(`/s/${TOKEN}/file/${ROOT_ID}/openapi.yaml`);
  assert.equal(spec.status, 200);
  assert.match(spec.headers['content-type'], /^application\/yaml/);
  assert.match(spec.body, /title: Test API/);

  const nested = await rawRequest(`/s/${TOKEN}/file/${ROOT_ID}/sub/schemas.yaml`);
  assert.equal(nested.status, 200);
  assert.match(nested.body, /Item:/);

  const wrongToken = await rawRequest(`/s/wrong-token/file/${ROOT_ID}/openapi.yaml`);
  assert.equal(wrongToken.status, 404);

  const wrongRoot = await rawRequest(`/s/${TOKEN}/file/unknown/openapi.yaml`);
  assert.equal(wrongRoot.status, 404);

  const missingFile = await rawRequest(`/s/${TOKEN}/file/${ROOT_ID}/missing.yaml`);
  assert.equal(missingFile.status, 404);

  const directory = await rawRequest(`/s/${TOKEN}/file/${ROOT_ID}/sub`);
  assert.equal(directory.status, 404);
});

test('blocca path traversal, slash codificate e symlink che escono dalla root', async () => {
  const attempts = [
    `/s/${TOKEN}/file/${ROOT_ID}/..%2Foutside%2Fsecret.yaml`,
    `/s/${TOKEN}/file/${ROOT_ID}/sub%2F..%2F..%2Foutside%2Fsecret.yaml`,
    `/s/${TOKEN}/file/${ROOT_ID}/%2e%2e/outside/secret.yaml`,
    `/s/${TOKEN}/file/${ROOT_ID}/..%5coutside%5csecret.yaml`,
    `/s/${TOKEN}/file/${ROOT_ID}/%2Fetc%2Fpasswd`,
  ];

  for (const attempt of attempts) {
    const response = await rawRequest(attempt);
    assert.equal(response.status, 404, `Atteso 404 per ${attempt}`);
    assert.doesNotMatch(response.body, /secret|root:/);
  }

  const symlinkPath = path.join(specsDir, 'escape.yaml');
  const symlinkExists = await fs
    .lstat(symlinkPath)
    .then(() => true)
    .catch(() => false);
  if (symlinkExists) {
    const escaped = await rawRequest(`/s/${TOKEN}/file/${ROOT_ID}/escape.yaml`);
    assert.equal(escaped.status, 404);
  }

  const malformed = await rawRequest(`/s/${TOKEN}/file/${ROOT_ID}/%E0%A4%A`);
  assert.equal(malformed.status, 400);
});

test('serve tutte le demo OpenAPI Petstore 3.0, 3.1 e 3.2', async () => {
  for (const demo of DEMO_SPECS) {
    const response = await rawRequest(`/s/${TOKEN}/sample/${demo.fileName}`);
    assert.equal(response.status, 200, `Demo ${demo.id} non servita`);
    assert.match(response.headers['content-type'], /^application\/yaml/);
    assert.match(response.body, new RegExp(`^openapi: ${demo.version.replace('.', '\\.')}`));
    assert.match(response.body, new RegExp(`Swagger Petstore - OpenAPI ${demo.version.replace('.', '\\.')}`));
  }
});

test('la rotta demo rifiuta file non in whitelist e token errati', async () => {
  const unknown = await rawRequest(`/s/${TOKEN}/sample/secret.yaml`);
  assert.equal(unknown.status, 404);
  const wrongToken = await rawRequest(`/s/wrong-token/sample/${DEMO_SPECS[0].fileName}`);
  assert.equal(wrongToken.status, 404);
});

test('startAppServer riusa la porta preferita quando è libera', async () => {
  const probe = net.createServer();
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const preferred = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));

  let reused;
  try {
    reused = await startAppServer({
      token: TOKEN,
      rendererDir: path.join(PROJECT_ROOT, 'src', 'renderer'),
      swaggerDistDir: path.dirname(require.resolve('swagger-ui-dist/package.json')),
      roots,
      sampleDir: path.join(PROJECT_ROOT, 'assets', 'sample'),
      port: preferred,
    });
    assert.equal(reused.port, preferred);
  } finally {
    if (reused) {
      await reused.close();
    }
  }
});

test('startAppServer ripiega su una porta casuale se quella preferita è occupata', async () => {
  const blocker = net.createServer();
  await new Promise((resolve) => blocker.listen(0, '127.0.0.1', resolve));
  const busyPort = blocker.address().port;
  let fallback;
  try {
    fallback = await startAppServer({
      token: TOKEN,
      rendererDir: path.join(PROJECT_ROOT, 'src', 'renderer'),
      swaggerDistDir: path.dirname(require.resolve('swagger-ui-dist/package.json')),
      roots,
      sampleDir: path.join(PROJECT_ROOT, 'assets', 'sample'),
      port: busyPort,
    });
    assert.notEqual(fallback.port, busyPort);
  } finally {
    if (fallback) {
      await fallback.close();
    }
    await new Promise((resolve) => blocker.close(resolve));
  }
});
