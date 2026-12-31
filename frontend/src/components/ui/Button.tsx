import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'
import { buttonStyles, type ButtonVariant } from '../../lib/buttonStyles'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  children: ReactNode
  ref?: Ref<HTMLButtonElement>
}

export function Button({
  variant = 'primary',
  className,
  type = 'button',
  children,
  ref,
  ...props
}: ButtonProps) {
  return (
    <button
      className={buttonStyles(variant, className)}
      ref={ref}
      type={type}
      {...props}
    >
      {children}
    </button>
  )
}
