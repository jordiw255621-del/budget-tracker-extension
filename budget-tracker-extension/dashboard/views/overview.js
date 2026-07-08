import { Storage } from '../../lib/storage.js';
import { instantiateTemplate, INCOME_CATEGORY } from '../../lib/templates.js';
import { formatMoney, convert } from '../../lib/currency.js';
import { renderDonutChart, renderBarChart, linkDonutLegend, renderMoneyFlow } from '../../lib/charts.js';
import {
  startOfMonth, endOfMonth, sumTransactions, foldIntoTopNPlusOther, parseISODate,
} from '../../lib/utils.js';
import { computeWeeklyRecap, computeFinancialHealth } from '../../lib/insights.js';
import { openTransactionFlow } from './transaction-flow.js';

let unsub = null;
let cache = { settings: null, budget: null, transactions: [], fx: null };

function disp(amount) {
  const { settings, fx } = cache;
  return formatMoney(convert(amount, settings.baseCurrency, settings.displayCurrency, fx.base, fx.rates), settings.displayCurrency);
}

export async function mount(root, { navigate }) {
  root.innerHTML = `
    <div class="view-header">
      <div>
        <h1 class="view-title">Overview</h1>
        <p class="view-subtitle">Your finances at a glance for ${new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(new Date())}</p>
      </div>
      <button class="btn btn-primary" id="overview-add-tx-btn">+ Add transaction</button>
    </div>
    <div class="grid grid-3" id="stat-cards"></div>
    <div class="card panel" style="margin-top:16px">
      <div class="panel-title">Where your money went</div>
      <div id="overview-flow"></div>
    </div>
    <div class="grid grid-2" style="margin-top:16px">
      <div class="card panel">
        <div class="panel-title">Spending by category</div>
        <div id="overview-donut" style="display:flex; gap:20px; align-items:center; flex-wrap:wrap;"></div>
      </div>
      <div class="card panel">
        <div class="panel-title">Budget vs actual by group</div>
        <div id="overview-bars"></div>
      </div>
    </div>
    <div class="grid grid-2" style="margin-top:16px">
      <div class="card panel">
        <div class="panel-title">Weekly recap</div>
        <div id="overview-recap"></div>
      </div>
      <div class="card panel">
        <div class="panel-title">Financial health</div>
        <div id="overview-health"></div>
      </div>
    </div>
    <div class="card panel" style="margin-top:16px">
      <div class="panel-title">Recent transactions</div>
      <div id="overview-recent"></div>
    </div>
  `;

  document.getElementById('overview-add-tx-btn').addEventListener('click', () => {
    openTransactionFlow({ cache, disp });
  });

  await render(navigate);
  unsub = Storage.onChange(() => render(navigate));
}

export function unmount() {
  unsub?.();
  unsub = null;
}

async function render(navigate) {
  const [settings, budgetRaw, transactionsList, fx] = await Promise.all([
    Storage.getSettings(),
    Storage.getBudget(),
    Storage.getTransactions(),
    Storage.getFxData(),
  ]);
  const budget = budgetRaw.categories ? budgetRaw : { ...budgetRaw, ...instantiateTemplate(budgetRaw.templateId) };
  cache = { settings, budget, transactions: transactionsList, fx };

  const now = new Date();
  const monthStart = startOfMonth(now);
  // Use the full calendar month as the upper bound, not "now" — a transaction
  // dated anywhere in the current month (before OR after today) should count
  // towards this month's totals. Capping at "now" silently dropped anything
  // dated later in the month than today.
  const monthEnd = endOfMonth(now);
  const monthSpend = sumTransactions(transactionsList, { type: 'expense', from: monthStart, to: monthEnd });
  const monthIncome = sumTransactions(transactionsList, { type: 'income', from: monthStart, to: monthEnd }) || budget.monthlyIncome || 0;
  const netThisMonth = monthIncome - monthSpend;

  renderStatCards(document.getElementById('stat-cards'), { disp, monthSpend, monthIncome, netThisMonth });
  renderMoneyFlowCard(document.getElementById('overview-flow'), transactionsList, budget, monthStart, monthEnd, monthIncome, disp);
  renderCategoryDonut(document.getElementById('overview-donut'), transactionsList, budget, monthStart, monthEnd, disp);
  renderGroupBars(document.getElementById('overview-bars'), transactionsList, budget, monthStart, monthEnd, monthIncome, disp);
  renderWeeklyRecap(document.getElementById('overview-recap'), transactionsList, budget, disp);
  renderFinancialHealth(document.getElementById('overview-health'), transactionsList, disp);
  renderRecentTransactions(document.getElementById('overview-recent'), transactionsList, budget, disp, navigate);
}

function renderMoneyFlowCard(container, transactionsList, budget, from, to, monthIncome, disp) {
  if (monthIncome <= 0) {
    container.innerHTML = '<div class="empty-state"><div class="empty-state-icon">🌊</div><div>Add income or a monthly budget figure to see your money flow</div></div>';
    return;
  }

  const spendByGroup = {};
  for (const tx of transactionsList) {
    if (tx.type !== 'expense') continue;
    const d = parseISODate(tx.date);
    if (d < from || d > to) continue;
    const cat = budget.categories.find((c) => c.id === tx.categoryId);
    const groupId = cat?.groupId || 'general';
    spendByGroup[groupId] = (spendByGroup[groupId] || 0) + tx.amount;
  }

  const targets = (budget.groups || []).map((g) => ({
    label: g.name,
    value: spendByGroup[g.id] || 0,
    valueLabel: disp(spendByGroup[g.id] || 0),
    color: g.color,
  }));

  const totalSpend = Object.values(spendByGroup).reduce((s, v) => s + v, 0);
  const remaining = monthIncome - totalSpend;
  if (remaining > 0) {
    targets.push({ label: 'Remaining', value: remaining, valueLabel: disp(remaining), color: 'var(--status-good)' });
  }

  renderMoneyFlow(container, { targets }, { height: Math.max(180, targets.length * 46) });
}

function renderWeeklyRecap(container, transactionsList, budget, disp) {
  const recap = computeWeeklyRecap(transactionsList);
  if (!recap.hasData) {
    container.innerHTML = '<div class="empty-state"><div class="empty-state-icon">📅</div><div>Not enough data yet — add a few transactions to see your weekly recap</div></div>';
    return;
  }

  const categoryName = (id) => budget.categories.find((c) => c.id === id)?.name || 'Uncategorized';
  const lines = [];

  const changeText = recap.pctChange === null
    ? ''
    : `, ${recap.pctChange >= 0 ? 'up' : 'down'} ${Math.abs(recap.pctChange).toFixed(0)}% from last week`;
  lines.push(`You spent <strong>${disp(recap.thisWeekTotal)}</strong> this week${changeText}.`);

  if (recap.topCategory) {
    lines.push(`<strong>${categoryName(recap.topCategory.categoryId)}</strong> was your top category at ${disp(recap.topCategory.amount)}.`);
  }
  if (recap.biggestMover && Math.abs(recap.biggestMover.delta) > 5 && recap.biggestMover.categoryId !== recap.topCategory?.categoryId) {
    const mover = recap.biggestMover;
    const dir = mover.delta >= 0 ? 'up' : 'down';
    lines.push(`${categoryName(mover.categoryId)} moved the most — ${dir} ${disp(Math.abs(mover.delta))} from last week.`);
  }

  container.innerHTML = `<p style="line-height:1.6; font-size:14px;">${lines.join(' ')}</p>`;
}

function renderFinancialHealth(container, transactionsList, disp) {
  const health = computeFinancialHealth(transactionsList, 6);
  if (!health) {
    container.innerHTML = '<div class="empty-state"><div class="empty-state-icon">💚</div><div>Log a few months of transactions to see your financial health summary</div></div>';
    return;
  }

  const items = [];
  if (health.incomeSteady) {
    items.push({ icon: '📈', title: 'Your income is steady', body: `You earn around ${disp(health.minIncome)}–${disp(health.maxIncome)}/month, which gives you a solid base.` });
  } else {
    items.push({ icon: '📊', title: 'Your income varies', body: `Between ${disp(health.minIncome)} and ${disp(health.maxIncome)}/month over the last ${health.totalMonths} months.` });
  }

  if (health.tightMonths.length > 0) {
    items.push({ icon: '⏳', title: 'Some months are tight', body: `${health.tightMonths.length} of the last ${health.totalMonths} months had spending close to or over income.` });
  } else {
    items.push({ icon: '✅', title: 'Spending within your means', body: `None of the last ${health.totalMonths} months went over income.` });
  }

  if (health.bufferMonths.length > 0) {
    items.push({ icon: '🧰', title: 'You built a buffer', body: `${health.bufferMonths.length} month${health.bufferMonths.length === 1 ? '' : 's'} had over ${disp(500)} left over.` });
  } else {
    items.push({ icon: '🪫', title: 'Little buffer left over', body: `Most months land close to break-even.` });
  }

  container.innerHTML = `<div class="stat-row-list">${items.map((item) => `
    <div class="stat-row-line" style="align-items:flex-start; gap:10px;">
      <span style="font-size:18px; flex-shrink:0;">${item.icon}</span>
      <div style="text-align:left;">
        <div style="font-weight:700; font-size:13px; color:var(--text-primary);">${item.title}</div>
        <div style="font-size:12px; color:var(--text-secondary); margin-top:2px; line-height:1.4;">${item.body}</div>
      </div>
    </div>
  `).join('')}</div>`;
}

function renderStatCards(container, { disp, monthSpend, monthIncome, netThisMonth }) {
  container.innerHTML = `
    <div class="card stat-card">
      <span class="stat-card-icon" style="background:var(--accent-wash); color:var(--accent);">↓</span>
      <span class="stat-card-label">Spent this month</span>
      <span class="stat-card-value">${disp(monthSpend)}</span>
    </div>
    <div class="card stat-card">
      <span class="stat-card-icon" style="background:color-mix(in srgb, var(--status-good) 14%, transparent); color:var(--status-good);">↑</span>
      <span class="stat-card-label">Income this month</span>
      <span class="stat-card-value">${disp(monthIncome)}</span>
    </div>
    <div class="card stat-card">
      <span class="stat-card-icon" style="background:color-mix(in srgb, ${netThisMonth < 0 ? 'var(--status-critical)' : 'var(--status-good)'} 14%, transparent); color:${netThisMonth < 0 ? 'var(--status-critical)' : 'var(--status-good)'};">${netThisMonth < 0 ? '↘' : '↗'}</span>
      <span class="stat-card-label">Net</span>
      <span class="stat-card-value" style="color:${netThisMonth < 0 ? 'var(--status-critical)' : 'var(--status-good)'}">${disp(netThisMonth)}</span>
    </div>
  `;
}

function renderCategoryDonut(container, transactionsList, budget, from, to, disp) {
  const byCategory = {};
  for (const tx of transactionsList) {
    if (tx.type !== 'expense') continue;
    const d = parseISODate(tx.date);
    if (d < from || d > to) continue;
    byCategory[tx.categoryId] = (byCategory[tx.categoryId] || 0) + tx.amount;
  }
  const items = Object.entries(byCategory).map(([categoryId, value]) => ({
    categoryId,
    label: budget.categories.find((c) => c.id === categoryId)?.name || 'Uncategorized',
    value,
  }));

  if (items.length === 0) {
    container.innerHTML = '<div class="empty-state"><div class="empty-state-icon">📊</div><div>No expenses logged this month yet</div></div>';
    return;
  }

  const folded = foldIntoTopNPlusOther(items, 8).map((item, i) => ({
    ...item,
    color: `var(--series-${(i % 8) + 1})`,
  }));
  const total = folded.reduce((s, i) => s + i.value, 0);

  container.innerHTML = '';
  const chartWrap = document.createElement('div');
  renderDonutChart(chartWrap, folded, { size: 150, thickness: 24, centerLabel: disp(total) });

  const legend = document.createElement('div');
  legend.className = 'legend';
  legend.style.flex = '1';
  legend.style.minWidth = '160px';
  for (const item of folded) {
    const row = document.createElement('div');
    row.className = 'legend-item';
    row.dataset.legendLabel = item.label;
    row.innerHTML = `
      <span class="legend-swatch" style="background:${item.color}"></span>
      <span class="legend-label">${item.label}</span>
      <span class="legend-value">${disp(item.value)}</span>
    `;
    legend.appendChild(row);
  }

  container.append(chartWrap, legend);
  linkDonutLegend(chartWrap, legend);
}

function renderGroupBars(container, transactionsList, budget, from, to, monthIncome, disp) {
  const groups = budget.groups || [];
  if (groups.length === 0 || budget.categories.length === 0) {
    container.innerHTML = '<div class="empty-state"><div class="empty-state-icon">🎯</div><div>Pick a budget template to see targets</div></div>';
    return;
  }

  const spendByGroup = {};
  for (const tx of transactionsList) {
    if (tx.type !== 'expense') continue;
    const d = parseISODate(tx.date);
    if (d < from || d > to) continue;
    const cat = budget.categories.find((c) => c.id === tx.categoryId);
    const groupId = cat?.groupId || 'general';
    spendByGroup[groupId] = (spendByGroup[groupId] || 0) + tx.amount;
  }

  const mode = budget.mode || (budget.templateId === '50-30-20' ? 'percent' : 'amount');
  const bars = groups.map((g) => {
    const value = spendByGroup[g.id] || 0;
    let target;
    if (mode === 'percent') {
      target = monthIncome > 0 ? (g.targetPercent / 100) * monthIncome : 0;
    } else {
      target = budget.categories.filter((c) => c.groupId === g.id).reduce((s, c) => s + (c.targetAmount || 0), 0);
    }
    return { label: g.name, value, target, color: g.color };
  });

  renderBarChart(container, bars, { formatValue: disp });
}

function renderRecentTransactions(container, transactionsList, budget, disp, navigate) {
  const recent = [...transactionsList].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 6);
  if (recent.length === 0) {
    container.innerHTML = '<div class="empty-state"><div class="empty-state-icon">🧾</div><div>No transactions yet</div></div>';
    return;
  }
  const rows = recent.map((tx) => {
    const catName = tx.categoryId === INCOME_CATEGORY.id ? INCOME_CATEGORY.name : (budget.categories.find((c) => c.id === tx.categoryId)?.name || 'Uncategorized');
    const sign = tx.type === 'income' ? '+' : '−';
    const color = tx.type === 'income' ? 'var(--status-good)' : 'var(--text-primary)';
    return `<tr>
      <td>${parseISODate(tx.date).toLocaleDateString()}</td>
      <td>${catName}</td>
      <td style="text-align:right; color:${color}; font-weight:700;">${sign}${disp(Math.abs(tx.amount))}</td>
    </tr>`;
  }).join('');
  container.innerHTML = `<table class="table"><tbody>${rows}</tbody></table>
    <div style="margin-top:10px; text-align:right;"><button class="btn btn-ghost btn-sm" id="view-all-tx">View all transactions →</button></div>`;
  container.querySelector('#view-all-tx').addEventListener('click', () => navigate('transactions'));
}
