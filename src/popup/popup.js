import {
  DEFAULT_SETTINGS,
  STORAGE_KEY,
  getHostFromUrl,
  isHostAllowlisted,
  normalizeHost,
} from '../shared/defaults.js';

const api = typeof globalThis.browser !== 'undefined' ? globalThis.browser : globalThis.chrome;

const els = {
  app: document.querySelector('.app'),
  subtitle: document.getElementById('status-subtitle'),
  toggleGlobal: document.getElementById('toggle-global'),
  currentHost: document.getElementById('current-host'),
  btnToggleSite: document.getElementById('btn-toggle-site'),
  statTotal: document.getElementById('stat-total'),
  statWheel: document.getElementById('stat-wheel'),
  statProgrammatic: document.getElementById('stat-programmatic'),
  statCss: document.getElementById('stat-css'),
  statKeyboard: document.getElementById('stat-keyboard'),
  reloadBanner: document.getElementById('reload-banner'),
  btnReload: document.getElementById('btn-reload'),
  optWheel: document.getElementById('opt-wheel'),
  optProgrammatic: document.getElementById('opt-programmatic'),
  optCss: document.getElementById('opt-css'),
  optKeyboard: document.getElementById('opt-keyboard'),
  optInteractive: document.getElementById('opt-interactive'),
  allowlistCount: document.getElementById('allowlist-count'),
  allowlistBody: document.getElementById('allowlist-body'),
};

let currentTab = null;
let currentHost = '';
let settings = { ...DEFAULT_SETTINGS };

function queryActiveTab() {
  return new Promise((resolve) => {
    const maybe = api.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      resolve(tabs && tabs[0] ? tabs[0] : null);
    });
    if (maybe && typeof maybe.then === 'function') {
      maybe.then((tabs) => resolve(tabs && tabs[0] ? tabs[0] : null)).catch(() => resolve(null));
    }
  });
}

function loadSettings() {
  return new Promise((resolve) => {
    const maybe = api.storage.local.get(STORAGE_KEY, (items) => {
      resolve({ ...DEFAULT_SETTINGS, ...((items && items[STORAGE_KEY]) || {}) });
    });
    if (maybe && typeof maybe.then === 'function') {
      maybe
        .then((items) => resolve({ ...DEFAULT_SETTINGS, ...((items && items[STORAGE_KEY]) || {}) }))
        .catch(() => resolve({ ...DEFAULT_SETTINGS }));
    }
  });
}

function saveSettings(next) {
  settings = { ...settings, ...next };
  return new Promise((resolve) => {
    const maybe = api.storage.local.set({ [STORAGE_KEY]: settings }, () => resolve());
    if (maybe && typeof maybe.then === 'function') {
      maybe.then(resolve).catch(resolve);
    }
  });
}

function getTabStats(tabId) {
  return new Promise((resolve) => {
    if (typeof tabId !== 'number') {
      resolve({ total: 0, wheel: 0, programmatic: 0, keyboard: 0, css: 0 });
      return;
    }
    const maybe = api.runtime.sendMessage({ type: 'DFWS_GET_TAB_STATS', tabId }, (res) => {
      resolve((res && res.stats) || { total: 0, wheel: 0, programmatic: 0, keyboard: 0, css: 0 });
    });
    if (maybe && typeof maybe.then === 'function') {
      maybe
        .then((res) => resolve((res && res.stats) || { total: 0, wheel: 0, programmatic: 0, keyboard: 0, css: 0 }))
        .catch(() => resolve({ total: 0, wheel: 0, programmatic: 0, keyboard: 0, css: 0 }));
    }
  });
}

function showReloadHint() {
  if (currentTab && typeof currentTab.id === 'number') {
    els.reloadBanner.classList.remove('hidden');
  }
}

function renderAllowlist() {
  const list = Array.isArray(settings.allowlist) ? settings.allowlist : [];
  els.allowlistCount.textContent = String(list.length);
  els.allowlistBody.innerHTML = '';

  if (list.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'allowlist-empty';
    empty.textContent = 'No sites allowlisted. All websites are protected.';
    els.allowlistBody.appendChild(empty);
    return;
  }

  for (const host of list) {
    const row = document.createElement('div');
    row.className = 'allowlist-item';

    const span = document.createElement('span');
    span.textContent = host;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-remove';
    btn.title = `Remove ${host}`;
    btn.textContent = '×';
    btn.addEventListener('click', async () => {
      const nextList = settings.allowlist.filter((h) => normalizeHost(h) !== normalizeHost(host));
      await saveSettings({ allowlist: nextList });
      render();
      if (normalizeHost(host) === currentHost) {
        showReloadHint();
      }
    });

    row.appendChild(span);
    row.appendChild(btn);
    els.allowlistBody.appendChild(row);
  }
}

function render() {
  const siteAllowlisted = Boolean(currentHost) && isHostAllowlisted(currentHost, settings.allowlist);
  const activeHere = settings.enabled && !siteAllowlisted;

  els.toggleGlobal.checked = settings.enabled;
  els.app.classList.toggle('is-paused', !settings.enabled);

  if (!settings.enabled) {
    els.subtitle.textContent = 'Paused globally';
  } else if (siteAllowlisted) {
    els.subtitle.textContent = 'Allowlisted on this site';
  } else {
    els.subtitle.textContent = 'Native scrolling protected';
  }

  if (currentHost) {
    els.currentHost.textContent = currentHost;
    els.btnToggleSite.disabled = !settings.enabled;
    els.btnToggleSite.textContent = activeHere ? 'Protected' : 'Allowlisted';
    els.btnToggleSite.classList.toggle('is-disabled', !activeHere);
  } else {
    els.currentHost.textContent = 'Browser page';
    els.btnToggleSite.disabled = true;
    els.btnToggleSite.textContent = 'N/A';
    els.btnToggleSite.classList.add('is-disabled');
  }

  els.optWheel.checked = settings.blockWheel;
  els.optProgrammatic.checked = settings.blockProgrammatic;
  els.optCss.checked = settings.blockCss;
  els.optKeyboard.checked = settings.blockKeyboard;
  els.optInteractive.checked = settings.respectInteractive;

  renderAllowlist();
}

function renderStats(stats) {
  els.statTotal.textContent = String(stats.total || 0);
  els.statWheel.textContent = String(stats.wheel || 0);
  els.statProgrammatic.textContent = String(stats.programmatic || 0);
  els.statCss.textContent = String(stats.css || 0);
  els.statKeyboard.textContent = String(stats.keyboard || 0);
}

async function init() {
  currentTab = await queryActiveTab();
  currentHost = currentTab && currentTab.url ? getHostFromUrl(currentTab.url) : '';
  settings = await loadSettings();
  const stats = await getTabStats(currentTab ? currentTab.id : null);

  render();
  renderStats(stats);

  els.toggleGlobal.addEventListener('change', async () => {
    await saveSettings({ enabled: els.toggleGlobal.checked });
    render();
    showReloadHint();
  });

  els.btnToggleSite.addEventListener('click', async () => {
    if (!currentHost) return;
    const isListed = isHostAllowlisted(currentHost, settings.allowlist);
    const nextList = isListed
      ? settings.allowlist.filter((h) => normalizeHost(h) !== currentHost)
      : [...settings.allowlist, currentHost];
    await saveSettings({ allowlist: nextList });
    render();
    showReloadHint();
  });

  const bindOption = (el, key) => {
    el.addEventListener('change', async () => {
      await saveSettings({ [key]: el.checked });
      showReloadHint();
    });
  };

  bindOption(els.optWheel, 'blockWheel');
  bindOption(els.optProgrammatic, 'blockProgrammatic');
  bindOption(els.optCss, 'blockCss');
  bindOption(els.optKeyboard, 'blockKeyboard');
  bindOption(els.optInteractive, 'respectInteractive');

  els.btnReload.addEventListener('click', () => {
    if (currentTab && typeof currentTab.id === 'number') {
      api.tabs.reload(currentTab.id);
      window.close();
    }
  });
}

init();
