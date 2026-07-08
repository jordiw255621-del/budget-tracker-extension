import { Storage } from '../../lib/storage.js';
import { TEMPLATES, instantiateTemplate, colorForIndex } from '../../lib/templates.js';
import { formatMoney, convert } from '../../lib/currency.js';
import { debounce } from '../../lib/utils.js';
import { openModal } from './modal.js';

let cache = { settings: null, budget: null, fx: null };
const debouncedSaveIncome = debounce((value) => Storage.setBudget({ monthlyIncome: value }), 400);
const debouncedSaveTarget = debounce((categories) => Storage.setBudget({ categories }), 400);

export async function mount(root) {
  root.innerHTML = `
    <div class="view-header">
      <div>
        <h1 class="view-title">Budget</h1>
        <p class="view-subtitle">Pick a template and customize categories &amp; targets to fit how you actually spend.</p>
      </div>
    </div>
    <div class="card panel">
      <div class="panel-title">Template</div>
      <div class="grid grid-3" id="template-cards"></div>
    </div>
    <div id="budget-detail" style="margin-top:16px;"></div>
  `;
  await loadAndRender(root);
}

export function unmount() {}

async function loadAndRender(root) {
  const [settings, budgetRaw, fx] = await Promise.all([Storage.getSettings(), Storage.getBudget(), Storage.getFxData()]);
  cache.settings = settings;
  cache.budget = budgetRaw.categories ? budgetRaw : { ...budgetRaw, ...instantiateTemplate(budgetRaw.templateId) };
  cache.fx = fx;

  renderTemplateCards(root);
  renderDetail(root);
}

function disp(amount) {
  const { settings, fx } = cache;
  return formatMoney(convert(amount, settings.baseCurrency, settings.displayCurrency, fx.base, fx.rates), settings.displayCurrency);
}

const TEMPLATE_ICONS = { '50-30-20': '⚖️', 'zero-based': '🎯', custom: '✏️' };

function renderTemplateCards(root) {
  const container = document.getElementById('template-cards');
  container.innerHTML = '';
  for (const tpl of Object.values(TEMPLATES)) {
    const active = cache.budget.templateId === tpl.id;
    const card = document.createElement('button');
    card.className = 'card';
    card.style.cssText = `text-align:left; padding:14px; border:2px solid ${active ? 'var(--accent)' : 'var(--border)'}; background:${active ? 'var(--accent-wash)' : 'var(--surface-1)'}; display:flex; flex-direction:column; gap:6px;`;
    card.innerHTML = `
      <div style="display:flex; align-items:center; gap:8px;">
        <span style="width:28px; height:28px; border-radius:8px; background:${active ? 'var(--surface-2)' : 'var(--border)'}; display:flex; align-items:center; justify-content:center; font-size:14px; flex-shrink:0;">${TEMPLATE_ICONS[tpl.id] || '📋'}</span>
        <span style="font-weight:800; font-size:14px;">${tpl.name}${active ? ' ✓' : ''}</span>
      </div>
      <span style="font-size:12px; color:var(--text-secondary); line-height:1.4;">${tpl.description}</span>
    `;
    card.addEventListener('click', () => selectTemplate(root, tpl.id));
    container.appendChild(card);
  }
}

async function selectTemplate(root, templateId) {
  if (templateId === cache.budget.templateId) return;
  const hasCustomizations = cache.budget.categories.some((c) => c.custom) || cache.budget.categories.length !== (TEMPLATES[cache.budget.templateId]?.categories.length || 0);
  if (hasCustomizations || cache.budget.categories.length > 0) {
    if (!confirm(`Switch to "${TEMPLATES[templateId].name}"? This replaces your current categories with this template's defaults.`)) return;
  }
  const instantiated = instantiateTemplate(templateId);
  await Storage.setBudget({ templateId, groups: instantiated.groups, categories: instantiated.categories });
  await loadAndRender(root);
}

function renderDetail(root) {
  const container = document.getElementById('budget-detail');
  const budget = cache.budget;
  const mode = budget.mode || (budget.templateId === '50-30-20' ? 'percent' : 'amount');

  const incomeCard = `
    <div class="card panel">
      <div class="panel-title">Monthly income</div>
      <div class="field" style="max-width:220px;">
        <input type="number" min="0" step="0.01" id="income-input" value="${budget.monthlyIncome || ''}" placeholder="0.00" />
      </div>
    </div>
  `;

  if (mode === 'percent') {
    container.innerHTML = incomeCard + renderPercentGroups(budget);
  } else {
    container.innerHTML = incomeCard + renderAmountCategories(budget);
  }

  document.getElementById('income-input').addEventListener('input', (e) => {
    const value = parseFloat(e.target.value) || 0;
    cache.budget.monthlyIncome = value;
    debouncedSaveIncome(value);
    updateRemainingLive();
  });

  wireGroupControls(root);
}

function renderPercentGroups(budget) {
  const groupsHtml = budget.groups.map((group) => {
    const targetAmount = ((group.targetPercent / 100) * (budget.monthlyIncome || 0));
    const cats = budget.categories.filter((c) => c.groupId === group.id);
    const rows = cats.map((c) => `
      <div class="watchlist-item" data-cat-id="${c.id}">
        <span>${c.name}</span>
        <div class="row-actions" style="opacity:1;">
          <select class="move-group-select" data-cat-id="${c.id}" style="padding:4px 6px; border-radius:6px; border:1px solid var(--border-strong); background:var(--surface-2); font-size:12px;">
            ${budget.groups.map((g) => `<option value="${g.id}" ${g.id === c.groupId ? 'selected' : ''}>${g.name}</option>`).join('')}
          </select>
          <button class="btn btn-danger btn-icon remove-cat-btn" data-cat-id="${c.id}" title="Remove">🗑</button>
        </div>
      </div>
    `).join('') || '<div class="empty-state" style="padding:14px;">No categories in this group yet</div>';

    return `
      <div class="card panel">
        <div style="display:flex; align-items:center; justify-content:space-between;">
          <div>
            <div style="font-weight:800; display:flex; align-items:center; gap:6px;">
              <span class="legend-swatch" style="background:${group.color}; width:10px;height:10px;border-radius:3px;"></span>
              ${group.name}
            </div>
            <div class="group-target-amount" data-percent="${group.targetPercent}" style="font-size:12px; color:var(--text-muted);">${group.targetPercent}% target · ${disp(targetAmount)}</div>
          </div>
        </div>
        <div style="margin-top:10px; display:flex; flex-direction:column; gap:2px;">${rows}</div>
        <button class="btn btn-secondary btn-sm add-cat-btn" data-group-id="${group.id}" style="margin-top:10px;">+ Add category</button>
      </div>
    `;
  }).join('');

  return `<div class="grid grid-3" style="margin-top:16px;">${groupsHtml}</div>`;
}

function renderAmountCategories(budget) {
  const cats = budget.categories;
  const totalTarget = cats.reduce((s, c) => s + (c.targetAmount || 0), 0);
  const remaining = (budget.monthlyIncome || 0) - totalTarget;

  const rows = cats.map((c, i) => `
    <div class="watchlist-item" data-cat-id="${c.id}">
      <span style="display:flex; align-items:center; gap:8px;">
        <span class="legend-swatch" style="background:${colorForIndex(i)}; width:10px;height:10px;border-radius:3px;"></span>
        ${c.name}
      </span>
      <div style="display:flex; align-items:center; gap:8px;">
        <input type="number" min="0" step="0.01" class="target-input" data-cat-id="${c.id}" value="${c.targetAmount || 0}"
          style="width:100px; padding:5px 8px; border:1px solid var(--border-strong); border-radius:6px; background:var(--surface-2); text-align:right;" />
        <button class="btn btn-danger btn-icon remove-cat-btn" data-cat-id="${c.id}" title="Remove">🗑</button>
      </div>
    </div>
  `).join('') || '<div class="empty-state"><div class="empty-state-icon">🎯</div><div>No categories yet — add one below</div></div>';

  return `
    <div class="card panel" style="margin-top:16px;">
      <div class="panel-title">Categories &amp; targets</div>
      <div style="display:flex; flex-direction:column; gap:2px;">${rows}</div>
      <button class="btn btn-secondary btn-sm add-cat-btn" style="margin-top:10px;">+ Add category</button>
      <div style="margin-top:14px; padding-top:14px; border-top:1px solid var(--gridline); display:flex; justify-content:space-between; align-items:center;">
        <span style="font-weight:700;">Remaining to assign</span>
        <span id="remaining-value" class="badge ${remaining === 0 ? 'badge-good' : remaining < 0 ? 'badge-critical' : 'badge-warning'}">${disp(remaining)}</span>
      </div>
    </div>
  `;
}

function updateRemainingLive() {
  const budget = cache.budget;
  const mode = budget.mode || (budget.templateId === '50-30-20' ? 'percent' : 'amount');
  if (mode === 'percent') {
    document.querySelectorAll('.group-target-amount').forEach((el) => {
      const percent = parseFloat(el.dataset.percent);
      el.textContent = `${percent}% target · ${disp((percent / 100) * (budget.monthlyIncome || 0))}`;
    });
    return;
  }
  const totalTarget = budget.categories.reduce((s, c) => s + (c.targetAmount || 0), 0);
  const remaining = (budget.monthlyIncome || 0) - totalTarget;
  const el = document.getElementById('remaining-value');
  if (el) {
    el.textContent = disp(remaining);
    el.className = `badge ${remaining === 0 ? 'badge-good' : remaining < 0 ? 'badge-critical' : 'badge-warning'}`;
  }
}

function wireGroupControls(root) {
  document.querySelectorAll('.add-cat-btn').forEach((btn) => {
    btn.addEventListener('click', () => openAddCategoryModal(root, btn.dataset.groupId));
  });
  document.querySelectorAll('.remove-cat-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Remove this category? Existing transactions keep the label but it will no longer appear in pickers.')) return;
      const categories = cache.budget.categories.filter((c) => c.id !== btn.dataset.catId);
      await Storage.setBudget({ categories });
      await loadAndRender(root);
    });
  });
  document.querySelectorAll('.move-group-select').forEach((sel) => {
    sel.addEventListener('change', async () => {
      const categories = cache.budget.categories.map((c) => c.id === sel.dataset.catId ? { ...c, groupId: sel.value } : c);
      await Storage.setBudget({ categories });
      await loadAndRender(root);
    });
  });
  document.querySelectorAll('.target-input').forEach((input) => {
    input.addEventListener('input', () => {
      const value = parseFloat(input.value) || 0;
      cache.budget.categories = cache.budget.categories.map((c) => c.id === input.dataset.catId ? { ...c, targetAmount: value } : c);
      debouncedSaveTarget(cache.budget.categories);
      updateRemainingLive();
    });
  });
}

function openAddCategoryModal(root, presetGroupId) {
  const budget = cache.budget;
  const mode = budget.mode || (budget.templateId === '50-30-20' ? 'percent' : 'amount');
  const body = document.createElement('div');
  body.style.cssText = 'display:flex; flex-direction:column; gap:12px;';
  body.innerHTML = `
    <div class="field">
      <label>Category name</label>
      <input type="text" id="new-cat-name" maxlength="40" placeholder="e.g. Pet Care" />
    </div>
    ${mode === 'percent' ? `
      <div class="field">
        <label>Group</label>
        <select id="new-cat-group">
          ${budget.groups.map((g) => `<option value="${g.id}" ${g.id === presetGroupId ? 'selected' : ''}>${g.name}</option>`).join('')}
        </select>
      </div>
    ` : `
      <div class="field">
        <label>Target amount <span class="optional">(optional)</span></label>
        <input type="number" min="0" step="0.01" id="new-cat-target" placeholder="0.00" />
      </div>
    `}
  `;

  openModal({
    title: 'Add category',
    body,
    primaryLabel: 'Add category',
    onPrimary: async () => {
      const name = body.querySelector('#new-cat-name').value.trim();
      if (!name) { alert('Give the category a name.'); return false; }
      const id = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;
      const newCat = mode === 'percent'
        ? { id, name, groupId: body.querySelector('#new-cat-group').value, custom: true }
        : { id, name, groupId: 'general', targetAmount: parseFloat(body.querySelector('#new-cat-target').value) || 0, custom: true };
      await Storage.setBudget({ categories: [...cache.budget.categories, newCat] });
      await loadAndRender(root);
    },
  });
}
