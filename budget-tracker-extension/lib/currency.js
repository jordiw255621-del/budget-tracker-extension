// Currency formatting + live conversion using cached FX rates.
// Amounts are stored in settings.baseCurrency; conversion multiplies by the
// cached rate (base -> target) fetched daily by the background worker.

export const SUPPORTED_CURRENCIES = [
  { code: 'USD', symbol: '$', name: 'US Dollar' },
  { code: 'EUR', symbol: '€', name: 'Euro' },
  { code: 'GBP', symbol: '£', name: 'British Pound' },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar' },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar' },
  { code: 'NZD', symbol: 'NZ$', name: 'New Zealand Dollar' },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen' },
  { code: 'CNY', symbol: '¥', name: 'Chinese Yuan' },
  { code: 'INR', symbol: '₹', name: 'Indian Rupee' },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar' },
  { code: 'HKD', symbol: 'HK$', name: 'Hong Kong Dollar' },
  { code: 'CHF', symbol: 'Fr', name: 'Swiss Franc' },
  { code: 'ZAR', symbol: 'R', name: 'South African Rand' },
  { code: 'BRL', symbol: 'R$', name: 'Brazilian Real' },
  { code: 'MXN', symbol: 'MX$', name: 'Mexican Peso' },
];

export function symbolFor(code) {
  return SUPPORTED_CURRENCIES.find((c) => c.code === code)?.symbol || code;
}

// Convert an amount stored in `fromCurrency` into `toCurrency` using a rates
// table keyed by currency code, expressed relative to `ratesBase`.
export function convert(amount, fromCurrency, toCurrency, ratesBase, rates) {
  if (fromCurrency === toCurrency) return amount;
  if (!rates || Object.keys(rates).length === 0) return amount; // no data yet, pass through

  // rates[code] = units of `code` per 1 unit of ratesBase
  const rateFrom = fromCurrency === ratesBase ? 1 : rates[fromCurrency];
  const rateTo = toCurrency === ratesBase ? 1 : rates[toCurrency];
  if (!rateFrom || !rateTo) return amount;

  const inBase = amount / rateFrom;
  return inBase * rateTo;
}

export function formatMoney(amount, currencyCode, { signDisplay = 'auto', maxFractionDigits } = {}) {
  const digits = maxFractionDigits ?? (['JPY', 'KRW'].includes(currencyCode) ? 0 : 2);
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: currencyCode,
      signDisplay,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(amount);
  } catch {
    const symbol = symbolFor(currencyCode);
    const sign = amount < 0 ? '-' : '';
    return `${sign}${symbol}${Math.abs(amount).toFixed(digits)}`;
  }
}
