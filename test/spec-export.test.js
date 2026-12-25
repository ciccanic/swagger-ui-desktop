'use strict';

const assert = require('node:assert/strict');
const http = require('node:http');
const { test } = require('node:test');
const YAML = require('yaml');

const {
  SpecExportError,
  defaultFileName,
  detectSpecificationFormat,
  ensureFileExtension,
  formatFromFileExtension,
  getParseErrorLocation,
  loadSpecificationFromUrl,
  loadTextFromUrl,
  locateOperationDefinition,
  locateSchemaDefinition,
  parseSpecification,
  prepareLiveSpecification,
  resolveRelativeRefs,
  serializeSpecification,
} = require('../src/spec-export');

const SAMPLE_YAML = `openapi: 3.0.3
info:
  title: Export Test API
  version: 1.2.3
paths:
  /widgets:
    get:
      summary: List widgets
      responses:
        '200':
          description: OK
`;

const SAMPLE_JSON = JSON.stringify({
  openapi: '3.0.3',
  info: { title: 'JSON API', version: '1.0.0' },
  paths: {},
});

test('parseSpecification legge YAML e JSON', () => {
  const fromYaml = parseSpecification(SAMPLE_YAML);
  assert.equal(fromYaml.openapi, '3.0.3');
  assert.equal(fromYaml.info.title, 'Export Test API');
  assert.equal(fromYaml.paths['/widgets'].get.responses['200'].description, 'OK');

  const fromJson = parseSpecification(SAMPLE_JSON);
  assert.equal(fromJson.info.title, 'JSON API');

  assert.throws(() => parseSpecification(''));
  assert.throws(() => parseSpecification('[]'));
  assert.throws(() => parseSpecification('not: [valid'));
});

test('serializeSpecification converte tra YAML e JSON', () => {
  const data = parseSpecification(SAMPLE_YAML);

  const json = serializeSpecification(data, 'json');
  assert.match(json, /^\{\n  "openapi": "3\.0\.3"/);
  assert.deepEqual(JSON.parse(json), data);

  const jsonData = parseSpecification(SAMPLE_JSON);
  const yaml = serializeSpecification(jsonData, 'yaml');
  assert.equal(YAML.parse(yaml).info.title, 'JSON API');
  assert.ok(yaml.endsWith('\n'));
  assert.throws(() => serializeSpecification(data, 'xml'));
});

test('defaultFileName normalizza il nome e applica l estensione corretta', () => {
  assert.equal(defaultFileName('openapi.yaml', 'json'), 'openapi.json');
  assert.equal(defaultFileName('petstore.json', 'yaml'), 'petstore.yaml');
  assert.equal(defaultFileName('api.yml', 'yaml'), 'api.yaml');
  assert.equal(defaultFileName('../secret/api.json', 'json'), 'api.json');
  assert.equal(defaultFileName('my api', 'yaml'), 'my api.yaml');
  assert.equal(defaultFileName('', 'yaml'), 'openapi.yaml');
  assert.equal(defaultFileName(undefined, 'json'), 'openapi.json');
  assert.equal(defaultFileName('a/b\\c.json', 'yaml'), 'c.yaml');
});

test('ensureFileExtension aggiunge o corregge l estensione', () => {
  assert.equal(ensureFileExtension('/tmp/api.yaml', 'yaml'), '/tmp/api.yaml');
  assert.equal(ensureFileExtension('/tmp/api.yml', 'yaml'), '/tmp/api.yml');
  assert.equal(ensureFileExtension('/tmp/api', 'yaml'), '/tmp/api.yaml');
  assert.equal(ensureFileExtension('/tmp/api.json', 'yaml'), '/tmp/api.json.yaml');
  assert.equal(ensureFileExtension('/tmp/api.json', 'json'), '/tmp/api.json');
  assert.equal(ensureFileExtension('/tmp/api.yaml', 'json'), '/tmp/api.yaml.json');
  assert.equal(ensureFileExtension('/tmp/api', 'json'), '/tmp/api.json');
});

test('formatFromFileExtension determina il formato dall estensione selezionata', () => {
  assert.equal(formatFromFileExtension('/tmp/api.yaml'), 'yaml');
  assert.equal(formatFromFileExtension('/tmp/api.yml'), 'yaml');
  assert.equal(formatFromFileExtension('/tmp/api.YAML'), 'yaml');
  assert.equal(formatFromFileExtension('/tmp/api.json'), 'json');
  assert.equal(formatFromFileExtension('/tmp/api.JSON'), 'json');
  assert.equal(formatFromFileExtension('/tmp/api'), null);
  assert.equal(formatFromFileExtension('/tmp/api.txt'), null);
  assert.equal(formatFromFileExtension(''), null);
  assert.equal(formatFromFileExtension(undefined), null);
});

test('loadSpecificationFromUrl scarica e analizza una specifica con gestione errori', async () => {
  const server = http.createServer((request, response) => {
    if (request.url === '/openapi.yaml') {
      response.writeHead(200, { 'Content-Type': 'application/yaml' });
      response.end(SAMPLE_YAML);
    } else if (request.url === '/openapi.json') {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(SAMPLE_JSON);
    } else if (request.url === '/large.yaml') {
      response.writeHead(200, { 'Content-Type': 'application/yaml' });
      response.end(SAMPLE_YAML);
    } else if (request.url === '/broken.yaml') {
      response.writeHead(200, { 'Content-Type': 'application/yaml' });
      response.end('openapi: [');
    } else {
      response.writeHead(404);
      response.end('not found');
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const yamlData = await loadSpecificationFromUrl(`${baseUrl}/openapi.yaml`);
    assert.equal(yamlData.info.title, 'Export Test API');

    const jsonData = await loadSpecificationFromUrl(`${baseUrl}/openapi.json`);
    assert.equal(jsonData.info.title, 'JSON API');

    await assert.rejects(
      loadSpecificationFromUrl(`${baseUrl}/missing.yaml`),
      (error) => error instanceof SpecExportError && error.code === 'FETCH_FAILED',
    );
    await assert.rejects(
      loadSpecificationFromUrl(`${baseUrl}/large.yaml`, { maxBytes: 10 }),
      (error) => error instanceof SpecExportError && error.code === 'TOO_LARGE',
    );
    await assert.rejects(
      loadSpecificationFromUrl(`${baseUrl}/broken.yaml`),
      (error) => error instanceof SpecExportError && error.code === 'PARSE_FAILED',
    );
    await assert.rejects(
      loadSpecificationFromUrl('ftp://example.com/openapi.yaml'),
      (error) => error instanceof SpecExportError && error.code === 'INVALID_URL',
    );
    await assert.rejects(
      loadSpecificationFromUrl('not a url'),
      (error) => error instanceof SpecExportError && error.code === 'INVALID_URL',
    );
    await assert.rejects(
      loadSpecificationFromUrl('http://127.0.0.1:1/openapi.yaml', { timeoutMs: 1000 }),
      (error) => error instanceof SpecExportError && error.code === 'FETCH_FAILED',
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('loadTextFromUrl restituisce il testo originale senza convertirlo', async () => {
  const server = http.createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/yaml' });
    response.end(SAMPLE_YAML);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const text = await loadTextFromUrl(`http://127.0.0.1:${port}/openapi.yaml`);
    assert.equal(text, SAMPLE_YAML);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('resolveRelativeRefs rende assoluti i $ref relativi mantenendo quelli interni', () => {
  const baseUrl = 'http://127.0.0.1:1234/s/token/file/root/api.yaml';
  const data = {
    openapi: '3.0.3',
    paths: {
      '/items': {
        get: {
          responses: {
            '200': {
              content: {
                'application/json': {
                  schema: { $ref: './schemas.yaml#/Item' },
                },
              },
            },
          },
        },
      },
    },
    components: {
      schemas: {
        Local: { $ref: '#/components/schemas/Other' },
        Remote: { $ref: 'https://example.com/schema.json#/Def' },
        Other: { type: 'object' },
      },
    },
  };

  const result = resolveRelativeRefs(data, baseUrl);
  assert.equal(
    result.paths['/items'].get.responses['200'].content['application/json'].schema.$ref,
    'http://127.0.0.1:1234/s/token/file/root/schemas.yaml#/Item',
  );
  assert.equal(result.components.schemas.Local.$ref, '#/components/schemas/Other');
  assert.equal(
    result.components.schemas.Remote.$ref,
    'https://example.com/schema.json#/Def',
  );
  assert.equal(data.paths['/items'].get.responses['200'].content['application/json'].schema.$ref, './schemas.yaml#/Item');
});

test('detectSpecificationFormat riconosce JSON e YAML dal contenuto', () => {
  assert.equal(detectSpecificationFormat(SAMPLE_JSON), 'json');
  assert.equal(detectSpecificationFormat(SAMPLE_YAML), 'yaml');
  assert.equal(detectSpecificationFormat('', 'openapi.json'), 'json');
  assert.equal(detectSpecificationFormat('', 'openapi.yml'), 'yaml');
  assert.equal(detectSpecificationFormat('{invalid', 'openapi.json'), 'json');
});

test('prepareLiveSpecification analizza il contenuto e risolve i riferimenti', () => {
  const prepared = prepareLiveSpecification(
    SAMPLE_YAML,
    'http://127.0.0.1:4321/s/token/file/root/openapi.yaml',
  );
  assert.equal(prepared.info.title, 'Export Test API');
  assert.throws(() => prepareLiveSpecification('openapi: [', 'http://x/y.yaml'));
  assert.throws(() => prepareLiveSpecification('[]', 'http://x/y.yaml'));
});


test('locateOperationDefinition trova operationId e metodo/percorso in YAML e JSON', () => {
  const yamlText = `openapi: 3.0.3
paths:
  /pets:
    get:
      operationId: listPets
      responses: {}
    post:
      responses: {}
  /owners:
    get:
      operationId: listOwners
      responses: {}
`;
  const byId = locateOperationDefinition(yamlText, { operationId: 'listOwners' });
  assert.equal(byId.matchedBy, 'operationId');
  assert.equal(yamlText.slice(byId.index).startsWith('get:'), true);

  const byOriginalId = locateOperationDefinition(yamlText, {
    originalOperationId: 'listPets',
  });
  assert.equal(byOriginalId.matchedBy, 'operationId');
  assert.ok(byOriginalId.index < byId.index);

  const byMethodPath = locateOperationDefinition(yamlText, {
    method: 'POST',
    path: '/pets',
  });
  assert.equal(byMethodPath.matchedBy, 'method-path');
  assert.equal(yamlText.slice(byMethodPath.index).startsWith('post:'), true);

  const jsonText = JSON.stringify(
    {
      openapi: '3.0.3',
      paths: {
        '/items': {
          get: { operationId: 'getItems', responses: {} },
        },
      },
    },
    null,
    2,
  );
  const jsonById = locateOperationDefinition(jsonText, { operationId: 'getItems' });
  assert.equal(jsonById.matchedBy, 'operationId');
  assert.equal(jsonText.slice(jsonById.index).startsWith('"get"'), true);

  const jsonByMethodPath = locateOperationDefinition(jsonText, {
    method: 'get',
    path: '/items',
  });
  assert.equal(jsonByMethodPath.matchedBy, 'method-path');

  assert.equal(locateOperationDefinition(yamlText, { operationId: 'missing' }), null);
  assert.equal(
    locateOperationDefinition(yamlText, { method: 'delete', path: '/pets' }),
    null,
  );
  assert.equal(locateOperationDefinition('openapi: [', { operationId: 'x' }), null);
});

test('locateSchemaDefinition trova gli schemi in components.schemas e definitions', () => {
  const yamlText = `openapi: 3.1.0
components:
  schemas:
    Order:
      type: object
      title: Ordine
      properties:
        id:
          type: integer
    Item:
      type: object
definitions:
  Legacy:
    type: string
`;
  const byName = locateSchemaDefinition(yamlText, { name: 'Item' });
  assert.equal(byName.matchedBy, 'schema-name');
  assert.equal(yamlText.slice(byName.index).startsWith('Item:'), true);

  const byTitle = locateSchemaDefinition(yamlText, { name: 'Ordine' });
  assert.equal(byTitle.matchedBy, 'schema-title');
  assert.equal(yamlText.slice(byTitle.index).startsWith('Order:'), true);

  const legacy = locateSchemaDefinition(yamlText, { name: 'Legacy' });
  assert.equal(legacy.matchedBy, 'schema-name');
  assert.equal(yamlText.slice(legacy.index).startsWith('Legacy:'), true);

  const jsonText = JSON.stringify(
    {
      openapi: '3.0.3',
      components: { schemas: { Pet: { type: 'object' } } },
    },
    null,
    2,
  );
  const jsonByName = locateSchemaDefinition(jsonText, { name: 'Pet' });
  assert.equal(jsonByName.matchedBy, 'schema-name');
  assert.equal(jsonText.slice(jsonByName.index).startsWith('"Pet"'), true);

  assert.equal(locateSchemaDefinition(yamlText, { name: 'Missing' }), null);
  assert.equal(locateSchemaDefinition(yamlText, {}), null);
  assert.equal(locateSchemaDefinition('openapi: [', { name: 'Order' }), null);
});

test('getParseErrorLocation individua riga e colonna degli errori di parsing', () => {
  const broken = 'openapi: 3.0.3\ninfo:\n  title: [broken\n';
  let parseError = null;
  try {
    parseSpecification(broken);
  } catch (error) {
    parseError = error;
  }
  assert.ok(parseError);
  const location = getParseErrorLocation(parseError, broken);
  assert.equal(location.line, parseError.linePos[0].line);
  assert.equal(location.column, parseError.linePos[0].col);
  assert.ok(location.line >= 3);
  assert.ok(location.column >= 1);

  assert.deepEqual(getParseErrorLocation({ linePos: [{ line: 4, col: 7 }] }), {
    line: 4,
    column: 7,
  });
  assert.deepEqual(
    getParseErrorLocation(new Error('Unexpected token in JSON at position 5'), 'abc\ndef\nghi'),
    { line: 2, column: 2 },
  );
  assert.deepEqual(getParseErrorLocation(new Error('The document root must be an object.')), {
    line: 1,
    column: 1,
  });
  assert.equal(getParseErrorLocation(new Error('Unknown error')), null);
});
