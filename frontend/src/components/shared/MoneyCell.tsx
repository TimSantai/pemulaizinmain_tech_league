import { formatIdrCurrency } from '../../lib/formatters'

interface MoneyCellProps {
  amount: number
  className?: string
}

export function MoneyCell({ amount, className }: MoneyCellProps) {
  return (
    <td className={`money-cell tabular-nums ${className ?? ''}`.trim()}>
      {formatIdrCurrency(amount)}
    </td>
  )
}
