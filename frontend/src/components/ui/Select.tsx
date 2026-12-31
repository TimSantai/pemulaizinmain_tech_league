import { useId, type ReactNode, type SelectHTMLAttributes } from 'react'
import { cn } from '../../lib/cn'

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string
  children: ReactNode
}

export function Select({ id, label, children, className, ...props }: SelectProps) {
  const generatedId = useId()
  const selectId = id ?? props.name ?? generatedId

  return (
    <div className="field">
      <label className="field__label" htmlFor={selectId}>
        {label}
      </label>
      <select
        className={cn('field__control', className)}
        id={selectId}
        {...props}
      >
        {children}
      </select>
    </div>
  )
}
