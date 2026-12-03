import { monthKey, type AppSettings, type MonthPlan } from '@/db/db'
import {
  ETHIOPIAN_MONTHS,
  ETHIOPIAN_WEEKDAYS,
  ETHIOPIAN_WEEKDAYS_LONG,
  ethiopianToGregorian,
  gregorianToEthiopian,
  type CalendarLanguage,
  type CalendarSystem,
} from '@/lib/ethiopianCalendar'
import { localDateKey } from './calendar'

const ETHIOPIAN_KEY_PREFIX = 'ET-'

export interface BudgetMonth {
  key: string
  system: CalendarSystem
  language: CalendarLanguage
  start: Date
  end: Date
  label: string
  rangeLabel: string
}

type MonthSettings = Pick<AppSettings, 'monthStartDay'>

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function atNoon(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12)
}

function addDays(date: Date, days: number): Date {
  return atNoon(new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 12))
}

function clampStartDay(year: number, month: number, startDay: number): number {
  const lastDay = new Date(year, month, 0, 12).getDate()
  return Math.min(Math.max(1, startDay), lastDay)
}

function calendarMonthKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`
}

function parseEthiopianKey(key: string): { year: number; month: number } | null {
  const match = /^ET-(\d{4})-(\d{2})$/.exec(key)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  if (!Number.isInteger(year) || month < 1 || month > 13) return null
  return { year, month }
}

function parseGregorianKey(key: string): { year: number; month: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(key)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  if (!Number.isInteger(year) || month < 1 || month > 12) return null
  return { year, month }
}

function resolveGregorianParts(year: number, month: number, startDay: number): { start: Date; end: Date } {
  const start = new Date(year, month - 1, clampStartDay(year, month, startDay), 12)
  const nextYear = month === 12 ? year + 1 : year
  const nextMonth = month === 12 ? 1 : month + 1
  const nextStart = new Date(nextYear, nextMonth - 1, clampStartDay(nextYear, nextMonth, startDay), 12)
  return { start, end: addDays(nextStart, -1) }
}

function resolveEthiopianParts(year: number, month: number): { start: Date; end: Date } {
  const start = atNoon(ethiopianToGregorian(year, month, 1))
  const nextYear = month === 13 ? year + 1 : year
  const nextMonth = month === 13 ? 1 : month + 1
  const nextStart = atNoon(ethiopianToGregorian(nextYear, nextMonth, 1))
  return { start, end: addDays(nextStart, -1) }
}

function rangeText(start: Date, end: Date): string {
  const options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }
  return `${start.toLocaleDateString(undefined, options)} – ${end.toLocaleDateString(undefined, options)}`
}

export function budgetMonthKeyForDate(date: Date, settings: MonthSettings, system: CalendarSystem): string {
  if (system === 'ethiopian') {
    const ethiopian = gregorianToEthiopian(date)
    return `${ETHIOPIAN_KEY_PREFIX}${ethiopian.year}-${pad(ethiopian.month)}`
  }
  return monthKey(date, settings.monthStartDay)
}

export function budgetMonthKeyMatchesSystem(key: string, system: CalendarSystem): boolean {
  return system === 'ethiopian' ? Boolean(parseEthiopianKey(key)) : Boolean(parseGregorianKey(key))
}

export function resolveBudgetMonth(
  key: string,
  settings: MonthSettings,
  system: CalendarSystem,
  language: CalendarLanguage,
): BudgetMonth {
  if (system === 'ethiopian') {
    let parts = parseEthiopianKey(key)
    if (!parts) {
      const gregorian = parseGregorianKey(key)
      const seed = gregorian ? new Date(gregorian.year, gregorian.month - 1, 1, 12) : new Date()
      const ethiopian = gregorianToEthiopian(seed)
      parts = { year: ethiopian.year, month: ethiopian.month }
    }
    const { start, end } = resolveEthiopianParts(parts.year, parts.month)
    const monthName = ETHIOPIAN_MONTHS[language][parts.month - 1]
    const era = language === 'am' ? 'ዓ.ም.' : 'E.C.'
    return {
      key: `${ETHIOPIAN_KEY_PREFIX}${parts.year}-${pad(parts.month)}`,
      system,
      language,
      start,
      end,
      label: `${monthName} ${parts.year} ${era}`,
      rangeLabel: rangeText(start, end),
    }
  }

  let parts = parseGregorianKey(key)
  if (!parts) {
    const ethiopian = parseEthiopianKey(key)
    const seed = ethiopian ? atNoon(ethiopianToGregorian(ethiopian.year, ethiopian.month, 1)) : new Date()
    parts = { year: seed.getFullYear(), month: seed.getMonth() + 1 }
  }
  const { start, end } = resolveGregorianParts(parts.year, parts.month, settings.monthStartDay)
  return {
    key: `${parts.year}-${pad(parts.month)}`,
    system,
    language,
    start,
    end,
    label: start.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
    rangeLabel: settings.monthStartDay === 1 ? '' : rangeText(start, end),
  }
}

export function shiftBudgetMonth(
  key: string,
  amount: number,
  settings: MonthSettings,
  system: CalendarSystem,
  language: CalendarLanguage,
): string {
  const period = resolveBudgetMonth(key, settings, system, language)
  if (system === 'ethiopian') {
    const parts = parseEthiopianKey(period.key)
    if (!parts) return period.key
    let month = parts.month + amount
    let year = parts.year
    while (month > 13) { month -= 13; year += 1 }
    while (month < 1) { month += 13; year -= 1 }
    return `${ETHIOPIAN_KEY_PREFIX}${year}-${pad(month)}`
  }
  const parts = parseGregorianKey(period.key)
  if (!parts) return period.key
  const next = new Date(parts.year, parts.month - 1 + amount, 1, 12)
  return `${next.getFullYear()}-${pad(next.getMonth() + 1)}`
}

function legacyBudgetMonthKeys(period: BudgetMonth, settings: MonthSettings): string[] {
  if (period.system !== 'ethiopian') return []
  const keys = [calendarMonthKey(period.start), calendarMonthKey(period.end)]
  if (budgetMonthContainsDate(period, new Date())) keys.push(monthKey(new Date(), settings.monthStartDay))
  return [...new Set(keys.filter((key) => key !== period.key))]
}

export function findPlanForBudgetMonth(
  plans: readonly MonthPlan[],
  period: BudgetMonth,
  settings: MonthSettings,
): MonthPlan | undefined {
  const direct = plans.find((plan) => plan.id === period.key)
  if (direct) return direct
  for (const key of legacyBudgetMonthKeys(period, settings)) {
    const legacy = plans.find((plan) => plan.id === key)
    if (legacy) return legacy
  }
  return undefined
}

export function findReflectionForBudgetMonth<T extends { id: string }>(
  reflections: readonly T[],
  period: BudgetMonth,
  settings: MonthSettings,
): T | undefined {
  const direct = reflections.find((reflection) => reflection.id === period.key)
  if (direct) return direct
  for (const key of legacyBudgetMonthKeys(period, settings)) {
    const legacy = reflections.find((reflection) => reflection.id === key)
    if (legacy) return legacy
  }
  return undefined
}

export function budgetMonthContainsDate(period: BudgetMonth, value: Date | string): boolean {
  const date = typeof value === 'string' ? new Date(value) : value
  const key = localDateKey(date)
  return key >= localDateKey(period.start) && key <= localDateKey(period.end)
}

export function budgetWeekdayLabels(system: CalendarSystem, language: CalendarLanguage): readonly string[] {
  return system === 'ethiopian' ? ETHIOPIAN_WEEKDAYS[language] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
}

export function budgetDayNumber(date: Date, system: CalendarSystem): number {
  return system === 'ethiopian' ? gregorianToEthiopian(date).day : date.getDate()
}

export function formatBudgetDate(
  date: Date,
  system: CalendarSystem,
  language: CalendarLanguage,
  options: { weekday?: boolean } = {},
): string {
  if (system === 'ethiopian') {
    const ethiopian = gregorianToEthiopian(date)
    const weekday = options.weekday ? `${ETHIOPIAN_WEEKDAYS_LONG[language][date.getDay()]}, ` : ''
    return `${weekday}${ETHIOPIAN_MONTHS[language][ethiopian.month - 1]} ${ethiopian.day}, ${ethiopian.year}`
  }
  return date.toLocaleDateString(undefined, {
    ...(options.weekday ? { weekday: 'long' as const } : {}),
    month: 'long',
    day: 'numeric',
  })
}
