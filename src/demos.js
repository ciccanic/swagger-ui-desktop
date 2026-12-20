'use strict';

// Bundled demo specifications. `id` is used to select a demo from the
// toolbar menu and the application menu; `fileName` must match a file in
// assets/sample.
const DEMO_SPECS = Object.freeze([
  Object.freeze({
    id: 'openapi-3.0',
    version: '3.0',
    label: 'OpenAPI 3.0 Petstore',
    fileName: 'openapi-3.0.0.yaml',
  }),
  Object.freeze({
    id: 'openapi-3.1',
    version: '3.1',
    label: 'OpenAPI 3.1 Petstore',
    fileName: 'openapi-3.1.0.yaml',
  }),
  Object.freeze({
    id: 'openapi-3.2',
    version: '3.2',
    label: 'OpenAPI 3.2 Petstore',
    fileName: 'openapi-3.2.0.yaml',
  }),
]);

const DEFAULT_DEMO_ID = DEMO_SPECS[0].id;

module.exports = {
  DEFAULT_DEMO_ID,
  DEMO_SPECS,
};
