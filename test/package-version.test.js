'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const {
  getPackageVersion,
  readPackageVersion,
} = require('../scripts/package-version');

test('getPackageVersion usa la versione dichiarata in package.json', () => {
  const packageJson = require('../package.json');
  assert.equal(getPackageVersion(), packageJson.version);
  assert.equal(readPackageVersion(), packageJson.version);
});

test('getPackageVersion legge la versione dalla directory indicata', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swagger-ui-desktop-version-'));
  try {
    fs.writeFileSync(
      path.join(tempDir, 'package.json'),
      JSON.stringify({ name: 'test', version: '2.4.6' }, null, 2),
    );
    assert.equal(readPackageVersion(tempDir), '2.4.6');
    assert.equal(getPackageVersion({ rootDir: tempDir }), '2.4.6');
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('getPackageVersion accetta una versione esplicita', () => {
  assert.equal(getPackageVersion({ packageVersion: '3.1.4' }), '3.1.4');
});

test('package.json dichiara codemirror tra le dipendenze di runtime', () => {
  const packageJson = require('../package.json');
  assert.equal(packageJson.dependencies.codemirror, '^5.65.21');
});
