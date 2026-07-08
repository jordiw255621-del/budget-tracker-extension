import { Storage } from '../../lib/storage.js';
import { SUPPORTED_CURRENCIES } from '../../lib/currency.js';
import { instantiateTemplate } from '../../lib/templates.js';

export async function mount(root) {
  const [settings, fx] = await Promise.all([Storage.getSettings(), Storage.getFxData()]);

  root.innerHTML = `
    <div class="view-header">
      <div>
        <h1 class="view-title">Settings</h1>
        <p class="view-subtitle">Currency and your data.</p>
      </div>
    </div>

    <div class="grid grid-2">
      <div class="card panel">
        <div class="panel-title">Currency</div>
        <div class="field">
          <label>Entry currency <span class="optional">(what you record amounts in)</span></label>
          <select id="base-currency"></select>
        </div>
        <div class="field" style="margin-top:8px;">
          <label>Display currency <span class="optional">(what you see everywhere)</span></label>
          <select id="display-currency"></select>
        </div>
        <p style="font-size:11px; color:var(--text-muted); margin-top:8px;" id="fx-status"></p>
        <button class="btn btn-secondary btn-sm" id="refresh-fx-btn" style="margin-top:6px;">↻ Refresh exchange rates</button>
      </div>

      <div class="card panel">
        <div class="panel-title">Your data</div>
        <p style="font-size:12px; color:var(--text-secondary); margin-bottom:10px;">Everything is stored locally on this device (chrome.storage.local) — nothing is synced or sent anywhere except the exchange-rate lookups above.</p>
        <div class="toolbar">
          <button class="btn btn-secondary btn-sm" id="export-btn">Export data (JSON)</button>
          <button class="btn btn-danger btn-sm" id="reset-btn">Reset all data</button>
        </div>
      </div>
    </div>
  `;

  populateCurrencySelects(settings);
  renderFxStatus(fx);
  wireCurrencyControls(root);
  wireDataControls(root);
}

export function unmount() {}

function populateCurrencySelects(settings) {
  const baseSel = document.getElementById('base-currency');
  const dispSel = document.getElementById('display-currency');
  for (const sel of [baseSel, dispSel]) {
    sel.innerHTML = SUPPORTED_CURRENCIES.map((c) => `<option value="${c.code}">${c.code} — ${c.name}</option>`).join('');
  }
  baseSel.value = settings.baseCurrency;
  dispSel.value = settings.displayCurrency;
}

function renderFxStatus(fx) {
  const el = document.getElementById('fx-status');
  el.textContent = fx.lastFetch
    ? `Rates last updated ${new Date(fx.lastFetch).toLocaleString()} (base ${fx.base}, via ${fx.source || 'unknown'})`
    : 'No exchange rates fetched yet.';
}

function wireCurrencyControls(root) {
  const baseSel = document.getElementById('base-currency');
  const dispSel = document.getElementById('display-currency');
  baseSel.addEventListener('change', async () => {
    await Storage.setSettings({ baseCurrency: baseSel.value });
    await chrome.runtime.sendMessage({ type: 'REFRESH_FX_RATES' });
    renderFxStatus(await Storage.getFxData());
  });
  dispSel.addEventListener('change', async () => {
    await Storage.setSettings({ displayCurrency: dispSel.value });
  });
  document.getElementById('refresh-fx-btn').addEventListener('click', async (e) => {
    e.target.disabled = true;
    e.target.textContent = 'Refreshing…';
    await chrome.runtime.sendMessage({ type: 'REFRESH_FX_RATES' });
    renderFxStatus(await Storage.getFxData());
    e.target.disabled = false;
    e.target.textContent = '↻ Refresh exchange rates';
  });
}

function wireDataControls(root) {
  document.getElementById('export-btn').addEventListener('click', async () => {
    const data = await Storage.exportAll();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `budget-tracker-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById('reset-btn').addEventListener('click', async () => {
    if (!confirm('This permanently deletes ALL data: transactions and budget settings. This cannot be undone. Continue?')) return;
    if (!confirm('Are you absolutely sure? Consider exporting your data first.')) return;
    await Storage.wipeAll();
    await Storage.setBudget(instantiateTemplate('50-30-20'));
    location.reload();
  });
}
