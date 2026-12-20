'use strict';

const fs = require('node:fs');
const path = require('node:path');

const DIST_DIR = path.resolve(__dirname, '..', 'dist');

const TARGET_PATTERNS = {
  deb: /^swagger-ui-desktop-.*\.deb(?:\.blockmap)?$/i,
  rpm: /^swagger-ui-desktop-.*\.rpm(?:\.blockmap)?$/i,
  appimage: /^swagger-ui-desktop-.*\.AppImage(?:\.blockmap)?$/i,
  snap: /^swagger-ui-desktop-.*\.snap(?:\.blockmap)?$/i,
};

function cleanTarget(targetName) {
  const patterns = [];
  if (targetName === 'all') {
    patterns.push(...Object.values(TARGET_PATTERNS));
  } else if (Object.prototype.hasOwnProperty.call(TARGET_PATTERNS, targetName)) {
    patterns.push(TARGET_PATTERNS[targetName]);
  } else {
    throw new Error(`Unknown distribution target: ${targetName}`);
  }

  let entries;
  try {
    entries = fs.readdirSync(DIST_DIR, { withFileTypes: true });
  } catch {
    return [];
  }

  const removed = [];
  for (const entry of entries) {
    if (!entry.isFile()) {
      continue;
    }
    if (!patterns.some((pattern) => pattern.test(entry.name))) {
      continue;
    }
    fs.rmSync(path.join(DIST_DIR, entry.name), { force: true });
    removed.push(entry.name);
  }
  return removed;
}

const targetName = (process.argv[2] || 'all').toLowerCase();
try {
  const removed = cleanTarget(targetName);
  if (removed.length > 0) {
    console.log(`[clean] Removed previous ${targetName} package(s): ${removed.join(', ')}`);
  }
} catch (error) {
  console.error(`[clean] ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
