export type PaymentProvider =
  | 'telebirr'
  | 'cbe'
  | 'awash'
  | 'dashen'
  | 'boa'
  | 'mpesa'
  | 'ethio-telecom'
  | 'sacco'
  | 'unknown'

export type PaymentDirection = 'debit' | 'credit' | 'unknown'

export interface ParsedPaymentSms {
  provider: PaymentProvider
  providerLabel: string
  direction: PaymentDirection
  amount: number | null
  currency: string
  summary: string
}

const PROVIDER_HINTS: Array<{ id: PaymentProvider; label: string; pattern: RegExp }> = [
  { id: 'telebirr', label: 'Telebirr', pattern: /telebirr|127\b|e-mail/i },
  { id: 'cbe', label: 'Commercial Bank (CBE)', pattern: /commercial bank|cbe\b|combank/i },
  { id: 'awash', label: 'Awash Bank', pattern: /awash/i },
  { id: 'dashen', label: 'Dashen Bank', pattern: /dashen/i },
  { id: 'boa', label: 'Bank of Abyssinia', pattern: /abyssinia|boa\b/i },
  { id: 'mpesa', label: 'M-Pesa', pattern: /m-?pesa|mpesa/i },
  { id: 'ethio-telecom', label: 'Ethio telecom', pattern: /ethio\s*telecom|ethiotele|airtime|prepaid/i },
  { id: 'sacco', label: 'SACCO / cooperative', pattern: /sacco|co-?operative|equb|iddir/i },
]

const AMOUNT_PATTERN = /(?:ETB|KES|USD|Birr)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)|([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*(?:ETB|KES|birr)/i

function detectProvider(sender: string, body: string): { provider: PaymentProvider; providerLabel: string } {
  const haystack = `${sender} ${body}`.toLowerCase()
  for (const hint of PROVIDER_HINTS) {
    if (hint.pattern.test(haystack)) return { provider: hint.id, providerLabel: hint.label }
  }
  return { provider: 'unknown', providerLabel: 'Mobile money or bank' }
}

function detectDirection(body: string): PaymentDirection {
  const lower = body.toLowerCase()
  if (/(debited|deducted|paid|sent|transferred\s+to|withdrawn|purchase|spent|payment\s+of)/i.test(lower)) return 'debit'
  if (/(received|credited|deposited|transferred\s+from|incoming)/i.test(lower)) return 'credit'
  return 'unknown'
}

function parseAmount(body: string): { amount: number | null; currency: string } {
  const match = body.match(AMOUNT_PATTERN)
  if (!match) return { amount: null, currency: 'ETB' }
  const raw = (match[1] ?? match[2] ?? '').replace(/,/g, '')
  const amount = Number(raw)
  const currency = /KES/i.test(match[0]) ? 'KES' : /USD/i.test(match[0]) ? 'USD' : 'ETB'
  return { amount: Number.isFinite(amount) ? amount : null, currency }
}

function buildSummary(providerLabel: string, direction: PaymentDirection, amount: number | null, currency: string): string {
  const action = direction === 'debit' ? 'Money out' : direction === 'credit' ? 'Money in' : 'Movement'
  const value = amount != null ? `${currency} ${amount.toLocaleString()}` : 'amount unclear'
  return `${action} · ${providerLabel} · ${value}`
}

export function parsePaymentSms(sender: string, body: string): ParsedPaymentSms {
  const trimmed = body.trim()
  const { provider, providerLabel } = detectProvider(sender, trimmed)
  const direction = detectDirection(trimmed)
  const { amount, currency } = parseAmount(trimmed)
  return {
    provider,
    providerLabel,
    direction,
    amount,
    currency,
    summary: buildSummary(providerLabel, direction, amount, currency),
  }
}