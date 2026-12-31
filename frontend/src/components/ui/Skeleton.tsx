import type { HTMLAttributes } from 'react'
import { cn } from '../../lib/cn'

interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  label?: string
}

export function Skeleton({
  className,
  label = 'Loading content',
  ...props
}: SkeletonProps) {
  return (
    <div
      aria-label={label}
      className={cn('skeleton', className)}
      role="status"
      {...props}
    >
      <span className="sr-only">{label}</span>
    </div>
  )
}
