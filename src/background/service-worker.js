import { DEFAULT_SETTINGS, STORAGE_KEY, getHostFromUrl, isHostAllowlisted } from '../shared/defaults.js';

const api = typeof globalThis.browser !== 'undefined' ? globalThis.browser : globalThis.chrome;

/** @type {Map<number, { total: number, wheel: number, programmatic: number, keyboard: number, css: number }>} */
const tabStats = new Map();

function emptyStats() {
  return { total: 0, wheel: 0, programmatic: 0, keyboard: 0, css: 0 };
}

async function getSettings() {
  try {
    const data = await new Promise((resolve) => {
      const maybePromise = api.storage.local.get(STORAGE_KEY, (items) => resolve(items || {}));
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(resolve).catch(() => resolve({}));
      }
    });
    return { ...DEFAULT_SETTINGS, ...(data[STORAGE_KEY] || {}) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

async function setBadge(tabId, text, color) {
  if (!api.action) return;
  try {
    await api.action.setBadgeText({ tabId, text });
    if (color) {
      await api.action.setBadgeBackgroundColor({ tabId, color });
    }
    if (typeof api.action.setBadgeTextColor === 'function') {
      await api.action.setBadgeTextColor({ tabId, color: '#ffffff' });
    }
  } catch {
    // Tab may have closed
  }
}

async function refreshTabBadge(tabId, tabUrl) {
  const settings = await getSettings();
  const host = getHostFromUrl(tabUrl || '');
  const disabled = !settings.enabled || (host && isHostAllowlisted(host, settings.allowlist));

  if (disabled) {
    await setBadge(tabId, 'OFF', '#52525b');
    return;
  }

  const stats = tabStats.get(tabId) || emptyStats();
  if (stats.total > 0) {
    const label = stats.total > 99 ? '99+' : String(stats.total);
    await setBadge(tabId, label, '#ef4444');
  } else {
    await setBadge(tabId, '', '#ef4444');
  }
}

async function refreshAllOpenTabs() {
  if (!api.tabs || typeof api.tabs.query !== 'function') return;
  try {
    const tabs = await new Promise((resolve) => {
      const maybePromise = api.tabs.query({}, (res) => resolve(res || []));
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(resolve).catch(() => resolve([]));
      }
    });
    for (const tab of tabs) {
      if (typeof tab.id === 'number') {
        refreshTabBadge(tab.id, tab.url);
      }
    }
  } catch {
    // Ignore
  }
}

// Initialize default settings on install
api.runtime.onInstalled.addListener(async () => {
  const current = await getSettings();
  api.storage.local.set({ [STORAGE_KEY]: current });
});

// Handle messages from content scripts and popup
api.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;

  if (message.type === 'DFWS_STATS_UPDATE') {
    const tabId = sender && sender.tab && typeof sender.tab.id === 'number' ? sender.tab.id : null;
    if (tabId === null) return false;

    const incoming = message.stats || emptyStats();
    const prev = tabStats.get(tabId) || emptyStats();

    // Top frame replaces; subframes merge only if higher
    const next = message.isTopFrame
      ? {
          total: incoming.total || 0,
          wheel: incoming.wheel || 0,
          programmatic: incoming.programmatic || 0,
          keyboard: incoming.keyboard || 0,
          css: incoming.css || 0,
        }
      : {
          total: Math.max(prev.total, incoming.total || 0),
          wheel: Math.max(prev.wheel, incoming.wheel || 0),
          programmatic: Math.max(prev.programmatic, incoming.programmatic || 0),
          keyboard: Math.max(prev.keyboard, incoming.keyboard || 0),
          css: Math.max(prev.css, incoming.css || 0),
        };

    tabStats.set(tabId, next);
    refreshTabBadge(tabId, sender.tab.url);
    return false;
  }

  if (message.type === 'DFWS_GET_TAB_STATS') {
    const tabId = message.tabId;
    const stats = typeof tabId === 'number' ? tabStats.get(tabId) || emptyStats() : emptyStats();
    sendResponse({ stats });
    return false;
  }

  return false;
});

// Reset stats on navigation
if (api.tabs && api.tabs.onUpdated) {
  api.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.status === 'loading') {
      tabStats.set(tabId, emptyStats());
      refreshTabBadge(tabId, tab.url || changeInfo.url);
    } else if (changeInfo.url) {
      refreshTabBadge(tabId, changeInfo.url);
    }
  });
}

if (api.tabs && api.tabs.onRemoved) {
  api.tabs.onRemoved.addListener((tabId) => {
    tabStats.delete(tabId);
  });
}

// Recompute badges when settings change
if (api.storage && api.storage.onChanged) {
  api.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' && changes[STORAGE_KEY]) {
      refreshAllOpenTabs();
    }
  });
}
