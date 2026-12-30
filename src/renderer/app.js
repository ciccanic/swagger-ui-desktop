'use strict';

(function () {
  const api = window.swaggerDesktop;

  const elements = {
    swaggerRoot: document.getElementById('swagger-ui'),
    loadingOverlay: document.getElementById('loading-overlay'),
    specPill: document.getElementById('spec-pill'),
    specKind: document.getElementById('spec-kind'),
    specName: document.getElementById('spec-name'),
    btnOpenFile: document.getElementById('btn-open-file'),
    btnOpenUrl: document.getElementById('btn-open-url'),
    btnSave: document.getElementById('btn-save'),
    btnSaveAs: document.getElementById('btn-save-as'),
    btnDemo: document.getElementById('btn-demo'),
    demoDropdown: document.getElementById('demo-dropdown'),
    btnReload: document.getElementById('btn-reload'),
    btnUpdate: document.getElementById('btn-update'),
    mainContent: document.getElementById('main-content'),
    editorPanel: document.getElementById('editor-panel'),
    editorResizer: document.getElementById('editor-resizer'),
    editorHost: document.getElementById('editor-host'),
    editorFormat: document.getElementById('editor-format'),
    btnJsonFormat: document.getElementById('btn-json-format'),
    btnJsonMinify: document.getElementById('btn-json-minify'),
    editorSearch: document.getElementById('editor-search'),
    editorSearchInput: document.getElementById('editor-search-input'),
    editorSearchReplaceRow: document.getElementById('editor-search-replace-row'),
    editorSearchReplace: document.getElementById('editor-search-replace'),
    editorSearchReplaceOne: document.getElementById('editor-search-replace-one'),
    editorSearchReplaceAll: document.getElementById('editor-search-replace-all'),
    editorSearchStatus: document.getElementById('editor-search-status'),
    editorSearchCase: document.getElementById('editor-search-case'),
    editorSearchRegex: document.getElementById('editor-search-regex'),
    editorSearchPrev: document.getElementById('editor-search-prev'),
    editorSearchNext: document.getElementById('editor-search-next'),
    editorSearchClose: document.getElementById('editor-search-close'),
    editorStatus: document.getElementById('editor-status'),
    editorStatusText: document.getElementById('editor-status-text'),
    urlDialog: document.getElementById('url-dialog'),
    urlForm: document.getElementById('url-form'),
    urlInput: document.getElementById('url-input'),
    urlError: document.getElementById('url-error'),
    urlCancel: document.getElementById('url-cancel'),
    externalReloadDialog: document.getElementById('external-reload-dialog'),
    externalReloadMessage: document.getElementById('external-reload-message'),
    externalReloadCancel: document.getElementById('external-reload-cancel'),
    externalReloadConfirm: document.getElementById('external-reload-confirm'),
    externalChangeDialog: document.getElementById('external-change-dialog'),
    externalChangeMessage: document.getElementById('external-change-message'),
    externalChangeCancel: document.getElementById('external-change-cancel'),
    externalChangeProceed: document.getElementById('external-change-proceed'),
    dropOverlay: document.getElementById('drop-overlay'),
    toast: document.getElementById('toast'),
    toastMessage: document.getElementById('toast-message'),
    toastClose: document.getElementById('toast-close'),
  };

  const state = {
    sampleSpec: null,
    demoSpecs: [],
    currentSpec: null,
    ui: null,
    renderToken: 0,
    currentCleanup: null,
    toastTimer: null,
    dragDepth: 0,
    initialized: false,
    messages: Object.create(null),
    editor: null,
    editorLoadToken: 0,
    liveApplyToken: 0,
    liveTimer: null,
    suppressEditorChange: false,
    currentFormat: 'yaml',
    lastAppliedContent: '',
    baselineContent: '',
    unsavedChanges: false,
    editorVisible: true,
    jumpHighlightLine: null,
    errorHighlightLine: null,
    searchMatches: [],
    searchIndex: -1,
    searchMarks: [],
    searchPattern: null,
    searchTimer: null,
    saveInProgress: false,
    externalCheckToken: 0,
    settings: {
      editorPosition: 'left',
      liveUpdateEnabled: true,
      liveUpdateDelayMs: 1000,
      rememberLastFile: true,
      checkUpdatesOnStartup: true,
    },
    availableUpdate: null,
    highlightModeKey: '',
    openApiSyntaxVersion: null,
    applyEditorLayout: null,
  };

  const EDITOR_MIN_WIDTH = 260;
  const EDITOR_MIN_HEIGHT = 180;
  const EDITOR_MAX_FRACTION = 0.7;
  const LIVE_UPDATE_DELAY_MIN_MS = 500;
  const LIVE_UPDATE_DELAY_MAX_MS = 5000;
  const LAST_FILE_PATH_KEY = 'swaggerDesktop.lastFilePath';
  const FILE_MODIFIED_KEY = 'swaggerDesktop.fileLastModified';
  const EDITOR_WIDTH_KEY = 'swaggerDesktop.editorWidth';
  const EDITOR_HEIGHT_KEY = 'swaggerDesktop.editorHeight';
  const MAX_SEARCH_MATCHES = 1000;
  const SEARCH_DEBOUNCE_MS = 250;

  const KIND_LABELS = {
    demo: 'DEMO',
    file: 'FILE',
    url: 'URL',
  };

  function t(key, params = {}) {
    let text = state.messages[key];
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

  function applyTranslations(locale, direction, messages) {
    if (!messages || typeof messages !== 'object') {
      return;
    }
    state.messages = messages;
    document.documentElement.lang = locale || 'en';
    document.documentElement.dir = direction === 'rtl' ? 'rtl' : 'ltr';

    document.querySelectorAll('[data-i18n]').forEach((element) => {
      element.textContent = t(element.dataset.i18n);
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((element) => {
      element.placeholder = t(element.dataset.i18nPlaceholder);
    });
    document.querySelectorAll('[data-i18n-title]').forEach((element) => {
      const label = t(element.dataset.i18nTitle);
      element.title = element.dataset.shortcut ? `${label} (${element.dataset.shortcut})` : label;
    });
    document.querySelectorAll('[data-i18n-aria-label]').forEach((element) => {
      element.setAttribute('aria-label', t(element.dataset.i18nAriaLabel));
    });
    document.querySelectorAll('.jump-to-definition, .jump-to-definition-btn').forEach((element) => {
      const label = t('editor.jumpToDefinition');
      element.title = label;
      element.setAttribute('aria-label', label);
    });
    renderUpdateButton(state.availableUpdate);
  }

  function renderUpdateButton(update) {
    const info =
      update && typeof update === 'object' && typeof update.version === 'string'
        ? update
        : null;
    state.availableUpdate = info;
    if (!elements.btnUpdate) {
      return;
    }
    if (!info) {
      elements.btnUpdate.hidden = true;
      elements.btnUpdate.title = '';
      elements.btnUpdate.setAttribute('aria-label', '');
      return;
    }
    const label = t('update.available', { version: info.version });
    elements.btnUpdate.hidden = false;
    elements.btnUpdate.title = label;
    elements.btnUpdate.setAttribute('aria-label', label);
  }

  function errorMessage(error) {
    if (error && typeof error.message === 'string' && error.message.length > 0) {
      return error.message;
    }
    return t('toast.unknownError');
  }

  function hideToast() {
    if (state.toastTimer) {
      clearTimeout(state.toastTimer);
      state.toastTimer = null;
    }
    elements.toast.hidden = true;
  }

  function showToast(message, duration = 7000, kind = 'warning') {
    hideToast();
    elements.toast.dataset.kind = kind === 'success' ? 'success' : 'warning';
    elements.toastMessage.textContent = message;
    elements.toast.hidden = false;
    if (duration > 0) {
      state.toastTimer = setTimeout(hideToast, duration);
    }
  }

  function setLoading(isLoading) {
    elements.loadingOverlay.hidden = !isLoading;
    elements.specPill.classList.toggle('is-loading', isLoading);
  }

  function updateSpecIndicator(spec) {
    elements.specKind.textContent = KIND_LABELS[spec.kind] || 'SPEC';
    elements.specName.textContent = spec.name || t('spec.default');
    elements.specPill.title = spec.tooltip || spec.url || t('spec.default');
  }

  function setEditorStatus(status, message, detail = '') {
    if (!elements.editorStatus || !elements.editorStatusText) {
      return;
    }
    const canApplyChanges = status === 'modified';
    elements.editorStatus.dataset.state = status;
    elements.editorStatus.disabled = !canApplyChanges;
    elements.editorStatusText.removeAttribute('data-i18n');
    elements.editorStatusText.textContent = message;
    if (canApplyChanges) {
      const label = t('editor.applyChanges');
      elements.editorStatus.title = label;
      elements.editorStatus.setAttribute('aria-label', `${message}: ${label}`);
    } else {
      elements.editorStatus.title = detail || '';
      elements.editorStatus.removeAttribute('aria-label');
    }
  }

  function normalizeSettings(settings) {
    const input = settings && typeof settings === 'object' ? settings : {};
    const positions = ['left', 'right', 'top', 'bottom'];
    const editorPosition = positions.includes(input.editorPosition)
      ? input.editorPosition
      : 'left';
    const liveUpdateEnabled =
      typeof input.liveUpdateEnabled === 'boolean' ? input.liveUpdateEnabled : true;
    const parsedDelay = Number(input.liveUpdateDelayMs);
    const liveUpdateDelayMs = Number.isFinite(parsedDelay)
      ? Math.min(
          LIVE_UPDATE_DELAY_MAX_MS,
          Math.max(LIVE_UPDATE_DELAY_MIN_MS, Math.round(parsedDelay)),
        )
      : 1000;
    const rememberLastFile =
      typeof input.rememberLastFile === 'boolean' ? input.rememberLastFile : true;
    const checkUpdatesOnStartup =
      typeof input.checkUpdatesOnStartup === 'boolean'
        ? input.checkUpdatesOnStartup
        : true;
    return {
      editorPosition,
      liveUpdateEnabled,
      liveUpdateDelayMs,
      rememberLastFile,
      checkUpdatesOnStartup,
    };
  }

  function cancelLiveUpdate() {
    if (state.liveTimer) {
      clearTimeout(state.liveTimer);
      state.liveTimer = null;
    }
  }

  function scheduleLiveUpdate() {
    cancelLiveUpdate();
    if (!state.settings.liveUpdateEnabled || !state.editor || !state.currentSpec) {
      return;
    }
    state.liveTimer = setTimeout(() => {
      state.liveTimer = null;
      void applyLiveContent();
    }, state.settings.liveUpdateDelayMs);
  }

  function applySettings(settings) {
    const previous = state.settings;
    state.settings = normalizeSettings(settings);

    if (elements.mainContent) {
      elements.mainContent.dataset.editorPosition = state.settings.editorPosition;
    }
    if (typeof state.applyEditorLayout === 'function') {
      state.applyEditorLayout();
    }

    const content = state.editor ? state.editor.getValue() : '';
    const hasPending =
      Boolean(state.editor && state.currentSpec) && content !== state.lastAppliedContent;

    if (!state.settings.liveUpdateEnabled) {
      cancelLiveUpdate();
      if (previous.liveUpdateEnabled) {
        state.liveApplyToken += 1;
      }
      if (hasPending) {
        setEditorStatus('modified', t('editor.status.modified'));
      }
    } else if (
      hasPending &&
      (!state.liveTimer ||
        previous.liveUpdateEnabled !== state.settings.liveUpdateEnabled ||
        previous.liveUpdateDelayMs !== state.settings.liveUpdateDelayMs)
    ) {
      setEditorStatus('modified', t('editor.status.modified'));
      scheduleLiveUpdate();
    }

    if (!state.settings.rememberLastFile) {
      clearRememberedFilePath();
    } else if (state.currentSpec) {
      syncRememberedFilePath(state.currentSpec);
    }
  }

  function reportUnsavedChanges() {
    const dirty = Boolean(
      state.editor &&
        state.currentSpec &&
        state.editor.getValue() !== state.baselineContent,
    );
    if (dirty === state.unsavedChanges) {
      return;
    }
    state.unsavedChanges = dirty;
    if (elements.specPill) {
      elements.specPill.classList.toggle('is-modified', dirty);
      elements.specPill.dataset.modified = dirty ? 'true' : 'false';
    }
    if (api && typeof api.setUnsavedChanges === 'function') {
      api.setUnsavedChanges(dirty);
    }
  }

  function updateOpenApiHighlighting(force = false) {
    if (!state.editor) {
      return;
    }
    const format = state.currentFormat === 'json' ? 'json' : 'yaml';
    const syntax = window.swaggerOpenApiSyntax;
    const version = syntax
      ? syntax.getSupportedOpenApiVersion(state.editor.getValue(), format)
      : null;
    const key = `${format}:${version ? 'openapi' : 'base'}`;
    if (!force && state.highlightModeKey === key) {
      return;
    }
    state.highlightModeKey = key;
    state.openApiSyntaxVersion = version;
    if (!version) {
      state.editor.setOption(
        'mode',
        format === 'json' ? { name: 'javascript', json: true } : 'yaml',
      );
      return;
    }
    state.editor.setOption('mode', {
      name: format === 'json' ? 'openapi-json' : 'openapi-yaml',
    });
  }

  function setEditorMode(format) {
    if (!state.editor) {
      return;
    }
    const normalized = format === 'json' ? 'json' : 'yaml';
    state.currentFormat = normalized;
    updateOpenApiHighlighting(true);
    if (elements.editorFormat) {
      elements.editorFormat.textContent = normalized.toUpperCase();
    }
    const isJson = normalized === 'json';
    if (elements.btnJsonFormat) {
      elements.btnJsonFormat.hidden = !isJson;
    }
    if (elements.btnJsonMinify) {
      elements.btnJsonMinify.hidden = !isJson;
    }
  }

  function transformJsonEditorContent(mode) {
    if (!state.editor || state.currentFormat !== 'json') {
      return;
    }
    const raw = state.editor.getValue();
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      const location = errorLocationFromText(error, raw);
      if (location) {
        highlightEditorErrorLine(location.line, location.column);
      }
      showToast(t('editor.parseFailed', { error: errorMessage(error) }));
      return;
    }
    const next =
      mode === 'minify'
        ? JSON.stringify(parsed)
        : `${JSON.stringify(parsed, null, 2)}\n`;
    if (next === raw) {
      return;
    }
    clearJumpHighlight();
    state.editor.setValue(next);
    state.editor.setCursor(0, 0);
    state.editor.scrollTo(0, 0);
    state.editor.focus();
  }

  function cancelSearchTimer() {
    if (state.searchTimer !== null) {
      window.clearTimeout(state.searchTimer);
      state.searchTimer = null;
    }
  }

  function scheduleSearch(options = {}) {
    cancelSearchTimer();
    state.searchTimer = window.setTimeout(() => {
      state.searchTimer = null;
      updateSearch(options);
    }, SEARCH_DEBOUNCE_MS);
  }

  function clearSearchMarks() {
    for (const mark of state.searchMarks) {
      try {
        mark.clear();
      } catch {
        // The editor document may already have been replaced.
      }
    }
    state.searchMarks = [];
  }

  function invalidateSearchResults() {
    cancelSearchTimer();
    clearSearchMarks();
    state.searchMatches = [];
    state.searchIndex = -1;
    state.searchPattern = null;
    if (elements.editorSearchStatus && elements.editorSearch && !elements.editorSearch.hidden) {
      elements.editorSearchStatus.textContent = '';
      elements.editorSearchStatus.dataset.state = '';
    }
  }

  function setSearchStatus(text, status = '') {
    if (!elements.editorSearchStatus) {
      return;
    }
    elements.editorSearchStatus.textContent = text;
    elements.editorSearchStatus.dataset.state = status;
  }

  function updateSearchResultStatus() {
    const total = state.searchMatches.length;
    if (total === 0 || state.searchIndex < 0) {
      return;
    }
    setSearchStatus(
      t('search.results', {
        current: state.searchIndex + 1,
        total,
      }),
      'found',
    );
  }

  function selectSearchMatch(index) {
    if (!state.editor || state.searchMatches.length === 0) {
      return;
    }
    const total = state.searchMatches.length;
    const wrapped = ((index % total) + total) % total;
    state.searchIndex = wrapped;
    const match = state.searchMatches[wrapped];
    const from = state.editor.posFromIndex(match.from);
    const to = state.editor.posFromIndex(match.to);
    state.editor.setSelection(from, to);
    state.editor.scrollIntoView({ from, to }, 80);
    updateSearchResultStatus();
  }

  function updateSearch(options = {}) {
    if (!state.editor || !elements.editorSearchInput) {
      return;
    }
    clearSearchMarks();
    state.searchMatches = [];
    state.searchIndex = -1;
    state.searchPattern = null;

    const query = elements.editorSearchInput.value;
    if (!query) {
      setSearchStatus('');
      return;
    }

    const caseSensitive = Boolean(elements.editorSearchCase && elements.editorSearchCase.checked);
    const regexMode = Boolean(elements.editorSearchRegex && elements.editorSearchRegex.checked);
    const pattern = regexMode
      ? query
      : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    const flags = `m${caseSensitive ? '' : 'i'}`;
    let expression;
    try {
      expression = new RegExp(pattern, `g${flags}`);
    } catch {
      setSearchStatus(t('search.invalidRegex'), 'error');
      return;
    }
    state.searchPattern = { pattern, flags, regexMode };

    const content = state.editor.getValue();
    let found = expression.exec(content);
    while (found !== null) {
      if (found[0].length === 0) {
        expression.lastIndex += 1;
        if (expression.lastIndex > content.length) {
          break;
        }
      } else {
        state.searchMatches.push({
          from: found.index,
          to: found.index + found[0].length,
        });
        if (state.searchMatches.length >= MAX_SEARCH_MATCHES) {
          break;
        }
      }
      found = expression.exec(content);
    }

    if (state.searchMatches.length === 0) {
      setSearchStatus(t('search.noResults'), 'empty');
      return;
    }

    for (const match of state.searchMatches) {
      const from = state.editor.posFromIndex(match.from);
      const to = state.editor.posFromIndex(match.to);
      state.searchMarks.push(
        state.editor.markText(from, to, { className: 'search-match' }),
      );
    }

    let initialIndex = 0;
    if (
      !options.resetIndex &&
      Number.isInteger(state.searchIndex) &&
      state.searchIndex >= 0 &&
      state.searchIndex < state.searchMatches.length
    ) {
      initialIndex = state.searchIndex;
    } else {
      const cursorIndex = state.editor.indexFromPos(state.editor.getCursor('from'));
      const nextIndex = state.searchMatches.findIndex((match) => match.from >= cursorIndex);
      initialIndex = nextIndex >= 0 ? nextIndex : 0;
    }
    selectSearchMatch(initialIndex);
  }

  function findSearchMatch(direction) {
    if (!elements.editorSearchInput || !elements.editorSearchInput.value) {
      return;
    }
    if (state.searchTimer !== null) {
      cancelSearchTimer();
      updateSearch({ resetIndex: true });
      return;
    }
    if (state.searchMatches.length === 0) {
      updateSearch({ resetIndex: false });
      return;
    }
    selectSearchMatch(state.searchIndex + direction);
  }

  function expandReplacementText(replacement, match, content) {
    return replacement.replace(/\$(\$|&|`|'|\d{1,2}|<[^>]+>)/g, (token, code) => {
      if (code === '$') {
        return '$';
      }
      if (code === '&') {
        return match[0];
      }
      if (code === '`') {
        return content.slice(0, match.index);
      }
      if (code === "'") {
        return content.slice(match.index + match[0].length);
      }
      if (code.startsWith('<')) {
        const name = code.slice(1, -1);
        if (match.groups && Object.prototype.hasOwnProperty.call(match.groups, name)) {
          return match.groups[name] === undefined ? '' : match.groups[name];
        }
        return token;
      }
      if (code.length === 2) {
        const twoDigits = Number(code);
        if (twoDigits > 0 && twoDigits < match.length) {
          return match[twoDigits] === undefined ? '' : match[twoDigits];
        }
      }
      const oneDigit = Number(code[0]);
      if (oneDigit > 0 && oneDigit < match.length) {
        const value = match[oneDigit] === undefined ? '' : match[oneDigit];
        return value + code.slice(1);
      }
      return token;
    });
  }

  function computeSearchReplacement(matchInfo, replaceText, content) {
    const searchPattern = state.searchPattern;
    if (!searchPattern) {
      return null;
    }
    if (!searchPattern.regexMode) {
      return replaceText;
    }
    let expression;
    try {
      expression = new RegExp(searchPattern.pattern, `${searchPattern.flags}y`);
    } catch {
      return null;
    }
    expression.lastIndex = matchInfo.from;
    const match = expression.exec(content);
    if (!match) {
      return null;
    }
    return expandReplacementText(replaceText, match, content);
  }

  function replaceSearchMatch(replaceAll) {
    if (state.searchTimer !== null) {
      cancelSearchTimer();
      updateSearch({ resetIndex: true });
    }
    if (
      !state.editor ||
      !state.searchPattern ||
      state.searchMatches.length === 0 ||
      state.searchIndex < 0
    ) {
      return;
    }
    const replaceText = elements.editorSearchReplace ? elements.editorSearchReplace.value : '';
    const content = state.editor.getValue();
    const matches = state.searchMatches.slice();

    if (replaceAll) {
      const edits = [];
      for (const matchInfo of matches) {
        const replacement = computeSearchReplacement(matchInfo, replaceText, content);
        if (replacement !== null) {
          edits.push({
            from: matchInfo.from,
            to: matchInfo.to,
            text: replacement,
          });
        }
      }
      if (edits.length === 0) {
        return;
      }
      state.editor.operation(() => {
        for (let index = edits.length - 1; index >= 0; index -= 1) {
          const edit = edits[index];
          const from = state.editor.posFromIndex(edit.from);
          const to = state.editor.posFromIndex(edit.to);
          state.editor.replaceRange(edit.text, from, to);
        }
      });
      updateSearch({ resetIndex: true });
      return;
    }

    const matchInfo = matches[state.searchIndex];
    const replacement = computeSearchReplacement(matchInfo, replaceText, content);
    if (replacement === null) {
      return;
    }
    const from = state.editor.posFromIndex(matchInfo.from);
    const to = state.editor.posFromIndex(matchInfo.to);
    state.editor.replaceRange(replacement, from, to);
    state.editor.setCursor(state.editor.posFromIndex(matchInfo.from + replacement.length));
    updateSearch({ resetIndex: true });
  }

  function openSearchDialog(options = {}) {
    if (!state.editor || !elements.editorSearch || !elements.editorSearchInput) {
      return;
    }
    const selected = state.editor.getSelection();
    if (selected && !selected.includes('\n')) {
      elements.editorSearchInput.value = selected;
    }
    if (elements.editorSearchReplaceRow) {
      elements.editorSearchReplaceRow.hidden = !options.replace;
    }
    elements.editorSearch.hidden = false;
    elements.editorSearchInput.focus();
    elements.editorSearchInput.select();
    cancelSearchTimer();
    updateSearch({ resetIndex: true });
  }

  function closeSearchDialog(options = {}) {
    if (!elements.editorSearch) {
      return;
    }
    elements.editorSearch.hidden = true;
    invalidateSearchResults();
    if (options.restoreFocus && state.editor) {
      state.editor.focus();
    }
  }

  function focusSearchInput() {
    if (!elements.editorSearchInput) {
      return;
    }
    elements.editorSearchInput.focus();
    elements.editorSearchInput.select();
  }

  function revealEditorForSearch() {
    if (!state.editor) {
      return false;
    }
    if (!state.editorVisible) {
      setEditorVisibility(true);
    }
    return true;
  }

  function openFindDialog() {
    if (!revealEditorForSearch()) {
      return;
    }
    const dialogVisible = elements.editorSearch && !elements.editorSearch.hidden;
    if (!dialogVisible) {
      openSearchDialog();
      return;
    }
    if (elements.editorSearchReplaceRow) {
      elements.editorSearchReplaceRow.hidden = true;
    }
    focusSearchInput();
  }

  function openReplaceDialog() {
    if (!revealEditorForSearch()) {
      return;
    }
    const dialogVisible = elements.editorSearch && !elements.editorSearch.hidden;
    if (!dialogVisible) {
      openSearchDialog({ replace: true });
      return;
    }
    if (elements.editorSearchReplaceRow) {
      elements.editorSearchReplaceRow.hidden = false;
    }
    if (elements.editorSearchReplace && document.activeElement === elements.editorSearchReplace) {
      elements.editorSearchReplace.select();
    } else if (elements.editorSearchReplace && document.activeElement === elements.editorSearchInput) {
      elements.editorSearchReplace.focus();
    } else {
      focusSearchInput();
    }
  }

  function readRememberedFilePath() {
    try {
      const value = window.localStorage.getItem(LAST_FILE_PATH_KEY);
      return typeof value === 'string' ? value : '';
    } catch {
      return '';
    }
  }

  function persistRememberedFilePath(filePath) {
    try {
      if (typeof filePath === 'string' && filePath.length > 0) {
        window.localStorage.setItem(LAST_FILE_PATH_KEY, filePath);
      } else {
        window.localStorage.removeItem(LAST_FILE_PATH_KEY);
      }
    } catch {
      // Storage may be unavailable or full.
    }
  }

  function clearRememberedFilePath() {
    persistRememberedFilePath('');
  }

  function syncRememberedFilePath(spec) {
    if (
      state.settings.rememberLastFile &&
      spec &&
      spec.kind === 'file' &&
      typeof spec.filePath === 'string' &&
      spec.filePath.length > 0
    ) {
      persistRememberedFilePath(spec.filePath);
    } else {
      clearRememberedFilePath();
    }
  }

  function storeFileModifiedAt(filePath, modifiedAt) {
    try {
      if (
        typeof filePath === 'string' &&
        filePath.length > 0 &&
        Number.isFinite(modifiedAt)
      ) {
        window.sessionStorage.setItem(
          FILE_MODIFIED_KEY,
          JSON.stringify({ filePath, modifiedAt }),
        );
      } else {
        window.sessionStorage.removeItem(FILE_MODIFIED_KEY);
      }
    } catch {
      // sessionStorage may be unavailable.
    }
  }

  function clearFileModifiedAt() {
    storeFileModifiedAt('', null);
  }

  function syncFileModifiedTracking(spec) {
    if (
      spec &&
      spec.kind === 'file' &&
      typeof spec.filePath === 'string' &&
      spec.filePath.length > 0 &&
      Number.isFinite(spec.modifiedAt)
    ) {
      storeFileModifiedAt(spec.filePath, spec.modifiedAt);
    } else {
      clearFileModifiedAt();
    }
  }

  function readStoredFileModifiedAt() {
    try {
      const raw = window.sessionStorage.getItem(FILE_MODIFIED_KEY);
      if (!raw) {
        return null;
      }
      const parsed = JSON.parse(raw);
      if (
        !parsed ||
        typeof parsed.filePath !== 'string' ||
        !Number.isFinite(parsed.modifiedAt)
      ) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  async function getExternalModificationStatus(spec) {
    if (
      !api ||
      !spec ||
      spec.kind !== 'file' ||
      typeof spec.filePath !== 'string' ||
      typeof spec.saveToken !== 'string'
    ) {
      return { changed: false, modifiedAt: null, ok: false };
    }
    const stored = readStoredFileModifiedAt();
    if (!stored || stored.filePath !== spec.filePath) {
      return { changed: false, modifiedAt: null, ok: false };
    }
    try {
      const result = await api.getFileModifiedTime(spec.saveToken);
      if (!result || !result.ok) {
        return { changed: true, modifiedAt: null, ok: false };
      }
      return {
        changed:
          !Number.isFinite(result.modifiedAt) ||
          Number(result.modifiedAt) !== stored.modifiedAt,
        modifiedAt: Number.isFinite(result.modifiedAt)
          ? Number(result.modifiedAt)
          : null,
        ok: Boolean(Number.isFinite(result.modifiedAt)),
      };
    } catch {
      return { changed: true, modifiedAt: null, ok: false };
    }
  }

  function promptExternalFileReload(filePath) {
    const dialog = elements.externalReloadDialog;
    if (!dialog || typeof dialog.showModal !== 'function') {
      return Promise.resolve(
        window.confirm(
          t('dialog.externalReload.message', {
            path: filePath || state.currentSpec?.name || '',
          }),
        ),
      );
    }
    return new Promise((resolve) => {
      if (dialog.open) {
        dialog.close();
      }
      elements.externalReloadMessage.textContent = t(
        'dialog.externalReload.message',
        { path: filePath || state.currentSpec?.name || '' },
      );

      let reload = false;
      const onCancel = () => {
        reload = false;
        if (dialog.open) {
          dialog.close();
        }
      };
      const onReload = () => {
        reload = true;
        if (dialog.open) {
          dialog.close();
        }
      };
      const onBackdrop = (event) => {
        if (event.target === dialog) {
          onCancel();
        }
      };
      const onClose = () => {
        elements.externalReloadCancel.removeEventListener('click', onCancel);
        elements.externalReloadConfirm.removeEventListener('click', onReload);
        dialog.removeEventListener('click', onBackdrop);
        dialog.removeEventListener('close', onClose);
        resolve(reload);
      };

      elements.externalReloadCancel.addEventListener('click', onCancel);
      elements.externalReloadConfirm.addEventListener('click', onReload);
      dialog.addEventListener('click', onBackdrop);
      dialog.addEventListener('close', onClose);
      dialog.showModal();
      elements.externalReloadCancel.focus();
    });
  }

  async function checkExternalModificationOnFocus() {
    if (
      state.saveInProgress ||
      (elements.externalReloadDialog && elements.externalReloadDialog.open) ||
      (elements.externalChangeDialog && elements.externalChangeDialog.open)
    ) {
      return;
    }
    const spec = state.currentSpec;
    if (!spec || spec.kind !== 'file') {
      return;
    }
    const token = state.externalCheckToken + 1;
    state.externalCheckToken = token;
    const status = await getExternalModificationStatus(spec);
    if (
      token !== state.externalCheckToken ||
      state.currentSpec !== spec ||
      !status.changed
    ) {
      return;
    }
    const shouldReload = await promptExternalFileReload(spec.filePath);
    if (state.currentSpec !== spec) {
      return;
    }
    if (shouldReload) {
      await reloadCurrentSpec();
      return;
    }
    if (status.ok) {
      spec.modifiedAt = status.modifiedAt;
      storeFileModifiedAt(spec.filePath, status.modifiedAt);
    } else {
      clearFileModifiedAt();
    }
  }

  function promptExternalModificationOverwrite(filePath) {
    const dialog = elements.externalChangeDialog;
    if (!dialog || typeof dialog.showModal !== 'function') {
      return Promise.resolve(
        window.confirm(
          t('dialog.externalChange.message', {
            path: filePath || state.currentSpec?.name || '',
          }),
        ),
      );
    }
    return new Promise((resolve) => {
      if (dialog.open) {
        dialog.close();
      }
      elements.externalChangeMessage.textContent = t(
        'dialog.externalChange.message',
        { path: filePath || state.currentSpec?.name || '' },
      );

      let accepted = false;
      const onCancel = () => {
        accepted = false;
        if (dialog.open) {
          dialog.close();
        }
      };
      const onProceed = () => {
        accepted = true;
        if (dialog.open) {
          dialog.close();
        }
      };
      const onBackdrop = (event) => {
        if (event.target === dialog) {
          onCancel();
        }
      };
      const onClose = () => {
        elements.externalChangeCancel.removeEventListener('click', onCancel);
        elements.externalChangeProceed.removeEventListener('click', onProceed);
        dialog.removeEventListener('click', onBackdrop);
        dialog.removeEventListener('close', onClose);
        resolve(accepted);
      };

      elements.externalChangeCancel.addEventListener('click', onCancel);
      elements.externalChangeProceed.addEventListener('click', onProceed);
      dialog.addEventListener('click', onBackdrop);
      dialog.addEventListener('close', onClose);
      dialog.showModal();
      elements.externalChangeCancel.focus();
    });
  }

  function clearJumpHighlight() {
    if (state.editor && Number.isInteger(state.jumpHighlightLine)) {
      try {
        state.editor.removeLineClass(
          state.jumpHighlightLine,
          'background',
          'definition-focus-line',
        );
      } catch {
        // The document may have been replaced or shortened.
      }
    }
    state.jumpHighlightLine = null;
  }

  function clearErrorHighlight() {
    if (state.editor && Number.isInteger(state.errorHighlightLine)) {
      try {
        state.editor.removeLineClass(
          state.errorHighlightLine,
          'background',
          'editor-error-line',
        );
      } catch {
        // The document may have been replaced or shortened.
      }
    }
    state.errorHighlightLine = null;
  }

  function highlightEditorErrorLine(line, column = 1) {
    if (!state.editor || !Number.isInteger(line) || line < 1) {
      return;
    }
    const lineCount = state.editor.lineCount();
    if (lineCount <= 0) {
      return;
    }
    clearErrorHighlight();
    const cmLine = Math.min(line - 1, lineCount - 1);
    const lineText = state.editor.getLine(cmLine) || '';
    const columnIndex = Number.isInteger(column) && column > 0 ? column - 1 : 0;
    const position = {
      line: cmLine,
      ch: Math.min(Math.max(0, columnIndex), lineText.length),
    };
    state.editor.addLineClass(cmLine, 'background', 'editor-error-line');
    state.errorHighlightLine = cmLine;
    state.editor.setCursor(position);
    const coords = state.editor.charCoords(position, 'local');
    state.editor.scrollTo(0, Math.max(0, coords.top - 40));
  }

  function errorLocationFromText(error, text) {
    const message = errorMessage(error);
    const lineColumnMatch = /line (\d+) column (\d+)/i.exec(message);
    if (lineColumnMatch) {
      return {
        line: Math.max(1, Number(lineColumnMatch[1])),
        column: Math.max(1, Number(lineColumnMatch[2])),
      };
    }
    const positionMatch = /position (\d+)/i.exec(message);
    if (positionMatch && typeof text === 'string') {
      const position = Math.min(Math.max(0, Number(positionMatch[1])), text.length);
      const before = text.slice(0, position);
      const lines = before.split(/\r\n|\r|\n/);
      return {
        line: Math.max(1, lines.length),
        column: Math.max(1, lines[lines.length - 1].length + 1),
      };
    }
    return null;
  }

  function setEditorContent(content, format) {
    if (!state.editor) {
      return;
    }
    const normalizedFormat = format === 'json' ? 'json' : 'yaml';
    clearJumpHighlight();
    clearErrorHighlight();
    closeSearchDialog();
    cancelLiveUpdate();
    state.liveApplyToken += 1;
    state.lastAppliedContent = content;
    setEditorMode(normalizedFormat);
    state.suppressEditorChange = true;
    state.editor.setValue(content);
    state.suppressEditorChange = false;
    updateOpenApiHighlighting(true);
    state.editor.clearHistory();
    state.editor.scrollTo(0, 0);
    state.editor.refresh();
    state.baselineContent = content;
    reportUnsavedChanges();
    setEditorStatus('ready', t('editor.status.ready'));
  }

  async function loadEditorContent(spec, options = {}) {
    cancelLiveUpdate();
    const loadToken = state.editorLoadToken + 1;
    state.editorLoadToken = loadToken;
    state.liveApplyToken += 1;

    if (!state.editor) {
      setEditorStatus(
        'invalid',
        t('editor.status.invalid'),
        t('editor.loadFailed', { error: t('toast.unknownError') }),
      );
      return;
    }

    state.suppressEditorChange = true;
    state.editor.setValue('');
    state.suppressEditorChange = false;
    state.lastAppliedContent = '';
    state.baselineContent = '';
    reportUnsavedChanges();
    setEditorStatus('loading', t('editor.status.loading'));

    if (!api) {
      setEditorStatus(
        'invalid',
        t('editor.status.invalid'),
        t('editor.loadFailed', { error: t('toast.bootstrapUnavailable') }),
      );
      return;
    }

    try {
      const readUrl =
        options.reload && spec.kind === 'url'
          ? appendCacheBuster(spec.url)
          : spec.url;
      const result = await api.readSpec(readUrl);
      if (loadToken !== state.editorLoadToken || state.currentSpec !== spec) {
        return;
      }
      if (!result || !result.ok) {
        setEditorStatus(
          'invalid',
          t('editor.status.invalid'),
          t('editor.loadFailed', {
            error: (result && result.error) || t('toast.unknownError'),
          }),
        );
        return;
      }
      setEditorContent(result.content, result.format === 'json' ? 'json' : 'yaml');
    } catch (error) {
      if (loadToken !== state.editorLoadToken || state.currentSpec !== spec) {
        return;
      }
      setEditorStatus(
        'invalid',
        t('editor.status.invalid'),
        t('editor.loadFailed', { error: errorMessage(error) }),
      );
    }
  }

  async function applyLiveContent(options = {}) {
    if (!state.editor || !state.currentSpec || !api) {
      return false;
    }

    cancelLiveUpdate();
    const content = state.editor.getValue();
    if (!options.force && content === state.lastAppliedContent) {
      setEditorStatus('ready', t('editor.status.ready'));
      return true;
    }

    const spec = state.currentSpec;
    const token = state.liveApplyToken + 1;
    state.liveApplyToken = token;

    try {
      const result = await api.prepareLiveSpec({ url: spec.url, content });
      if (token !== state.liveApplyToken || state.currentSpec !== spec) {
        return false;
      }
      if (!result || !result.ok) {
        const detail = (result && result.error) || t('editor.status.invalid');
        setEditorStatus('invalid', t('editor.status.invalid'), detail);
        if (result && Number.isInteger(result.line) && result.line > 0) {
          highlightEditorErrorLine(
            result.line,
            Number.isInteger(result.column) ? result.column : 1,
          );
        }
        return false;
      }

      clearErrorHighlight();
      const renderPromise = renderSpec(spec, {
        reload: true,
        preserveEditor: true,
        inlineSpec: result.spec,
      });
      if (renderPromise && typeof renderPromise.then === 'function') {
        await renderPromise;
      }
      if (token !== state.liveApplyToken || state.currentSpec !== spec) {
        return false;
      }
      state.lastAppliedContent = content;
      setEditorStatus('ready', t('editor.status.ready'));
      return true;
    } catch (error) {
      if (token !== state.liveApplyToken) {
        return false;
      }
      setEditorStatus('invalid', t('editor.status.invalid'), errorMessage(error));
      return false;
    }
  }

  async function syncPreviewWithEditorBeforeSave() {
    if (!state.editor || !state.currentSpec || !api) {
      return;
    }
    cancelLiveUpdate();
    const content = state.editor.getValue();
    if (!content.trim() || content === state.lastAppliedContent) {
      return;
    }
    await applyLiveContent({ force: true });
  }

  function applyEditorChangesManually() {
    if (!state.editor || !state.currentSpec) {
      return;
    }
    cancelLiveUpdate();
    void applyLiveContent({ force: true });
  }

  function handleEditorChange() {
    if (state.suppressEditorChange) {
      return;
    }
    clearJumpHighlight();
    clearErrorHighlight();
    updateOpenApiHighlighting();
    invalidateSearchResults();
    reportUnsavedChanges();
    cancelLiveUpdate();
    state.liveApplyToken += 1;
    setEditorStatus('modified', t('editor.status.modified'));
    if (!state.settings.liveUpdateEnabled) {
      return;
    }
    scheduleLiveUpdate();
  }

  function initEditor() {
    if (typeof window.CodeMirror !== 'function' || !elements.editorHost) {
      return;
    }
    if (window.swaggerOpenApiSyntax) {
      window.swaggerOpenApiSyntax.registerCodeMirrorModes(window.CodeMirror);
    }
    const editor = window.CodeMirror(elements.editorHost, {
      value: '',
      mode: null,
      lineNumbers: true,
      lineWrapping: true,
      tabSize: 2,
      indentUnit: 2,
      indentWithTabs: false,
      extraKeys: {
        Tab: (editor) => {
          if (editor.somethingSelected()) {
            editor.indentSelection('add');
          } else {
            editor.execCommand('insertSoftTab');
          }
        },
      },
      viewportMargin: 40,
    });
    editor.on('change', handleEditorChange);
    state.editor = editor;
  }

  function initEditorResizer() {
    if (!elements.editorResizer || !elements.editorPanel || !elements.mainContent) {
      return;
    }

    const isVerticalPanel = () =>
      state.settings.editorPosition === 'top' ||
      state.settings.editorPosition === 'bottom';

    const saveSize = (key, value) => {
      try {
        window.localStorage.setItem(key, String(Math.round(value)));
      } catch {
        // Persistence is optional.
      }
    };

    const applySize = (size) => {
      const mainRect = elements.mainContent.getBoundingClientRect();
      if (isVerticalPanel()) {
        const mainHeight = mainRect.height || window.innerHeight;
        const maxHeight = Math.max(EDITOR_MIN_HEIGHT, mainHeight * EDITOR_MAX_FRACTION);
        const clamped = Math.min(maxHeight, Math.max(EDITOR_MIN_HEIGHT, size));
        elements.mainContent.style.setProperty('--editor-height', `${Math.round(clamped)}px`);
        return clamped;
      }
      const mainWidth = mainRect.width || window.innerWidth;
      const maxWidth = Math.max(EDITOR_MIN_WIDTH, mainWidth * EDITOR_MAX_FRACTION);
      const clamped = Math.min(maxWidth, Math.max(EDITOR_MIN_WIDTH, size));
      elements.mainContent.style.setProperty('--editor-width', `${Math.round(clamped)}px`);
      return clamped;
    };

    const currentSize = () => {
      const rect = elements.editorPanel.getBoundingClientRect();
      return isVerticalPanel() ? rect.height : rect.width;
    };

    const restoreSize = () => {
      const key = isVerticalPanel() ? EDITOR_HEIGHT_KEY : EDITOR_WIDTH_KEY;
      try {
        const saved = Number(window.localStorage.getItem(key));
        if (Number.isFinite(saved) && saved > 0) {
          applySize(saved);
        }
      } catch {
        // Ignore unavailable storage.
      }
    };

    const updateResizerAccessibility = () => {
      elements.editorResizer.setAttribute(
        'aria-orientation',
        isVerticalPanel() ? 'horizontal' : 'vertical',
      );
    };

    const refreshEditor = () => {
      if (state.editor) {
        state.editor.refresh();
      }
    };

    restoreSize();
    updateResizerAccessibility();

    state.applyEditorLayout = () => {
      updateResizerAccessibility();
      restoreSize();
      refreshEditor();
    };

    let dragging = false;

    const stopDragging = () => {
      if (!dragging) {
        return;
      }
      dragging = false;
      document.body.classList.remove('is-resizing', 'is-resizing-col', 'is-resizing-row');
      saveSize(isVerticalPanel() ? EDITOR_HEIGHT_KEY : EDITOR_WIDTH_KEY, currentSize());
      refreshEditor();
    };

    elements.editorResizer.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) {
        return;
      }
      dragging = true;
      event.preventDefault();
      document.body.classList.add(
        'is-resizing',
        isVerticalPanel() ? 'is-resizing-row' : 'is-resizing-col',
      );
      try {
        elements.editorResizer.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture is optional.
      }
    });

    window.addEventListener('pointermove', (event) => {
      if (!dragging) {
        return;
      }
      const mainRect = elements.mainContent.getBoundingClientRect();
      const position = state.settings.editorPosition;
      let nextSize;
      if (isVerticalPanel()) {
        nextSize =
          position === 'top'
            ? event.clientY - mainRect.top
            : mainRect.bottom - event.clientY;
      } else {
        nextSize =
          position === 'left'
            ? event.clientX - mainRect.left
            : mainRect.right - event.clientX;
      }
      applySize(nextSize);
    });

    window.addEventListener('pointerup', stopDragging);
    window.addEventListener('pointercancel', stopDragging);

    elements.editorResizer.addEventListener('keydown', (event) => {
      const position = state.settings.editorPosition;
      if (isVerticalPanel()) {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') {
          return;
        }
        event.preventDefault();
        const grow = position === 'top' ? event.key === 'ArrowDown' : event.key === 'ArrowUp';
        const size = applySize(currentSize() + (grow ? 24 : -24));
        saveSize(EDITOR_HEIGHT_KEY, size);
      } else {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
          return;
        }
        event.preventDefault();
        const grow = position === 'left' ? event.key === 'ArrowRight' : event.key === 'ArrowLeft';
        const size = applySize(currentSize() + (grow ? 24 : -24));
        saveSize(EDITOR_WIDTH_KEY, size);
      }
      refreshEditor();
    });

    window.addEventListener('resize', () => {
      restoreSize();
      refreshEditor();
    });
  }

  function setEditorVisibility(visible) {
    state.editorVisible = Boolean(visible);
    if (!state.editorVisible) {
      closeSearchDialog();
    }
    document.body.classList.toggle('editor-hidden', !state.editorVisible);
    if (elements.editorPanel) {
      elements.editorPanel.hidden = !state.editorVisible;
    }
    if (elements.editorResizer) {
      elements.editorResizer.hidden = !state.editorVisible;
    }
    if (state.editorVisible && typeof state.applyEditorLayout === 'function') {
      state.applyEditorLayout();
    }
  }

  function toggleEditorVisibility() {
    setEditorVisibility(!state.editorVisible);
  }

  function revealDefinitionResult(result) {
    if (
      !state.editor ||
      !state.editorVisible ||
      !result ||
      !result.ok ||
      !Number.isFinite(result.index) ||
      result.index < 0
    ) {
      showToast(t('toast.definitionNotFound'));
      return;
    }
    const position = state.editor.posFromIndex(result.index);
    state.editor.setCursor(position);
    clearJumpHighlight();
    const coords = state.editor.charCoords(position, 'local');
    state.editor.scrollTo(0, Math.max(0, coords.top));
    state.editor.addLineClass(position.line, 'background', 'definition-focus-line');
    state.jumpHighlightLine = position.line;
    state.editor.focus();
  }

  function jumpToOperationDefinition(details) {
    if (!state.editor || !state.editorVisible || !api || typeof api.locateOperation !== 'function') {
      return;
    }
    const content = state.editor.getValue();
    if (!content.trim()) {
      return;
    }
    const request = {
      content,
      method: details && details.method ? String(details.method) : '',
      path: details && details.path ? String(details.path) : '',
      operationId: details && details.operationId ? String(details.operationId) : '',
      originalOperationId:
        details && details.originalOperationId ? String(details.originalOperationId) : '',
    };
    void api
      .locateOperation(request)
      .then((result) => revealDefinitionResult(result))
      .catch(() => {
        showToast(t('toast.definitionNotFound'));
      });
  }

  function jumpToSchemaDefinition(details) {
    if (!state.editor || !state.editorVisible || !api || typeof api.locateSchema !== 'function') {
      return;
    }
    const content = state.editor.getValue();
    if (!content.trim()) {
      return;
    }
    const request = {
      content,
      name: details && details.name ? String(details.name) : '',
    };
    void api
      .locateSchema(request)
      .then((result) => revealDefinitionResult(result))
      .catch(() => {
        showToast(t('toast.definitionNotFound'));
      });
  }

  const JUMP_TO_DEFINITION_ICON_PATH =
    'M19 7v4H5.83l3.58-3.59L8 6l-6 6 6 6 1.41-1.41L5.83 13H21V7z';

  function createJumpToDefinitionButton(React, details) {
    const label = t('editor.jumpToDefinition');
    return React.createElement(
      'div',
      {
        key: 'jump-to-definition',
        className: 'view-line-link jump-to-definition',
        title: label,
        'aria-label': label,
      },
      React.createElement(
        'button',
        {
          type: 'button',
          className: 'jump-to-definition-btn',
          title: label,
          'aria-label': label,
          onClick: (event) => {
            event.preventDefault();
            event.stopPropagation();
            jumpToOperationDefinition(details);
          },
        },
        React.createElement(
          'svg',
          {
            viewBox: '0 0 24 24',
            'aria-hidden': 'true',
            focusable: 'false',
          },
          React.createElement('path', {
            d: JUMP_TO_DEFINITION_ICON_PATH,
            fill: 'currentColor',
          }),
        ),
      ),
    );
  }

  function createSchemaJumpButton(schemaName) {
    const label = t('editor.jumpToDefinition');
    const wrapper = document.createElement('span');
    wrapper.className = 'schema-jump-to-definition';
    wrapper.title = label;
    wrapper.setAttribute('aria-label', label);

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'schema-jump-to-definition-btn';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      jumpToSchemaDefinition({ name: schemaName });
    });

    const namespace = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(namespace, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const path = document.createElementNS(namespace, 'path');
    path.setAttribute('d', JUMP_TO_DEFINITION_ICON_PATH);
    path.setAttribute('fill', 'currentColor');
    svg.appendChild(path);
    button.appendChild(svg);
    wrapper.appendChild(button);
    return wrapper;
  }

  function decorateSchemaJumpButtons(root) {
    if (!root) {
      return;
    }
    root.querySelectorAll('.models .model-container[data-name]').forEach((container) => {
      if (container.querySelector(':scope > .schema-jump-to-definition')) {
        return;
      }
      const schemaName = (container.getAttribute('data-name') || '').trim();
      if (!schemaName) {
        return;
      }
      container.appendChild(createSchemaJumpButton(schemaName));
    });
    root
      .querySelectorAll('.models .json-schema-2020-12[data-json-schema-level="0"]')
      .forEach((article) => {
        const head = article.querySelector(':scope > .json-schema-2020-12-head');
        if (!head || head.querySelector(':scope > .schema-jump-to-definition')) {
          return;
        }
        const title = head.querySelector('.json-schema-2020-12__title');
        const schemaName = title ? title.textContent.trim() : '';
        if (!schemaName) {
          return;
        }
        head.appendChild(createSchemaJumpButton(schemaName));
      });
  }

  function createJumpToDefinitionPlugin() {
    let operationContext = null;
    const getOperationContext = (React) => {
      if (!operationContext) {
        operationContext = React.createContext(null);
      }
      return operationContext;
    };
    return () => ({
      wrapComponents: {
        OperationSummary: (Original, system) => {
          const React = system.React;
          const OperationContext = getOperationContext(React);
          return function OperationSummaryWithDefinitionJump(props) {
            let operation = null;
            try {
              const raw = props && props.operationProps;
              operation =
                raw && typeof raw.toObject === 'function'
                  ? raw.toObject()
                  : raw && typeof raw === 'object'
                    ? raw
                    : null;
            } catch {
              operation = null;
            }
            const details = {
              method: operation && operation.method ? operation.method : '',
              path: operation && operation.path ? operation.path : '',
              operationId: operation && operation.operationId ? operation.operationId : '',
              originalOperationId:
                operation && operation.originalOperationId ? operation.originalOperationId : '',
            };
            return React.createElement(
              OperationContext.Provider,
              { value: details },
              React.createElement(Original, props),
            );
          };
        },
        CopyToClipboardBtn: (Original, system) => {
          const React = system.React;
          const OperationContext = getOperationContext(React);
          return function CopyToClipboardBtnWithDefinitionJump(props) {
            const details = React.useContext(OperationContext);
            const copyButton = React.createElement(Original, props);
            if (!details) {
              return copyButton;
            }
            return React.createElement(
              React.Fragment,
              null,
              copyButton,
              createJumpToDefinitionButton(React, details),
            );
          };
        },
      },
    });
  }

  function displayNameForUrl(url) {
    const segments = url.pathname.split('/').filter(Boolean);
    const lastSegment = segments.length > 0 ? segments[segments.length - 1] : '';
    if (!lastSegment) {
      return url.host || url.href;
    }
    try {
      return decodeURIComponent(lastSegment);
    } catch {
      return lastSegment;
    }
  }

  function appendCacheBuster(url) {
    try {
      const parsed = new URL(url);
      parsed.searchParams.set('_swagger_ui_desktop_reload', String(Date.now()));
      return parsed.href;
    } catch {
      return url;
    }
  }

  function updateSwaggerUiRoute(renderToken) {
    const targetPath = `/render/${renderToken}`;
    if (window.location.pathname === targetPath) {
      return;
    }
    try {
      window.history.replaceState(null, '', targetPath);
    } catch {
      // Keep the current URL if the history API is unavailable.
    }
  }

  function renderSpec(spec, options = {}) {
    if (!spec || typeof spec.url !== 'string' || spec.url.length === 0) {
      showToast(t('toast.invalidSpec'));
      return;
    }

    if (typeof window.SwaggerUIBundle !== 'function') {
      setLoading(false);
      showToast(t('toast.swaggerMissing'));
      return;
    }

    closeUrlDialog();

    let resolveRender = null;
    const renderPromise = new Promise((resolve) => {
      resolveRender = resolve;
    });
    const resolveRendering = () => {
      if (resolveRender) {
        const resolve = resolveRender;
        resolveRender = null;
        resolve();
      }
    };

    const renderToken = state.renderToken + 1;
    state.renderToken = renderToken;
    // Swagger UI caches the OpenAPI 3.1 Models wrapper by pathname. Changing
    // the route for every render forces it to rebuild with the new system so
    // added or updated schemas are shown instead of stale ones.
    updateSwaggerUiRoute(renderToken);
    if (state.currentSpec !== spec) {
      state.externalCheckToken += 1;
      syncFileModifiedTracking(spec);
    }
    state.currentSpec = spec;
    syncRememberedFilePath(spec);
    updateSpecIndicator(spec);
    if (!options.preserveEditor) {
      void loadEditorContent(spec, options);
    }
    setLoading(true);

    if (typeof state.currentCleanup === 'function') {
      state.currentCleanup();
      state.currentCleanup = null;
    }

    if (typeof state.schemaJumpCleanup === 'function') {
      state.schemaJumpCleanup();
      state.schemaJumpCleanup = null;
    }

    // Recreate the mount node so a new Swagger UI instance starts cleanly
    // every time a different specification is loaded.
    const oldRoot = document.getElementById('swagger-ui');
    const root = oldRoot.cloneNode(false);
    oldRoot.replaceWith(root);
    elements.swaggerRoot = root;

    let finished = false;
    let errorObserver = null;
    let schemaObserver = null;
    let schemaDecorateFrame = 0;
    let fallbackTimer = null;

    const scheduleSchemaDecoration = () => {
      if (schemaDecorateFrame) {
        return;
      }
      schemaDecorateFrame = requestAnimationFrame(() => {
        schemaDecorateFrame = 0;
        if (root.isConnected) {
          decorateSchemaJumpButtons(root);
        }
      });
    };

    const cleanup = () => {
      if (errorObserver) {
        errorObserver.disconnect();
        errorObserver = null;
      }
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      if (state.currentCleanup === cleanup) {
        state.currentCleanup = null;
      }
      if (!finished) {
        resolveRendering();
      }
    };

    const finish = () => {
      if (finished) {
        return;
      }
      finished = true;
      cleanup();
      if (renderToken === state.renderToken) {
        setLoading(false);
      }
      resolveRendering();
    };

    state.currentCleanup = cleanup;

    // onComplete covers successful loads. The observer below detects the
    // error panel rendered by Swagger UI when a specification cannot be
    // downloaded or parsed, so the loading overlay never stays stuck.
    errorObserver = new MutationObserver(() => {
      if (root.querySelector('.errors-wrapper')) {
        finish();
      }
    });
    errorObserver.observe(root, { childList: true, subtree: true });
    schemaObserver = new MutationObserver(scheduleSchemaDecoration);
    schemaObserver.observe(root, { childList: true, subtree: true });
    state.schemaJumpCleanup = () => {
      schemaObserver.disconnect();
      schemaObserver = null;
      if (schemaDecorateFrame) {
        cancelAnimationFrame(schemaDecorateFrame);
        schemaDecorateFrame = 0;
      }
    };
    scheduleSchemaDecoration();
    fallbackTimer = setTimeout(finish, 30000);

    const fetchUrl =
      options.reload && spec.kind === 'url' ? appendCacheBuster(spec.url) : spec.url;
    const swaggerConfig = {
      dom_id: '#swagger-ui',
      deepLinking: true,
      displayRequestDuration: true,
      docExpansion: 'list',
      filter: true,
      persistAuthorization: true,
      validatorUrl: null,
      withCredentials: false,
      oauth2RedirectUrl: `${window.location.origin}/oauth2-redirect.html`,
      presets: [window.SwaggerUIBundle.presets.apis, window.SwaggerUIStandalonePreset],
      plugins: [
        window.SwaggerUIBundle.plugins.DownloadUrl,
        createJumpToDefinitionPlugin(),
      ],
      layout: 'StandaloneLayout',
      onComplete: finish,
    };
    if (options.inlineSpec) {
      swaggerConfig.spec = options.inlineSpec;
    } else {
      swaggerConfig.url = fetchUrl;
    }

    try {
      const ui = window.SwaggerUIBundle(swaggerConfig);

      state.ui = ui;
      window.ui = ui;
    } catch (error) {
      finish();
      showToast(t('toast.initFailed', { error: errorMessage(error) }));
    }
    return renderPromise;
  }

  async function reloadCurrentSpec() {
    const spec = state.currentSpec;
    if (!spec) {
      return;
    }
    cancelLiveUpdate();
    if (spec.kind === 'file' && typeof spec.filePath === 'string' && api) {
      try {
        const result = await api.openSpecPath(spec.filePath);
        if (!result || !result.ok || !result.spec) {
          showToast(
            t('toast.openFileFailed', {
              error: (result && result.error) || t('toast.unknownError'),
            }),
          );
          return;
        }
        renderSpec(result.spec);
      } catch (error) {
        showToast(t('toast.openFileFailed', { error: errorMessage(error) }));
      }
      return;
    }
    renderSpec(spec, { reload: true });
  }

  function renderDemoMenu() {
    if (!elements.demoDropdown) {
      return;
    }
    elements.demoDropdown.textContent = '';
    state.demoSpecs.forEach((spec) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'demo-menu-item';
      item.setAttribute('role', 'menuitem');
      item.dataset.demoId = spec.id || '';
      item.textContent = spec.label || spec.name || spec.id || '';
      elements.demoDropdown.appendChild(item);
    });
    if (elements.btnDemo) {
      elements.btnDemo.disabled = state.demoSpecs.length === 0;
    }
  }

  function closeDemoMenu(options = {}) {
    if (!elements.demoDropdown || elements.demoDropdown.hidden) {
      return;
    }
    elements.demoDropdown.hidden = true;
    if (elements.btnDemo) {
      elements.btnDemo.setAttribute('aria-expanded', 'false');
      if (options.restoreFocus) {
        elements.btnDemo.focus();
      }
    }
  }

  function openDemoMenu() {
    if (!elements.demoDropdown || state.demoSpecs.length === 0) {
      return;
    }
    elements.demoDropdown.hidden = false;
    if (elements.btnDemo) {
      elements.btnDemo.setAttribute('aria-expanded', 'true');
    }
    const first = elements.demoDropdown.querySelector('.demo-menu-item');
    if (first) {
      first.focus();
    }
  }

  function toggleDemoMenu() {
    if (!elements.demoDropdown) {
      return;
    }
    if (elements.demoDropdown.hidden) {
      openDemoMenu();
    } else {
      closeDemoMenu();
    }
  }

  function loadDemoSpec(id) {
    const spec = state.demoSpecs.find((item) => item.id === id);
    if (!spec) {
      showToast(t('toast.sampleMissing'));
      return;
    }
    closeDemoMenu();
    renderSpec(spec);
  }

  function loadSampleSpec() {
    const spec = state.sampleSpec || state.demoSpecs[0] || null;
    if (!spec) {
      showToast(t('toast.sampleMissing'));
      return;
    }
    closeDemoMenu();
    renderSpec(spec);
  }

  async function openLocalFile() {
    if (!api) {
      return;
    }
    try {
      const result = await api.chooseSpecFile();
      if (!result || !result.ok) {
        showToast(
          t('toast.openFileFailed', {
            error: (result && result.error) || t('toast.unknownError'),
          }),
        );
        return;
      }
      if (result.spec) {
        renderSpec(result.spec);
      }
    } catch (error) {
      showToast(t('toast.openFileFailed', { error: errorMessage(error) }));
    }
  }

  async function openDroppedFile(filePath) {
    if (!api) {
      return;
    }
    if (!filePath) {
      showToast(t('toast.filePathUnknown'));
      return;
    }
    try {
      const result = await api.openSpecPath(filePath);
      if (!result || !result.ok) {
        showToast(
          t('toast.openFileFailed', {
            error: (result && result.error) || t('toast.unknownError'),
          }),
        );
        return;
      }
      if (result.spec) {
        renderSpec(result.spec);
      }
    } catch (error) {
      showToast(t('toast.openFileFailed', { error: errorMessage(error) }));
    }
  }

  function showUrlError(message) {
    elements.urlError.textContent = message;
    elements.urlError.hidden = false;
    elements.urlInput.setAttribute('aria-invalid', 'true');
    elements.urlInput.focus();
    elements.urlInput.select();
  }

  function clearUrlError() {
    elements.urlError.hidden = true;
    elements.urlError.textContent = '';
    elements.urlInput.removeAttribute('aria-invalid');
  }

  function openUrlDialog() {
    clearUrlError();
    elements.urlInput.value =
      state.currentSpec && state.currentSpec.kind === 'url' ? state.currentSpec.url : '';

    if (!elements.urlDialog.open) {
      elements.urlDialog.showModal();
    }

    requestAnimationFrame(() => {
      elements.urlInput.focus();
      elements.urlInput.select();
    });
  }

  function closeUrlDialog() {
    if (elements.urlDialog.open) {
      elements.urlDialog.close();
    }
  }

  async function saveCurrentSpecification(options = {}) {
    if (!api || !state.currentSpec) {
      showToast(t('toast.invalidSpec'));
      return;
    }
    if (state.saveInProgress) {
      return;
    }

    const spec = state.currentSpec;
    const overwriteOriginal =
      !options.saveAs &&
      spec.kind === 'file' &&
      typeof spec.saveToken === 'string' &&
      spec.saveToken.length > 0;
    const mode = overwriteOriginal ? 'save' : 'saveAs';
    state.saveInProgress = true;
    state.externalCheckToken += 1;
    elements.btnSave.disabled = true;
    if (elements.btnSaveAs) {
      elements.btnSaveAs.disabled = true;
    }

    try {
      if (overwriteOriginal) {
        const status = await getExternalModificationStatus(spec);
        if (state.currentSpec !== spec) {
          return;
        }
        if (status.changed) {
          const proceed = await promptExternalModificationOverwrite(spec.filePath);
          if (!proceed || state.currentSpec !== spec) {
            return;
          }
        }
      }

      await syncPreviewWithEditorBeforeSave();
      const content = state.editor ? state.editor.getValue() : '';
      const result = await api.saveSpec({
        content,
        suggestedName: spec.name,
        format: state.currentFormat,
        mode,
        saveToken: overwriteOriginal ? spec.saveToken : undefined,
      });
      if (!result || !result.ok) {
        showToast(
          t('toast.saveFailed', {
            error: (result && result.error) || t('toast.unknownError'),
          }),
        );
        return;
      }
      if (!result.canceled && result.filePath) {
        if (mode === 'saveAs' && result.saveToken) {
          state.currentSpec = {
            ...spec,
            kind: 'file',
            name: result.fileName || spec.name,
            tooltip: result.filePath,
            filePath: result.filePath,
            saveToken: result.saveToken,
          };
          updateSpecIndicator(state.currentSpec);
        }
        let savedModifiedAt = Number.isFinite(result.modifiedAt)
          ? result.modifiedAt
          : null;
        if (
          !Number.isFinite(savedModifiedAt) &&
          result.saveToken &&
          typeof api.getFileModifiedTime === 'function'
        ) {
          try {
            const timestamp = await api.getFileModifiedTime(result.saveToken);
            if (timestamp && timestamp.ok && Number.isFinite(timestamp.modifiedAt)) {
              savedModifiedAt = timestamp.modifiedAt;
            }
          } catch {
            savedModifiedAt = null;
          }
        }
        if (state.currentSpec) {
          state.currentSpec.modifiedAt = savedModifiedAt;
          syncFileModifiedTracking(state.currentSpec);
        }
        syncRememberedFilePath(state.currentSpec);
        if (typeof result.content === 'string') {
          const savedFormat = result.format === 'json' ? 'json' : 'yaml';
          const savedWithoutFormatChange =
            mode === 'save' &&
            savedFormat === state.currentFormat &&
            result.content === content;
          if (savedWithoutFormatChange) {
            // Keep the editor content, cursor, history and scroll position when
            // overwriting a file in the same format. Just clear the dirty state.
            state.lastAppliedContent = content;
            state.baselineContent = content;
            reportUnsavedChanges();
            if (
              !state.unsavedChanges &&
              state.editor &&
              state.editor.getValue() === content
            ) {
              setEditorStatus('ready', t('editor.status.ready'));
            }
          } else {
            setEditorContent(result.content, savedFormat);
          }
        }
        showToast(t('toast.saveSuccess', { path: result.filePath }), 2000, 'success');
      }
    } catch (error) {
      showToast(t('toast.saveFailed', { error: errorMessage(error) }));
    } finally {
      state.saveInProgress = false;
      elements.btnSave.disabled = false;
      if (elements.btnSaveAs) {
        elements.btnSaveAs.disabled = false;
      }
    }
  }

  function handleUrlSubmit(event) {
    event.preventDefault();
    const rawUrl = elements.urlInput.value.trim();

    if (!rawUrl) {
      showUrlError(t('dialog.url.error.empty'));
      return;
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      showUrlError(t('dialog.url.error.invalid'));
      return;
    }

    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      showUrlError(t('dialog.url.error.protocol'));
      return;
    }

    closeUrlDialog();
    renderSpec({
      kind: 'url',
      name: displayNameForUrl(parsedUrl),
      tooltip: parsedUrl.href,
      url: parsedUrl.href,
    });
  }

  function hasFilePayload(event) {
    const transfer = event.dataTransfer;
    if (!transfer) {
      return false;
    }

    if (transfer.types) {
      for (let index = 0; index < transfer.types.length; index += 1) {
        if (transfer.types[index] === 'Files') {
          return true;
        }
      }
    }

    if (transfer.items) {
      for (let index = 0; index < transfer.items.length; index += 1) {
        if (transfer.items[index].kind === 'file') {
          return true;
        }
      }
    }

    return false;
  }

  function hideDropOverlay() {
    state.dragDepth = 0;
    elements.dropOverlay.hidden = true;
  }

  function bindDragAndDrop() {
    window.addEventListener('dragenter', (event) => {
      if (!hasFilePayload(event)) {
        return;
      }
      event.preventDefault();
      state.dragDepth += 1;
      elements.dropOverlay.hidden = false;
    });

    window.addEventListener('dragover', (event) => {
      event.preventDefault();
      if (hasFilePayload(event) && event.dataTransfer) {
        event.dataTransfer.dropEffect = 'copy';
      }
    });

    window.addEventListener('dragleave', (event) => {
      if (!hasFilePayload(event) && state.dragDepth === 0) {
        return;
      }
      event.preventDefault();
      state.dragDepth = Math.max(0, state.dragDepth - 1);
      if (state.dragDepth === 0) {
        elements.dropOverlay.hidden = true;
      }
    });

    window.addEventListener('drop', (event) => {
      event.preventDefault();
      hideDropOverlay();

      const files = event.dataTransfer ? Array.from(event.dataTransfer.files || []) : [];
      if (files.length === 0) {
        return;
      }

      if (files.length > 1) {
        showToast(t('toast.multiFile'));
      }

      const filePath = api.getPathForFile(files[0]);
      void openDroppedFile(filePath);
    });
  }

  function bindEvents() {
    initEditor();
    initEditorResizer();

    window.addEventListener('focus', () => {
      void checkExternalModificationOnFocus();
    });

    window.addEventListener(
      'keydown',
      (event) => {
        if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) {
          return;
        }
        const key = typeof event.key === 'string' ? event.key.toLowerCase() : '';
        if (key === 'f') {
          event.preventDefault();
          openFindDialog();
        } else if (key === 'h') {
          event.preventDefault();
          openReplaceDialog();
        }
      },
      true,
    );

    elements.editorStatus.addEventListener('click', () => {
      if (elements.editorStatus.dataset.state !== 'modified') {
        return;
      }
      applyEditorChangesManually();
    });
    if (elements.btnJsonFormat) {
      elements.btnJsonFormat.addEventListener('click', () => {
        transformJsonEditorContent('format');
      });
    }
    if (elements.btnJsonMinify) {
      elements.btnJsonMinify.addEventListener('click', () => {
        transformJsonEditorContent('minify');
      });
    }
    if (elements.editorSearchInput) {
      elements.editorSearchInput.addEventListener('input', () => {
        scheduleSearch({ resetIndex: true });
      });
      elements.editorSearchInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          findSearchMatch(event.shiftKey ? -1 : 1);
        } else if (event.key === 'Escape') {
          event.preventDefault();
          closeSearchDialog({ restoreFocus: true });
        }
      });
    }
    if (elements.editorSearchReplace) {
      elements.editorSearchReplace.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          replaceSearchMatch(event.shiftKey);
        } else if (event.key === 'Escape') {
          event.preventDefault();
          closeSearchDialog({ restoreFocus: true });
        }
      });
    }
    if (elements.editorSearchReplaceOne) {
      elements.editorSearchReplaceOne.addEventListener('click', () => {
        replaceSearchMatch(false);
      });
    }
    if (elements.editorSearchReplaceAll) {
      elements.editorSearchReplaceAll.addEventListener('click', () => {
        replaceSearchMatch(true);
      });
    }
    if (elements.editorSearchCase) {
      elements.editorSearchCase.addEventListener('change', () => {
        scheduleSearch({ resetIndex: true });
      });
    }
    if (elements.editorSearchRegex) {
      elements.editorSearchRegex.addEventListener('change', () => {
        scheduleSearch({ resetIndex: true });
      });
    }
    if (elements.editorSearchPrev) {
      elements.editorSearchPrev.addEventListener('click', () => {
        findSearchMatch(-1);
      });
    }
    if (elements.editorSearchNext) {
      elements.editorSearchNext.addEventListener('click', () => {
        findSearchMatch(1);
      });
    }
    if (elements.editorSearchClose) {
      elements.editorSearchClose.addEventListener('click', () => {
        closeSearchDialog({ restoreFocus: true });
      });
    }

    elements.btnOpenFile.addEventListener('click', () => {
      void openLocalFile();
    });
    elements.btnOpenUrl.addEventListener('click', openUrlDialog);
    elements.btnSave.addEventListener('click', () => {
      void saveCurrentSpecification();
    });
    if (elements.btnSaveAs) {
      elements.btnSaveAs.addEventListener('click', () => {
        void saveCurrentSpecification({ saveAs: true });
      });
    }
    elements.btnDemo.addEventListener('click', toggleDemoMenu);
    elements.btnReload.addEventListener('click', () => {
      void reloadCurrentSpec();
    });
    if (elements.btnUpdate) {
      elements.btnUpdate.addEventListener('click', () => {
        if (!api) {
          return;
        }
        void api.openUpdateReleasePage();
      });
    }

    if (elements.demoDropdown) {
      elements.demoDropdown.addEventListener('click', (event) => {
        const item = event.target.closest('.demo-menu-item');
        if (!item) {
          return;
        }
        loadDemoSpec(item.dataset.demoId);
      });
      elements.demoDropdown.addEventListener('keydown', (event) => {
        const items = Array.from(elements.demoDropdown.querySelectorAll('.demo-menu-item'));
        if (items.length === 0) {
          return;
        }
        const currentIndex = items.indexOf(document.activeElement);
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          items[(currentIndex + 1 + items.length) % items.length].focus();
        } else if (event.key === 'ArrowUp') {
          event.preventDefault();
          items[(currentIndex - 1 + items.length) % items.length].focus();
        } else if (event.key === 'Home') {
          event.preventDefault();
          items[0].focus();
        } else if (event.key === 'End') {
          event.preventDefault();
          items[items.length - 1].focus();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          closeDemoMenu({ restoreFocus: true });
        } else if (event.key === 'Tab') {
          closeDemoMenu();
        }
      });
    }

    document.addEventListener('pointerdown', (event) => {
      if (!elements.demoDropdown || elements.demoDropdown.hidden) {
        return;
      }
      if (
        !elements.demoDropdown.contains(event.target) &&
        !(elements.btnDemo && elements.btnDemo.contains(event.target))
      ) {
        closeDemoMenu();
      }
    });

    document.addEventListener('keydown', (event) => {
      if (
        event.key === 'Escape' &&
        elements.demoDropdown &&
        !elements.demoDropdown.hidden
      ) {
        closeDemoMenu({ restoreFocus: true });
      }
    });

    elements.urlForm.addEventListener('submit', handleUrlSubmit);
    elements.urlCancel.addEventListener('click', closeUrlDialog);
    elements.urlInput.addEventListener('input', clearUrlError);
    elements.urlDialog.addEventListener('click', (event) => {
      if (event.target === elements.urlDialog) {
        closeUrlDialog();
      }
    });

    elements.toastClose.addEventListener('click', hideToast);

    bindDragAndDrop();
  }

  function bindDesktopEvents() {
    if (!api) {
      return;
    }

    api.onOpenSpec((spec) => {
      if (spec) {
        renderSpec(spec);
      }
    });

    api.onMenuAction((action) => {
      if (action === 'open-url') {
        openUrlDialog();
      } else if (action === 'save') {
        void saveCurrentSpecification();
      } else if (action === 'save-as') {
        void saveCurrentSpecification({ saveAs: true });
      } else if (action === 'toggle-editor') {
        toggleEditorVisibility();
      } else if (action === 'find') {
        openFindDialog();
      } else if (action === 'replace') {
        openReplaceDialog();
      } else if (action === 'reload') {
        void reloadCurrentSpec();
      } else if (action === 'sample') {
        loadSampleSpec();
      } else if (typeof action === 'string' && action.startsWith('demo:')) {
        loadDemoSpec(action.slice('demo:'.length));
      }
    });

    api.onSettingsChange((settings) => {
      applySettings(settings);
    });

    api.onUpdateAvailable((update) => {
      renderUpdateButton(update);
    });
  }

  async function init() {
    bindEvents();

    if (!api) {
      setLoading(false);
      showToast(t('toast.bootstrapUnavailable'));
      return;
    }

    if (state.initialized) {
      return;
    }
    state.initialized = true;
    bindDesktopEvents();

    try {
      const bootstrap = await api.getBootstrap();
      applyTranslations(bootstrap.locale, bootstrap.direction, bootstrap.translations);
      if (bootstrap.update) {
        renderUpdateButton(bootstrap.update);
      }
      state.sampleSpec = bootstrap.sampleSpec;
      state.demoSpecs = Array.isArray(bootstrap.demoSpecs)
        ? bootstrap.demoSpecs
        : bootstrap.sampleSpec
          ? [bootstrap.sampleSpec]
          : [];
      renderDemoMenu();
      applySettings(bootstrap.settings);

      if (bootstrap.startupNotice) {
        showToast(bootstrap.startupNotice, 9000);
      }

      if (bootstrap.initialSpec) {
        renderSpec(bootstrap.initialSpec);
        return;
      }

      const rememberedPath = state.settings.rememberLastFile
        ? readRememberedFilePath()
        : '';
      if (rememberedPath) {
        let rememberedSpec = null;
        try {
          const result = await api.openSpecPath(rememberedPath);
          if (result && result.ok && result.spec) {
            rememberedSpec = result.spec;
          }
        } catch {
          rememberedSpec = null;
        }
        if (rememberedSpec) {
          renderSpec(rememberedSpec);
          return;
        }
        clearRememberedFilePath();
      }

      const initialSpec = bootstrap.sampleSpec;
      if (!initialSpec) {
        setLoading(false);
        showToast(t('toast.noSpecAvailable'));
        return;
      }

      renderSpec(initialSpec);
    } catch (error) {
      setLoading(false);
      showToast(t('toast.initError', { error: errorMessage(error) }));
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      void init();
    });
  } else {
    void init();
  }
})();
