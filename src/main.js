'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const {
  app,
  BrowserWindow,
  Menu,
  dialog,
  ipcMain,
  session,
  shell,
} = require('electron');

const {
  DEFAULT_LOCALE,
  createTranslator,
  getDirection,
  getMessages,
  resolveLanguage,
} = require('./i18n');
const { DEFAULT_DEMO_ID, DEMO_SPECS } = require('./demos');
const { startAppServer } = require('./server');
const {
  DEFAULT_SETTINGS,
  EDITOR_POSITIONS,
  LIVE_UPDATE_DELAY_OPTIONS,
  normalizeSettings,
} = require('./settings');
const {
  SpecExportError,
  defaultFileName,
  detectSpecificationFormat,
  ensureFileExtension,
  formatFromFileExtension,
  getParseErrorLocation,
  isSupportedFormat,
  loadTextFromUrl,
  locateOperationDefinition,
  locateSchemaDefinition,
  parseSpecification,
  prepareLiveSpecification,
  serializeSpecification,
} = require('./spec-export');
const {
  RELEASES_PAGE_URL,
  getAvailableUpdate,
} = require('./update-checker');

const APP_NAME = 'Swagger UI Desktop';
const APP_ID = 'com.swaggerui.desktop';
const ALLOWED_EXTENSIONS = new Set(['.json', '.yaml', '.yml']);
const MAX_SPEC_SIZE_BYTES = 25 * 1024 * 1024;

let mainWindow = null;
let localServer = null;
let baseUrl = null;
let serverToken = null;
let swaggerDistDir = null;
let swaggerUiVersion = 'sconosciuta';
let demoSpecs = [];
let sampleSpec = null;
let initialSpec = null;
let startupNotice = null;
let appLocale = DEFAULT_LOCALE;
let tr = createTranslator(DEFAULT_LOCALE);
let appSettings = { ...DEFAULT_SETTINGS };
let hasUnsavedChanges = false;
let allowClose = false;
let promptingClose = false;
let availableUpdate = null;

const localRoots = new Map();
const saveTargets = new Map();

app.setName(APP_NAME);
if (process.platform === 'win32') {
  app.setAppUserModelId(APP_ID);
}

function toUserMessage(error) {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return tr('error.unknown');
}

function mapSpecExportError(error) {
  if (!(error instanceof SpecExportError)) {
    return null;
  }
  if (error.code === 'INVALID_URL') {
    return new Error(tr('error.saveInvalidUrl'));
  }
  if (error.code === 'FETCH_FAILED') {
    return new Error(tr('error.saveFetchFailed'));
  }
  if (error.code === 'TOO_LARGE') {
    return new Error(tr('error.saveTooLarge'));
  }
  if (error.code === 'PARSE_FAILED') {
    return new Error(tr('error.saveParseFailed', { error: error.message }));
  }
  return null;
}

function settingsFilePath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function serverPortFilePath() {
  return path.join(app.getPath('userData'), 'server-port.txt');
}

async function loadPreferredServerPort() {
  try {
    const raw = await fsp.readFile(serverPortFilePath(), 'utf8');
    const port = Number.parseInt(raw.trim(), 10);
    if (Number.isInteger(port) && port > 0 && port < 65536) {
      return port;
    }
  } catch {
    // No saved port yet.
  }
  return 0;
}

async function persistServerPort(port) {
  if (!Number.isInteger(port) || port <= 0 || port >= 65536) {
    return;
  }
  try {
    await fsp.mkdir(app.getPath('userData'), { recursive: true });
    await fsp.writeFile(serverPortFilePath(), `${port}\n`, 'utf8');
  } catch {
    // Port persistence is optional; the origin-bound localStorage will just
    // start fresh next time if this fails.
  }
}

async function loadApplicationSettings() {
  try {
    const raw = await fsp.readFile(settingsFilePath(), 'utf8');
    appSettings = normalizeSettings(JSON.parse(raw));
  } catch {
    appSettings = normalizeSettings(DEFAULT_SETTINGS);
  }
}

async function persistApplicationSettings() {
  try {
    await fsp.mkdir(app.getPath('userData'), { recursive: true });
    await fsp.writeFile(
      settingsFilePath(),
      `${JSON.stringify(appSettings, null, 2)}\n`,
      'utf8',
    );
  } catch (error) {
    console.error("[settings] Impossibile salvare le impostazioni:", error);
  }
}

function formatDelaySeconds(milliseconds) {
  const seconds = milliseconds / 1000;
  return Number.isInteger(seconds) ? String(seconds) : seconds.toFixed(1);
}

function updateApplicationSettings(patch) {
  appSettings = normalizeSettings({ ...appSettings, ...patch });
  void persistApplicationSettings();
  buildApplicationMenu();
  sendToRenderer('settings:change', { ...appSettings });
}

function buildSettingsMenu() {
  return {
    label: tr('menu.settings'),
    submenu: [
      {
        label: tr('settings.editorPosition'),
        submenu: EDITOR_POSITIONS.map((position) => ({
          id: `settings-position-${position}`,
          label: tr(`settings.position.${position}`),
          type: 'radio',
          checked: appSettings.editorPosition === position,
          click: () => updateApplicationSettings({ editorPosition: position }),
        })),
      },
      { type: 'separator' },
      {
        id: 'settings-live-updates',
        label: tr('settings.liveUpdates'),
        type: 'checkbox',
        checked: appSettings.liveUpdateEnabled,
        click: (menuItem) =>
          updateApplicationSettings({ liveUpdateEnabled: Boolean(menuItem.checked) }),
      },
      {
        label: tr('settings.updateDelay'),
        submenu: LIVE_UPDATE_DELAY_OPTIONS.map((milliseconds) => ({
          id: `settings-delay-${milliseconds}`,
          label: `${formatDelaySeconds(milliseconds)} s`,
          type: 'radio',
          checked: appSettings.liveUpdateDelayMs === milliseconds,
          click: () => updateApplicationSettings({ liveUpdateDelayMs: milliseconds }),
        })),
      },
      { type: 'separator' },
      {
        id: 'settings-remember-last-file',
        label: tr('settings.rememberLastFile'),
        type: 'checkbox',
        checked: appSettings.rememberLastFile,
        click: (menuItem) =>
          updateApplicationSettings({ rememberLastFile: Boolean(menuItem.checked) }),
      },
      { type: 'separator' },
      {
        id: 'settings-check-updates',
        label: tr('settings.checkUpdatesOnStartup'),
        type: 'checkbox',
        checked: appSettings.checkUpdatesOnStartup,
        click: (menuItem) => {
          const enabled = Boolean(menuItem.checked);
          updateApplicationSettings({ checkUpdatesOnStartup: enabled });
          if (!enabled) {
            availableUpdate = null;
            sendToRenderer('update:available', null);
          }
        },
      },
    ],
  };
}

async function checkForUpdates() {
  if (!appSettings.checkUpdatesOnStartup) {
    return;
  }
  try {
    const update = await getAvailableUpdate({
      currentVersion: app.getVersion(),
    });
    if (!update) {
      return;
    }
    availableUpdate = update;
    sendToRenderer('update:available', update);
  } catch (error) {
    console.warn('[update] Unable to check for updates:', error);
  }
}

function encodePathSegments(relativePath) {
  return relativePath
    .split(/[\\/]+/)
    .filter(Boolean)
    .map(encodeURIComponent)
    .join('/');
}

function registerSaveTarget(filePath, format) {
  const resolvedPath = path.resolve(filePath);
  const targetFormat = isSupportedFormat(format)
    ? format
    : formatFromFileExtension(resolvedPath);
  if (!targetFormat) {
    throw new Error(tr('error.unsupportedFormat'));
  }
  const saveToken = crypto.randomBytes(18).toString('hex');
  saveTargets.set(saveToken, { filePath: resolvedPath, format: targetFormat });
  return saveToken;
}

async function registerLocalSpec(filePath, options = {}) {
  if (typeof filePath !== 'string' || filePath.trim().length === 0) {
    throw new Error(tr('error.invalidPath'));
  }

  const extension = path.extname(filePath).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(extension)) {
    throw new Error(tr('error.unsupportedFormat'));
  }

  const requestedPath = path.resolve(filePath);
  let realFile;
  try {
    realFile = await fsp.realpath(requestedPath);
  } catch {
    throw new Error(tr('error.fileNotFound'));
  }

  let stat;
  try {
    stat = await fsp.stat(realFile);
  } catch {
    throw new Error(tr('error.fileNotFound'));
  }

  if (!stat.isFile()) {
    throw new Error(tr('error.notAFile'));
  }

  if (stat.size > MAX_SPEC_SIZE_BYTES) {
    throw new Error(tr('error.fileTooLarge'));
  }

  const rootDir = path.dirname(realFile);
  const rootId = crypto.randomBytes(12).toString('hex');
  localRoots.set(rootId, rootDir);

  const fileName = path.basename(realFile);
  const specUrl = `${baseUrl}/s/${serverToken}/file/${rootId}/${encodePathSegments(fileName)}`;

  const spec = {
    kind: 'file',
    name: path.basename(requestedPath),
    tooltip: requestedPath,
    url: specUrl,
    modifiedAt: stat.mtimeMs,
  };
  if (options.allowSave !== false) {
    spec.filePath = requestedPath;
    spec.saveToken = registerSaveTarget(realFile, formatFromFileExtension(realFile));
  }
  return spec;
}

async function registerDemoSpec(demo) {
  const sampleDir = path.join(app.getAppPath(), 'assets', 'sample');
  const samplePath = path.join(sampleDir, demo.fileName);
  const registered = await registerLocalSpec(samplePath, { allowSave: false });
  return {
    ...registered,
    id: demo.id,
    version: demo.version,
    kind: 'demo',
    name: demo.label,
    tooltip: `${demo.label} — ${tr('toolbar.demo')}`,
  };
}

async function registerDemoSpecs() {
  const registered = [];
  for (const demo of DEMO_SPECS) {
    try {
      registered.push(await registerDemoSpec(demo));
    } catch (error) {
      console.error(`[demo] Impossibile caricare la demo ${demo.id}:`, error);
    }
  }
  return registered;
}

function findSpecArgument(args) {
  for (let index = args.length - 1; index >= 0; index -= 1) {
    const candidate = args[index];
    if (!candidate || candidate.startsWith('-')) {
      continue;
    }
    const extension = path.extname(candidate).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(extension)) {
      continue;
    }
    try {
      const resolved = path.resolve(candidate);
      if (fs.statSync(resolved).isFile()) {
        return resolved;
      }
    } catch {
      // Not an existing file: ignore it and keep looking.
    }
  }
  return null;
}

function isTrustedSender(event) {
  if (!baseUrl) {
    return false;
  }
  try {
    const frameUrl = event.senderFrame?.url || '';
    return new URL(frameUrl).origin === baseUrl;
  } catch {
    return false;
  }
}

function sendToRenderer(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function sendMenuAction(action) {
  sendToRenderer('menu:action', action);
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

async function chooseSpecFromDialog() {
  const options = {
    title: tr('dialog.open.title'),
    buttonLabel: tr('dialog.open.button'),
    properties: ['openFile'],
    filters: [
      {
        name: tr('dialog.filter.specs'),
        extensions: ['yaml', 'yml', 'json'],
      },
      { name: tr('dialog.filter.all'), extensions: ['*'] },
    ],
  };

  const result =
    mainWindow && !mainWindow.isDestroyed()
      ? await dialog.showOpenDialog(mainWindow, options)
      : await dialog.showOpenDialog(options);

  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }

  return registerLocalSpec(result.filePaths[0]);
}

async function openFileFromMenu() {
  try {
    const spec = await chooseSpecFromDialog();
    if (spec) {
      sendToRenderer('spec:open', spec);
    }
  } catch (error) {
    const options = {
      type: 'error',
      title: tr('error.openFileBoxTitle'),
      message: toUserMessage(error),
      buttons: ['OK'],
      noLink: true,
    };
    if (mainWindow && !mainWindow.isDestroyed()) {
      await dialog.showMessageBox(mainWindow, options);
    } else {
      await dialog.showMessageBox(options);
    }
  }
}

function showAboutDialog() {
  const detail = [
    tr('about.appVersion', { version: app.getVersion() }),
    tr('about.swaggerUi', { version: swaggerUiVersion }),
    `Electron: ${process.versions.electron}`,
    `Chromium: ${process.versions.chrome}`,
    `Node.js: ${process.versions.node}`,
  ].join('\n');

  const options = {
    type: 'info',
    title: tr('about.title'),
    message: APP_NAME,
    detail,
    buttons: ['OK'],
    noLink: true,
  };

  if (mainWindow && !mainWindow.isDestroyed()) {
    dialog.showMessageBox(mainWindow, options);
  } else {
    dialog.showMessageBox(options);
  }
}

function showUnsavedChangesDialog() {
  const options = {
    type: 'warning',
    title: tr('dialog.unsaved.title'),
    message: tr('dialog.unsaved.message'),
    buttons: [tr('dialog.unsaved.discard'), tr('dialog.cancel')],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  };

  if (mainWindow && !mainWindow.isDestroyed()) {
    return dialog.showMessageBox(mainWindow, options);
  }
  return dialog.showMessageBox(options);
}

function promptUnsavedChanges(onDiscard) {
  if (promptingClose) {
    return;
  }
  promptingClose = true;
  void showUnsavedChangesDialog()
    .then((result) => {
      promptingClose = false;
      if (!result || result.response !== 0) {
        return;
      }
      allowClose = true;
      hasUnsavedChanges = false;
      onDiscard();
    })
    .catch(() => {
      promptingClose = false;
    });
}

function buildApplicationMenu() {
  const isMac = process.platform === 'darwin';

  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { label: tr('menu.about'), click: showAboutDialog },
              { type: 'separator' },
              { role: 'hide', label: tr('menu.hide') },
              { role: 'hideOthers', label: tr('menu.hideOthers') },
              { role: 'unhide', label: tr('menu.unhide') },
              { type: 'separator' },
              { role: 'quit', label: tr('menu.quit') },
            ],
          },
        ]
      : []),
    {
      label: tr('menu.file'),
      submenu: [
        {
          label: tr('menu.openFile'),
          accelerator: 'CmdOrCtrl+O',
          click: () => {
            void openFileFromMenu();
          },
        },
        {
          label: tr('menu.openUrl'),
          accelerator: 'CmdOrCtrl+Shift+O',
          click: () => sendMenuAction('open-url'),
        },
        {
          label: tr('menu.loadSample'),
          submenu: DEMO_SPECS.map((demo) => ({
            label: demo.label,
            click: () => sendMenuAction(`demo:${demo.id}`),
          })),
        },
        { type: 'separator' },
        {
          label: tr('menu.save'),
          accelerator: 'CmdOrCtrl+S',
          click: () => sendMenuAction('save'),
        },
        {
          label: tr('menu.saveAs'),
          accelerator: 'CmdOrCtrl+Shift+S',
          click: () => sendMenuAction('save-as'),
        },
        { type: 'separator' },
        {
          label: tr('menu.reload'),
          accelerator: 'CmdOrCtrl+R',
          click: () => sendMenuAction('reload'),
        },
        { type: 'separator' },
        isMac
          ? { role: 'close', label: tr('menu.closeWindow') }
          : { role: 'quit', label: tr('menu.quit'), accelerator: 'CmdOrCtrl+Q' },
      ],
    },
    {
      label: tr('menu.view'),
      submenu: [
        {
          label: tr('menu.toggleEditor'),
          accelerator: 'CmdOrCtrl+E',
          click: () => sendMenuAction('toggle-editor'),
        },
        { type: 'separator' },
        {
          label: tr('menu.find'),
          accelerator: 'CmdOrCtrl+F',
          click: () => sendMenuAction('find'),
        },
        {
          label: tr('menu.replace'),
          accelerator: 'CmdOrCtrl+H',
          click: () => sendMenuAction('replace'),
        },
        { type: 'separator' },
        {
          label: tr('menu.devtools'),
          accelerator: isMac ? 'Alt+Cmd+I' : 'Ctrl+Shift+I',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.toggleDevTools();
            }
          },
        },
        { type: 'separator' },
        { role: 'resetZoom', label: tr('menu.zoomReset') },
        { role: 'zoomIn', label: tr('menu.zoomIn') },
        { role: 'zoomOut', label: tr('menu.zoomOut') },
        { type: 'separator' },
        { role: 'togglefullscreen', label: tr('menu.fullscreen') },
      ],
    },
    buildSettingsMenu(),
    {
      label: tr('menu.help'),
      submenu: [
        {
          label: tr('menu.about'),
          click: showAboutDialog,
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function registerIpcHandlers() {
  ipcMain.handle('app:bootstrap', (event) => {
    if (!isTrustedSender(event)) {
      throw new Error(tr('error.unauthorized'));
    }
    return {
      demoSpecs,
      sampleSpec,
      initialSpec,
      startupNotice,
      locale: appLocale,
      direction: getDirection(appLocale),
      translations: getMessages(appLocale),
      settings: { ...appSettings },
      update: availableUpdate,
      versions: {
        app: app.getVersion(),
        swaggerUi: swaggerUiVersion,
        electron: process.versions.electron,
      },
    };
  });

  ipcMain.handle('spec:choose-file', async (event) => {
    if (!isTrustedSender(event)) {
      return { ok: false, error: tr('error.unauthorized') };
    }
    try {
      const spec = await chooseSpecFromDialog();
      return { ok: true, spec };
    } catch (error) {
      return { ok: false, error: toUserMessage(error) };
    }
  });

  ipcMain.handle('spec:open-path', async (event, filePath) => {
    if (!isTrustedSender(event)) {
      return { ok: false, error: tr('error.unauthorized') };
    }
    try {
      const spec = await registerLocalSpec(filePath);
      return { ok: true, spec };
    } catch (error) {
      return { ok: false, error: toUserMessage(error) };
    }
  });

  ipcMain.handle('spec:read', async (event, url) => {
    if (!isTrustedSender(event)) {
      return { ok: false, error: tr('error.unauthorized') };
    }
    try {
      const content = await loadTextFromUrl(url);
      return {
        ok: true,
        content,
        format: detectSpecificationFormat(content),
      };
    } catch (error) {
      const mapped = mapSpecExportError(error);
      return { ok: false, error: toUserMessage(mapped || error) };
    }
  });

  ipcMain.handle('spec:prepare-live', async (event, payload) => {
    if (!isTrustedSender(event)) {
      return { ok: false, error: tr('error.unauthorized') };
    }
    const { content, url } = payload || {};
    if (typeof content !== 'string') {
      return { ok: false, error: tr('editor.parseFailed', { error: tr('error.unknown') }) };
    }
    if (Buffer.byteLength(content, 'utf8') > MAX_SPEC_SIZE_BYTES) {
      return { ok: false, error: tr('error.saveTooLarge') };
    }
    try {
      const spec = prepareLiveSpecification(content, url);
      return { ok: true, spec };
    } catch (error) {
      const location = getParseErrorLocation(error, content);
      return {
        ok: false,
        error: tr('editor.parseFailed', { error: toUserMessage(error) }),
        ...(location
          ? { line: location.line, column: location.column }
          : {}),
      };
    }
  });

  ipcMain.handle('spec:locate-operation', (event, payload) => {
    if (!isTrustedSender(event)) {
      return { ok: false, error: tr('error.unauthorized') };
    }
    const { content, operationId, originalOperationId, method, path: specPath } =
      payload || {};
    if (typeof content !== 'string') {
      return { ok: false };
    }
    if (Buffer.byteLength(content, 'utf8') > MAX_SPEC_SIZE_BYTES) {
      return { ok: false, error: tr('error.saveTooLarge') };
    }
    const result = locateOperationDefinition(content, {
      operationId,
      originalOperationId,
      method,
      path: specPath,
    });
    if (!result) {
      return { ok: false };
    }
    return { ok: true, index: result.index, matchedBy: result.matchedBy };
  });

  ipcMain.handle('spec:locate-schema', (event, payload) => {
    if (!isTrustedSender(event)) {
      return { ok: false, error: tr('error.unauthorized') };
    }
    const { content, name, schemaName, title } = payload || {};
    if (typeof content !== 'string') {
      return { ok: false };
    }
    if (Buffer.byteLength(content, 'utf8') > MAX_SPEC_SIZE_BYTES) {
      return { ok: false, error: tr('error.saveTooLarge') };
    }
    const result = locateSchemaDefinition(content, { name, schemaName, title });
    if (!result) {
      return { ok: false };
    }
    return { ok: true, index: result.index, matchedBy: result.matchedBy };
  });

  ipcMain.on('editor:unsaved-changes', (event, value) => {
    if (!isTrustedSender(event)) {
      return;
    }
    hasUnsavedChanges = Boolean(value);
  });

  ipcMain.handle('update:open-release', async (event) => {
    if (!isTrustedSender(event)) {
      return { ok: false, error: tr('error.unauthorized') };
    }
    try {
      await shell.openExternal(RELEASES_PAGE_URL);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: toUserMessage(error) };
    }
  });

  ipcMain.handle('spec:file-modified-time', async (event, saveToken) => {
    if (!isTrustedSender(event)) {
      return { ok: false, error: tr('error.unauthorized') };
    }
    const target =
      typeof saveToken === 'string' ? saveTargets.get(saveToken) : null;
    if (!target) {
      return { ok: false, error: tr('error.unauthorized') };
    }
    try {
      const stat = await fsp.stat(target.filePath);
      if (!stat.isFile()) {
        return { ok: false, error: tr('error.notAFile') };
      }
      return { ok: true, modifiedAt: stat.mtimeMs };
    } catch (error) {
      return {
        ok: false,
        error:
          error && error.code === 'ENOENT'
            ? tr('error.fileNotFound')
            : toUserMessage(error),
      };
    }
  });

  ipcMain.handle('spec:save', async (event, payload) => {
    if (!isTrustedSender(event)) {
      return { ok: false, error: tr('error.unauthorized') };
    }
    try {
      const result = await saveSpecification(payload);
      return { ok: true, ...result };
    } catch (error) {
      return { ok: false, error: toUserMessage(error) };
    }
  });
}

async function saveSpecification(payload) {
  const { content, suggestedName, format, mode, saveToken } = payload || {};
  if (typeof content !== 'string' || content.trim().length === 0) {
    throw new Error(tr('error.saveParseFailed', { error: 'Empty document.' }));
  }
  if (Buffer.byteLength(content, 'utf8') > MAX_SPEC_SIZE_BYTES) {
    throw new Error(tr('error.saveTooLarge'));
  }

  let data;
  try {
    data = parseSpecification(content);
  } catch (error) {
    throw new Error(
      tr('error.saveParseFailed', {
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  }

  const sourceFormat = detectSpecificationFormat(content, suggestedName);
  const defaultFormat = isSupportedFormat(format) ? format : sourceFormat;
  let finalPath;
  let targetFormat;
  let resultToken;

  if (mode === 'save') {
    const target = typeof saveToken === 'string' ? saveTargets.get(saveToken) : null;
    if (!target) {
      throw new Error(tr('error.unauthorized'));
    }
    finalPath = target.filePath;
    targetFormat = target.format;
    resultToken = saveToken;
  } else {
    const fileName = defaultFileName(suggestedName, defaultFormat);
    const documentsDir = app.getPath('documents') || app.getPath('home');
    const yamlFilter = {
      name: tr('dialog.save.yaml'),
      extensions: ['yaml', 'yml'],
    };
    const jsonFilter = {
      name: tr('dialog.save.json'),
      extensions: ['json'],
    };
    const options = {
      title: tr('dialog.save.title'),
      defaultPath: path.join(documentsDir, fileName),
      // Show the filter matching the current editor format first; the system
      // dialog only allows YAML and JSON files.
      filters:
        defaultFormat === 'json' ? [jsonFilter, yamlFilter] : [yamlFilter, jsonFilter],
    };

    const result =
      mainWindow && !mainWindow.isDestroyed()
        ? await dialog.showSaveDialog(mainWindow, options)
        : await dialog.showSaveDialog(options);

    if (result.canceled || !result.filePath) {
      return { canceled: true };
    }

    // The selected extension decides the output format. If the user picks a
    // name without a supported extension, keep the editor/current format and
    // append the matching extension.
    targetFormat = formatFromFileExtension(result.filePath) || defaultFormat;
    finalPath = ensureFileExtension(result.filePath, targetFormat);
    resultToken = registerSaveTarget(finalPath, targetFormat);
  }

  let output;
  try {
    output =
      sourceFormat === targetFormat ? content : serializeSpecification(data, targetFormat);
  } catch (error) {
    const mapped = mapSpecExportError(error);
    throw mapped || error;
  }

  try {
    await fsp.writeFile(finalPath, output, 'utf8');
  } catch (error) {
    throw new Error(
      tr('error.saveWriteFailed', {
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  }

  let modifiedAt = null;
  try {
    modifiedAt = (await fsp.stat(finalPath)).mtimeMs;
  } catch {
    // The write succeeded; the renderer can request the timestamp separately.
  }

  return {
    canceled: false,
    filePath: finalPath,
    fileName: path.basename(finalPath),
    format: targetFormat,
    saveToken: resultToken,
    content: output,
    modifiedAt,
  };
}

function createMainWindow() {
  const iconPath = path.join(app.getAppPath(), 'build', 'icon.png');
  hasUnsavedChanges = false;
  allowClose = false;
  promptingClose = false;

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: APP_NAME,
    backgroundColor: '#fafafa',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: false,
      spellcheck: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    showMainWindow();
  });

  mainWindow.on('close', (event) => {
    if (allowClose || !hasUnsavedChanges) {
      return;
    }
    event.preventDefault();
    promptUnsavedChanges(() => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.close();
      }
    });
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    try {
      if (new URL(url).origin === baseUrl) {
        return;
      }
    } catch {
      // Invalid URL: fall through and block it.
    }

    event.preventDefault();
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
  });

  mainWindow.webContents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });

  void mainWindow.loadURL(`${baseUrl}/`);
}

function configureSessionPermissions() {
  const allowedPermissions = new Set(['clipboard-sanitized-write']);

  session.defaultSession.setPermissionRequestHandler(
    (_webContents, permission, callback) => {
      callback(allowedPermissions.has(permission));
    },
  );

  session.defaultSession.setPermissionCheckHandler(
    (_webContents, permission) => allowedPermissions.has(permission),
  );
}

async function startApplication() {
  const systemLocale =
    typeof app.getSystemLocale === 'function' ? app.getSystemLocale() : app.getLocale();
  appLocale = resolveLanguage(systemLocale || app.getLocale() || DEFAULT_LOCALE);
  tr = createTranslator(appLocale);
  await loadApplicationSettings();

  const swaggerPackagePath = require.resolve('swagger-ui-dist/package.json');
  swaggerDistDir = path.dirname(swaggerPackagePath);
  const codeMirrorDir = path.dirname(require.resolve('codemirror/package.json'));
  try {
    const swaggerPackage = JSON.parse(await fsp.readFile(swaggerPackagePath, 'utf8'));
    swaggerUiVersion = swaggerPackage.version || swaggerUiVersion;
  } catch {
    // Keep the fallback version label; the assets are still served below.
  }

  serverToken = crypto.randomBytes(24).toString('hex');
  const rendererDir = path.join(__dirname, 'renderer');
  const sampleDir = path.join(app.getAppPath(), 'assets', 'sample');

  const preferredPort = await loadPreferredServerPort();
  localServer = await startAppServer({
    token: serverToken,
    rendererDir,
    swaggerDistDir,
    codeMirrorDir,
    roots: localRoots,
    sampleDir,
    port: preferredPort,
  });
  if (localServer.port !== preferredPort) {
    void persistServerPort(localServer.port);
  }
  baseUrl = localServer.baseUrl;

  demoSpecs = await registerDemoSpecs();
  sampleSpec =
    demoSpecs.find((spec) => spec.id === DEFAULT_DEMO_ID) || demoSpecs[0] || null;

  const initialArgument = findSpecArgument(process.argv.slice(1));
  if (initialArgument) {
    try {
      initialSpec = await registerLocalSpec(initialArgument);
    } catch (error) {
      startupNotice = tr('startup.failed', {
        path: initialArgument,
        error: toUserMessage(error),
      });
    }
  }

  registerIpcHandlers();
  configureSessionPermissions();
  buildApplicationMenu();
  createMainWindow();
  void checkForUpdates();
}

async function shutdownServer() {
  if (localServer) {
    const serverToClose = localServer;
    localServer = null;
    try {
      await serverToClose.close();
    } catch {
      // The process is exiting; nothing else to do.
    }
  }
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();

if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    showMainWindow();

    const filePath = findSpecArgument(commandLine.slice(1));
    if (!filePath) {
      return;
    }

    registerLocalSpec(filePath)
      .then((spec) => {
        sendToRenderer('spec:open', spec);
      })
      .catch((error) => {
        dialog.showErrorBox(tr('error.openFileBoxTitle'), toUserMessage(error));
      });
  });

  app.whenReady().then(startApplication).catch((error) => {
    dialog.showErrorBox(
      tr('startup.title'),
      toUserMessage(error),
    );
    app.quit();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && baseUrl) {
      createMainWindow();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('before-quit', (event) => {
    if (!allowClose && hasUnsavedChanges && mainWindow && !mainWindow.isDestroyed()) {
      event.preventDefault();
      promptUnsavedChanges(() => {
        app.quit();
      });
      return;
    }
    void shutdownServer();
  });
}
