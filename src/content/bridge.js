/**
 * Don't Fuck With Scroll — Isolated World Bridge
 * Syncs extension settings to the main-world script and forwards block stats
 * to the background worker for the toolbar badge & popup.
 */
(() => {
  'use strict';

  const api = typeof globalThis.browser !== 'undefined' ? globalThis.browser : globalThis.chrome;
  if (!api || !api.storage) return;

  const STORAGE_KEY = 'dfws_settings_v1';
  const EVENT_CONFIG = 'dfws:config';
  const EVENT_STATS = 'dfws:stats';
  const EVENT_READY = 'dfws:ready';

  const DEFAULT_SETTINGS = {
    enabled: true,
    blockWheel: true,
    blockProgrammatic: true,
    blockCss: true,
    blockKeyboard: true,
    respectInteractive: true,
    allowlist: [],
  };

  function normalizeHost(host) {
    return String(host || '')
      .trim()
      .toLowerCase()
      .replace(/^www\./, '');
  }

  function getCurrentHost() {
    if (window.location.protocol === 'file:') return 'local-file';
    return normalizeHost(window.location.hostname);
  }

  function computeEffectiveConfig(settings) {
    const merged = { ...DEFAULT_SETTINGS, ...(settings || {}) };
    const host = getCurrentHost();
    const allowlist = Array.isArray(merged.allowlist) ? merged.allowlist : [];
    const isAllowlisted = Boolean(host) && allowlist.some((h) => normalizeHost(h) === host);

    return {
      enabled: Boolean(merged.enabled) && !isAllowlisted,
      blockWheel: Boolean(merged.blockWheel),
      blockProgrammatic: Boolean(merged.blockProgrammatic),
      blockCss: Boolean(merged.blockCss),
      blockKeyboard: Boolean(merged.blockKeyboard),
      respectInteractive: Boolean(merged.respectInteractive),
    };
  }

  function pushConfigToMainWorld(settings) {
    const effective = computeEffectiveConfig(settings);
    try {
      document.dispatchEvent(
        new CustomEvent(EVENT_CONFIG, {
          detail: JSON.stringify(effective),
        })
      );
    } catch {
      // Ignore
    }
  }

  function loadAndPushSettings() {
    try {
      const result = api.storage.local.get(STORAGE_KEY, (items) => {
        if (api.runtime && api.runtime.lastError) return;
        pushConfigToMainWorld(items ? items[STORAGE_KEY] : null);
      });
      // Handle Promise-returning browser.storage (Firefox/Safari)
      if (result && typeof result.then === 'function') {
        result
          .then((items) => pushConfigToMainWorld(items ? items[STORAGE_KEY] : null))
          .catch(() => {});
      }
    } catch {
      // Ignore
    }
  }

  // Forward blocked stats from main-world to background script (top frame or aggregated)
  document.addEventListener(EVENT_STATS, (event) => {
    try {
      const stats = typeof event.detail === 'string' ? JSON.parse(event.detail) : event.detail;
      if (!stats || typeof stats.total !== 'number') return;
      const res = api.runtime.sendMessage({
        type: 'DFWS_STATS_UPDATE',
        stats,
        isTopFrame: window.top === window,
      });
      if (res && typeof res.catch === 'function') {
        res.catch(() => {});
      }
    } catch {
      // Ignore when extension context is invalidated
    }
  });

  // Re-send config if main-world loads after bridge
  document.addEventListener(EVENT_READY, () => {
    loadAndPushSettings();
  });

  // Listen for live setting changes from popup
  api.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' && changes[STORAGE_KEY]) {
      pushConfigToMainWorld(changes[STORAGE_KEY].newValue);
    }
  });

  // Initial sync
  loadAndPushSettings();
})();
