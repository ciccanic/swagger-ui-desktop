'use strict';

const DEFAULT_LOCALE = 'en';

// Order matters: every locale array in src/locales/*.js follows this exact order.
const KEYS = Object.freeze([
  'app.subtitle',
  'toolbar.openFile',
  'toolbar.openUrl',
  'toolbar.save',
  'toolbar.demo',
  'toolbar.reload',
  'spec.loading',
  'spec.default',
  'loading.text',
  'drop.title',
  'drop.hint',
  'dialog.cancel',
  'dialog.url.title',
  'dialog.url.description',
  'dialog.url.label',
  'dialog.url.submit',
  'dialog.url.error.empty',
  'dialog.url.error.invalid',
  'dialog.url.error.protocol',
  'dialog.save.title',
  'dialog.save.description',
  'dialog.save.format',
  'dialog.save.yaml',
  'dialog.save.json',
  'dialog.save.submit',
  'aria.closeNotification',
  'toast.unknownError',
  'toast.invalidSpec',
  'toast.swaggerMissing',
  'toast.initFailed',
  'toast.sampleMissing',
  'toast.openFileFailed',
  'toast.filePathUnknown',
  'toast.multiFile',
  'toast.bootstrapUnavailable',
  'toast.noSpecAvailable',
  'toast.initError',
  'toast.saveSuccess',
  'toast.saveFailed',
  'menu.file',
  'menu.openFile',
  'menu.openUrl',
  'menu.loadSample',
  'menu.reload',
  'menu.quit',
  'menu.closeWindow',
  'menu.view',
  'menu.devtools',
  'menu.zoomReset',
  'menu.zoomIn',
  'menu.zoomOut',
  'menu.fullscreen',
  'menu.help',
  'menu.about',
  'menu.hide',
  'menu.hideOthers',
  'menu.unhide',
  'about.title',
  'about.appVersion',
  'about.swaggerUi',
  'dialog.open.title',
  'dialog.open.button',
  'dialog.filter.specs',
  'dialog.filter.all',
  'error.unknown',
  'error.invalidPath',
  'error.unsupportedFormat',
  'error.fileNotFound',
  'error.notAFile',
  'error.fileTooLarge',
  'error.unauthorized',
  'error.openFileBoxTitle',
  'error.saveInvalidUrl',
  'error.saveFetchFailed',
  'error.saveParseFailed',
  'error.saveWriteFailed',
  'error.saveTooLarge',
  'startup.failed',
  'startup.title',
  'editor.title',
  'editor.ariaLabel',
  'editor.resizerLabel',
  'editor.status.loading',
  'editor.status.ready',
  'editor.status.modified',
  'editor.status.invalid',
  'editor.loadFailed',
  'editor.parseFailed',
  'menu.settings',
  'settings.editorPosition',
  'settings.position.left',
  'settings.position.right',
  'settings.position.top',
  'settings.position.bottom',
  'settings.liveUpdates',
  'settings.updateDelay',
  'editor.applyChanges',
  'toolbar.saveAs',
  'menu.save',
  'menu.saveAs',
  'settings.rememberLastFile',
  'dialog.unsaved.title',
  'dialog.unsaved.message',
  'dialog.unsaved.discard',
  'menu.toggleEditor',
  'editor.jumpToDefinition',
  'toast.definitionNotFound',
  'editor.format',
  'editor.minify',
  'search.placeholder',
  'search.caseSensitive',
  'search.regex',
  'search.previous',
  'search.next',
  'search.close',
  'search.noResults',
  'search.results',
  'search.invalidRegex',
  'search.replacePlaceholder',
  'search.replace',
  'search.replaceAll',
  'menu.find',
  'menu.replace',
  'settings.checkUpdatesOnStartup',
  'update.available',
  'dialog.externalReload.message',
  'dialog.externalChange.title',
  'dialog.externalChange.message',
  'dialog.externalChange.proceed',
]);

const LOCALES = Object.assign(
  {},
  require('./locales/europe-a'),
  require('./locales/europe-b'),
  require('./locales/world-a'),
  require('./locales/world-b'),
);

const RTL_LOCALES = new Set(['ar', 'he', 'fa']);

const LOCALE_LOOKUP = new Map(
  Object.keys(LOCALES).map((locale) => [locale.toLowerCase(), locale]),
);

const ALIASES = Object.freeze({
  no: 'nb',
  nn: 'nb',
  iw: 'he',
  in: 'id',
  ji: 'yi',
  'zh-hans': 'zh-CN',
  'zh-hant': 'zh-TW',
});

const MESSAGE_CACHE = new Map();

function normalizeLocaleInput(input) {
  return String(input || '')
    .trim()
    .toLowerCase()
    .replace(/_/g, '-');
}

function resolveLanguage(input) {
  const raw = normalizeLocaleInput(input);
  if (!raw) {
    return DEFAULT_LOCALE;
  }

  if (raw.startsWith('zh')) {
    if (/(?:^|[-])(tw|hk|mo|hant)(?:$|[-])/.test(raw)) {
      return 'zh-TW';
    }
    return 'zh-CN';
  }

  if (LOCALE_LOOKUP.has(raw)) {
    return LOCALE_LOOKUP.get(raw);
  }

  if (ALIASES[raw]) {
    return ALIASES[raw];
  }

  const base = raw.split('-')[0];
  if (LOCALE_LOOKUP.has(base)) {
    return LOCALE_LOOKUP.get(base);
  }
  if (ALIASES[base]) {
    return ALIASES[base];
  }

  return DEFAULT_LOCALE;
}

function getDirection(locale) {
  const resolved = resolveLanguage(locale);
  return RTL_LOCALES.has(resolved) ? 'rtl' : 'ltr';
}

function getLocaleList() {
  return Object.keys(LOCALES);
}

function getMessages(locale) {
  const resolved = resolveLanguage(locale);
  if (!MESSAGE_CACHE.has(resolved)) {
    const values = LOCALES[resolved];
    const english = LOCALES[DEFAULT_LOCALE];
    const messages = {};
    KEYS.forEach((key, index) => {
      const value = values && typeof values[index] === 'string' ? values[index] : null;
      messages[key] = value || (english && english[index]) || key;
    });
    MESSAGE_CACHE.set(resolved, messages);
  }
  return MESSAGE_CACHE.get(resolved);
}

function translate(locale, key, params = {}) {
  const messages = getMessages(locale);
  let text = messages[key];
  if (typeof text !== 'string') {
    text = key;
  }
  if (params && typeof params === 'object') {
    text = text.replace(/\{(\w+)\}/g, (match, name) =>
      Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match,
    );
  }
  return text;
}

function createTranslator(locale) {
  const resolved = resolveLanguage(locale);
  const translator = (key, params) => translate(resolved, key, params);
  translator.locale = resolved;
  return translator;
}

module.exports = {
  DEFAULT_LOCALE,
  KEYS,
  RTL_LOCALES,
  createTranslator,
  getDirection,
  getLocaleList,
  getMessages,
  resolveLanguage,
  translate,
};
