// Test-only: emulates background.js's onInstalled defaults + on-demand
// refresh handlers, since a real MV3 service worker can't run inside a
// plain browser tab. Reuses the same lib/ modules as production.
import { Storage } from '../lib/storage.js';
import { instantiateTemplate } from '../lib/templates.js';
import { fetchFxRates } from '../lib/fx.js';

(async () => {
  const budget = await Storage.getBudget();
  if (!budget.categories) {
    await Storage.setBudget(instantiateTemplate(budget.templateId || '50-30-20'));
  }
})();

window.__shimRefreshFxRates = async () => {
  const settings = await Storage.getSettings();
  try {
    const { rates, source } = await fetchFxRates(settings.baseCurrency || 'USD');
    await Storage.setFxData({ base: settings.baseCurrency || 'USD', rates, lastFetch: Date.now(), source });
    return { ok: true, source };
  } catch (err) {
    console.warn('[shim] FX refresh failed:', err.message);
    return { ok: false, error: err.message };
  }
};
