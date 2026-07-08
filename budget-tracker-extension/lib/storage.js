// Central storage schema + helpers for chrome.storage.local.
// Everything the extension persists lives under a small set of top-level keys
// so reads/writes stay cheap and predictable.

export const STORAGE_KEYS = {
  SETTINGS: 'settings',
  BUDGET: 'budget',
  TRANSACTIONS: 'transactions',
  FX_DATA: 'fxData',
  TAX_CHECKLIST: 'taxChecklist',
};

export const DEFAULT_SETTINGS = {
  displayCurrency: 'USD',
  baseCurrency: 'USD',
  onboardingComplete: false,
};

export const DEFAULT_BUDGET = {
  templateId: '50-30-20',
  categories: null, // populated from template on first run
  monthlyIncome: 0,
};

export const DEFAULT_FX_DATA = {
  base: 'USD',
  rates: {}, // currency -> rate relative to base
  lastFetch: null,
};

async function getKey(key, fallback) {
  const result = await chrome.storage.local.get(key);
  return result[key] !== undefined ? result[key] : fallback;
}

async function setKey(key, value) {
  await chrome.storage.local.set({ [key]: value });
}

export const Storage = {
  async getSettings() {
    const s = await getKey(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS);
    return { ...DEFAULT_SETTINGS, ...s };
  },
  async setSettings(settings) {
    const current = await this.getSettings();
    const next = { ...current, ...settings };
    await setKey(STORAGE_KEYS.SETTINGS, next);
    return next;
  },

  async getBudget() {
    return getKey(STORAGE_KEYS.BUDGET, DEFAULT_BUDGET);
  },
  async setBudget(budget) {
    const current = await this.getBudget();
    const next = { ...current, ...budget };
    await setKey(STORAGE_KEYS.BUDGET, next);
    return next;
  },

  async getTransactions() {
    return getKey(STORAGE_KEYS.TRANSACTIONS, []);
  },
  async setTransactions(transactions) {
    await setKey(STORAGE_KEYS.TRANSACTIONS, transactions);
  },
  async addTransaction(tx) {
    const transactions = await this.getTransactions();
    const record = {
      id: tx.id || crypto.randomUUID(),
      date: tx.date,
      amount: Number(tx.amount),
      type: tx.type || 'expense', // 'expense' | 'income'
      categoryId: tx.categoryId || 'uncategorized',
      note: tx.note || '',
      createdAt: tx.createdAt || Date.now(),
    };
    transactions.push(record);
    await this.setTransactions(transactions);
    return record;
  },
  async updateTransaction(id, patch) {
    const transactions = await this.getTransactions();
    const idx = transactions.findIndex((t) => t.id === id);
    if (idx === -1) return null;
    transactions[idx] = { ...transactions[idx], ...patch };
    await this.setTransactions(transactions);
    return transactions[idx];
  },
  async deleteTransaction(id) {
    const transactions = await this.getTransactions();
    await this.setTransactions(transactions.filter((t) => t.id !== id));
  },

  async getFxData() {
    const d = await getKey(STORAGE_KEYS.FX_DATA, DEFAULT_FX_DATA);
    return { ...DEFAULT_FX_DATA, ...d };
  },
  async setFxData(data) {
    await setKey(STORAGE_KEYS.FX_DATA, data);
  },

  async getTaxChecklist() {
    return getKey(STORAGE_KEYS.TAX_CHECKLIST, {});
  },
  async setTaxChecklist(checklist) {
    await setKey(STORAGE_KEYS.TAX_CHECKLIST, checklist);
  },

  async exportAll() {
    return chrome.storage.local.get(null);
  },
  async wipeAll() {
    await chrome.storage.local.clear();
  },

  // Returns a dispose function so callers (view mount/unmount pairs) can
  // avoid stacking duplicate listeners across route changes.
  onChange(callback) {
    const listener = (changes, area) => {
      if (area === 'local') callback(changes);
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  },
};
