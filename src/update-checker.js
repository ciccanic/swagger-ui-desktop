'use strict';

const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const RELEASES_API_URL =
  'https://api.github.com/repos/ciccanic/swagger-ui-desktop/releases/latest';
const RELEASES_PAGE_URL =
  'https://github.com/ciccanic/swagger-ui-desktop/releases/latest';

const SUPPORTED_PACKAGE_TYPES = Object.freeze(['deb', 'rpm', 'appimage', 'snap']);

const ARCH_ALIASES = Object.freeze({
  x64: new Set(['amd64', 'x86_64', 'x64']),
  arm64: new Set(['arm64', 'aarch64']),
  arm: new Set(['armv7l', 'armhf', 'arm']),
  ia32: new Set(['i386', 'i686', 'x86', 'ia32']),
});

const ASSET_NAME_PATTERN =
  /^swagger-ui-desktop-(.+)-([^-]+)\.(deb|rpm|appimage|snap)$/i;

const execFileAsync = promisify(execFile);

function parseAssetName(name) {
  if (typeof name !== 'string') {
    return null;
  }
  const match = ASSET_NAME_PATTERN.exec(name.trim());
  if (!match) {
    return null;
  }
  const extension = match[3].toLowerCase();
  return {
    name: name.trim(),
    version: match[1],
    arch: match[2].toLowerCase(),
    type: extension === 'appimage' ? 'appimage' : extension,
  };
}

function archMatches(assetArch, currentArch) {
  if (!currentArch) {
    return true;
  }
  const aliases = ARCH_ALIASES[currentArch];
  if (!aliases) {
    return true;
  }
  return aliases.has(String(assetArch || '').toLowerCase());
}

function detectPackageType(env = process.env, execPath = process.execPath) {
  const override = String(env.SWAGGER_DESKTOP_PACKAGE_TYPE || '').toLowerCase();
  if (SUPPORTED_PACKAGE_TYPES.includes(override)) {
    return override;
  }
  if (env.APPIMAGE || /\.AppImage$/i.test(String(execPath || ''))) {
    return 'appimage';
  }
  if (env.SNAP || env.SNAP_NAME) {
    return 'snap';
  }
  return null;
}

async function commandOutput(command, args, execFileImpl) {
  try {
    const result = await execFileImpl(command, args, {
      encoding: 'utf8',
      timeout: 3000,
    });
    return typeof result === 'string' ? result : String(result?.stdout || '');
  } catch {
    return '';
  }
}

async function detectInstalledPackageType(options = {}) {
  const env = options.env || process.env;
  const execPath = options.execPath || process.execPath;
  const platform = options.platform || process.platform;
  const execFileImpl = options.execFileImpl || execFileAsync;

  const direct = detectPackageType(env, execPath);
  if (direct) {
    return direct;
  }
  if (platform !== 'linux') {
    return null;
  }

  const dpkgOutput = await commandOutput('dpkg-query', ['-S', execPath], execFileImpl);
  if (dpkgOutput.includes('swagger-ui-desktop')) {
    return 'deb';
  }

  const rpmOutput = await commandOutput('rpm', ['-qf', execPath], execFileImpl);
  if (rpmOutput.includes('swagger-ui-desktop')) {
    return 'rpm';
  }

  return null;
}

function selectUpdateFromAssets(assets, options = {}) {
  const currentVersion = options.currentVersion;
  const packageType = options.packageType || null;
  const arch = options.arch || process.arch;
  const list = Array.isArray(assets) ? assets : [];

  for (const asset of list) {
    const parsed = parseAssetName(asset && asset.name);
    if (!parsed) {
      continue;
    }
    if (packageType && parsed.type !== packageType) {
      continue;
    }
    if (!archMatches(parsed.arch, arch)) {
      continue;
    }
    if (parsed.version === currentVersion) {
      continue;
    }
    return {
      available: true,
      version: parsed.version,
      currentVersion,
      assetName: parsed.name,
      packageType: packageType || parsed.type,
      releaseUrl: RELEASES_PAGE_URL,
    };
  }

  return null;
}

async function fetchLatestReleaseAssets(options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const timeoutMs = options.timeoutMs || 10000;
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'swagger-ui-desktop',
  };
  const requestOptions = { headers };
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    requestOptions.signal = AbortSignal.timeout(timeoutMs);
  }

  const response = await fetchImpl(RELEASES_API_URL, requestOptions);
  if (!response || !response.ok) {
    const status = response ? response.status : 'unknown';
    throw new Error(`GitHub release request failed (${status})`);
  }
  const data = await response.json();
  return data && Array.isArray(data.assets) ? data.assets : [];
}

async function getAvailableUpdate(options = {}) {
  const currentVersion = options.currentVersion;
  if (typeof currentVersion !== 'string' || currentVersion.trim().length === 0) {
    return null;
  }
  const packageType =
    options.packageType !== undefined
      ? options.packageType
      : await detectInstalledPackageType(options);
  const assets = await fetchLatestReleaseAssets(options);
  return selectUpdateFromAssets(assets, {
    currentVersion: currentVersion.trim(),
    packageType,
    arch: options.arch || process.arch,
  });
}

module.exports = {
  RELEASES_API_URL,
  RELEASES_PAGE_URL,
  SUPPORTED_PACKAGE_TYPES,
  detectInstalledPackageType,
  detectPackageType,
  fetchLatestReleaseAssets,
  getAvailableUpdate,
  parseAssetName,
  selectUpdateFromAssets,
};
