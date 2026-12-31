import { useEffect, useId, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { Button } from './Button'

interface DialogProps {
  open: boolean
  title: string
  onOpenChange: (open: boolean) => void
  children: ReactNode
}

export function Dialog({
  open,
  title,
  onOpenChange,
  children,
}: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      aria-labelledby={titleId}
      className="dialog"
      onCancel={(event) => {
        event.preventDefault()
        onOpenChange(false)
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onOpenChange(false)
      }}
      ref={dialogRef}
    >
      <header className="dialog__header">
        <h2 id={titleId}>{title}</h2>
        <Button
          aria-label="Close dialog"
          className="icon-button"
          onClick={() => onOpenChange(false)}
          variant="quiet"
        >
          <X aria-hidden="true" size={18} />
        </Button>
      </header>
      <div className="dialog__body">{children}</div>
    </dialog>
  )
}
