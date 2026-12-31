import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '../../lib/cn'

interface TableProps extends HTMLAttributes<HTMLTableElement> {
  caption: string
  children: ReactNode
}

export function Table({ caption, children, className, ...props }: TableProps) {
  return (
    <div
      aria-label={`${caption}, horizontally scrollable`}
      className="table-scroll"
      role="region"
      tabIndex={0}
    >
      <table className={cn('data-table', className)} {...props}>
        <caption className="sr-only">{caption}</caption>
        {children}
      </table>
    </div>
  )
}
