// Pre-built budget templates. A "category" belongs to a "group" (used for
// rollup targets like the 50/30/20 split); zero-based / custom templates use
// a single implicit group and per-category dollar targets instead.

export const TEMPLATES = {
  '50-30-20': {
    id: '50-30-20',
    name: '50/30/20 Rule',
    description: '50% Needs, 30% Wants, 20% Savings & Debt — the classic percentage-of-income split.',
    mode: 'percent', // targets are % of monthlyIncome, grouped
    groups: [
      { id: 'needs', name: 'Needs', targetPercent: 50, color: 'var(--series-1)' },
      { id: 'wants', name: 'Wants', targetPercent: 30, color: 'var(--series-3)' },
      { id: 'savings', name: 'Savings & Debt', targetPercent: 20, color: 'var(--series-2)' },
    ],
    categories: [
      { id: 'rent', name: 'Rent / Mortgage', groupId: 'needs' },
      { id: 'utilities', name: 'Utilities', groupId: 'needs' },
      { id: 'groceries', name: 'Groceries', groupId: 'needs' },
      { id: 'insurance', name: 'Insurance', groupId: 'needs' },
      { id: 'transportation', name: 'Transportation', groupId: 'needs' },
      { id: 'min-debt', name: 'Minimum Debt Payments', groupId: 'needs' },
      { id: 'dining', name: 'Dining Out', groupId: 'wants' },
      { id: 'entertainment', name: 'Entertainment', groupId: 'wants' },
      { id: 'shopping', name: 'Shopping', groupId: 'wants' },
      { id: 'subscriptions', name: 'Subscriptions', groupId: 'wants' },
      { id: 'travel', name: 'Travel', groupId: 'wants' },
      { id: 'hobbies', name: 'Hobbies', groupId: 'wants' },
      { id: 'emergency-fund', name: 'Emergency Fund', groupId: 'savings' },
      { id: 'retirement', name: 'Retirement', groupId: 'savings' },
      { id: 'investments', name: 'Investments', groupId: 'savings' },
      { id: 'extra-debt', name: 'Extra Debt Payments', groupId: 'savings' },
    ],
  },

  'zero-based': {
    id: 'zero-based',
    name: 'Zero-Based Budget',
    description: 'Give every dollar of income a job — category targets should add up to your total income.',
    mode: 'amount', // targets are absolute $ amounts per category
    groups: [
      { id: 'general', name: 'Categories', targetPercent: 100, color: 'var(--series-5)' },
    ],
    categories: [
      { id: 'housing', name: 'Housing', groupId: 'general', targetAmount: 0 },
      { id: 'food', name: 'Food', groupId: 'general', targetAmount: 0 },
      { id: 'transportation', name: 'Transportation', groupId: 'general', targetAmount: 0 },
      { id: 'utilities', name: 'Utilities', groupId: 'general', targetAmount: 0 },
      { id: 'insurance', name: 'Insurance', groupId: 'general', targetAmount: 0 },
      { id: 'debt', name: 'Debt Payments', groupId: 'general', targetAmount: 0 },
      { id: 'savings', name: 'Savings', groupId: 'general', targetAmount: 0 },
      { id: 'personal', name: 'Personal', groupId: 'general', targetAmount: 0 },
      { id: 'entertainment', name: 'Entertainment', groupId: 'general', targetAmount: 0 },
      { id: 'giving', name: 'Giving', groupId: 'general', targetAmount: 0 },
      { id: 'misc', name: 'Miscellaneous', groupId: 'general', targetAmount: 0 },
    ],
  },

  custom: {
    id: 'custom',
    name: 'Custom / Blank',
    description: 'Start empty and build your own categories with no preset targets.',
    mode: 'amount',
    groups: [
      { id: 'general', name: 'Categories', targetPercent: 100, color: 'var(--text-muted)' },
    ],
    categories: [],
  },
};

// Fixed categorical order (never cycled/regenerated) matching the validated
// palette in shared/theme.css — used to color individual categories within
// donut/bar charts, distinct from the group-level colors above.
export const CATEGORY_COLORS = [
  'var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-4)',
  'var(--series-5)', 'var(--series-6)', 'var(--series-7)', 'var(--series-8)',
];

export function colorForIndex(i) {
  return CATEGORY_COLORS[i % CATEGORY_COLORS.length];
}

export function instantiateTemplate(templateId) {
  const tpl = TEMPLATES[templateId] || TEMPLATES['50-30-20'];
  return {
    templateId: tpl.id,
    groups: tpl.groups.map((g) => ({ ...g })),
    categories: tpl.categories.map((c) => ({ ...c, id: c.id, custom: false })),
  };
}

export const INCOME_CATEGORY = { id: 'income', name: 'Income', groupId: null };
export const UNCATEGORIZED = { id: 'uncategorized', name: 'Uncategorized', groupId: null };
