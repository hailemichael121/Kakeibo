import { useAmountMaskVariant } from './AmountPrivacyContext'

const VEIL_COUNT = 6

export function AmountVeil({ className = '' }: { className?: string }) {
  const variant = useAmountMaskVariant()
  const v = ((variant % VEIL_COUNT) + VEIL_COUNT) % VEIL_COUNT

  return (
    <span className={`amount-veil amount-veil-v${v}${className ? ` ${className}` : ''}`} aria-hidden="true">
      {v === 0 && (
        <svg className="amount-veil-svg" viewBox="0 0 120 28" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round">
          <path d="M60 4v20M48 8l24 16M72 8 48 24M42 14h36M54 6l12 20 12-20" />
        </svg>
      )}
      {v === 1 && (
        <svg className="amount-veil-svg" viewBox="0 0 120 28" fill="currentColor">
          {[14, 34, 54, 74, 94].map((x) => <circle key={x} cx={x} cy="14" r="2.2" />)}
        </svg>
      )}
      {v === 2 && (
        <svg className="amount-veil-svg" viewBox="0 0 120 28" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round">
          <path d="M24 14h16M80 14h16M52 8v12M68 8v12M60 6v16" />
          <path d="m56 14 4-6 4 6-4 6z" />
        </svg>
      )}
      {v === 3 && (
        <svg className="amount-veil-svg" viewBox="0 0 120 28" fill="none" stroke="currentColor" strokeWidth="1.25">
          <circle cx="60" cy="14" r="11" />
          <circle cx="54" cy="12" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="66" cy="12" r="1.4" fill="currentColor" stroke="none" />
          <path d="M52 18q8 5 16 0" strokeLinecap="round" />
        </svg>
      )}
      {v === 4 && (
        <svg className="amount-veil-svg" viewBox="0 0 120 28" fill="none" stroke="currentColor" strokeWidth="1.1">
          <ellipse cx="60" cy="14" rx="28" ry="10" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg, i) => {
            const rad = (deg * Math.PI) / 180
            const x = 60 + Math.cos(rad) * 22
            const y = 14 + Math.sin(rad) * 8
            return <circle key={i} cx={x} cy={y} r="1.6" fill="currentColor" stroke="none" />
          })}
        </svg>
      )}
      {v === 5 && (
        <svg className="amount-veil-svg" viewBox="0 0 120 28" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinejoin="round">
          <path d="M30 14 38 6l8 8-8 8zm30 0 8-8 8 8-8 8zm30 0 8-8 8 8-8 8z" />
        </svg>
      )}
    </span>
  )
}