import { cn } from './cn'

export type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger'

export function buttonStyles(
  variant: ButtonVariant = 'primary',
  className?: string,
): string {
  return cn('button', `button--${variant}`, className)
}
