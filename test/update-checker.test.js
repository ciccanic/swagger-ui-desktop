'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');

const {
  RELEASES_API_URL,
  RELEASES_PAGE_URL,
  detectInstalledPackageType,
  detectPackageType,
  getAvailableUpdate,
  parseAssetName,
  selectUpdateFromAssets,
} = require('../src/update-checker');

const ASSETS = [
  { name: 'swagger-ui-desktop-5.36.0-41aa37b-amd64.deb' },
  { name: 'swagger-ui-desktop-5.36.0-41aa37b-amd64.snap' },
  { name: 'swagger-ui-desktop-5.36.0-41aa37b-x86_64.AppImage' },
  { name: 'swagger-ui-desktop-5.36.0-41aa37b-x86_64.rpm' },
];

test('parseAssetName estrae versione, architettura e tipo dal nome del pacchetto', () => {
  assert.deepEqual(parseAssetName('swagger-ui-desktop-5.36.0-41aa37b-amd64.deb'), {
    name: 'swagger-ui-desktop-5.36.0-41aa37b-amd64.deb',
    version: '5.36.0-41aa37b',
    arch: 'amd64',
    type: 'deb',
  });
  assert.deepEqual(parseAssetName('swagger-ui-desktop-5.36.0-41aa37b-x86_64.AppImage'), {
    name: 'swagger-ui-desktop-5.36.0-41aa37b-x86_64.AppImage',
    version: '5.36.0-41aa37b',
    arch: 'x86_64',
    type: 'appimage',
  });
  assert.equal(parseAssetName('SHA256SUMS.txt'), null);
  assert.equal(parseAssetName('swagger-ui-desktop-5.36.0-41aa37b-amd64.deb.sha256'), null);
  assert.equal(parseAssetName(null), null);
});

test('detectPackageType riconosce AppImage, Snap e override esplicito', () => {
  assert.equal(detectPackageType({ APPIMAGE: '/tmp/app.AppImage' }, '/usr/bin/app'), 'appimage');
  assert.equal(detectPackageType({ SNAP: '/snap/app/1' }, '/usr/bin/app'), 'snap');
  assert.equal(detectPackageType({ SNAP_NAME: 'swagger-ui-desktop' }, '/usr/bin/app'), 'snap');
  assert.equal(
    detectPackageType({ SWAGGER_DESKTOP_PACKAGE_TYPE: 'rpm' }, '/usr/bin/app'),
    'rpm',
  );
  assert.equal(detectPackageType({}, '/usr/bin/app'), null);
});

test('detectInstalledPackageType rileva deb e rpm tramite package manager', async () => {
  const deb = await detectInstalledPackageType({
    env: {},
    platform: 'linux',
    execPath: '/opt/swagger-ui-desktop',
    execFileImpl: async (command) => {
      if (command === 'dpkg-query') {
        return { stdout: 'swagger-ui-desktop: /opt/swagger-ui-desktop\n' };
      }
      throw new Error('not rpm');
    },
  });
  assert.equal(deb, 'deb');

  const rpm = await detectInstalledPackageType({
    env: {},
    platform: 'linux',
    execPath: '/opt/swagger-ui-desktop',
    execFileImpl: async (command) => {
      if (command === 'rpm') {
        return { stdout: 'swagger-ui-desktop-5.36.0-1.x86_64\n' };
      }
      throw new Error('not deb');
    },
  });
  assert.equal(rpm, 'rpm');

  const unknown = await detectInstalledPackageType({
    env: {},
    platform: 'linux',
    execPath: '/tmp/dev',
    execFileImpl: async () => {
      throw new Error('missing');
    },
  });
  assert.equal(unknown, null);
});

test('selectUpdateFromAssets trova un pacchetto dello stesso tipo con versione diversa', () => {
  const deb = selectUpdateFromAssets(ASSETS, {
    currentVersion: '5.36.0-2394c0f',
    packageType: 'deb',
    arch: 'x64',
  });
  assert.deepEqual(deb, {
    available: true,
    version: '5.36.0-41aa37b',
    currentVersion: '5.36.0-2394c0f',
    assetName: 'swagger-ui-desktop-5.36.0-41aa37b-amd64.deb',
    packageType: 'deb',
    releaseUrl: RELEASES_PAGE_URL,
  });

  const appimage = selectUpdateFromAssets(ASSETS, {
    currentVersion: '5.36.0-2394c0f',
    packageType: 'appimage',
    arch: 'x64',
  });
  assert.equal(appimage.assetName, 'swagger-ui-desktop-5.36.0-41aa37b-x86_64.AppImage');

  const same = selectUpdateFromAssets(ASSETS, {
    currentVersion: '5.36.0-41aa37b',
    packageType: 'deb',
    arch: 'x64',
  });
  assert.equal(same, null);

  const otherType = selectUpdateFromAssets(
    [{ name: 'swagger-ui-desktop-5.36.0-41aa37b-amd64.deb' }],
    { currentVersion: '5.36.0-2394c0f', packageType: 'rpm', arch: 'x64' },
  );
  assert.equal(otherType, null);
});

test('getAvailableUpdate interroga la GitHub API e confronta la versione corrente', async () => {
  let requestedUrl = '';
  let requestedHeaders = null;
  const update = await getAvailableUpdate({
    currentVersion: '5.36.0-2394c0f',
    packageType: 'deb',
    arch: 'x64',
    fetchImpl: async (url, options) => {
      requestedUrl = url;
      requestedHeaders = options.headers;
      return {
        ok: true,
        json: async () => ({ assets: ASSETS }),
      };
    },
  });
  assert.equal(requestedUrl, RELEASES_API_URL);
  assert.equal(requestedHeaders.Accept, 'application/vnd.github+json');
  assert.equal(requestedHeaders['User-Agent'], 'swagger-ui-desktop');
  assert.equal(update.version, '5.36.0-41aa37b');
  assert.equal(update.releaseUrl, RELEASES_PAGE_URL);

  const noUpdate = await getAvailableUpdate({
    currentVersion: '5.36.0-41aa37b',
    packageType: 'deb',
    arch: 'x64',
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({ assets: ASSETS }),
    }),
  });
  assert.equal(noUpdate, null);
});

test('getAvailableUpdate propaga gli errori HTTP', async () => {
  await assert.rejects(
    () =>
      getAvailableUpdate({
        currentVersion: '5.36.0-2394c0f',
        packageType: 'deb',
        fetchImpl: async () => ({ ok: false, status: 403 }),
      }),
    /403/,
  );
});
