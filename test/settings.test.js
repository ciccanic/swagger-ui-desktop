'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');

const {
  DEFAULT_SETTINGS,
  EDITOR_POSITIONS,
  LIVE_UPDATE_DELAY_MAX_MS,
  LIVE_UPDATE_DELAY_MIN_MS,
  LIVE_UPDATE_DELAY_OPTIONS,
  normalizeSettings,
} = require('../src/settings');

test('le impostazioni predefinite rispettano i requisiti', () => {
  assert.deepEqual(DEFAULT_SETTINGS, {
    editorPosition: 'left',
    liveUpdateEnabled: true,
    liveUpdateDelayMs: 1000,
    rememberLastFile: true,
    checkUpdatesOnStartup: true,
  });
  assert.deepEqual(EDITOR_POSITIONS, ['left', 'right', 'top', 'bottom']);
  assert.equal(LIVE_UPDATE_DELAY_OPTIONS[0], 500);
  assert.equal(LIVE_UPDATE_DELAY_OPTIONS[LIVE_UPDATE_DELAY_OPTIONS.length - 1], 5000);
});

test('normalizeSettings accetta valori validi e applica i fallback', () => {
  assert.deepEqual(normalizeSettings({}), DEFAULT_SETTINGS);
  assert.deepEqual(normalizeSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(
    normalizeSettings({
      editorPosition: 'top',
      liveUpdateEnabled: false,
      liveUpdateDelayMs: 2500,
      rememberLastFile: false,
      checkUpdatesOnStartup: false,
    }),
    {
      editorPosition: 'top',
      liveUpdateEnabled: false,
      liveUpdateDelayMs: 2500,
      rememberLastFile: false,
      checkUpdatesOnStartup: false,
    },
  );
  assert.equal(normalizeSettings({ editorPosition: 'diagonal' }).editorPosition, 'left');
  assert.equal(normalizeSettings({ liveUpdateEnabled: 'no' }).liveUpdateEnabled, true);
  assert.equal(normalizeSettings({ rememberLastFile: 'no' }).rememberLastFile, true);
  assert.equal(normalizeSettings({ rememberLastFile: false }).rememberLastFile, false);
  assert.equal(normalizeSettings({ checkUpdatesOnStartup: 'no' }).checkUpdatesOnStartup, true);
  assert.equal(normalizeSettings({ checkUpdatesOnStartup: false }).checkUpdatesOnStartup, false);
});

test('il ritardo di aggiornamento viene limitato tra 0,5 e 5 secondi', () => {
  assert.equal(normalizeSettings({ liveUpdateDelayMs: 100 }).liveUpdateDelayMs, LIVE_UPDATE_DELAY_MIN_MS);
  assert.equal(normalizeSettings({ liveUpdateDelayMs: 9999 }).liveUpdateDelayMs, LIVE_UPDATE_DELAY_MAX_MS);
  assert.equal(normalizeSettings({ liveUpdateDelayMs: 'not-a-number' }).liveUpdateDelayMs, 1000);
  assert.equal(normalizeSettings({ liveUpdateDelayMs: 500 }).liveUpdateDelayMs, 500);
  assert.equal(normalizeSettings({ liveUpdateDelayMs: 5000 }).liveUpdateDelayMs, 5000);
});
