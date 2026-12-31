import { Menu, Moon, Sun } from 'lucide-react'
import type { RefObject } from 'react'
import { Button } from '../../ui/Button'
import type { Theme } from '../../../hooks/useTheme'

interface AppTopbarProps {
  menuButtonRef: RefObject<HTMLButtonElement | null>
  theme: Theme
  onToggleTheme: () => void
  onOpenMenu: () => void
  menuOpen: boolean
}

export function AppTopbar({
  menuButtonRef,
  theme,
  onToggleTheme,
  onOpenMenu,
  menuOpen,
}: AppTopbarProps) {
  const ThemeIcon = theme === 'light' ? Moon : Sun

  return (
    <header className="app-topbar">
      <Button
        aria-controls="workspace-navigation"
        aria-expanded={menuOpen}
        aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
        className="icon-button app-topbar__menu"
        onClick={onOpenMenu}
        ref={menuButtonRef}
        variant="quiet"
      >
        <Menu aria-hidden="true" size={19} />
        <span>Menu</span>
      </Button>
      <p className="app-topbar__context">PERLICA workspace</p>
      <Button
        aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
        aria-pressed={theme === 'dark'}
        className="icon-button"
        onClick={onToggleTheme}
        variant="quiet"
      >
        <ThemeIcon aria-hidden="true" size={18} />
        <span className="app-topbar__theme-label">
          {theme === 'light' ? 'Dark mode' : 'Light mode'}
        </span>
      </Button>
    </header>
  )
}
