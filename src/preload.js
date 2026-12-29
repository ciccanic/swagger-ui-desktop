'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('swaggerDesktop', {
  getBootstrap: () => ipcRenderer.invoke('app:bootstrap'),
  chooseSpecFile: () => ipcRenderer.invoke('spec:choose-file'),
  openSpecPath: (filePath) => ipcRenderer.invoke('spec:open-path', filePath),
  readSpec: (url) => ipcRenderer.invoke('spec:read', url),
  prepareLiveSpec: (payload) => ipcRenderer.invoke('spec:prepare-live', payload),
  locateOperation: (payload) => ipcRenderer.invoke('spec:locate-operation', payload),
  locateSchema: (payload) => ipcRenderer.invoke('spec:locate-schema', payload),
  getFileModifiedTime: (saveToken) =>
    ipcRenderer.invoke('spec:file-modified-time', saveToken),
  saveSpec: (payload) => ipcRenderer.invoke('spec:save', payload),
  openUpdateReleasePage: () => ipcRenderer.invoke('update:open-release'),
  setUnsavedChanges: (value) => ipcRenderer.send('editor:unsaved-changes', Boolean(value)),
  getPathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return '';
    }
  },
  onOpenSpec: (callback) => {
    if (typeof callback !== 'function') {
      return () => {};
    }
    const listener = (_event, spec) => callback(spec);
    ipcRenderer.on('spec:open', listener);
    return () => ipcRenderer.removeListener('spec:open', listener);
  },
  onMenuAction: (callback) => {
    if (typeof callback !== 'function') {
      return () => {};
    }
    const listener = (_event, action) => callback(action);
    ipcRenderer.on('menu:action', listener);
    return () => ipcRenderer.removeListener('menu:action', listener);
  },
  onSettingsChange: (callback) => {
    if (typeof callback !== 'function') {
      return () => {};
    }
    const listener = (_event, settings) => callback(settings);
    ipcRenderer.on('settings:change', listener);
    return () => ipcRenderer.removeListener('settings:change', listener);
  },
  onUpdateAvailable: (callback) => {
    if (typeof callback !== 'function') {
      return () => {};
    }
    const listener = (_event, update) => callback(update);
    ipcRenderer.on('update:available', listener);
    return () => ipcRenderer.removeListener('update:available', listener);
  },
});
