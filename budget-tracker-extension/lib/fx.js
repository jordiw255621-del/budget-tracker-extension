// Fetches daily FX rates. Tries exchangerate.host first (as requested), and
// falls back to frankfurter.app (also free, no API key) if that fails —
// exchangerate.host has occasionally required a key since a 2023 ownership
// change, so a fallback keeps live conversion working without user setup.

const SUPPORTED_CODES = [
  'USD', 'EUR', 'GBP', 'AUD', 'CAD', 'NZD', 'JPY', 'CNY', 'INR', 'SGD', 'HKD', 'CHF', 'ZAR', 'BRL', 'MXN',
];

async function fetchFromExchangerateHost(base) {
  const url = `https://api.exchangerate.host/latest?base=${base}&symbols=${SUPPORTED_CODES.join(',')}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`exchangerate.host HTTP ${res.status}`);
  const data = await res.json();
  if (!data || data.success === false || !data.rates) throw new Error('exchangerate.host bad payload');
  return data.rates;
}

async function fetchFromFrankfurter(base) {
  const url = `https://api.frankfurter.app/latest?from=${base}&to=${SUPPORTED_CODES.filter((c) => c !== base).join(',')}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`frankfurter HTTP ${res.status}`);
  const data = await res.json();
  if (!data || !data.rates) throw new Error('frankfurter bad payload');
  return { ...data.rates, [base]: 1 };
}

export async function fetchFxRates(base = 'USD') {
  try {
    return { rates: await fetchFromExchangerateHost(base), source: 'exchangerate.host' };
  } catch (err) {
    console.warn('[fx] exchangerate.host failed, falling back to frankfurter.app:', err.message);
    const rates = await fetchFromFrankfurter(base);
    return { rates, source: 'frankfurter.app' };
  }
}
