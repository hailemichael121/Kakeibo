import { createContext, useContext } from 'react'

export type AmountPrivacyState = {
  hidden: boolean
  maskVariant: number
}

export const AmountPrivacyContext = createContext<AmountPrivacyState>({ hidden: true, maskVariant: 0 })

export function useAmountsHidden(): boolean {
  return useContext(AmountPrivacyContext).hidden
}

export function useAmountMaskVariant(): number {
  return useContext(AmountPrivacyContext).maskVariant
}