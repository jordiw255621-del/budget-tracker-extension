# Budget & Finance Tracker

A privacy-first Chrome extension (Manifest V3) for tracking personal spending against a budget — entirely offline-first. All data lives in `chrome.storage.local` on your own device; the only network calls the extension ever makes are to fetch public currency exchange rates. No accounts, no analytics, no telemetry, no server.

It's built for anyone who wants a Mint/YNAB-style visual budgeting experience — category breakdowns, budget-vs-actual charts, a money-flow diagram, recurring-subscription detection, plain-language spending recaps — baked directly into the browser, without handing financial data to a third party.

## Features

- **Quick-access popup** — toolbar shortcut showing "Today", "This week", and "Budget left this month" stats, your last 5 transactions, and a one-click add-transaction button.
- **Full dashboard** — a 4-tab SPA (Overview, Transactions, Budget, Settings) opened as its own tab, with no framework or build step behind it.
- **Overview** — month-to-date spent/income/net cards, a Sankey-style money-flow diagram, a spending-by-category donut chart, budget-vs-actual bars, an auto-generated plain-English weekly recap, and a rule-based financial health summary.
- **Budget templates** — built-in **50/30/20 Rule**, **Zero-Based Budget**, or a blank **Custom** template. Categories, groups, and monthly income are fully editable.
- **Guided transaction entry** — a step-by-step flow (type → amount → date → category → note → confirm) with editable "chips" for each step, plus category autocomplete that can create new categories on the fly.
- **Transactions view** — List (sortable/filterable table), Calendar (spend-intensity heatmap with per-day drill-in), and Subscriptions (auto-detected recurring charges) modes.
- **Recurring-charge detection** — a local heuristic clusters expenses by category and similar amount (within 5%) recurring across 3+ months, estimating next occurrence and total monthly recurring spend.
- **Multi-currency support** — separate "entry currency" and "display currency," with live FX conversion across 15 supported currencies.
- **Live exchange rates** — fetched daily via `exchangerate.host` (falling back to `frankfurter.app`), refreshed via a daily alarm, on install/startup, or on demand from Settings.
- **Data ownership** — export your full data as JSON, or reset everything, right from Settings.
- **Light/dark theme** — follows the OS `prefers-color-scheme`, no manual toggle needed.

## How it works

- **No build step, no bundler, no framework, no external chart library.** Pure vanilla JS ES modules, loaded directly by the browser. All charts (donut, bar, sparkline, money-flow ribbon) are hand-rolled with raw SVG — MV3's content security policy blocks remote/CDN scripts, so everything is same-origin and bundled locally.
- **Insights are rule-based, not AI.** The "recap" and "financial health" copy reads like AI-generated commentary but is produced entirely by local pattern-matching and arithmetic over your own data — no LLM involved.
- **Data model** — everything is stored under `chrome.storage.local` (never synced) across five keys: `settings`, `budget`, `transactions`, `fxData`, and a not-yet-surfaced `taxChecklist`.
- **Permissions** — `storage` (local data), `alarms` (daily FX refresh), `tabs` (reuse/focus an already-open dashboard tab), and host permissions limited to the two FX rate APIs.

## Project structure

```
budget-tracker-extension/
├── manifest.json          # Manifest V3 config
├── background/            # Service worker (FX rate fetching/alarms)
├── popup/                 # Toolbar popup UI
├── dashboard/              # Full-tab dashboard SPA
│   └── views/              # Overview, Budget, Transactions, Settings, Transaction flow, Modal
├── lib/                   # Shared modules: storage, currency/FX, insights, charts, utils, templates
├── shared/                 # Shared theme (light/dark) CSS
├── icons/                  # Extension icons
└── test-harness/           # Mocks the chrome.* API so the popup/dashboard can be run in a plain browser tab for manual UI testing (not shipped, not in manifest.json)
```

## Installing locally

1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select the `budget-tracker-extension/` directory.
4. Pin the extension and click its icon to get started.
