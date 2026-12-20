'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const { DEFAULT_DEMO_ID, DEMO_SPECS } = require('../src/demos');

const PROJECT_ROOT = path.resolve(__dirname, '..');

test('le demo configurate coprono OpenAPI 3.0, 3.1 e 3.2 Petstore', () => {
  assert.equal(DEFAULT_DEMO_ID, 'openapi-3.0');
  assert.deepEqual(
    DEMO_SPECS.map((demo) => [demo.version, demo.label, demo.fileName]),
    [
      ['3.0', 'OpenAPI 3.0 Petstore', 'openapi-3.0.0.yaml'],
      ['3.1', 'OpenAPI 3.1 Petstore', 'openapi-3.1.0.yaml'],
      ['3.2', 'OpenAPI 3.2 Petstore', 'openapi-3.2.0.yaml'],
    ],
  );
});

test('ogni demo configurata esiste in assets/sample con la versione dichiarata', () => {
  for (const demo of DEMO_SPECS) {
    const demoPath = path.join(PROJECT_ROOT, 'assets', 'sample', demo.fileName);
    assert.ok(fs.existsSync(demoPath), `File demo mancante: ${demo.fileName}`);
    const content = fs.readFileSync(demoPath, 'utf8');
    assert.match(content, new RegExp(`^openapi: ${demo.version.replace('.', '\\.')}`));
  }
});
