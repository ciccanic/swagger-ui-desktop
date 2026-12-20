'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');

const {
  getPackageVersion,
  readShortCommitId,
  readSwaggerUiVersion,
} = require('../scripts/package-version');

test('getPackageVersion compone versione swagger-ui e commit breve', () => {
  assert.equal(
    getPackageVersion({ swaggerUiVersion: '5.36.0', commitId: '377333b' }),
    '5.36.0-377333b',
  );
});

test('getPackageVersion usa i valori effettivi del progetto', () => {
  const swaggerVersion = readSwaggerUiVersion();
  const commitId = readShortCommitId();
  assert.match(swaggerVersion, /^\d+\.\d+\.\d+/);
  assert.match(commitId, /^[0-9a-f]{7,}$/i);
  assert.equal(getPackageVersion(), `${swaggerVersion}-${commitId}`);
});

test('getPackageVersion fallisce se il commit non è determinabile', () => {
  assert.throws(
    () =>
      getPackageVersion({
        swaggerUiVersion: '5.36.0',
        commitId: readShortCommitId(undefined, () => {
          throw new Error('git not available');
        }),
      }),
    /latest git commit id/,
  );
});

test('package.json dichiara codemirror tra le dipendenze di runtime', () => {
  const packageJson = require('../package.json');
  assert.equal(packageJson.dependencies.codemirror, '^5.65.21');
});
