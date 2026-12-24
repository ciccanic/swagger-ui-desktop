(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.swaggerOpenApiSyntax = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SUPPORTED_OPENAPI_VERSIONS = Object.freeze([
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

  const SUPPORTED_VERSION_SET = new Set(SUPPORTED_OPENAPI_VERSIONS);

  const HTTP_METHODS = new Set([
    'get',
    'put',
    'post',
    'delete',
    'options',
    'head',
    'patch',
    'trace',
    'query',
  ]);

  const SCHEMA_TYPES = new Set([
    'array',
    'boolean',
    'integer',
    'null',
    'number',
    'object',
    'string',
  ]);

  const OPENAPI_KEYWORDS = new Set([
    'openapi',
    'info',
    'jsonSchemaDialect',
    'servers',
    'paths',
    'webhooks',
    'components',
    'security',
    'tags',
    'externalDocs',
    'contact',
    'license',
    'identifier',
    'title',
    'summary',
    'description',
    'termsOfService',
    'version',
    'name',
    'url',
    'email',
    'variables',
    'enum',
    'default',
    'schema',
    'schemas',
    'content',
    'mediaType',
    'encoding',
    'responses',
    'parameters',
    'examples',
    'example',
    'requestBodies',
    'headers',
    'securitySchemes',
    'links',
    'callbacks',
    'pathItems',
    'operationRef',
    'operationId',
    'requestBody',
    'required',
    'deprecated',
    'allowEmptyValue',
    'style',
    'explode',
    'allowReserved',
    'in',
    'type',
    'format',
    'properties',
    'items',
    'additionalProperties',
    'allOf',
    'oneOf',
    'anyOf',
    'not',
    'discriminator',
    'propertyName',
    'mapping',
    'xml',
    'readOnly',
    'writeOnly',
    'nullable',
    'const',
    'multipleOf',
    'maximum',
    'exclusiveMaximum',
    'minimum',
    'exclusiveMinimum',
    'maxLength',
    'minLength',
    'pattern',
    'maxItems',
    'minItems',
    'uniqueItems',
    'minProperties',
    'maxProperties',
    'patternProperties',
    'dependentRequired',
    'dependentSchemas',
    'propertyNames',
    'contains',
    'minContains',
    'maxContains',
    'prefixItems',
    'if',
    'then',
    'else',
    'unevaluatedItems',
    'unevaluatedProperties',
    'contentEncoding',
    'contentMediaType',
    'contentSchema',
    '$schema',
    '$id',
    '$anchor',
    '$dynamicRef',
    '$dynamicAnchor',
    '$vocabulary',
    '$comment',
    'scopes',
    'flows',
    'authorizationUrl',
    'tokenUrl',
    'refreshUrl',
    'openIdConnectUrl',
    'scheme',
    'bearerFormat',
    'http',
    'apiKey',
    'oauth2',
    'openIdConnect',
    'mutualTLS',
    'implicit',
    'password',
    'clientCredentials',
    'authorizationCode',
    'deviceAuthorization',
    'auth',
    'query',
    'header',
    'path',
    'cookie',
    'root',
    'self',
    'parent',
    'child',
    'additionalOperations',
    'operations',
    'input',
    'output',
    'mediaTypes',
    'parameterIn',
  ]);

  function unquote(value) {
    const text = String(value || '').trim();
    if (
      text.length >= 2 &&
      ((text.startsWith('"') && text.endsWith('"')) ||
        (text.startsWith("'") && text.endsWith("'")))
    ) {
      return text.slice(1, -1);
    }
    return text;
  }

  function normalizeVersion(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  function isSupportedOpenApiVersion(version) {
    return SUPPORTED_VERSION_SET.has(normalizeVersion(version));
  }

  function extractYamlOpenApiVersion(text) {
    if (typeof text !== 'string' || text.length === 0) {
      return '';
    }
    const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
    for (const line of lines) {
      if (/^---\s*$/.test(line) || /^\s*#/.test(line) || line.trim() === '') {
        continue;
      }
      const match = /^openapi\s*:\s*(?:"([^"]*)"|'([^']*)'|([^\s#]+))/.exec(line);
      if (match) {
        return normalizeVersion(
          match[1] !== undefined ? match[1] : match[2] !== undefined ? match[2] : match[3],
        );
      }
    }
    return '';
  }

  function extractJsonOpenApiVersion(text) {
    if (typeof text !== 'string' || text.length === 0) {
      return '';
    }
    const normalized = text.replace(/^\uFEFF/, '');
    try {
      const parsed = JSON.parse(normalized);
      return parsed &&
        typeof parsed === 'object' &&
        !Array.isArray(parsed) &&
        typeof parsed.openapi === 'string'
        ? normalizeVersion(parsed.openapi)
        : '';
    } catch {
      // The document may be temporarily invalid while the user is editing.
    }
    const match = /"openapi"\s*:\s*"([^"]+)"/.exec(normalized);
    return match ? normalizeVersion(match[1]) : '';
  }

  function getOpenApiVersion(text, format) {
    const normalizedFormat = format === 'json' ? 'json' : 'yaml';
    if (normalizedFormat === 'json') {
      const jsonVersion = extractJsonOpenApiVersion(text);
      if (jsonVersion) {
        return jsonVersion;
      }
      return typeof text === 'string' && text.trimStart().startsWith('{')
        ? ''
        : extractYamlOpenApiVersion(text);
    }
    const yamlVersion = extractYamlOpenApiVersion(text);
    if (yamlVersion) {
      return yamlVersion;
    }
    return typeof text === 'string' && text.trimStart().startsWith('{')
      ? extractJsonOpenApiVersion(text)
      : '';
  }

  function getSupportedOpenApiVersion(text, format) {
    const version = getOpenApiVersion(text, format);
    return isSupportedOpenApiVersion(version) ? version : null;
  }

  function classifyKey(rawKey) {
    const key = unquote(rawKey);
    if (!key) {
      return null;
    }
    if (key === '$ref') {
      return 'openapi-ref';
    }
    if (/^x-/i.test(key)) {
      return 'openapi-extension';
    }
    if (HTTP_METHODS.has(key.toLowerCase())) {
      return 'openapi-method';
    }
    if (/^[1-5](?:\d{2}|XX)$/i.test(key) || key.toLowerCase() === 'default') {
      return 'openapi-status';
    }
    if (OPENAPI_KEYWORDS.has(key)) {
      return 'openapi-keyword';
    }
    return null;
  }

  function classifyValue(rawValue, lastKey) {
    const value = unquote(rawValue);
    if (!value) {
      return null;
    }
    if (lastKey === 'openapi') {
      return 'openapi-version';
    }
    if (lastKey === '$ref' || value.startsWith('#/')) {
      return 'openapi-ref';
    }
    if (lastKey === 'type' && SCHEMA_TYPES.has(value)) {
      return 'openapi-type';
    }
    return null;
  }

  function createWrappedMode(CodeMirror, baseMode) {
    return {
      startState: function () {
        return {
          base: CodeMirror.startState(baseMode),
          lastKey: null,
        };
      },
      copyState: function (state) {
        return {
          base: CodeMirror.copyState(baseMode, state.base),
          lastKey: state.lastKey,
        };
      },
      token: function (stream, state) {
        if (stream.start === 0) {
          state.lastKey = null;
        }

        const prefix = stream.string.slice(0, stream.start);
        const valuePrefix = /^\s*(?:-\s*)?([^\s:#][^:#]*?)\s*:\s*$/.exec(prefix);
        if (valuePrefix && stream.peek() !== '"' && stream.peek() !== "'") {
          const key = unquote(valuePrefix[1]);
          const ch = stream.peek();
          if (key === 'openapi' && ch && !/\s|#/.test(ch)) {
            stream.match(/^[^\s#]+/);
            return 'openapi-version';
          }
          if (key === '$ref' && ch && !/\s|#/.test(ch)) {
            stream.match(/^[^\s#]+/);
            return 'openapi-ref';
          }
          if (key === 'type') {
            const typeMatch = /^[^\s#]+/.exec(stream.string.slice(stream.start));
            if (typeMatch && SCHEMA_TYPES.has(unquote(typeMatch[0]))) {
              stream.match(/^[^\s#]+/);
              state.lastKey = key;
              return 'openapi-type';
            }
          }
        }

        const start = stream.start;
        const baseStyle = baseMode.token(stream, state.base);
        const text = stream.string.slice(start, stream.pos);
        const trimmed = text.trim();
        if (!trimmed) {
          return baseStyle;
        }

        const followedByColon = /^\s*:/.test(stream.string.slice(stream.pos));
        const isKey =
          baseStyle === 'atom' ||
          baseStyle === 'property' ||
          ((baseStyle === 'string' || baseStyle === 'string-2') && followedByColon);
        if (isKey) {
          const key = unquote(trimmed);
          state.lastKey = key;
          return classifyKey(key) || baseStyle;
        }

        if (baseStyle === 'string' || baseStyle === 'string-2') {
          return classifyValue(trimmed, state.lastKey) || baseStyle;
        }

        return baseStyle;
      },
      indent: baseMode.indent
        ? function (state, textAfter, line) {
            return baseMode.indent(state.base, textAfter, line);
          }
        : undefined,
      electricChars: baseMode.electricChars,
      lineComment: baseMode.lineComment,
      fold: baseMode.fold,
      innerMode: function (state) {
        return { state: state.base, mode: baseMode };
      },
    };
  }

  function registerCodeMirrorModes(CodeMirror) {
    if (
      !CodeMirror ||
      typeof CodeMirror.defineMode !== 'function' ||
      typeof CodeMirror.getMode !== 'function'
    ) {
      return;
    }
    if (CodeMirror.__openapiSyntaxRegistered) {
      return;
    }
    CodeMirror.__openapiSyntaxRegistered = true;

    CodeMirror.defineMode('openapi-yaml', function (config) {
      return createWrappedMode(CodeMirror, CodeMirror.getMode(config, 'yaml'));
    });
    CodeMirror.defineMode('openapi-json', function (config) {
      return createWrappedMode(
        CodeMirror,
        CodeMirror.getMode(config, { name: 'javascript', json: true }),
      );
    });
  }

  return {
    SUPPORTED_OPENAPI_VERSIONS,
    classifyKey,
    classifyValue,
    extractJsonOpenApiVersion,
    extractYamlOpenApiVersion,
    getOpenApiVersion,
    getSupportedOpenApiVersion,
    isSupportedOpenApiVersion,
    registerCodeMirrorModes,
  };
});
