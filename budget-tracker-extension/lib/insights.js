// Rule-based spending insights, computed locally from the user's own
// transactions — no AI/LLM backend. Mirrors the *shape* of Origin's AI
// insights (recurring-charge detection, weekly recap, financial health
// summary) using plain pattern-matching and arithmetic over local data.

import {
  startOfWeek, startOfMonth, endOfMonth, addDays, sumTransactions, parseISODate,
} from './utils.js';

// Groups expense transactions into likely recurring charges: same category
// and a similar amount (within tolerance) recurring across >= minOccurrences
// distinct months. Best-effort — there's no merchant field, so amount+category
// clustering is the signal, with the most common note used as a label.
export function detectRecurring(transactions, { minOccurrences = 3, amountTolerancePercent = 0.05, lookbackMonths = 6 } = {}) {
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - lookbackMonths);
  const expenses = transactions.filter((t) => t.type === 'expense' && parseISODate(t.date) >= cutoff);

  const byCategory = {};
  for (const tx of expenses) {
    (byCategory[tx.categoryId] ??= []).push(tx);
  }

  const recurring = [];
  for (const [categoryId, txs] of Object.entries(byCategory)) {
    const sorted = [...txs].sort((a, b) => a.amount - b.amount);
    const clusters = [];
    for (const tx of sorted) {
      const tol = Math.max((clusters[clusters.length - 1]?.avgAmount || tx.amount) * amountTolerancePercent, 1.5);
      let cluster = clusters.find((c) => Math.abs(c.avgAmount - tx.amount) <= tol);
      if (!cluster) {
        cluster = { amounts: [], txs: [], avgAmount: tx.amount };
        clusters.push(cluster);
      }
      cluster.amounts.push(tx.amount);
      cluster.txs.push(tx);
      cluster.avgAmount = cluster.amounts.reduce((s, a) => s + a, 0) / cluster.amounts.length;
    }
    for (const cluster of clusters) {
      const months = new Set(cluster.txs.map((t) => t.date.slice(0, 7)));
      if (months.size < minOccurrences) continue;
      const datesSorted = [...cluster.txs].sort((a, b) => parseISODate(b.date) - parseISODate(a.date));
      const lastTx = datesSorted[0];
      const lastDate = parseISODate(lastTx.date);
      const nextEstimate = new Date(lastDate);
      nextEstimate.setMonth(nextEstimate.getMonth() + 1);

      const noteCounts = {};
      for (const t of cluster.txs) {
        const n = (t.note || '').trim();
        if (n) noteCounts[n] = (noteCounts[n] || 0) + 1;
      }
      const bestNote = Object.entries(noteCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || null;

      recurring.push({
        id: `${categoryId}-${Math.round(cluster.avgAmount)}`,
        categoryId,
        label: bestNote,
        amount: cluster.avgAmount,
        occurrences: cluster.txs.length,
        months: months.size,
        lastDate: lastTx.date,
        nextEstimate: nextEstimate.toISOString().slice(0, 10),
      });
    }
  }
  return recurring.sort((a, b) => b.amount - a.amount);
}

export function monthlyRecurringTotal(recurring) {
  return recurring.reduce((sum, r) => sum + r.amount, 0);
}

// This-week vs last-week spend by category, plus the category driving the
// biggest swing — the raw numbers behind an Origin-style recap sentence.
// Currency formatting is left to the caller (disp()) so this stays pure.
export function computeWeeklyRecap(transactions, now = new Date()) {
  const thisWeekStart = startOfWeek(now, 1);
  const thisWeekEnd = now;
  const lastWeekStart = addDays(thisWeekStart, -7);
  const lastWeekEnd = addDays(thisWeekStart, -1);

  function totalsByCategory(from, to) {
    const totals = {};
    for (const tx of transactions) {
      if (tx.type !== 'expense') continue;
      const d = parseISODate(tx.date);
      if (d < from || d > to) continue;
      totals[tx.categoryId] = (totals[tx.categoryId] || 0) + tx.amount;
    }
    return totals;
  }

  const thisWeek = totalsByCategory(thisWeekStart, thisWeekEnd);
  const lastWeek = totalsByCategory(lastWeekStart, lastWeekEnd);
  const thisWeekTotal = Object.values(thisWeek).reduce((s, v) => s + v, 0);
  const lastWeekTotal = Object.values(lastWeek).reduce((s, v) => s + v, 0);

  const categoryIds = new Set([...Object.keys(thisWeek), ...Object.keys(lastWeek)]);
  let topCategory = null;
  let biggestMover = null;
  for (const categoryId of categoryIds) {
    const cur = thisWeek[categoryId] || 0;
    const prev = lastWeek[categoryId] || 0;
    const delta = cur - prev;
    if (cur > 0 && (!topCategory || cur > topCategory.amount)) topCategory = { categoryId, amount: cur };
    if (!biggestMover || Math.abs(delta) > Math.abs(biggestMover.delta)) biggestMover = { categoryId, delta, cur, prev };
  }

  const pctChange = lastWeekTotal > 0 ? ((thisWeekTotal - lastWeekTotal) / lastWeekTotal) * 100 : null;

  return {
    thisWeekTotal, lastWeekTotal, pctChange, topCategory, biggestMover,
    hasData: thisWeekTotal > 0 || lastWeekTotal > 0,
  };
}

// Looks back N months and characterizes income steadiness + monthly buffer,
// the numeric basis for an Origin-style "here's what we gathered" summary.
export function computeFinancialHealth(transactions, monthsBack = 6, now = new Date()) {
  const months = [];
  for (let i = monthsBack - 1; i >= 0; i--) {
    months.push(new Date(now.getFullYear(), now.getMonth() - i, 1));
  }

  const monthlyStats = months.map((monthDate) => {
    const start = startOfMonth(monthDate);
    const end = endOfMonth(monthDate);
    const income = sumTransactions(transactions, { type: 'income', from: start, to: end });
    const spend = sumTransactions(transactions, { type: 'expense', from: start, to: end });
    return { month: monthDate, income, spend, buffer: income - spend };
  }).filter((m) => m.income > 0 || m.spend > 0);

  if (monthlyStats.length === 0) return null;

  const incomes = monthlyStats.map((m) => m.income).filter((v) => v > 0);
  const avgIncome = incomes.reduce((s, v) => s + v, 0) / (incomes.length || 1);
  const minIncome = incomes.length ? Math.min(...incomes) : 0;
  const maxIncome = incomes.length ? Math.max(...incomes) : 0;
  const incomeSteady = incomes.length > 0 && (maxIncome - minIncome) / (avgIncome || 1) < 0.35;

  const tightMonths = monthlyStats.filter((m) => m.income > 0 && (m.buffer <= 0 || m.spend / m.income > 0.9));
  const bufferMonths = monthlyStats.filter((m) => m.buffer > 500);

  return {
    monthlyStats, avgIncome, minIncome, maxIncome, incomeSteady,
    tightMonths, bufferMonths, totalMonths: monthlyStats.length,
  };
}
