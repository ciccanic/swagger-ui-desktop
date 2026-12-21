'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const PROJECT_ROOT = path.resolve(__dirname, '..');

function readSwaggerUiVersion(rootDir = PROJECT_ROOT) {
  const packagePath = require.resolve('swagger-ui-dist/package.json', {
    paths: [rootDir],
  });
  const packageJson = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
  if (typeof packageJson.version !== 'string' || packageJson.version.trim().length === 0) {
    throw new Error('Unable to determine the effective swagger-ui-dist version.');
  }
  return packageJson.version.trim();
}

function readShortCommitId(rootDir = PROJECT_ROOT, execFileSyncImpl = execFileSync) {
  let output;
  try {
    output = execFileSyncImpl('git', ['rev-parse', '--short', 'HEAD'], {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    throw new Error('Unable to determine the latest git commit id.', { cause: error });
  }
  const commitId = String(output || '').trim();
  if (!commitId) {
    throw new Error('Unable to determine the latest git commit id.');
  }
  return commitId;
}

function readCommitIdFromEnvironment(env = process.env) {
  const value = env.PACKAGE_COMMIT || env.GITHUB_SHA || env.CI_COMMIT_SHA;
  if (typeof value !== 'string') {
    return '';
  }
  const commitId = value.trim().slice(0, 7);
  return commitId;
}

function resolveShortCommitId(rootDir, execFileSyncImpl, env = process.env) {
  const environmentCommitId = readCommitIdFromEnvironment(env);
  if (environmentCommitId) {
    return environmentCommitId;
  }
  try {
    return readShortCommitId(rootDir, execFileSyncImpl);
  } catch {
    console.warn(
      '[version] Git metadata unavailable; using "nogit" as commit id. ' +
        'Set PACKAGE_COMMIT to override it.',
    );
    return 'nogit';
  }
}

function getPackageVersion(options = {}) {
  const rootDir = options.rootDir || PROJECT_ROOT;
  const swaggerUiVersion =
    options.swaggerUiVersion || readSwaggerUiVersion(rootDir);
  const commitId =
    options.commitId ||
    resolveShortCommitId(rootDir, options.execFileSyncImpl, options.env || process.env);
  return `${swaggerUiVersion}-${commitId}`;
}

module.exports = {
  getPackageVersion,
  readCommitIdFromEnvironment,
  readShortCommitId,
  readSwaggerUiVersion,
};
