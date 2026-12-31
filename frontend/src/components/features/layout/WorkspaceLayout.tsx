import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Outlet } from 'react-router-dom'
import type { Theme } from '../../../hooks/useTheme'
import type { UserRole } from '../../../types/contracts'
import { AppSidebar } from './AppSidebar'
import { AppTopbar } from './AppTopbar'

interface WorkspaceLayoutProps {
  role?: UserRole
  theme: Theme
  onToggleTheme: () => void
  children?: ReactNode
}

export function WorkspaceLayout({
  role = 'owner',
  theme,
  onToggleTheme,
  children,
}: WorkspaceLayoutProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (menuOpen) {
      document.querySelector<HTMLAnchorElement>('#workspace-navigation a[href]')?.focus()
    }
  }, [menuOpen])

  function closeMenu(): void {
    setMenuOpen(false)
    menuButtonRef.current?.focus()
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (!menuOpen) return
    if (event.key === 'Escape') {
      closeMenu()
      return
    }
    if (event.key === 'Tab') {
      const focusableItems = document.querySelectorAll<HTMLElement>(
        '#workspace-navigation a[href], #workspace-navigation button:not(:disabled)',
      )
      const firstItem = focusableItems.item(0)
      const lastItem = focusableItems.item(focusableItems.length - 1)
      if (event.shiftKey && document.activeElement === firstItem) {
        event.preventDefault()
        lastItem?.focus()
      } else if (!event.shiftKey && document.activeElement === lastItem) {
        event.preventDefault()
        firstItem?.focus()
      }
    }
  }

  return (
    <div
      className={`workspace${menuOpen ? ' workspace--menu-open' : ''}`}
      onKeyDown={handleKeyDown}
    >
      <AppSidebar
        onClose={closeMenu}
        onNavigate={closeMenu}
        open={menuOpen}
        role={role}
      />
      <div className="workspace__column">
        <AppTopbar
          menuButtonRef={menuButtonRef}
          menuOpen={menuOpen}
          onOpenMenu={() => (menuOpen ? closeMenu() : setMenuOpen(true))}
          onToggleTheme={onToggleTheme}
          theme={theme}
        />
        <main className="workspace__main">{children ?? <Outlet />}</main>
        <footer className="workspace__footer">
          <span className="wordmark wordmark--small">PERLICA</span>
          <span>Workspace preview</span>
        </footer>
      </div>
    </div>
  )
}
