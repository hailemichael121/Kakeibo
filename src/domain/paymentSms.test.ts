import { describe, expect, it } from 'vitest'
import { parsePaymentSms } from './paymentSms'

describe('parsePaymentSms', () => {
  it('parses a Telebirr debit', () => {
    const parsed = parsePaymentSms('127', 'Your Telebirr account has been debited ETB 250.00. Balance ETB 1,200.00')
    expect(parsed.provider).toBe('telebirr')
    expect(parsed.direction).toBe('debit')
    expect(parsed.amount).toBe(250)
  })

  it('parses a CBE credit', () => {
    const parsed = parsePaymentSms('CBE', 'Dear customer, your account has been credited with ETB 5,000.00')
    expect(parsed.provider).toBe('cbe')
    expect(parsed.direction).toBe('credit')
    expect(parsed.amount).toBe(5000)
  })

  it('parses M-Pesa style text', () => {
    const parsed = parsePaymentSms('MPESA', 'You have received ETB 120.00 from 2519XXXXXXX')
    expect(parsed.provider).toBe('mpesa')
    expect(parsed.direction).toBe('credit')
    expect(parsed.amount).toBe(120)
  })
})