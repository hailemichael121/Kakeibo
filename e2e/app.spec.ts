import { readFile, writeFile } from 'node:fs/promises'
import ExcelJS from 'exceljs'
import { expect, test, type Page } from 'playwright/test'

declare global {
  interface Window {
    __reminders?: { enabled: boolean; middayTime: string; nightTime: string; weeklyEnabled: boolean; weeklyDay: number }
  }
}

async function completeMandatoryLock(page: Page, pin = '2468') {
  const setup = page.getByRole('dialog', { name: 'Protect Kakeibo' })
  try {
    await setup.waitFor({ state: 'visible', timeout: 20_000 })
  } catch {
    return
  }
  await page.getByLabel('New PIN', { exact: true }).fill(pin)
  await page.getByLabel('Confirm PIN', { exact: true }).fill(pin)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(setup).toHaveCount(0)
}

async function unlockIfNeeded(page: Page, pin = '2468') {
  if (await page.getByRole('dialog', { name: 'Protect Kakeibo' }).count()) return
  const locked = page.getByRole('dialog', { name: 'Kakeibo is locked' })
  try {
    await locked.waitFor({ state: 'visible', timeout: 5000 })
  } catch {
    return
  }
  const keypad = page.locator('.lock-keypad')
  await expect(keypad.getByRole('button', { name: '1', exact: true })).toBeEnabled({ timeout: 20_000 })
  await keypad.getByRole('button', { name: 'Clear PIN' }).click()
  for (const digit of pin) {
    await keypad.getByRole('button', { name: digit, exact: true }).click()
  }
  await expect(locked).toHaveCount(0, { timeout: 10_000 })
}

async function waitForShell(page: Page) {
  await expect(page.locator('.loading-skeleton')).toHaveCount(0)
  await completeMandatoryLock(page)
}

async function waitForApp(page: Page) {
  await waitForShell(page)
  await unlockIfNeeded(page)
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (await page.locator('.app-shell').isVisible()) return
    if (await page.getByRole('dialog', { name: 'Protect Kakeibo' }).isVisible()) {
      await completeMandatoryLock(page)
      continue
    }
    if (await page.getByRole('dialog', { name: 'Kakeibo is locked' }).isVisible()) {
      await unlockIfNeeded(page)
      continue
    }
    if ((await page.locator('.loading-skeleton').count()) > 0) {
      await expect(page.locator('.loading-skeleton')).toHaveCount(0)
      continue
    }
    await page.waitForTimeout(150)
  }
  await expect(page.locator('.app-shell')).toBeVisible()
}

async function completeOnboarding(page: Page) {
  await page.goto('/')
  await waitForApp(page)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByLabel('Monthly take-home income').fill('5000')
  await page.getByLabel('Fixed costs').fill('1000')
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Skip target' }).click()
  await expect(page.locator('.onboarding-card')).toHaveCount(0)
}

async function seedImportFile(): Promise<string> {
  const source = JSON.parse(await readFile('sample-data/expenses.seed.json', 'utf8')) as { expenses: Array<Record<string, unknown>> }
  const today = new Date()
  source.expenses = source.expenses.map((expense, index) => {
    const date = new Date(today.getFullYear(), today.getMonth(), Math.max(1, today.getDate() - index))
    return {
      ...expense,
      date: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`,
    }
  })
  const path = '/tmp/opencode/kakeibo-e2e-seed.json'
  await writeFile(path, JSON.stringify(source))
  return path
}

async function writeJsonFile(name: string, payload: unknown): Promise<string> {
  const path = `/tmp/opencode/${name}.json`
  await writeFile(path, JSON.stringify(payload))
  return path
}

function currentMonthDate(day: number): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

async function openHistoryActions(page: Page) {
  await page.getByRole('button', { name: 'History actions' }).click()
  await expect(page.locator('.history-actions-popover')).toBeVisible()
}

async function setFilterRange(page: Page, start: string, end: string) {
  await page.getByRole('button', { name: 'Custom range', exact: true }).click()
  const pick = async (label: 'Filter from date' | 'Filter to date', isoDate: string) => {
    const day = String(Number(isoDate.split('-')[2]))
    await page.getByRole('button', { name: new RegExp(`^${label}:`) }).click()
    const picker = page.getByRole('dialog', { name: label })
    await picker.locator('button.date-picker-day').filter({ hasText: new RegExp(`^${day}$`) }).first().click()
  }
  await pick('Filter from date', start)
  await pick('Filter to date', end)
}

async function addExpense(page: Page, amount = '12.5', details?: { from: string; to: string; people: string }) {
  await page.locator('.sidebar-add').click()
  await expect(page.getByRole('dialog', { name: 'Add expense' })).toBeVisible()
  for (const key of amount) {
    await page.getByRole('button', { name: key === '.' ? '.' : key, exact: true }).click()
  }
  await page.locator('.category-chips button', { hasText: 'Optional' }).click()
  await page.getByRole('button', { name: /Expense date/ }).click()
  await expect(page.getByRole('dialog', { name: 'Expense date' })).toBeVisible()
  await page.getByRole('dialog', { name: /date/i }).getByRole('button', { name: 'Today', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Expense date' })).toHaveCount(0)
  if (details) {
    await page.getByRole('button', { name: 'Additional details' }).click()
    await expect(page.locator('#expense-details')).toHaveClass(/open/)
    await page.getByLabel('From', { exact: true }).fill(details.from)
    await page.getByLabel('To', { exact: true }).fill(details.to)
    await page.getByLabel('People', { exact: true }).fill(details.people)
  }
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('status')).toContainText('Expense saved')
}

test.describe('Kakeibo app', () => {
  test('adds an expense with the custom date picker and undoes a custom-confirmed delete', async ({ page }) => {
    await completeOnboarding(page)
    await addExpense(page)

    const row = page.locator('.recent-panel .expense-row').first()
    await expect(row).toContainText('Optional')
    await row.hover()
    await row.locator('button[title="Delete expense"]').click()
    await expect(page.getByRole('alertdialog', { name: 'Delete this expense?' })).toBeVisible()
    await page.getByRole('button', { name: 'Cancel' }).click()
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    await expect(row).toBeVisible()

    await row.hover()
    await row.locator('button[title="Delete expense"]').click()
    await page.getByRole('alertdialog', { name: 'Delete this expense?' }).getByRole('button', { name: 'Delete expense', exact: true }).click()
    await expect(page.getByRole('status')).toContainText('Expense deleted')
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(page.getByRole('status')).toHaveCount(0)
    await expect(page.locator('.recent-panel .expense-row').first()).toContainText('Optional')
  })

  test('optional expense details persist through reload and edit', async ({ page }) => {
    await completeOnboarding(page)
    await addExpense(page, '260', { from: 'Megenagna', to: 'Bole', people: '4' })

    const row = page.locator('.recent-panel .expense-row').first()
    await expect(row).toContainText('Megenagna → Bole')
    await expect(row).toContainText('4 people')

    await page.reload()
    await waitForApp(page)
    const reloaded = page.locator('.recent-panel .expense-row').first()
    await expect(reloaded).toContainText('4 people')
    await reloaded.hover()
    await reloaded.locator('button[title="Edit expense"]').click()
    await expect(page.getByRole('dialog', { name: 'Add expense' })).toBeVisible()
    await expect(page.locator('#expense-details')).toHaveClass(/open/)
    await expect(page.getByLabel('From', { exact: true })).toHaveValue('Megenagna')
    await expect(page.getByLabel('To', { exact: true })).toHaveValue('Bole')
    await expect(page.getByLabel('People', { exact: true })).toHaveValue('4')

    await page.getByLabel('From', { exact: true }).fill('Office')
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByRole('status')).toContainText('Expense updated')
    await expect(page.locator('.recent-panel .expense-row').first()).toContainText('Office → Bole')
  })

  test('saved expenses survive a hard reload', async ({ page }) => {
    await completeOnboarding(page)
    await addExpense(page, '77')
    await expect(page.locator('.recent-panel .expense-row').first()).toContainText('Optional')

    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Page.reload', { ignoreCache: true })
    await waitForApp(page)
    await expect(page.locator('.recent-panel .expense-row').first()).toContainText('Optional')
  })

  test('data and onboarding return if IndexedDB is cleared', async ({ page, context }) => {
    await completeOnboarding(page)
    await addExpense(page, '77')
    await expect(page.locator('.recent-panel .expense-row').first()).toContainText('Optional')

    const cdp = await context.newCDPSession(page)
    await cdp.send('Storage.clearDataForOrigin', {
      origin: new URL(page.url()).origin,
      storageTypes: 'indexeddb',
    })
    await page.reload()
    await waitForApp(page)

    await expect(page.locator('.onboarding-card')).toHaveCount(0)
    await expect(page.locator('.recent-panel .expense-row').first()).toContainText('Optional')
  })

  test('typing in optional details does not feed the amount keypad', async ({ page }) => {
    await completeOnboarding(page)
    await page.locator('.sidebar-add').click()
    for (const key of '260') await page.getByRole('button', { name: key, exact: true }).click()
    await page.getByRole('button', { name: 'Additional details' }).click()
    const from = page.getByLabel('From', { exact: true })
    await from.click()
    await from.pressSequentially('Gate 4')
    await expect(from).toHaveValue('Gate 4')
    const people = page.getByLabel('People', { exact: true })
    await people.click()
    await people.pressSequentially('4')
    await expect(people).toHaveValue('4')
    const amount = page.getByLabel('Expense amount')
    await expect(amount).toHaveValue('260')
    await amount.click()
    await amount.fill('275.5')
    await expect(amount).toHaveValue('275.5')
  })

  test('optional expense details stay usable on a phone-sized screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await completeOnboarding(page)
    await page.locator('.mobile-floating-add').click()
    await expect(page.getByRole('dialog', { name: 'Add expense' })).toBeVisible()
    for (const key of '85') await page.getByRole('button', { name: key, exact: true }).click()
    await page.locator('.category-chips button', { hasText: 'Optional' }).click()
    await page.getByRole('button', { name: 'Additional details' }).click()
    await expect(page.locator('#expense-details')).toHaveClass(/open/)
    await page.getByLabel('From', { exact: true }).fill('Home')
    await page.getByLabel('To', { exact: true }).fill('Market')
    await page.getByLabel('People', { exact: true }).fill('2')
    await page.getByRole('button', { name: 'Done' }).click()
    await expect(page.getByRole('status')).toContainText('Expense saved')
    await expect(page.locator('.recent-panel .expense-row').first()).toContainText('Home → Market')
    await expect(page.locator('.recent-panel .expense-row').first()).toContainText('2 people')
  })

  test('factory reset requires a custom confirmation and restores the first-run state', async ({ page }) => {
    await completeOnboarding(page)
    await addExpense(page)

    await page.locator('.side-nav button', { hasText: 'Settings' }).click()
    await page.getByRole('heading', { name: 'Your data' }).click()
    await page.getByRole('button', { name: 'Factory reset' }).click()
    const dialog = page.getByRole('alertdialog', { name: 'Factory reset Kakeibo?' })
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('permanently deleted')
    await page.getByRole('button', { name: 'Keep my data' }).click()
    await expect(page.getByRole('alertdialog')).toHaveCount(0)

    await page.getByRole('button', { name: 'Factory reset' }).click()
    await page.getByRole('button', { name: 'Reset everything' }).click()
    await expect(page.getByRole('dialog', { name: 'Protect Kakeibo' })).toBeVisible({ timeout: 15000 })

    await page.reload()
    await waitForApp(page)
    await expect(page.getByText('Welcome to Kakeibo')).toBeVisible()
  })

  test('JSON import preserves optional details and skips duplicates', async ({ page }) => {
    await completeOnboarding(page)
    await addExpense(page, '12.5')
    await page.locator('.side-nav button', { hasText: 'History' }).click()
    await openHistoryActions(page)
    const input = page.locator('.history-actions-popover input[type="file"]')
    const preview = page.getByRole('dialog', { name: 'Review import' })
    const seedPath = await seedImportFile()

    await input.setInputFiles(seedPath)
    await expect(preview).toBeVisible()
    await expect(preview).toContainText('4 ready to import')
    await preview.getByRole('button', { name: 'Import 4 expenses' }).click()
    await expect(page.getByRole('status')).toContainText('4 expenses imported')
    const shared = page.locator('.expense-row', { hasText: 'Shared transport' })
    await expect(shared).toContainText('Megenagna → Bole')
    await expect(shared).toContainText('4 people')
    await expect(page.locator('.expense-row')).toHaveCount(5)

    await openHistoryActions(page)
    await input.setInputFiles(seedPath)
    await expect(preview).toBeVisible()
    await preview.getByRole('button', { name: 'Import 4 expenses' }).click()
    await expect(page.getByRole('status')).toContainText('No new expenses · 4 duplicates skipped')
    await expect(page.locator('.expense-row')).toHaveCount(5)
  })

  test('imports a transactions seed after choosing its period and mapping categories', async ({ page }) => {
    await completeOnboarding(page)
    await page.locator('.side-nav button', { hasText: 'History' }).click()
    const seedPath = await writeJsonFile('kakeibo-e2e-transactions', {
      schemaVersion: '1.0',
      type: 'expense-seed',
      currency: 'ETB',
      period: { startDay: 2, endDay: 4, label: 'Salary cycle' },
      transactions: [
        { id: 'seed-001', day: 2, amount: 300, description: 'Metshaf gift', category: 'Gifts', pause: 'Regret it', people: '2' },
        { id: 'seed-002', day: 3, amount: 1200, description: 'Family gathering payment', category: 'Family' },
        { id: 'seed-003', day: 4, amount: 45, description: 'Taxi to work', category: 'Transport', from: 'Work', to: 'Home' },
      ],
    })
    const preview = page.getByRole('dialog', { name: 'Review import' })

    await openHistoryActions(page)
    await page.locator('.history-actions-popover input[type="file"]').setInputFiles(seedPath)
    await expect(preview).toBeVisible()
    await expect(preview).toContainText('3 records need a period')
    await expect(preview.getByRole('button', { name: 'Import 0 expenses' })).toBeDisabled()

    await preview.getByLabel('Period start', { exact: true }).fill(currentMonthDate(2))
    await expect(preview.getByLabel('Period end', { exact: true })).toHaveValue(currentMonthDate(4))
    await expect(preview).toContainText('3 ready to import')
    await expect(preview).toContainText(currentMonthDate(2))
    await expect(preview.getByRole('button', { name: 'Import 3 expenses' })).toBeDisabled()

    await preview.getByLabel('Map Gifts to a category').selectOption('Extra')
    await preview.getByLabel('Map Family to a category').selectOption('Survival')
    await preview.getByLabel('Map Transport to a category').selectOption('Optional')
    await expect(preview.getByRole('button', { name: 'Import 3 expenses' })).toBeEnabled()
    await preview.getByRole('button', { name: 'Import 3 expenses' }).click()

    await expect(page.getByRole('status')).toContainText('3 expenses imported')
    await expect(page.locator('.expense-row')).toHaveCount(3)
    const gift = page.locator('.expense-row', { hasText: 'Metshaf gift' })
    await expect(gift).toContainText('Extra')
    await expect(gift).toContainText('Regret')
    await expect(gift).toContainText('2 people')
    await expect(page.locator('.expense-row', { hasText: 'Family gathering payment' })).toContainText('Survival')
    await expect(page.locator('.expense-row', { hasText: 'Taxi to work' })).toContainText('Work → Home')
  })

  test('imports a standalone array and resolves day-only dates from a chosen period', async ({ page }) => {
    await completeOnboarding(page)
    await page.locator('.side-nav button', { hasText: 'History' }).click()
    const seedPath = await writeJsonFile('kakeibo-e2e-array', [
      { amount: 180, category: 'Survival', date: currentMonthDate(1), description: 'Taxi to work', people: 2 },
      { amount: 260, category: 'Optional', day: 15, description: 'Shared transport', from: 'Megenagna', to: 'Bole', peopleCount: 4 },
    ])
    const preview = page.getByRole('dialog', { name: 'Review import' })

    await openHistoryActions(page)
    await page.locator('.history-actions-popover input[type="file"]').setInputFiles(seedPath)
    await expect(preview).toBeVisible()
    await expect(preview).toContainText('1 record needs a period')
    await expect(preview.getByRole('button', { name: 'Import 1 expense' })).toBeDisabled()

    await preview.getByLabel('Period start', { exact: true }).fill(currentMonthDate(1))
    await preview.getByLabel('Period end', { exact: true }).fill(currentMonthDate(28))
    await expect(preview).toContainText('2 ready to import')
    await expect(preview).toContainText(currentMonthDate(15))
    await expect(preview.getByRole('button', { name: 'Import 2 expenses' })).toBeEnabled()
    await preview.getByRole('button', { name: 'Import 2 expenses' }).click()

    await expect(page.getByRole('status')).toContainText('2 expenses imported')
    await expect(page.locator('.expense-row')).toHaveCount(2)
    const shared = page.locator('.expense-row', { hasText: 'Shared transport' })
    await expect(shared).toContainText('Megenagna → Bole')
    await expect(shared).toContainText('4 people')
    await expect(page.locator('.expense-row', { hasText: 'Taxi to work' })).toContainText('2 people')
  })

  test('imports a backup expenses table without inventing a pause', async ({ page }) => {
    await completeOnboarding(page)
    await page.locator('.side-nav button', { hasText: 'History' }).click()
    const backupPath = await writeJsonFile('kakeibo-e2e-backup-table', {
      version: 1,
      exportedAt: '2026-11-04T12:00:00.000Z',
      tables: {
        expenses: [{ id: 'backup-1', amount: 95, category: 'Culture', date: currentMonthDate(4), note: 'Museum' }],
      },
    })
    const preview = page.getByRole('dialog', { name: 'Review import' })

    await openHistoryActions(page)
    await page.locator('.history-actions-popover input[type="file"]').setInputFiles(backupPath)
    await expect(preview).toBeVisible()
    await expect(preview).toContainText('1 ready to import')
    await preview.getByRole('button', { name: 'Import 1 expense' }).click()

    await expect(page.getByRole('status')).toContainText('1 expense imported')
    const row = page.locator('.expense-row', { hasText: 'Museum' })
    await expect(row).toContainText('Culture')
    await expect(row).not.toContainText('Needed it')
    await expect(row).not.toContainText('Wanted it')
    await expect(row).not.toContainText('Regret')
  })

  test('Excel export and import preserve optional expense details', async ({ page }) => {
    await completeOnboarding(page)
    await addExpense(page, '260', { from: 'Megenagna', to: 'Bole', people: '4' })
    await page.locator('.side-nav button', { hasText: 'History' }).click()
    const downloadPromise = page.waitForEvent('download')
    await openHistoryActions(page)
    await page.getByRole('menuitem', { name: /Excel/ }).click()
    const download = await downloadPromise
    const exportPath = '/tmp/opencode/kakeibo-e2e-export.xlsx'
    await download.saveAs(exportPath)

    const row = page.locator('.expense-row').first()
    await row.hover()
    await row.locator('button[title="Delete expense"]').click()
    await page.getByRole('alertdialog', { name: 'Delete this expense?' }).getByRole('button', { name: 'Delete expense', exact: true }).click()
    await expect(page.getByRole('status')).toContainText('Expense deleted')

    await openHistoryActions(page)
    await page.locator('.history-actions-popover input[type="file"]').setInputFiles(exportPath)
    const preview = page.getByRole('dialog', { name: 'Review import' })
    await expect(preview).toBeVisible()
    await expect(preview).toContainText('1 ready to import')
    await preview.getByRole('button', { name: 'Import 1 expense' }).click()
    await expect(page.getByRole('status')).toContainText('1 expense imported')
    const imported = page.locator('.expense-row').first()
    await expect(imported).toContainText('Megenagna → Bole')
    await expect(imported).toContainText('4 people')
  })

  test('backup and restore preserve optional expense details', async ({ page }) => {
    await completeOnboarding(page)
    await addExpense(page, '260', { from: 'Megenagna', to: 'Bole', people: '4' })
    await page.locator('.side-nav button', { hasText: 'Settings' }).click()
    await page.getByRole('heading', { name: 'Your data' }).click()
    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Backup data' }).click()
    const download = await downloadPromise
    const backupPath = '/tmp/opencode/kakeibo-e2e-backup.json'
    await download.saveAs(backupPath)

    await page.locator('.side-nav button', { hasText: 'Home' }).click()
    const row = page.locator('.recent-panel .expense-row').first()
    await row.hover()
    await row.locator('button[title="Delete expense"]').click()
    await page.getByRole('alertdialog', { name: 'Delete this expense?' }).getByRole('button', { name: 'Delete expense', exact: true }).click()
    await expect(page.getByRole('status')).toContainText('Expense deleted')

    await page.locator('.side-nav button', { hasText: 'Settings' }).click()
    await page.getByRole('heading', { name: 'Your data' }).click()
    await page.getByRole('button', { name: 'Restore backup', exact: true }).click()
    const modal = page.getByRole('dialog', { name: 'Restore backup' })
    await expect(modal).toBeVisible()
    await modal.locator('input[type="file"]').setInputFiles(backupPath)
    await modal.getByRole('button', { name: 'Restore backup', exact: true }).click()
    const restore = page.getByRole('alertdialog', { name: 'Restore this backup?' })
    await expect(restore).toBeVisible()
    await restore.getByRole('button', { name: 'Restore backup', exact: true }).click()
    await expect(page.locator('[role="status"]', { hasText: 'Backup restored' })).toBeVisible()
    await page.locator('.side-nav button', { hasText: 'Home' }).click()
    const restored = page.locator('.recent-panel .expense-row').first()
    await expect(restored).toContainText('Megenagna → Bole')
    await expect(restored).toContainText('4 people')
  })

  test('restores backup from pasted JSON in the restore modal', async ({ page }) => {
    await completeOnboarding(page)
    await addExpense(page, '42')
    const backupJson = await writeJsonFile('kakeibo-e2e-paste-backup', {
      version: 1,
      exportedAt: new Date().toISOString(),
      tables: {
        expenses: [{ id: 'paste-1', amount: 99, category: 'Culture', date: currentMonthDate(8), note: 'From paste' }],
      },
    })
    const pasted = await readFile(backupJson, 'utf8')

    await page.locator('.side-nav button', { hasText: 'Settings' }).click()
    await page.getByRole('heading', { name: 'Your data' }).click()
    await page.getByRole('button', { name: 'Restore backup', exact: true }).click()
    const modal = page.getByRole('dialog', { name: 'Restore backup' })
    await modal.locator('#restore-backup-json').fill(pasted)
    await modal.getByRole('button', { name: 'Restore backup', exact: true }).click()
    await page.getByRole('alertdialog', { name: 'Restore this backup?' }).getByRole('button', { name: 'Restore backup', exact: true }).click()
    await waitForApp(page)
    await expect(page.locator('.app-shell')).toBeVisible()
    await page.locator('.side-nav button', { hasText: 'Home' }).click()
    await expect(page.locator('.recent-panel .expense-row').first()).toContainText('From paste')
  })

  test('restores an expenses JSON file and skips onboarding', async ({ page }) => {
    await page.goto('/')
    await waitForApp(page)
    await expect(page.getByText('Welcome to Kakeibo')).toBeVisible()

    const payload = {
      currency: 'ETB',
      period: { startDay: 30, endDay: 2, label: 'Salary cycle' },
      plan: { income: 15000, fixed: 2500, savingsTarget: null },
      expenses: [
        { amount: 300, category: 'Optional', date: currentMonthDate(9), note: 'Metshaf gift' },
        { amount: 45, category: 'Survival', date: currentMonthDate(10), note: 'Taxi to work', to: 'Work', peopleCount: 1 },
      ],
    }

    await page.locator('.side-nav button', { hasText: 'Settings' }).click()
    await page.getByRole('heading', { name: 'Your data' }).click()
    await page.getByRole('button', { name: 'Restore backup', exact: true }).click()
    const modal = page.getByRole('dialog', { name: 'Restore backup' })
    await modal.locator('#restore-backup-json').fill(JSON.stringify(payload))
    await modal.getByRole('button', { name: 'Restore backup', exact: true }).click()
    await page.getByRole('alertdialog', { name: 'Restore from expense data?' }).getByRole('button', { name: 'Restore backup', exact: true }).click()
    await waitForApp(page)
    await expect(page.locator('.app-shell')).toBeVisible()

    await page.locator('.side-nav button', { hasText: 'Home' }).click()
    await expect(page.locator('.onboarding-card')).toHaveCount(0)
    await expect(page.locator('.recent-panel .expense-row', { hasText: 'Metshaf gift' })).toBeVisible()
    await expect(page.locator('.recent-panel .expense-row', { hasText: 'Work' })).toContainText('1 person')
  })

  test('notification routes open the add form or the report screen', async ({ page }) => {
    test.setTimeout(90_000)
    await completeOnboarding(page)

    await page.goto('/?route=add')
    await waitForApp(page)
    await expect(page.getByRole('dialog', { name: 'Add expense' })).toBeVisible()
    await page.keyboard.press('Escape')

    await addExpense(page, '9')
    await page.goto('/?route=report')
    await waitForShell(page)
    await unlockIfNeeded(page)
    await expect(page.getByRole('heading', { name: 'Every little choice adds up.' })).toBeVisible({ timeout: 15_000 })
  })

  test('journal uses custom date, mood, and discard dialogs', async ({ page }) => {
    await completeOnboarding(page)
    await page.locator('.side-nav button', { hasText: 'Journal' }).click()
    await page.getByRole('button', { name: 'New note' }).click()
    await page.locator('#journal-body').fill('A calm note about a small choice.')
    await page.getByRole('button', { name: /Note date/ }).click()
    await expect(page.getByRole('dialog', { name: 'Note date' })).toBeVisible()
    await page.getByRole('dialog', { name: /date/i }).getByRole('button', { name: 'Today', exact: true }).click()
    await page.locator('.journal-mood-field .custom-select-trigger').click()
    await page.locator('.custom-select-item', { hasText: 'Hopeful' }).click()
    await page.getByRole('button', { name: 'Save note' }).click()
    await expect(page.locator('.journal-reader')).toContainText('A calm note about a small choice.')
    await expect(page.locator('.journal-reader')).toContainText('Hopeful')

    await page.getByRole('button', { name: 'New note' }).click()
    await page.locator('#journal-body').fill('Unsaved draft')
    await page.getByRole('button', { name: 'Back to notes' }).click()
    await expect(page.getByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeVisible()
    await page.getByRole('button', { name: 'Discard changes' }).click()
    await expect(page.locator('#journal-body')).toHaveCount(0)
  })

  test('reminder settings use the custom time wheel', async ({ page }) => {
    await completeOnboarding(page)
    await page.locator('.side-nav button', { hasText: 'Settings' }).click()
    await page.getByRole('heading', { name: 'Reminders' }).click()
    await page.locator('.time-pill').first().click()
    await expect(page.locator('.time-sheet')).toBeVisible()
    await page.getByRole('button', { name: 'Done' }).click()
    await expect(page.locator('.time-sheet')).toHaveCount(0)
  })
})

test('desktop bridge schedules reminders and starts a QR sync session', async ({ page }) => {
  await page.addInitScript(() => {
    window.__reminders = undefined
    window.kakeibo = {
      saveFile: async () => ({ saved: true }),
      lanStart: async () => ({
        mode: 'receive',
        url: `http://192.168.1.20:4567/upload/${'a'.repeat(43)}`,
        expiresAt: Date.now() + 300_000,
      }),
      lanStop: async () => {},
      onLanReceived: () => () => {},
      remindersSchedule: async (options) => { window.__reminders = options },
      remindersCancel: async () => {},
      onReminderRoute: () => () => {},
    }
  })
  await completeOnboarding(page)
  await expect.poll(() => page.evaluate(() => window.__reminders?.enabled)).toBe(true)

  await page.locator('.side-nav button', { hasText: 'Settings' }).click()
  await page.getByRole('heading', { name: 'Your data' }).click()
  await page.getByRole('button', { name: 'Sync devices' }).click()
  await page.getByRole('button', { name: 'Show QR to receive from phone' }).click()
  await expect(page.locator('.sync-qr img')).toBeVisible()
  await expect(page.getByText(/Link expires in/)).toBeVisible()
  await page.getByRole('button', { name: 'Stop QR session' }).click()
  await expect(page.locator('.sync-qr img')).toHaveCount(0)
})

test('new categories use a custom prompt with validation', async ({ page }) => {
  await completeOnboarding(page)
  await page.locator('.side-nav button', { hasText: 'Settings' }).click()
  await page.getByRole('heading', { name: 'Your categories' }).click()
  await page.getByRole('button', { name: 'Add category' }).click()
  const dialog = page.getByRole('alertdialog', { name: 'Name your new category' })
  await expect(dialog).toBeVisible()
  await page.getByLabel('Category name').fill('Survival')
  await dialog.getByRole('button', { name: 'Add category' }).click()
  await expect(dialog).toContainText('already in use')
  await page.getByLabel('Category name').fill('Family')
  await dialog.getByRole('button', { name: 'Add category' }).click()
  await expect(page.locator('.settings-category', { hasText: 'Family' })).toBeVisible()
})

test('date picker offers Ethiopian calendar with English or Amharic day names', async ({ page }) => {
  await completeOnboarding(page)
  await page.locator('.sidebar-add').click()
  await expect(page.getByRole('dialog', { name: 'Add expense' })).toBeVisible()
  await page.getByRole('button', { name: /Expense date/ }).click()
  const picker = page.getByRole('dialog', { name: 'Expense date' })
  await expect(picker).toBeVisible()

  await picker.getByRole('button', { name: 'Ethiopian', exact: true }).click()
  await expect(picker.getByRole('button', { name: 'Ethiopian', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(picker.locator('.date-picker-head b')).toContainText('E.C.')
  await expect(picker.locator('.date-picker-weekdays')).toContainText('Sun')
  await expect(picker.locator('.date-picker-weekdays')).toContainText('Sat')

  await picker.getByRole('button', { name: 'አማርኛ', exact: true }).click()
  await expect(picker.locator('.date-picker-head b')).toContainText('ዓ.ም.')
  await expect(picker.locator('.date-picker-weekdays')).toContainText('እሁድ')
  await expect(picker.locator('.date-picker-weekdays')).toContainText('ቅዳሜ')

  await picker.locator('.date-picker-day').first().click()
  await expect(picker).toHaveCount(0)
  const trigger = page.getByRole('button', { name: /Expense date/ })
  await expect(trigger).toContainText(/20\d{2}/)

  await trigger.click()
  const reopened = page.getByRole('dialog', { name: 'Expense date' })
  await expect(reopened.getByRole('button', { name: 'Ethiopian', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(reopened.getByRole('button', { name: 'አማርኛ', exact: true })).toHaveAttribute('aria-pressed', 'true')

  await reopened.getByRole('button', { name: 'Gregorian', exact: true }).click()
  await expect(reopened.locator('.date-picker-head b')).not.toContainText('E.C.')
  await expect(reopened.getByRole('button', { name: 'English', exact: true })).toHaveCount(0)
})

test('calendar preference can be set from Appearance settings', async ({ page }) => {
  await completeOnboarding(page)
  await page.locator('.side-nav button', { hasText: 'Settings' }).click()
  await page.getByLabel('Calendar system').click()
  await page.locator('.custom-select-item', { hasText: 'Ethiopian' }).click()
  await expect(page.getByLabel('Ethiopian day names')).toBeVisible()
  await page.getByLabel('Ethiopian day names').click()
  await page.locator('.custom-select-item', { hasText: 'አማርኛ' }).click()

  await page.locator('.side-nav button', { hasText: 'Home' }).click()
  await page.locator('.sidebar-add').click()
  await page.getByRole('button', { name: /Expense date/ }).click()
  const picker = page.getByRole('dialog', { name: 'Expense date' })
  await expect(picker.getByRole('button', { name: 'Ethiopian', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(picker.getByRole('button', { name: 'አማርኛ', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(picker.locator('.date-picker-weekdays')).toContainText('እሁድ')
})

test('Ethiopian calendar keeps the budget period and existing plan intact', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-03T12:00:00'))
  await completeOnboarding(page)

  await page.evaluate(async () => {
    const request = indexedDB.open('kakeibo')
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const transaction = database.transaction(['plans', 'expenses'], 'readwrite')
    const now = new Date().toISOString()
    transaction.objectStore('plans').put({ id: '2026-11', income: 7000, fixed: 2000, savingsTarget: null, startingSpent: 0, updatedAt: now })
    const expense = (id: string, amount: number, date: string, note: string) => ({ id, amount, category: 'Optional', pause: null, date, note, createdAt: now, updatedAt: now, deletedAt: null })
    transaction.objectStore('expenses').put(expense('hidar-start', 100, '2026-11-15', 'Hidar start'))
    transaction.objectStore('expenses').put(expense('hidar-end', 50, '2026-12-05', 'Hidar end'))
    transaction.objectStore('expenses').put(expense('tahsas-only', 999, '2026-12-15', 'Tahsas only'))
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error)
    })
    database.close()
  })

  await page.locator('.side-nav button', { hasText: 'Settings' }).click()
  await page.getByLabel('Calendar system').click()
  await page.locator('.custom-select-item', { hasText: 'Ethiopian' }).click()
  await expect(page.getByLabel('Monthly income')).toHaveValue('7000')

  await page.locator('.side-nav button', { hasText: 'Home' }).click()
  await expect(page.locator('.month-trigger')).toContainText('Hidar 2019 E.C.')
  const recent = page.locator('.recent-panel')
  await expect(recent).toContainText('Hidar start')
  await expect(recent).toContainText('Hidar end')
  await expect(recent).not.toContainText('Tahsas only')
  await expect(page.locator('.ritual-card')).toHaveCount(0)
})

test('history filters apply to the list, insights, and exports', async ({ page }) => {
  await completeOnboarding(page)
  const dayA = currentMonthDate(2)
  const dayB = currentMonthDate(9)
  await page.evaluate(async ({ dayA, dayB }) => {
    const request = indexedDB.open('kakeibo')
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const transaction = database.transaction('expenses', 'readwrite')
    const now = new Date().toISOString()
    const put = (id: string, amount: number, category: string, date: string, note: string) => transaction.objectStore('expenses').put({ id, amount, category, pause: null, date, note, createdAt: now, updatedAt: now, deletedAt: null })
    put('filter-optional', 11, 'Optional', dayA, 'Filter coffee')
    put('filter-survival', 22, 'Survival', dayB, 'Filter bus')
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error)
    })
    database.close()
  }, { dayA, dayB })
  await page.reload()
  await waitForApp(page)

  await page.locator('.side-nav button', { hasText: 'History' }).click()
  await expect(page.locator('.expense-row', { hasText: 'Filter coffee' })).toBeVisible()
  await expect(page.locator('.expense-row', { hasText: 'Filter bus' })).toBeVisible()

  await page.getByLabel('Filter by category').click()
  await page.locator('.custom-select-item', { hasText: 'Optional' }).click()
  await expect(page.locator('.expense-row', { hasText: 'Filter coffee' })).toBeVisible()
  await expect(page.locator('.expense-row', { hasText: 'Filter bus' })).toHaveCount(0)

  await setFilterRange(page, dayB, dayB)
  await expect(page.locator('.history-panel')).toContainText('No choices in this range.')

  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(page.locator('.expense-row', { hasText: 'Filter bus' })).toBeVisible()

  await page.getByLabel('Filter by category').click()
  await page.locator('.custom-select-item', { hasText: 'Optional' }).click()
  const downloadPromise = page.waitForEvent('download')
  await openHistoryActions(page)
  await page.getByRole('menuitem', { name: /Excel/ }).click()
  const download = await downloadPromise
  const exportPath = '/tmp/opencode/kakeibo-filter-export.xlsx'
  await download.saveAs(exportPath)
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.readFile(exportPath)
  const exportedNotes = sheetNotes(workbook.worksheets[0])
  expect(exportedNotes).toEqual(['Filter coffee'])

  await page.locator('.side-nav button', { hasText: 'Insights' }).click()
  await expect(page.locator('.insights-filter-panel')).toContainText('Showing Optional.')
  await page.getByRole('button', { name: 'Show amounts' }).click()
  await expect(page.locator('.insight-total strong')).toContainText('11')
  await setFilterRange(page, dayB, dayB)
  await expect(page.locator('.insight-empty')).toContainText('Nothing fits this view.')
})

function sheetNotes(sheet: ExcelJS.Worksheet): string[] {
  return (sheet.getColumn(6).values as unknown[]).slice(2).map((value) => String(value))
}

test('hides amounts by default and toggles visibility from the top bar', async ({ page }) => {
  await completeOnboarding(page)
  const spend = page.locator('.spend-number')
  await expect(spend).not.toContainText('4,000')
  await expect(spend.locator('.amount-veil')).toBeVisible()
  const veilClassBefore = await spend.locator('.amount-veil').getAttribute('class')

  await page.getByRole('button', { name: 'Show amounts' }).click()
  await expect(spend).toContainText('4,000')
  await page.getByRole('button', { name: 'Hide amounts' }).click()
  await expect(spend).not.toContainText('4,000')
  await expect(spend.locator('.amount-veil')).toBeVisible()
  await expect(spend.locator('.amount-veil')).not.toHaveAttribute('class', veilClassBefore ?? '')
})

test('existing installs see a smooth PIN migration prompt', async ({ page }) => {
  await completeOnboarding(page)
  await addExpense(page, '42')
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('kakeibo')
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const database = request.result
        const transaction = database.transaction('settings', 'readwrite')
        const store = transaction.objectStore('settings')
        const lookup = store.get('app')
        lookup.onerror = () => reject(lookup.error)
        lookup.onsuccess = () => {
          const settings = lookup.result as Record<string, unknown> | undefined
          if (!settings) {
            reject(new Error('settings row missing'))
            return
          }
          delete settings.lockPinHash
          delete settings.lockPinSalt
          delete settings.lockWebAuthnCredentialId
          settings.lockEnabled = true
          settings.onboarded = true
          store.put(settings)
        }
        transaction.oncomplete = () => resolve()
        transaction.onerror = () => reject(transaction.error)
      }
    })
  })
  await page.reload()
  await waitForApp(page)
  await expect(page.locator('.recent-panel .expense-row').first()).toContainText('Optional')
})

test('app lock requires a PIN after reload', async ({ page }) => {
  await completeOnboarding(page)

  await page.reload()
  await waitForShell(page)
  await expect(page.getByRole('dialog', { name: 'Kakeibo is locked' })).toBeVisible()
  const keypad = page.locator('.lock-keypad')
  await keypad.getByRole('button', { name: '2', exact: true }).click()
  await keypad.getByRole('button', { name: '4', exact: true }).click()
  await keypad.getByRole('button', { name: '6', exact: true }).click()
  await keypad.getByRole('button', { name: '8', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Kakeibo is locked' })).toHaveCount(0)
  await expect(page.locator('.spend-number')).toBeVisible({ timeout: 10000 })
})
