import { Storage } from '../lib/storage.js';
import { instantiateTemplate, INCOME_CATEGORY } from '../lib/templates.js';
import { formatMoney, convert } from '../lib/currency.js';
import {
  toISODate, parseISODate, startOfWeek, startOfMonth, endOfMonth, sumTransactions,
} from '../lib/utils.js';
import { openTransactionFlow } from '../dashboard/views/transaction-flow.js';

const els = {
  statToday: document.getElementById('stat-today'),
  statWeek: document.getElementById('stat-week'),
  statBudgetLeft: document.getElementById('stat-budget-left'),
  addTxBtn: document.getElementById('add-tx-btn'),
  recentList: document.getElementById('recent-list'),
  openDashboard: document.getElementById('open-dashboard'),
  viewAll: document.getElementById('view-all'),
};

// Doubles as the `cache` passed to openTransactionFlow(), which reads
// cache.settings / cache.budget.categories / cache.fx directly.
let state = {
  settings: null,
  budget: null,
  transactions: [],
  fx: null,
};

function dashboardUrl(hash = '') {
  return chrome.runtime.getURL(`dashboard/dashboard.html${hash}`);
}

async function openDashboardTab(hash = '') {
  const url = dashboardUrl(hash);
  const tabs = await chrome.tabs.query({ url: chrome.runtime.getURL('dashboard/dashboard.html*') });
  if (tabs.length > 0) {
    await chrome.tabs.update(tabs[0].id, { active: true, url });
  } else {
    await chrome.tabs.create({ url });
  }
  window.close();
}

function displayAmount(amount) {
  const { settings, fx } = state;
  const converted = convert(amount, settings.baseCurrency, settings.displayCurrency, fx.base, fx.rates);
  return formatMoney(converted, settings.displayCurrency);
}

function renderStats() {
  const now = new Date();
  const todayISO = toISODate(now);
  const weekStart = startOfWeek(now, 1);
  const monthStart = startOfMonth(now);

  const todaySpend = sumTransactions(state.transactions, { type: 'expense', from: todayISO, to: todayISO });
  const weekSpend = sumTransactions(state.transactions, { type: 'expense', from: weekStart, to: now });

  els.statToday.textContent = displayAmount(todaySpend);
  els.statWeek.textContent = displayAmount(weekSpend);

  const monthlyIncome = state.budget?.monthlyIncome || 0;
  if (monthlyIncome > 0) {
    const monthSpend = sumTransactions(state.transactions, { type: 'expense', from: monthStart, to: endOfMonth(now) });
    const left = monthlyIncome - monthSpend;
    els.statBudgetLeft.textContent = displayAmount(left);
    els.statBudgetLeft.classList.toggle('negative', left < 0);
  } else {
    els.statBudgetLeft.textContent = '—';
  }
}

function categoryName(id) {
  if (id === INCOME_CATEGORY.id) return INCOME_CATEGORY.name;
  return state.budget?.categories?.find((c) => c.id === id)?.name || 'Uncategorized';
}

function renderRecent() {
  const recent = [...state.transactions]
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, 5);

  els.recentList.innerHTML = '';
  if (recent.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.innerHTML = '<div class="empty-state-icon">🧾</div><div>No transactions yet</div>';
    els.recentList.appendChild(empty);
    return;
  }

  for (const tx of recent) {
    const li = document.createElement('li');
    li.className = 'recent-item';
    const sign = tx.type === 'income' ? '+' : '−';
    li.innerHTML = `
      <div class="recent-item-main">
        <span class="recent-item-cat">${categoryName(tx.categoryId)}</span>
        <span class="recent-item-note">${tx.note ? tx.note : parseISODate(tx.date).toLocaleDateString()}</span>
      </div>
      <span class="recent-item-amount ${tx.type}">${sign}${displayAmount(Math.abs(tx.amount))}</span>
    `;
    els.recentList.appendChild(li);
  }
}

async function refresh() {
  const [settings, budget, transactions, fx] = await Promise.all([
    Storage.getSettings(),
    Storage.getBudget(),
    Storage.getTransactions(),
    Storage.getFxData(),
  ]);
  state.settings = settings;
  state.budget = budget.categories ? budget : { ...budget, ...instantiateTemplate(budget.templateId) };
  state.transactions = transactions;
  state.fx = fx;

  renderStats();
  renderRecent();
}

els.addTxBtn.addEventListener('click', () => {
  openTransactionFlow({ cache: state, disp: displayAmount });
});

els.openDashboard.addEventListener('click', () => openDashboardTab());
els.viewAll.addEventListener('click', () => openDashboardTab('#transactions'));

refresh();

Storage.onChange(() => refresh());
