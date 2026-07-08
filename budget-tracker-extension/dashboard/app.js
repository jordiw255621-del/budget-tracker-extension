import { Storage } from '../lib/storage.js';
import * as overview from './views/overview.js';
import * as transactions from './views/transactions.js';
import * as budget from './views/budget.js';
import * as settings from './views/settings.js';

const VIEWS = { overview, transactions, budget, settings };
const ROUTES = Object.keys(VIEWS);

const viewRoot = document.getElementById('view-root');
const modalRoot = document.getElementById('modal-root');
const tabButtons = Array.from(document.querySelectorAll('.tab-btn'));
const currencyPill = document.getElementById('currency-pill');

let currentView = null;
let currentRoute = null;

export function getModalRoot() {
  return modalRoot;
}

function routeFromHash() {
  const hash = location.hash.replace('#', '');
  return ROUTES.includes(hash) ? hash : 'overview';
}

async function navigate(route) {
  if (currentView?.unmount) {
    try { currentView.unmount(); } catch (err) { console.warn('unmount error', err); }
  }
  currentRoute = route;
  tabButtons.forEach((btn) => btn.classList.toggle('active', btn.dataset.route === route));

  viewRoot.className = 'tab-panel';
  // Force reflow so the fade-in animation replays on every route change.
  void viewRoot.offsetWidth;

  const mod = VIEWS[route];
  currentView = mod;
  await mod.mount(viewRoot, { navigate: goTo });
}

function goTo(route) {
  if (location.hash.replace('#', '') === route) {
    navigate(route);
  } else {
    location.hash = route;
  }
}

window.addEventListener('hashchange', () => navigate(routeFromHash()));
tabButtons.forEach((btn) => btn.addEventListener('click', () => goTo(btn.dataset.route)));

async function refreshCurrencyPill() {
  const settingsData = await Storage.getSettings();
  currencyPill.textContent = settingsData.displayCurrency;
}

Storage.onChange((changes) => {
  if (changes.settings) refreshCurrencyPill();
});

refreshCurrencyPill();
navigate(routeFromHash());
