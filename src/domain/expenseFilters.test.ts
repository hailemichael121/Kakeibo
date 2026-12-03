import { describe, expect, it } from 'vitest'
import type { Expense } from '@/db/db'
import { filterExpenses, hasActiveExpenseFilter } from './expenseFilters'

const expense = (id: string, category: string, date: string): Expense => ({
  id,
  amount: 10,
  category,
  pause: null,
  date,
  createdAt: '2026-12-01T12:00:00.000Z',
  updatedAt: '2026-12-01T12:00:00.000Z',
  deletedAt: null,
})

const expenses = [
  expense('a', 'Optional', '2026-12-02'),
  expense('b', 'Survival', '2026-12-09'),
  expense('c', 'Optional', '2026-12-15'),
]

describe('expense filters', () => {
  it('filters by category', () => {
    expect(filterExpenses(expenses, { category: 'Optional', start: '', end: '' }).map((item) => item.id)).toEqual(['a', 'c'])
  })

  it('filters by an inclusive date range', () => {
    expect(filterExpenses(expenses, { category: 'All', start: '2026-12-03', end: '2026-12-14' }).map((item) => item.id)).toEqual(['b'])
  })

  it('combines category and date filters', () => {
    expect(filterExpenses(expenses, { category: 'Optional', start: '2026-12-10', end: '2026-12-20' }).map((item) => item.id)).toEqual(['c'])
  })

  it('detects whether any filter is active', () => {
    expect(hasActiveExpenseFilter({ category: 'All', start: '', end: '' })).toBe(false)
    expect(hasActiveExpenseFilter({ category: 'Optional', start: '', end: '' })).toBe(true)
    expect(hasActiveExpenseFilter({ category: 'All', start: '2026-12-01', end: '' })).toBe(true)
    expect(hasActiveExpenseFilter({ category: 'All', start: '', end: '2026-12-31' })).toBe(true)
  })
})
