import type { Expense } from '@/db/db'

export interface ExpenseFilter {
  category: string
  start: string
  end: string
}

export function filterExpenses(expenses: readonly Expense[], filter: ExpenseFilter): Expense[] {
  return expenses.filter((expense) => {
    if (filter.category !== 'All' && expense.category !== filter.category) return false
    const day = expense.date.slice(0, 10)
    if (filter.start && day < filter.start) return false
    if (filter.end && day > filter.end) return false
    return true
  })
}

export function hasActiveExpenseFilter(filter: ExpenseFilter): boolean {
  return filter.category !== 'All' || Boolean(filter.start) || Boolean(filter.end)
}
