'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');

const {
  SUPPORTED_OPENAPI_VERSIONS,
  classifyKey,
  classifyValue,
  extractJsonOpenApiVersion,
  extractYamlOpenApiVersion,
  getOpenApiVersion,
  getSupportedOpenApiVersion,
  isSupportedOpenApiVersion,
} = require('../src/renderer/openapi-syntax');

test('le versioni OpenAPI supportate corrispondono all’elenco richiesto', () => {
  assert.deepEqual(SUPPORTED_OPENAPI_VERSIONS, [
    '3.2.1',
    '3.2.0',
    '3.1.2',
    '3.1.1',
    '3.1.0',
    '3.0.4',
    '3.0.3',
    '3.0.2',
    '3.0.1',
    '3.0.0',
  ]);
  for (const version of SUPPORTED_OPENAPI_VERSIONS) {
    assert.equal(isSupportedOpenApiVersion(version), true);
  }
  for (const version of ['3.0.5', '3.1.3', '3.2.2', '3.3.0', '2.0', '', null]) {
    assert.equal(isSupportedOpenApiVersion(version), false);
  }
});

test('rileva la versione OpenAPI da YAML e JSON solo se supportata', () => {
  assert.equal(
    getSupportedOpenApiVersion('openapi: 3.0.4\ninfo:\n  title: Test\n', 'yaml'),
    '3.0.4',
  );
  assert.equal(
    getSupportedOpenApiVersion('---\nopenapi: "3.1.2" # comment\n', 'yaml'),
    '3.1.2',
  );
  assert.equal(getSupportedOpenApiVersion("openapi: '3.2.1'\n", 'yaml'), '3.2.1');
  assert.equal(
    getSupportedOpenApiVersion('info:\n  openapi: 3.0.3\n', 'yaml'),
    null,
  );
  assert.equal(getSupportedOpenApiVersion('openapi: 3.0.5\n', 'yaml'), null);
  assert.equal(getSupportedOpenApiVersion('swagger: "2.0"\n', 'yaml'), null);

  const jsonSpec = JSON.stringify(
    {
      openapi: '3.1.0',
      info: { title: 'Test', version: '1.0.0' },
      nested: { openapi: '3.0.3' },
    },
    null,
    2,
  );
  assert.equal(getSupportedOpenApiVersion(jsonSpec, 'json'), '3.1.0');
  assert.equal(
    getSupportedOpenApiVersion('{"info": {"openapi": "3.0.3"}}', 'json'),
    null,
  );
  assert.equal(getSupportedOpenApiVersion('{"openapi": "3.2.0"}', 'json'), '3.2.0');
  assert.equal(extractYamlOpenApiVersion('openapi: 3.0.0'), '3.0.0');
  assert.equal(extractJsonOpenApiVersion('{"openapi": "3.1.1"}'), '3.1.1');
  assert.equal(getOpenApiVersion('{"openapi": "3.1.1"}', 'json'), '3.1.1');
});

test('classifica chiavi e valori OpenAPI per il tokenizer CodeMirror', () => {
  assert.equal(classifyKey('paths'), 'openapi-keyword');
  assert.equal(classifyKey('"operationId"'), 'openapi-keyword');
  assert.equal(classifyKey('get'), 'openapi-method');
  assert.equal(classifyKey('POST'), 'openapi-method');
  assert.equal(classifyKey('200'), 'openapi-status');
  assert.equal(classifyKey('4XX'), 'openapi-status');
  assert.equal(classifyKey('default'), 'openapi-status');
  assert.equal(classifyKey('$ref'), 'openapi-ref');
  assert.equal(classifyKey('x-custom'), 'openapi-extension');
  assert.equal(classifyKey('/pets'), null);

  assert.equal(classifyValue('3.0.3', 'openapi'), 'openapi-version');
  assert.equal(classifyValue('"#/components/schemas/Pet"', '$ref'), 'openapi-ref');
  assert.equal(classifyValue('"#/components/schemas/Pet"', 'items'), 'openapi-ref');
  assert.equal(classifyValue('"string"', 'type'), 'openapi-type');
  assert.equal(classifyValue('"application/json"', 'content'), null);
});
