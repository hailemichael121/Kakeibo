import { db, uid, type PaymentSignal } from './db'
import { parsePaymentSms } from '@/domain/paymentSms'

export async function listPaymentSignals(limit = 200): Promise<PaymentSignal[]> {
  return db.paymentSignals.orderBy('receivedAt').reverse().limit(limit).toArray()
}

export async function savePaymentSignal(input: {
  sender: string
  body: string
  receivedAt?: string
}): Promise<PaymentSignal | null> {
  const body = input.body.trim()
  if (!body) return null
  const existing = await db.paymentSignals.where('body').equals(body).first()
  if (existing) return null

  const parsed = parsePaymentSms(input.sender, body)
  if (parsed.amount == null || parsed.amount <= 0) return null

  const now = new Date().toISOString()
  const signal: PaymentSignal = {
    id: uid(),
    provider: parsed.provider,
    providerLabel: parsed.providerLabel,
    direction: parsed.direction,
    amount: parsed.amount,
    currency: parsed.currency,
    sender: input.sender.trim() || 'Unknown',
    body,
    summary: parsed.summary,
    receivedAt: input.receivedAt ?? now,
    status: parsed.direction === 'debit' ? 'pending' : 'info',
    expenseId: null,
    createdAt: now,
  }
  await db.paymentSignals.put(signal)
  return signal
}

export async function dismissPaymentSignal(id: string): Promise<void> {
  await db.paymentSignals.update(id, { status: 'dismissed' })
}

export async function linkPaymentSignalExpense(id: string, expenseId: string): Promise<void> {
  await db.paymentSignals.update(id, { status: 'registered', expenseId })
}