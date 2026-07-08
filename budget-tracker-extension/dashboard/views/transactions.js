import { Storage } from '../../lib/storage.js';
import { instantiateTemplate, INCOME_CATEGORY, UNCATEGORIZED } from '../../lib/templates.js';
import { formatMoney, convert } from '../../lib/currency.js';
import { renderBarChart, renderDonutChart, linkDonutLegend } from '../../lib/charts.js';
import {
  toISODate, parseISODate, startOfMonth, endOfMonth, addMonths, addDays, startOfWeek,
  isSameDay, formatMonthYear, formatShortDate, bucketPeriods, sumTransactions, foldIntoTopNPlusOther,
} from '../../lib/utils.js';
import { detectRecurring, monthlyRecurringTotal } from '../../lib/insights.js';
import { openModal, closeModal } from './modal.js';
import { openTransactionFlow } from './transaction-flow.js';

let unsub = null;
let state = {
  mode: 'list', // 'list' | 'calendar' | 'subscriptions'
  granularity: 'week', // 'week' | 'fortnight' | 'month'
  calendarMonth: startOfMonth(new Date()),
  filterCategory: 'all',
};

let cache = { settings: null, budget: null, transactions: [], fx: null };

export async function mount(root, ctx) {
  root.innerHTML = `
    <div class="view-header">
      <div>
        <h1 class="view-title">Transactions</h1>
        <p class="view-subtitle">Log expenses and income, and see spending laid out on a calendar.</p>
      </div>
      <button class="btn btn-primary" id="add-tx-btn">+ Add transaction</button>
    </div>
    <div class="card panel">
      <div class="toolbar">
        <div class="segmented" id="mode-toggle">
          <button data-mode="list" class="active">List</button>
          <button data-mode="calendar">Calendar</button>
          <button data-mode="subscriptions">Subscriptions</button>
        </div>
        <div class="spacer"></div>
        <select id="filter-category" class="field" style="padding:6px 10px; border:1px solid var(--border-strong); border-radius:var(--radius-sm); background:var(--surface-2);"></select>
      </div>
      <div id="tx-content" style="margin-top:14px;"></div>
    </div>
  `;

  await loadCache();
  populateCategoryFilter();
  renderContent(ctx);

  document.getElementById('add-tx-btn').addEventListener('click', () => openTransactionModal(ctx));
  document.querySelectorAll('#mode-toggle button').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.mode = btn.dataset.mode;
      document.querySelectorAll('#mode-toggle button').forEach((b) => b.classList.toggle('active', b === btn));
      renderContent(ctx);
    });
  });
  document.getElementById('filter-category').addEventListener('change', (e) => {
    state.filterCategory = e.target.value;
    renderContent(ctx);
  });

  unsub = Storage.onChange(async () => { await loadCache(); populateCategoryFilter(); renderContent(ctx); });
}

export function unmount() {
  unsub?.();
  unsub = null;
}

async function loadCache() {
  const [settings, budgetRaw, transactions, fx] = await Promise.all([
    Storage.getSettings(), Storage.getBudget(), Storage.getTransactions(), Storage.getFxData(),
  ]);
  cache.settings = settings;
  cache.budget = budgetRaw.categories ? budgetRaw : { ...budgetRaw, ...instantiateTemplate(budgetRaw.templateId) };
  cache.transactions = transactions;
  cache.fx = fx;
}

function disp(amount) {
  const { settings, fx } = cache;
  return formatMoney(convert(amount, settings.baseCurrency, settings.displayCurrency, fx.base, fx.rates), settings.displayCurrency);
}

function categoryName(id) {
  if (id === INCOME_CATEGORY.id) return INCOME_CATEGORY.name;
  return cache.budget.categories.find((c) => c.id === id)?.name || UNCATEGORIZED.name;
}

function populateCategoryFilter() {
  const select = document.getElementById('filter-category');
  const prev = select.value || 'all';
  select.innerHTML = '<option value="all">All categories</option>';
  const incomeOpt = document.createElement('option');
  incomeOpt.value = INCOME_CATEGORY.id;
  incomeOpt.textContent = INCOME_CATEGORY.name;
  select.appendChild(incomeOpt);
  for (const cat of cache.budget.categories) {
    const opt = document.createElement('option');
    opt.value = cat.id;
    opt.textContent = cat.name;
    select.appendChild(opt);
  }
  select.value = [...select.options].some((o) => o.value === prev) ? prev : 'all';
  state.filterCategory = select.value;
}

function filteredTransactions() {
  if (state.filterCategory === 'all') return cache.transactions;
  return cache.transactions.filter((t) => t.categoryId === state.filterCategory);
}

function renderContent(ctx) {
  const container = document.getElementById('tx-content');
  const filterSelect = document.getElementById('filter-category');
  filterSelect.style.display = state.mode === 'subscriptions' ? 'none' : '';
  if (state.mode === 'list') renderList(container, ctx);
  else if (state.mode === 'calendar') renderCalendar(container, ctx);
  else renderSubscriptions(container);
}

function renderSubscriptions(container) {
  const recurring = detectRecurring(cache.transactions);
  if (recurring.length === 0) {
    container.innerHTML = '<div class="empty-state"><div class="empty-state-icon">🔁</div><div>No recurring charges detected yet — they show up once a category and amount repeat across 2+ months</div></div>';
    return;
  }

  const monthlyTotal = monthlyRecurringTotal(recurring);
  const today = new Date();

  const dayColumns = [];
  for (let i = 0; i < 7; i++) {
    const day = addDays(today, i);
    const dayItems = recurring.filter((r) => isSameDay(r.nextEstimate, day));
    dayColumns.push({ day, items: dayItems });
  }

  const stripHtml = dayColumns.map((col) => `
    <div class="subscription-day">
      <div class="subscription-day-label">${col.day.toLocaleDateString(undefined, { weekday: 'short' })}<br>${col.day.getDate()}</div>
      ${col.items.length === 0
        ? '<div class="subscription-day-empty">—</div>'
        : col.items.map((item) => `<div class="subscription-day-item" title="${item.label || categoryName(item.categoryId)}">${disp(item.amount)}</div>`).join('')}
    </div>
  `).join('');

  const rows = recurring.map((r) => `
    <tr>
      <td>
        <div style="font-weight:700;">${r.label || categoryName(r.categoryId)}</div>
        <div style="font-size:11px; color:var(--text-muted);">${categoryName(r.categoryId)}</div>
      </td>
      <td style="text-align:center; color:var(--text-muted);">${r.months} months</td>
      <td style="text-align:center; color:var(--text-muted);">${formatShortDate(r.lastDate)}</td>
      <td style="text-align:center; color:var(--text-muted);">~${formatShortDate(r.nextEstimate)}</td>
      <td style="text-align:right; font-weight:700;">${disp(r.amount)}/mo</td>
    </tr>
  `).join('');

  container.innerHTML = `
    <div class="grid grid-2" style="margin-bottom:18px;">
      <div class="card stat-card" style="padding:14px;">
        <span class="stat-card-label">Detected recurring</span>
        <span class="stat-card-value">${recurring.length}</span>
      </div>
      <div class="card stat-card" style="padding:14px;">
        <span class="stat-card-label">Est. monthly total</span>
        <span class="stat-card-value">${disp(monthlyTotal)}</span>
      </div>
    </div>
    <div class="panel-title">Upcoming this week</div>
    <div class="subscription-strip">${stripHtml}</div>
    <div class="panel-title" style="margin-top:20px;">All recurring charges</div>
    <table class="table">
      <thead><tr><th>Charge</th><th style="text-align:center;">Seen</th><th style="text-align:center;">Last</th><th style="text-align:center;">Next (est.)</th><th style="text-align:right;">Amount</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  `;
}

function renderList(container, ctx) {
  const list = [...filteredTransactions()].sort((a, b) => parseISODate(b.date) - parseISODate(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
  if (list.length === 0) {
    container.innerHTML = '<div class="empty-state"><div class="empty-state-icon">🧾</div><div>No transactions match this filter</div></div>';
    return;
  }
  const rows = list.map((tx) => {
    const sign = tx.type === 'income' ? '+' : '−';
    const color = tx.type === 'income' ? 'var(--status-good)' : 'var(--text-primary)';
    return `<tr data-id="${tx.id}">
      <td>${parseISODate(tx.date).toLocaleDateString()}</td>
      <td>${categoryName(tx.categoryId)}</td>
      <td class="cell-note" style="color:var(--text-muted)" title="${tx.note ? tx.note.replace(/"/g, '&quot;') : ''}">${tx.note || '—'}</td>
      <td style="text-align:right; color:${color}; font-weight:700;">${sign}${disp(Math.abs(tx.amount))}</td>
      <td>
        <div class="row-actions">
          <button class="btn btn-ghost btn-icon edit-btn" title="Edit">✎</button>
          <button class="btn btn-danger btn-icon delete-btn" title="Delete">🗑</button>
        </div>
      </td>
    </tr>`;
  }).join('');

  container.innerHTML = `<table class="table">
    <thead><tr><th>Date</th><th>Category</th><th>Note</th><th style="text-align:right;">Amount</th><th></th></tr></thead>
    <tbody>${rows}</tbody>
  </table>`;

  container.querySelectorAll('tr[data-id]').forEach((row) => {
    const id = row.dataset.id;
    const tx = list.find((t) => t.id === id);
    row.querySelector('.edit-btn').addEventListener('click', () => openTransactionModal(ctx, tx));
    row.querySelector('.delete-btn').addEventListener('click', async () => {
      if (confirm('Delete this transaction?')) await Storage.deleteTransaction(id);
    });
  });
}

function renderCalendar(container, ctx) {
  const month = state.calendarMonth;
  const start = startOfMonth(month);
  const end = endOfMonth(month);
  const gridStart = startOfWeek(start, 1);
  const totalCells = Math.ceil((Math.round((end - gridStart) / 86400000) + 1) / 7) * 7;

  const dailyTotals = {};
  for (const tx of filteredTransactions()) {
    if (tx.type !== 'expense') continue;
    const iso = toISODate(tx.date);
    dailyTotals[iso] = (dailyTotals[iso] || 0) + tx.amount;
  }
  const maxDay = Math.max(1, ...Object.values(dailyTotals));

  const dowLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  let cellsHtml = dowLabels.map((d) => `<div class="calendar-dow">${d}</div>`).join('');
  for (let i = 0; i < totalCells; i++) {
    const day = addDays(gridStart, i);
    const iso = toISODate(day);
    const outside = day < start || day > end;
    const amount = dailyTotals[iso] || 0;
    const intensity = amount > 0 ? Math.min(85, 12 + (amount / maxDay) * 73) : 0;
    const bg = amount > 0 ? `color-mix(in srgb, var(--series-1) ${intensity.toFixed(0)}%, var(--surface-1))` : 'var(--surface-1)';
    cellsHtml += `<div class="calendar-cell ${outside ? 'outside' : ''} ${isSameDay(day, new Date()) ? 'today' : ''}" data-date="${iso}" style="background:${bg}">
      <span class="calendar-cell-date">${day.getDate()}</span>
      ${amount > 0 ? `<span class="calendar-cell-amount">${disp(amount)}</span>` : ''}
    </div>`;
  }

  container.innerHTML = `
    <div class="calendar-nav" style="margin-bottom:10px;">
      <button class="btn btn-ghost btn-icon" id="cal-prev">←</button>
      <strong>${formatMonthYear(month)}</strong>
      <button class="btn btn-ghost btn-icon" id="cal-next">→</button>
      <div class="spacer"></div>
      <div class="segmented" id="granularity-toggle">
        <button data-g="week" class="${state.granularity === 'week' ? 'active' : ''}">Week</button>
        <button data-g="fortnight" class="${state.granularity === 'fortnight' ? 'active' : ''}">Fortnight</button>
        <button data-g="month" class="${state.granularity === 'month' ? 'active' : ''}">Month</button>
      </div>
    </div>
    <div class="calendar-grid">${cellsHtml}</div>
    <div class="grid grid-2" style="margin-top:20px;">
      <div class="panel" style="padding:0;">
        <div class="panel-title">Spend by ${state.granularity}</div>
        <div id="period-bars"></div>
      </div>
      <div class="panel" style="padding:0;">
        <div class="panel-title">Category breakdown this month</div>
        <div id="period-donut" style="display:flex; gap:16px; align-items:center; flex-wrap:wrap;"></div>
      </div>
    </div>
  `;

  document.getElementById('cal-prev').addEventListener('click', () => { state.calendarMonth = addMonths(month, -1); renderCalendar(container, ctx); });
  document.getElementById('cal-next').addEventListener('click', () => { state.calendarMonth = addMonths(month, 1); renderCalendar(container, ctx); });
  document.querySelectorAll('#granularity-toggle button').forEach((btn) => {
    btn.addEventListener('click', () => { state.granularity = btn.dataset.g; renderCalendar(container, ctx); });
  });
  container.querySelectorAll('.calendar-cell[data-date]').forEach((cell) => {
    cell.addEventListener('click', () => {
      const iso = cell.dataset.date;
      const dayTx = filteredTransactions().filter((t) => toISODate(t.date) === iso);
      if (dayTx.length > 0) openDayDetail(iso, dayTx, ctx);
      else openTransactionModal(ctx, null, iso);
    });
  });

  renderPeriodBars(document.getElementById('period-bars'), month);
  renderPeriodDonut(document.getElementById('period-donut'), start, end);
}

function renderPeriodBars(container, month) {
  const buckets = bucketPeriods(month, state.granularity);
  const bars = buckets.map((b) => ({
    label: b.label.replace('Week ', 'W').replace('Fortnight ', 'F'),
    value: sumTransactions(filteredTransactions(), { type: 'expense', from: b.start, to: b.end }),
    color: 'var(--series-1)',
  }));
  renderBarChart(container, bars, { formatValue: disp });
}

function renderPeriodDonut(container, start, end) {
  const byCategory = {};
  for (const tx of filteredTransactions()) {
    if (tx.type !== 'expense') continue;
    const d = parseISODate(tx.date);
    if (d < start || d > end) continue;
    byCategory[tx.categoryId] = (byCategory[tx.categoryId] || 0) + tx.amount;
  }
  const items = Object.entries(byCategory).map(([categoryId, value]) => ({ categoryId, label: categoryName(categoryId), value }));
  if (items.length === 0) {
    container.innerHTML = '<div class="empty-state"><div class="empty-state-icon">📊</div><div>No expenses this month</div></div>';
    return;
  }
  const folded = foldIntoTopNPlusOther(items, 8).map((item, i) => ({ ...item, color: `var(--series-${(i % 8) + 1})` }));
  const total = folded.reduce((s, i) => s + i.value, 0);
  container.innerHTML = '';
  const chartWrap = document.createElement('div');
  renderDonutChart(chartWrap, folded, { size: 130, thickness: 20, centerLabel: disp(total) });
  const legend = document.createElement('div');
  legend.className = 'legend';
  legend.style.flex = '1';
  legend.style.minWidth = '140px';
  for (const item of folded) {
    const row = document.createElement('div');
    row.className = 'legend-item';
    row.dataset.legendLabel = item.label;
    row.innerHTML = `<span class="legend-swatch" style="background:${item.color}"></span><span class="legend-label">${item.label}</span><span class="legend-value">${disp(item.value)}</span>`;
    legend.appendChild(row);
  }
  container.append(chartWrap, legend);
  linkDonutLegend(chartWrap, legend);
}

function openDayDetail(iso, dayTx, ctx) {
  const rows = dayTx.map((tx) => {
    const sign = tx.type === 'income' ? '+' : '−';
    const color = tx.type === 'income' ? 'var(--status-good)' : 'var(--text-primary)';
    return `<tr data-id="${tx.id}"><td>${categoryName(tx.categoryId)}</td><td class="cell-note" style="color:var(--text-muted)" title="${tx.note ? tx.note.replace(/"/g, '&quot;') : ''}">${tx.note || '—'}</td>
      <td style="text-align:right; color:${color}; font-weight:700;">${sign}${disp(Math.abs(tx.amount))}</td>
      <td><button class="btn btn-ghost btn-icon edit-btn">✎</button></td></tr>`;
  }).join('');

  const body = document.createElement('div');
  body.innerHTML = `<table class="table"><tbody>${rows}</tbody></table>
    <button class="btn btn-secondary btn-block" id="add-for-day" style="margin-top:12px;">+ Add transaction for this day</button>`;

  const handle = openModal({
    title: new Date(iso).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }),
    body,
  });

  body.querySelectorAll('tr[data-id]').forEach((row) => {
    const tx = dayTx.find((t) => t.id === row.dataset.id);
    row.querySelector('.edit-btn').addEventListener('click', () => { handle.close(); openTransactionModal(ctx, tx); });
  });
  body.querySelector('#add-for-day').addEventListener('click', () => { handle.close(); openTransactionModal(ctx, null, iso); });
}

function openTransactionModal(ctx, existing = null, presetDate = null) {
  openTransactionFlow({ cache, disp, existing, presetDate });
}
