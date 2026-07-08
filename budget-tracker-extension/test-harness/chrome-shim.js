// Test-only shim so dashboard.js/popup.js (real production modules) can run
// in a plain browser tab for UI testing outside a packaged Chrome extension.
// Never shipped — not referenced by manifest.json.
(function () {
  const LS_KEY = '__budget_ext_shim_storage__';
  const listeners = [];

  function readAll() {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}'); } catch { return {}; }
  }
  function writeAll(obj) {
    localStorage.setItem(LS_KEY, JSON.stringify(obj));
  }

  const storageLocal = {
    async get(keys) {
      const all = readAll();
      if (keys == null) return all;
      if (typeof keys === 'string') return { [keys]: all[keys] };
      if (Array.isArray(keys)) {
        const out = {};
        for (const k of keys) out[k] = all[k];
        return out;
      }
      return all;
    },
    async set(obj) {
      const all = readAll();
      const changes = {};
      for (const [k, v] of Object.entries(obj)) {
        changes[k] = { oldValue: all[k], newValue: v };
        all[k] = v;
      }
      writeAll(all);
      listeners.forEach((fn) => fn(changes, 'local'));
    },
    async remove(key) {
      const all = readAll();
      const keys = Array.isArray(key) ? key : [key];
      const changes = {};
      for (const k of keys) { changes[k] = { oldValue: all[k], newValue: undefined }; delete all[k]; }
      writeAll(all);
      listeners.forEach((fn) => fn(changes, 'local'));
    },
    async clear() {
      const all = readAll();
      const changes = {};
      for (const k of Object.keys(all)) changes[k] = { oldValue: all[k], newValue: undefined };
      writeAll({});
      listeners.forEach((fn) => fn(changes, 'local'));
    },
  };

  window.chrome = {
    storage: {
      local: storageLocal,
      onChanged: {
        addListener(fn) { listeners.push(fn); },
        removeListener(fn) {
          const i = listeners.indexOf(fn);
          if (i >= 0) listeners.splice(i, 1);
        },
      },
    },
    runtime: {
      getURL(path) { return new URL(path, location.origin + location.pathname.replace(/[^/]*$/, '')).href.replace(location.origin, '').replace(/^\/test-harness\//, '/'); },
      sendMessage: async (message) => {
        console.log('[shim] chrome.runtime.sendMessage', message);
        if (message?.type === 'REFRESH_MARKET_DATA') {
          return window.__shimRefreshMarketData ? await window.__shimRefreshMarketData() : { skipped: true, reason: 'shim-noop' };
        }
        if (message?.type === 'REFRESH_FX_RATES') {
          return window.__shimRefreshFxRates ? await window.__shimRefreshFxRates() : { ok: false };
        }
        return {};
      },
      onMessage: { addListener() {} },
      onInstalled: { addListener() {} },
      onStartup: { addListener() {} },
    },
    tabs: {
      async query() { return []; },
      async create({ url }) { window.open(url, '_blank'); return { id: -1 }; },
      async update(id, { url }) { window.location.href = url; },
    },
    alarms: {
      create() {},
      onAlarm: { addListener() {} },
    },
    action: { setBadgeText() {}, setBadgeBackgroundColor() {} },
  };

  console.log('[shim] chrome.* APIs mocked for browser-based UI testing');
})();
