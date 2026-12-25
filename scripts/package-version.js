'use strict';

const fs = require('node:fs');
const path = require('node:path');

const PROJECT_ROOT = path.resolve(__dirname, '..');

function readPackageVersion(rootDir = PROJECT_ROOT) {
  const packagePath = path.join(rootDir, 'package.json');
  let packageJson;
  try {
    packageJson = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
  } catch (error) {
    throw new Error('Unable to read the package.json version.', { cause: error });
  }
  if (typeof packageJson.version !== 'string' || packageJson.version.trim().length === 0) {
    throw new Error('Unable to determine the version from package.json.');
  }
  return packageJson.version.trim();
}

function getPackageVersion(options = {}) {
  return options.packageVersion || readPackageVersion(options.rootDir || PROJECT_ROOT);
}

module.exports = {
  getPackageVersion,
  readPackageVersion,
};
