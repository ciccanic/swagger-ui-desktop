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
  isSupportedFormat,
  loadSpecificationFromUrl,
  loadTextFromUrl,
  parseSpecification,
  prepareLiveSpecification,
  resolveRelativeRefs,
  serializeSpecification,
};
