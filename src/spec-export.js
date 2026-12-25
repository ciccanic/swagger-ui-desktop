'use strict';

const path = require('node:path');
const YAML = require('yaml');

const FORMATS = Object.freeze(['yaml', 'json']);
const YAML_EXTENSIONS = new Set(['.yaml', '.yml']);
const MAX_SPEC_SIZE_BYTES = 25 * 1024 * 1024;

class SpecExportError extends Error {
  constructor(code, message, cause) {
    super(message || code);
    this.name = 'SpecExportError';
    this.code = code;
    if (cause !== undefined) {
      this.cause = cause;
    }
  }
}

function isSupportedFormat(format) {
  return FORMATS.includes(format);
}

function parseSpecification(text) {
  if (typeof text !== 'string' || text.trim().length === 0) {
    throw new Error('Empty document.');
  }
  const data = YAML.parse(text);
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('The document root must be an object.');
  }
  return data;
}

function getParseErrorLocation(error, text) {
  const linePos =
    error && Array.isArray(error.linePos) && error.linePos.length > 0
      ? error.linePos[0]
      : null;
  if (linePos && Number.isInteger(linePos.line) && linePos.line > 0) {
    const column =
      Number.isInteger(linePos.col) && linePos.col > 0 ? linePos.col : 1;
    return { line: linePos.line, column };
  }

  const message =
    error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const lineColumnMatch = /at line (\d+), column (\d+)/i.exec(message);
  if (lineColumnMatch) {
    return {
      line: Math.max(1, Number(lineColumnMatch[1])),
      column: Math.max(1, Number(lineColumnMatch[2])),
    };
  }

  const positionMatch = /position (\d+)/i.exec(message);
  if (positionMatch && typeof text === 'string') {
    const position = Math.min(
      Math.max(0, Number(positionMatch[1])),
      text.length,
    );
    const before = text.slice(0, position);
    const lines = before.split(/\r\n|\r|\n/);
    return {
      line: Math.max(1, lines.length),
      column: Math.max(1, lines[lines.length - 1].length + 1),
    };
  }

  if (message === 'The document root must be an object.') {
    return { line: 1, column: 1 };
  }
  return null;
}

const HTTP_METHODS = Object.freeze([
  'get',
  'put',
  'post',
  'delete',
  'options',
  'head',
  'patch',
  'trace',
]);

function yamlScalarValue(node) {
  return YAML.isScalar(node) ? node.value : node;
}

function findYamlMapPair(map, key) {
  if (!YAML.isMap(map)) {
    return null;
  }
  const target = String(key);
  for (const pair of map.items) {
    if (String(yamlScalarValue(pair.key)) === target) {
      return pair;
    }
  }
  return null;
}

function nodeStartIndex(node) {
  if (node && node.range && Number.isFinite(node.range[0])) {
    return node.range[0];
  }
  return -1;
}

function locateOperationDefinition(text, criteria = {}) {
  if (typeof text !== 'string' || text.trim().length === 0) {
    return null;
  }
  let document;
  try {
    document = YAML.parseDocument(text);
  } catch {
    return null;
  }
  if (document.errors && document.errors.length > 0) {
    return null;
  }
  const root = document.contents;
  if (!YAML.isMap(root)) {
    return null;
  }
  const pathsPair = findYamlMapPair(root, 'paths');
  if (!pathsPair || !YAML.isMap(pathsPair.value)) {
    return null;
  }

  const wantedPath = typeof criteria.path === 'string' ? criteria.path : '';
  const wantedMethod = typeof criteria.method === 'string' ? criteria.method.toLowerCase() : '';
  const operationIds = [criteria.operationId, criteria.originalOperationId].filter(
    (value) => typeof value === 'string' && value.length > 0,
  );

  let fallbackIndex = -1;
  for (const pathPair of pathsPair.value.items) {
    const pathKey = String(yamlScalarValue(pathPair.key));
    if (!YAML.isMap(pathPair.value)) {
      continue;
    }
    for (const methodPair of pathPair.value.items) {
      const methodName = String(yamlScalarValue(methodPair.key)).toLowerCase();
      if (!HTTP_METHODS.includes(methodName) || !YAML.isMap(methodPair.value)) {
        continue;
      }
      const operationIndex =
        nodeStartIndex(methodPair.key) >= 0
          ? nodeStartIndex(methodPair.key)
          : nodeStartIndex(methodPair.value);

      if (wantedPath && wantedMethod && pathKey === wantedPath && methodName === wantedMethod) {
        if (fallbackIndex < 0) {
          fallbackIndex = operationIndex;
        }
      }

      if (operationIds.length > 0) {
        const operationIdPair = findYamlMapPair(methodPair.value, 'operationId');
        if (operationIdPair) {
          const operationId = String(yamlScalarValue(operationIdPair.value));
          if (operationIds.includes(operationId)) {
            return { index: operationIndex, matchedBy: 'operationId' };
          }
        }
      }
    }
  }

  if (fallbackIndex >= 0) {
    return { index: fallbackIndex, matchedBy: 'method-path' };
  }
  return null;
}

function findYamlMapPath(root, keys) {
  let current = root;
  for (const key of keys) {
    const pair = findYamlMapPair(current, key);
    if (!pair || !YAML.isMap(pair.value)) {
      return null;
    }
    current = pair.value;
  }
  return current;
}

function locateSchemaDefinition(text, criteria = {}) {
  if (typeof text !== 'string' || text.trim().length === 0) {
    return null;
  }
  let document;
  try {
    document = YAML.parseDocument(text);
  } catch {
    return null;
  }
  if (document.errors && document.errors.length > 0) {
    return null;
  }
  const root = document.contents;
  if (!YAML.isMap(root)) {
    return null;
  }

  const names = [criteria.name, criteria.schemaName, criteria.title]
    .filter((value) => typeof value === 'string' && value.length > 0)
    .map((value) => value.trim())
    .filter(Boolean);
  if (names.length === 0) {
    return null;
  }

  const sections = [
    ['components', 'schemas'],
    ['definitions'],
  ];
  for (const section of sections) {
    const schemas = findYamlMapPath(root, section);
    if (!schemas) {
      continue;
    }
    for (const pair of schemas.items) {
      const key = String(yamlScalarValue(pair.key));
      if (names.includes(key)) {
        const index =
          nodeStartIndex(pair.key) >= 0
            ? nodeStartIndex(pair.key)
            : nodeStartIndex(pair.value);
        if (index >= 0) {
          return { index, matchedBy: 'schema-name' };
        }
      }
    }
    for (const pair of schemas.items) {
      if (!YAML.isMap(pair.value)) {
        continue;
      }
      const titlePair = findYamlMapPair(pair.value, 'title');
      if (!titlePair) {
        continue;
      }
      const title = String(yamlScalarValue(titlePair.value));
      if (names.includes(title)) {
        const index =
          nodeStartIndex(pair.key) >= 0
            ? nodeStartIndex(pair.key)
            : nodeStartIndex(pair.value);
        if (index >= 0) {
          return { index, matchedBy: 'schema-title' };
        }
      }
    }
  }
  return null;
}

function serializeSpecification(data, format) {
  if (!isSupportedFormat(format)) {
    throw new SpecExportError('INVALID_FORMAT', `Unsupported format: ${format}`);
  }
  if (format === 'json') {
    return `${JSON.stringify(data, null, 2)}\n`;
  }
  return YAML.stringify(data, { lineWidth: 0, indent: 2 });
}

function detectSpecificationFormat(text, suggestedName) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (trimmed.length > 0) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return 'json';
      }
    } catch {
      // Not valid JSON: fall through to YAML.
    }
  }

  const extension =
    typeof suggestedName === 'string' ? path.extname(suggestedName).toLowerCase() : '';
  return extension === '.json' ? 'json' : 'yaml';
}

function validateSpecUrl(value) {
  let parsedUrl;
  try {
    parsedUrl = new URL(String(value || ''));
  } catch (cause) {
    throw new SpecExportError('INVALID_URL', 'Invalid URL', cause);
  }
  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new SpecExportError('INVALID_URL', 'Unsupported URL protocol');
  }
  return parsedUrl;
}

async function loadTextFromUrl(url, options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const timeoutMs = options.timeoutMs || 30000;
  const maxBytes = options.maxBytes || MAX_SPEC_SIZE_BYTES;
  const parsedUrl = validateSpecUrl(url);

  let response;
  try {
    response = await fetchImpl(parsedUrl.href, {
      headers: {
        Accept: 'application/yaml, application/json, text/yaml, text/plain, */*',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (cause) {
    throw new SpecExportError('FETCH_FAILED', 'Unable to download the specification', cause);
  }

  if (!response.ok) {
    throw new SpecExportError('FETCH_FAILED', `HTTP ${response.status}`);
  }

  const contentLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new SpecExportError('TOO_LARGE', 'Specification exceeds size limit');
  }

  let sourceText;
  try {
    sourceText = await response.text();
  } catch (cause) {
    throw new SpecExportError('FETCH_FAILED', 'Unable to read the specification', cause);
  }

  if (Buffer.byteLength(sourceText, 'utf8') > maxBytes) {
    throw new SpecExportError('TOO_LARGE', 'Specification exceeds size limit');
  }

  return sourceText;
}

async function loadSpecificationFromUrl(url, options = {}) {
  const sourceText = await loadTextFromUrl(url, options);
  try {
    return parseSpecification(sourceText);
  } catch (cause) {
    throw new SpecExportError('PARSE_FAILED', cause.message, cause);
  }
}

/**
 * Clone a parsed specification and rewrite relative `$ref` values to absolute
 * URLs based on the original specification URL. This keeps external relative
 * references working when the edited document is passed inline to Swagger UI.
 */
function resolveRelativeRefs(value, baseUrl, seen = new WeakMap()) {
  if (value === null || typeof value !== 'object') {
    return value;
  }

  if (seen.has(value)) {
    return seen.get(value);
  }

  if (Array.isArray(value)) {
    const result = [];
    seen.set(value, result);
    for (const item of value) {
      result.push(resolveRelativeRefs(item, baseUrl, seen));
    }
    return result;
  }

  const result = {};
  seen.set(value, result);
  for (const key of Object.keys(value)) {
    let entry = value[key];
    if (
      key === '$ref' &&
      typeof entry === 'string' &&
      entry.length > 0 &&
      !entry.startsWith('#')
    ) {
      try {
        entry = new URL(entry, baseUrl).href;
      } catch {
        // Keep the original reference if the base URL is invalid.
      }
    } else if (entry !== null && typeof entry === 'object') {
      entry = resolveRelativeRefs(entry, baseUrl, seen);
    }
    result[key] = entry;
  }
  return result;
}

function prepareLiveSpecification(text, baseUrl) {
  const data = parseSpecification(text);
  return resolveRelativeRefs(data, baseUrl);
}

function defaultFileName(suggestedName, format) {
  const fallback = 'openapi';
  const raw = typeof suggestedName === 'string' ? suggestedName : '';
  const base = path
    .basename(raw.replace(/\\/g, '/'))
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .trim();
  const withoutExtension = base.replace(/\.(ya?ml|json)$/i, '').replace(/^\.+$/, '');
  const stem = withoutExtension.length > 0 ? withoutExtension : fallback;
  return `${stem}.${format === 'json' ? 'json' : 'yaml'}`;
}

function formatFromFileExtension(filePath) {
  const extension =
    typeof filePath === 'string' ? path.extname(filePath).toLowerCase() : '';
  if (YAML_EXTENSIONS.has(extension)) {
    return 'yaml';
  }
  if (extension === '.json') {
    return 'json';
  }
  return null;
}

function ensureFileExtension(filePath, format) {
  const expected = format === 'json' ? 'json' : 'yaml';
  const extension = path.extname(filePath).toLowerCase();
  if (format === 'yaml' && YAML_EXTENSIONS.has(extension)) {
    return filePath;
  }
  if (format === 'json' && extension === '.json') {
    return filePath;
  }
  return `${filePath}.${expected}`;
}

module.exports = {
  FORMATS,
  MAX_SPEC_SIZE_BYTES,
  SpecExportError,
  defaultFileName,
  detectSpecificationFormat,
  ensureFileExtension,
  formatFromFileExtension,
  getParseErrorLocation,
  isSupportedFormat,
  loadSpecificationFromUrl,
  loadTextFromUrl,
  locateOperationDefinition,
  locateSchemaDefinition,
  parseSpecification,
  prepareLiveSpecification,
  resolveRelativeRefs,
  serializeSpecification,
};
