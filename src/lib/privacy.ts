import { amountText } from '@/db/db'

/** Decorative digit substitutes; palette index rotates when privacy is toggled. */
const MASK_PALETTES = [
  '○◎◉◌◍●◦⬤◇',
  '·∙•‧∗⁕✻✳⁂❋',
  '⁕✳✴✵✶✷✸✹✺',
  '❅❆✧﹡＊⋆∗·◦',
  '◦∘◯⚬◎⦿⊙⊚⊛',
  '✧✦✶⁂⁕※﹡·∙◦',
] as const

export const AMOUNT_MASK_VARIANT_COUNT = MASK_PALETTES.length

export function maskAmountText(text: string, variant = 0): string {
  const palette = MASK_PALETTES[((variant % MASK_PALETTES.length) + MASK_PALETTES.length) % MASK_PALETTES.length]
  let index = 0
  return text.replace(/[0-9]/g, (digit) => palette[(Number(digit) + index++) % palette.length] ?? '·')
}

export function plainAmountText(amount: number, currency: string): string {
  try {
    return amountText(amount, currency)
  } catch {
    return `${currency} ${amount.toLocaleString()}`
  }
}

export function displayAmount(amount: number, currency: string, hidden: boolean, variant = 0): string {
  const plain = plainAmountText(amount, currency)
  return hidden ? maskAmountText(plain, variant) : plain
}

export function displayAmountText(text: string, hidden: boolean, variant = 0): string {
  return hidden ? maskAmountText(text, variant) : text
}

export function amountsHiddenByDefault(settings: { amountsHidden?: boolean }): boolean {
  return settings.amountsHidden !== false
}