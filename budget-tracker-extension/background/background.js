import { Storage } from '../lib/storage.js';
import { instantiateTemplate } from '../lib/templates.js';
import { fetchFxRates } from '../lib/fx.js';

const FX_ALARM = 'daily-fx-fetch';
const DAY_MS = 24 * 60 * 60 * 1000;

chrome.runtime.onInstalled.addListener(async () => {
  const budget = await Storage.getBudget();
  if (!budget.categories) {
    const instantiated = instantiateTemplate(budget.templateId || '50-30-20');
    await Storage.setBudget(instantiated);
  }

  chrome.alarms.create(FX_ALARM, { periodInMinutes: 24 * 60 });

  // Kick off an initial fetch so rates aren't empty on first install.
  refreshFxRates();
});

chrome.runtime.onStartup.addListener(async () => {
  const fx = await Storage.getFxData();
  if (!fx.lastFetch || Date.now() - fx.lastFetch > DAY_MS) refreshFxRates();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === FX_ALARM) refreshFxRates();
});

async function refreshFxRates() {
  const settings = await Storage.getSettings();
  try {
    const { rates, source } = await fetchFxRates(settings.baseCurrency || 'USD');
    await Storage.setFxData({ base: settings.baseCurrency || 'USD', rates, lastFetch: Date.now(), source });
    return { ok: true, source };
  } catch (err) {
    console.warn('[background] FX refresh failed:', err.message);
    return { ok: false, error: err.message };
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'REFRESH_FX_RATES') {
    refreshFxRates().then(sendResponse);
    return true;
  }
  return false;
});
