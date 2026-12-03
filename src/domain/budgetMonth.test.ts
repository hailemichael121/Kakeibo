import { describe, expect, it } from 'vitest'
import type { MonthPlan } from '@/db/db'
import { localDateKey } from './calendar'
import {
  budgetMonthContainsDate,
  budgetMonthKeyForDate,
  budgetMonthKeyMatchesSystem,
  findPlanForBudgetMonth,
  resolveBudgetMonth,
  shiftBudgetMonth,
} from './budgetMonth'

const settings = { monthStartDay: 1 }
const plan = (id: string): MonthPlan => ({ id, income: 1000, fixed: 200, savingsTarget: null, updatedAt: '2026-11-01T00:00:00.000Z' })

describe('Ethiopian budget months', () => {
  it('keeps the current budget on Hidar while the Gregorian month changes', () => {
    const key = budgetMonthKeyForDate(new Date(2026, 11, 3, 12), settings, 'ethiopian')
    expect(key).toBe('ET-2019-03')

    const period = resolveBudgetMonth(key, settings, 'ethiopian', 'en')
    expect(localDateKey(period.start)).toBe('2026-11-10')
    expect(localDateKey(period.end)).toBe('2026-12-09')
    expect(period.label).toBe('Hidar 2019 E.C.')
    expect(budgetMonthContainsDate(period, new Date(2026, 11, 3, 12))).toBe(true)
    expect(budgetMonthContainsDate(period, new Date(2026, 11, 10, 12))).toBe(false)
  })

  it('finds the existing Gregorian November plan for Hidar without moving data', () => {
    const period = resolveBudgetMonth('ET-2019-03', settings, 'ethiopian', 'en')
    const existing = [plan('2026-11'), plan('2026-12')]
    expect(findPlanForBudgetMonth(existing, period, settings)?.id).toBe('2026-11')
  })

  it('shifts across the thirteenth Ethiopian month and new year', () => {
    expect(shiftBudgetMonth('ET-2019-13', 1, settings, 'ethiopian', 'en')).toBe('ET-2020-01')
    expect(shiftBudgetMonth('ET-2019-03', -1, settings, 'ethiopian', 'en')).toBe('ET-2019-02')
  })

  it('uses Amharic month names when requested', () => {
    const period = resolveBudgetMonth('ET-2019-03', settings, 'ethiopian', 'am')
    expect(period.label).toBe('ኅዳር 2019 ዓ.ም.')
  })

  it('matches only Ethiopian keys when the Ethiopian calendar is active', () => {
    expect(budgetMonthKeyMatchesSystem('ET-2019-03', 'ethiopian')).toBe(true)
    expect(budgetMonthKeyMatchesSystem('2026-11', 'ethiopian')).toBe(false)
    expect(budgetMonthKeyMatchesSystem('2026-11', 'gregorian')).toBe(true)
  })
})

describe('Gregorian budget months', () => {
  it('keeps the existing start-day behaviour', () => {
    const key = budgetMonthKeyForDate(new Date(2026, 10, 20, 12), { monthStartDay: 15 }, 'gregorian')
    expect(key).toBe('2026-11')

    const period = resolveBudgetMonth(key, { monthStartDay: 15 }, 'gregorian', 'en')
    expect(localDateKey(period.start)).toBe('2026-11-15')
    expect(localDateKey(period.end)).toBe('2026-12-14')
    expect(period.label).toBe('November 2026')
  })

  it('converts an Ethiopian key to the Gregorian month containing its start', () => {
    const period = resolveBudgetMonth('ET-2019-03', settings, 'gregorian', 'en')
    expect(period.key).toBe('2026-11')
    expect(localDateKey(period.start)).toBe('2026-11-01')
  })
})
