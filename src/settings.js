'use strict';

const EDITOR_POSITIONS = Object.freeze(['left', 'right', 'top', 'bottom']);
const LIVE_UPDATE_DELAY_MIN_MS = 500;
const LIVE_UPDATE_DELAY_MAX_MS = 5000;
const LIVE_UPDATE_DELAY_OPTIONS = Object.freeze([
  500,
  1000,
  1500,
  2000,
  2500,
  3000,
  3500,
  4000,
  4500,
  5000,
]);

const DEFAULT_SETTINGS = Object.freeze({
  editorPosition: 'left',
  liveUpdateEnabled: true,
  liveUpdateDelayMs: 1000,
  rememberLastFile: true,
  checkUpdatesOnStartup: true,
});

function normalizeSettings(value) {
  const input = value && typeof value === 'object' ? value : {};

  const editorPosition = EDITOR_POSITIONS.includes(input.editorPosition)
    ? input.editorPosition
    : DEFAULT_SETTINGS.editorPosition;

  const liveUpdateEnabled =
    typeof input.liveUpdateEnabled === 'boolean'
      ? input.liveUpdateEnabled
      : DEFAULT_SETTINGS.liveUpdateEnabled;

  const rememberLastFile =
    typeof input.rememberLastFile === 'boolean'
      ? input.rememberLastFile
      : DEFAULT_SETTINGS.rememberLastFile;

  const checkUpdatesOnStartup =
    typeof input.checkUpdatesOnStartup === 'boolean'
      ? input.checkUpdatesOnStartup
      : DEFAULT_SETTINGS.checkUpdatesOnStartup;

  const parsedDelay = Number(input.liveUpdateDelayMs);
  const liveUpdateDelayMs = Number.isFinite(parsedDelay)
    ? Math.min(
        LIVE_UPDATE_DELAY_MAX_MS,
        Math.max(LIVE_UPDATE_DELAY_MIN_MS, Math.round(parsedDelay)),
      )
    : DEFAULT_SETTINGS.liveUpdateDelayMs;

  return {
    editorPosition,
    liveUpdateEnabled,
    liveUpdateDelayMs,
    rememberLastFile,
    checkUpdatesOnStartup,
  };
}

module.exports = {
  DEFAULT_SETTINGS,
  EDITOR_POSITIONS,
  LIVE_UPDATE_DELAY_MAX_MS,
  LIVE_UPDATE_DELAY_MIN_MS,
  LIVE_UPDATE_DELAY_OPTIONS,
  normalizeSettings,
};
