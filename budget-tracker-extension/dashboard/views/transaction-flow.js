// Step-by-step "floater" flow for adding/editing a transaction. Replaces the
// old all-fields-at-once modal with one question at a time: type -> amount ->
// date -> category (skipped for income) -> note. Each confirmed step drops a
// small chip into a growing summary row above the current question, so by
// the time the user reaches notes they can already see everything they've
// entered. Built as its own overlay (appended to #modal-root) rather than
// reusing openModal(), since the header/footer dialog chrome doesn't fit a
// single-question-at-a-time layout.

import { Storage } from '../../lib/storage.js';
import { INCOME_CATEGORY, UNCATEGORIZED } from '../../lib/templates.js';
import {
  toISODate, parseISODate, startOfMonth, endOfMonth, addDays, addMonths, startOfWeek, isSameDay, formatShortDate,
} from '../../lib/utils.js';

const DOW = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

function stepsForType(type) {
  return type === 'income' ? ['type', 'amount', 'date', 'note'] : ['type', 'amount', 'date', 'category', 'note'];
}

const HINTS = {
  type: 'Click one to continue',
  amount: 'Press Enter to continue',
  date: 'Click a day, or use arrow keys + Enter',
  category: 'Tab or Enter accepts the grey suggestion',
  note: 'Press Enter to add the transaction',
};

export function openTransactionFlow({ cache, disp, existing = null, presetDate = null }) {
  const root = document.getElementById('modal-root');
  const backdrop = document.createElement('div');
  backdrop.className = 'txflow-backdrop';
  // Note: deliberately no ids on these elements — if a previous flow instance
  // is still mid-close-animation elsewhere in #modal-root, duplicate ids
  // would make scoped `#id` lookups unreliable (browsers/jsdom special-case
  // id selectors against the whole document). Classes scoped to `backdrop`
  // avoid that entirely.
  backdrop.innerHTML = `
    <div class="txflow-panel">
      <div class="txflow-topbar">
        <button class="btn btn-ghost btn-icon txflow-back-btn">←</button>
        <div class="txflow-progress"></div>
        <button class="btn btn-ghost btn-icon txflow-close-btn">✕</button>
      </div>
      <div class="txflow-chips"></div>
      <div class="txflow-stage"></div>
      <div class="txflow-hint"></div>
      <div class="txflow-footer"></div>
    </div>
  `;
  root.appendChild(backdrop);
  const panel = backdrop.querySelector('.txflow-panel');
  const backBtn = backdrop.querySelector('.txflow-back-btn');
  const closeBtn = backdrop.querySelector('.txflow-close-btn');
  const progressEl = backdrop.querySelector('.txflow-progress');
  const chipsEl = backdrop.querySelector('.txflow-chips');
  const stageEl = backdrop.querySelector('.txflow-stage');
  const hintEl = backdrop.querySelector('.txflow-hint');
  const footerEl = backdrop.querySelector('.txflow-footer');
  requestAnimationFrame(() => backdrop.classList.add('open'));

  const seedDate = existing ? parseISODate(existing.date) : (presetDate ? parseISODate(presetDate) : new Date());

  const flow = {
    type: existing?.type || 'expense',
    amount: existing ? Math.abs(existing.amount) : null,
    date: existing ? toISODate(existing.date) : (presetDate || toISODate(new Date())),
    categoryId: existing && existing.type === 'expense' ? existing.categoryId : null,
    categoryLabel: existing && existing.type === 'expense' ? categoryNameLocal(existing.categoryId) : '',
    note: existing?.note || '',
    step: 'type',
    completed: [],
    calMonth: startOfMonth(seedDate),
    calCursor: seedDate,
  };

  function categoryNameLocal(id) {
    if (id === INCOME_CATEGORY.id) return INCOME_CATEGORY.name;
    return cache.budget.categories.find((c) => c.id === id)?.name || UNCATEGORIZED.name;
  }

  function close() {
    document.removeEventListener('keydown', onKeydown);
    backdrop.classList.remove('open');
    setTimeout(() => backdrop.remove(), 200);
  }

  function shake() {
    panel.classList.remove('txflow-shake');
    // eslint-disable-next-line no-unused-expressions
    void panel.offsetWidth;
    panel.classList.add('txflow-shake');
  }

  function advance(stepId) {
    if (!flow.completed.includes(stepId)) flow.completed.push(stepId);
    const steps = stepsForType(flow.type);
    const idx = steps.indexOf(stepId);
    const next = steps[idx + 1];
    if (!next) { finalize(); return; }
    flow.step = next;
    render();
  }

  function goBack() {
    const steps = stepsForType(flow.type);
    const idx = steps.indexOf(flow.step);
    if (idx <= 0) return;
    const prev = steps[idx - 1];
    flow.completed = flow.completed.filter((s) => steps.indexOf(s) < idx - 1);
    flow.step = prev;
    render();
  }

  function jumpTo(stepId) {
    const steps = stepsForType(flow.type);
    const idx = steps.indexOf(stepId);
    if (idx === -1) return;
    flow.completed = flow.completed.filter((s) => steps.indexOf(s) < idx);
    flow.step = stepId;
    render();
  }

  function suggestionsFor(text) {
    const q = text.trim().toLowerCase();
    if (!q) return [];
    const cats = cache.budget.categories;
    const starts = cats.filter((c) => c.name.toLowerCase().startsWith(q));
    const rest = cats.filter((c) => !c.name.toLowerCase().startsWith(q) && c.name.toLowerCase().includes(q));
    return [...starts, ...rest].slice(0, 4);
  }

  function ghostMatch(text) {
    const q = text.trim().toLowerCase();
    if (!q) return null;
    return cache.budget.categories.find((c) => c.name.toLowerCase().startsWith(q) && c.name.toLowerCase() !== q) || null;
  }

  async function ensureCategory(name) {
    const trimmed = name.trim();
    if (!trimmed) return UNCATEGORIZED.id;
    const exact = cache.budget.categories.find((c) => c.name.toLowerCase() === trimmed.toLowerCase());
    if (exact) return exact.id;
    const id = `${trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;
    const mode = cache.budget.mode || (cache.budget.templateId === '50-30-20' ? 'percent' : 'amount');
    const newCat = mode === 'percent'
      ? { id, name: trimmed, groupId: cache.budget.groups?.find((g) => g.id === 'wants')?.id || cache.budget.groups?.[0]?.id || 'general', custom: true }
      : { id, name: trimmed, groupId: 'general', targetAmount: 0, custom: true };
    const updatedCategories = [...cache.budget.categories, newCat];
    await Storage.setBudget({ categories: updatedCategories });
    cache.budget.categories = updatedCategories;
    return id;
  }

  async function finalize() {
    const payload = {
      amount: flow.amount,
      date: flow.date,
      type: flow.type,
      categoryId: flow.type === 'income' ? INCOME_CATEGORY.id : (flow.categoryId || 'uncategorized'),
      note: (flow.note || '').trim(),
    };
    showSuccess();
    if (existing) await Storage.updateTransaction(existing.id, payload);
    else await Storage.addTransaction(payload);
    setTimeout(close, 550);
  }

  function showSuccess() {
    hintEl.textContent = '';
    footerEl.innerHTML = '';
    chipsEl.style.opacity = '0.4';
    progressEl.style.visibility = 'hidden';
    backBtn.style.visibility = 'hidden';
    stageEl.innerHTML = `
      <div class="txflow-success">
        <div class="txflow-success-check">✓</div>
        <div class="txflow-success-label">${existing ? 'Changes saved' : 'Transaction added'}</div>
      </div>`;
  }

  function chipHtml(stepId) {
    if (stepId === 'type') {
      const isIncome = flow.type === 'income';
      return `<button class="txflow-chip" data-jump="type"><span class="txflow-chip-dot" style="background:${isIncome ? 'var(--status-good)' : 'var(--text-muted)'}"></span>${isIncome ? 'Income' : 'Expense'}</button>`;
    }
    if (stepId === 'amount') {
      const sign = flow.type === 'income' ? '+' : '−';
      return `<button class="txflow-chip" data-jump="amount">${sign}${disp(flow.amount || 0)}</button>`;
    }
    if (stepId === 'date') {
      return `<button class="txflow-chip" data-jump="date">${formatShortDate(flow.date)}</button>`;
    }
    if (stepId === 'category') {
      const color = flow.categoryId ? categoryColor(flow.categoryId) : 'var(--text-muted)';
      return `<button class="txflow-chip" data-jump="category"><span class="txflow-chip-dot" style="background:${color}"></span>${flow.categoryLabel}</button>`;
    }
    if (stepId === 'note') {
      if (!flow.note.trim()) return '';
      const short = flow.note.length > 24 ? `${flow.note.slice(0, 24)}…` : flow.note;
      return `<button class="txflow-chip" data-jump="note">"${short}"</button>`;
    }
    return '';
  }

  function categoryColor(id) {
    const idx = cache.budget.categories.findIndex((c) => c.id === id);
    const palette = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-4)', 'var(--series-5)', 'var(--series-6)', 'var(--series-7)', 'var(--series-8)'];
    return idx === -1 ? 'var(--text-muted)' : palette[idx % palette.length];
  }

  function renderChips() {
    const html = flow.completed.map((id) => chipHtml(id)).filter(Boolean).join('');
    chipsEl.innerHTML = html;
    chipsEl.style.display = html ? 'flex' : 'none';
    chipsEl.querySelectorAll('[data-jump]').forEach((btn) => {
      btn.addEventListener('click', () => jumpTo(btn.dataset.jump));
    });
  }

  function renderProgress() {
    const steps = stepsForType(flow.type);
    const idx = steps.indexOf(flow.step);
    progressEl.innerHTML = steps.map((_, i) => `<span class="txflow-dot ${i <= idx ? 'filled' : ''}"></span>`).join('');
    backBtn.style.visibility = idx > 0 ? 'visible' : 'hidden';
  }

  function renderFooter() {
    footerEl.innerHTML = existing ? '<button class="txflow-delete-link">Delete this transaction</button>' : '';
    if (existing) {
      footerEl.querySelector('.txflow-delete-link').addEventListener('click', async () => {
        if (confirm('Delete this transaction?')) {
          await Storage.deleteTransaction(existing.id);
          close();
        }
      });
    }
  }

  function render() {
    renderChips();
    renderProgress();
    renderFooter();
    hintEl.textContent = HINTS[flow.step] || '';
    stageEl.innerHTML = `<div class="txflow-step"></div>`;
    const inner = stageEl.firstElementChild;
    if (flow.step === 'type') renderTypeStep(inner);
    else if (flow.step === 'amount') renderAmountStep(inner);
    else if (flow.step === 'date') renderDateStep(inner);
    else if (flow.step === 'category') renderCategoryStep(inner);
    else if (flow.step === 'note') renderNoteStep(inner);
  }

  function renderTypeStep(inner) {
    inner.innerHTML = `
      <div class="txflow-label">What kind of transaction?</div>
      <div class="txflow-type-pills">
        <button class="txflow-type-pill ${flow.type === 'expense' ? 'active' : ''}" data-type="expense">↓ Expense</button>
        <button class="txflow-type-pill income ${flow.type === 'income' ? 'active' : ''}" data-type="income">↑ Income</button>
      </div>
    `;
    inner.querySelectorAll('[data-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        flow.type = btn.dataset.type;
        if (flow.type === 'income') { flow.categoryId = null; flow.categoryLabel = ''; }
        advance('type');
      });
    });
  }

  function renderAmountStep(inner) {
    inner.innerHTML = `
      <div class="txflow-label">Enter the amount</div>
      <div class="txflow-amount-row">
        <span class="txflow-currency">${cache.settings.baseCurrency}</span>
        <input type="text" inputmode="decimal" class="txflow-input-lg txflow-amount-input" placeholder="0.00" value="${flow.amount ?? ''}" />
      </div>
    `;
    const input = inner.querySelector('.txflow-amount-input');
    input.addEventListener('input', () => {
      input.value = input.value.replace(/[^0-9.]/g, '');
    });
    input.focus();
    input.select();
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        confirmAmount(input);
      }
    });
  }

  function confirmAmount(input) {
    const value = parseFloat(input.value);
    if (!value || value <= 0) { shake(); return; }
    flow.amount = value;
    advance('amount');
  }

  function renderDateStep(inner) {
    const month = flow.calMonth;
    const start = startOfMonth(month);
    const end = endOfMonth(month);
    const gridStart = startOfWeek(start, 1);
    const totalCells = Math.ceil((Math.round((end - gridStart) / 86400000) + 1) / 7) * 7;
    const selected = flow.date;
    const cursor = flow.calCursor;

    let cellsHtml = DOW.map((d) => `<div class="txflow-cal-dow">${d}</div>`).join('');
    for (let i = 0; i < totalCells; i++) {
      const day = addDays(gridStart, i);
      const iso = toISODate(day);
      const outside = day < start || day > end;
      const classes = ['txflow-cal-cell'];
      if (outside) classes.push('outside');
      if (isSameDay(day, new Date())) classes.push('today');
      if (iso === selected) classes.push('selected');
      if (isSameDay(day, cursor)) classes.push('cursor');
      cellsHtml += `<button type="button" class="${classes.join(' ')}" data-date="${iso}">${day.getDate()}</button>`;
    }

    inner.innerHTML = `
      <div class="txflow-label">When was this?</div>
      <div class="txflow-quick-dates">
        <button type="button" class="txflow-quick-btn" data-quick="today">Today</button>
        <button type="button" class="txflow-quick-btn" data-quick="yesterday">Yesterday</button>
      </div>
      <div class="txflow-cal-nav">
        <button type="button" class="btn btn-ghost btn-icon btn-sm txflow-cal-prev">←</button>
        <strong>${month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</strong>
        <button type="button" class="btn btn-ghost btn-icon btn-sm txflow-cal-next">→</button>
      </div>
      <div class="txflow-cal-grid" tabindex="0">${cellsHtml}</div>
    `;

    inner.querySelector('[data-quick="today"]').addEventListener('click', () => { flow.date = toISODate(new Date()); advance('date'); });
    inner.querySelector('[data-quick="yesterday"]').addEventListener('click', () => { flow.date = toISODate(addDays(new Date(), -1)); advance('date'); });
    inner.querySelector('.txflow-cal-prev').addEventListener('click', () => { flow.calMonth = addMonths(month, -1); render(); });
    inner.querySelector('.txflow-cal-next').addEventListener('click', () => { flow.calMonth = addMonths(month, 1); render(); });
    inner.querySelectorAll('.txflow-cal-cell[data-date]').forEach((cell) => {
      cell.addEventListener('click', () => { flow.date = cell.dataset.date; advance('date'); });
    });

    const grid = inner.querySelector('.txflow-cal-grid');
    grid.focus();
    grid.addEventListener('keydown', (e) => {
      const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
      if (e.key in moves) {
        e.preventDefault();
        flow.calCursor = addDays(flow.calCursor, moves[e.key]);
        flow.calMonth = startOfMonth(flow.calCursor);
        render();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        flow.date = toISODate(flow.calCursor);
        advance('date');
      }
    });
  }

  function renderCategoryStep(inner) {
    inner.innerHTML = `
      <div class="txflow-label">Type in the category</div>
      <div class="txflow-autocomplete">
        <div class="txflow-ghost"><span class="txflow-ghost-typed"></span><span class="txflow-ghost-rest"></span></div>
        <input type="text" class="txflow-input-lg txflow-input-transparent txflow-category-input" placeholder="e.g. Entertainment" autocomplete="off" value="${flow.categoryLabel || ''}" />
      </div>
      <div class="txflow-suggestions"></div>
    `;
    const input = inner.querySelector('.txflow-category-input');
    const ghostTyped = inner.querySelector('.txflow-ghost-typed');
    const ghostRest = inner.querySelector('.txflow-ghost-rest');
    const suggBox = inner.querySelector('.txflow-suggestions');

    function updateGhost() {
      const value = input.value;
      const match = ghostMatch(value);
      ghostTyped.textContent = value;
      ghostRest.textContent = match ? match.name.slice(value.length) : '';
      const pills = suggestionsFor(value);
      suggBox.innerHTML = pills.map((c) => `<button type="button" class="txflow-suggestion-pill" data-name="${c.name.replace(/"/g, '&quot;')}"><span class="txflow-chip-dot" style="background:${categoryColor(c.id)}"></span>${c.name}</button>`).join('');
      suggBox.querySelectorAll('[data-name]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          input.value = btn.dataset.name;
          await confirmCategory(input.value);
        });
      });
    }
    updateGhost();
    input.addEventListener('input', updateGhost);
    input.focus();

    async function confirmCategory(rawValue) {
      const match = ghostMatch(rawValue);
      const finalText = match ? match.name : rawValue;
      if (!finalText.trim()) { shake(); return; }
      const catId = await ensureCategory(finalText.trim());
      flow.categoryId = catId;
      flow.categoryLabel = finalText.trim();
      advance('category');
    }

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Tab' || e.key === 'Enter') {
        e.preventDefault();
        confirmCategory(input.value);
      }
    });
  }

  function renderNoteStep(inner) {
    inner.innerHTML = `
      <div class="txflow-label">Extra notes <span class="optional">(optional)</span></div>
      <input type="text" class="txflow-input-lg txflow-note-input" maxlength="80" placeholder="e.g. Coffee with Sam" value="${flow.note || ''}" />
      <button class="btn btn-primary btn-block txflow-submit-btn">${existing ? 'Save changes' : 'Add transaction'} ⏎</button>
    `;
    const input = inner.querySelector('.txflow-note-input');
    input.focus();
    if (input.value) input.select();
    function submit() {
      flow.note = input.value;
      advance('note');
    }
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    inner.querySelector('.txflow-submit-btn').addEventListener('click', submit);
  }

  function onKeydown(e) {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key === 'Backspace') {
      const active = document.activeElement;
      const isTextInput = active && active.tagName === 'INPUT';
      if (isTextInput && active.value) return; // let normal text editing happen
      if (flow.step !== 'type') { e.preventDefault(); goBack(); }
    }
  }
  document.addEventListener('keydown', onKeydown);

  closeBtn.addEventListener('click', close);
  backBtn.addEventListener('click', goBack);
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });

  render();

  return { close };
}
