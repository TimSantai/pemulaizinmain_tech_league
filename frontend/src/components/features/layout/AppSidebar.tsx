import {
  BookOpen,
  CheckCheck,
  ClipboardList,
  ChartNoAxesCombined,
  CircleDot,
  LayoutDashboard,
  ReceiptText,
  Settings,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { NavLink } from 'react-router-dom'
import type { LucideIcon } from 'lucide-react'
import type { UserRole } from '../../../types/contracts'

interface NavigationItem {
  label: string
  path: string
  icon: LucideIcon
  roles: UserRole[]
}

const navigationItems: NavigationItem[] = [
  { label: 'Overview', path: '/overview', icon: LayoutDashboard, roles: ['owner', 'accountant', 'approver', 'viewer'] },
  { label: 'Transactions', path: '/transactions', icon: ReceiptText, roles: ['owner', 'accountant', 'viewer'] },
  { label: 'AI operations', path: '/ai-ops', icon: CircleDot, roles: ['owner', 'accountant'] },
  { label: 'What-if', path: '/what-if', icon: SlidersHorizontal, roles: ['owner', 'accountant'] },
  { label: 'Approvals', path: '/approvals', icon: CheckCheck, roles: ['owner', 'approver'] },
  { label: 'Ledger', path: '/ledger', icon: BookOpen, roles: ['owner', 'accountant', 'approver', 'viewer'] },
  { label: 'Audit', path: '/audit', icon: ClipboardList, roles: ['owner', 'accountant', 'approver', 'viewer'] },
  { label: 'Settings', path: '/settings', icon: Settings, roles: ['owner'] },
]

interface AppSidebarProps {
  role: UserRole
  open: boolean
  onNavigate: () => void
  onClose: () => void
}

export function AppSidebar({ role, open, onNavigate, onClose }: AppSidebarProps) {
  const visibleItems = navigationItems.filter((item) => item.roles.includes(role))

  return (
    <>
      <aside
        aria-label="Workspace navigation"
        aria-modal={open || undefined}
        className={`app-sidebar${open ? ' app-sidebar--open' : ''}`}
        id="workspace-navigation"
        role={open ? 'dialog' : undefined}
      >
        <div className="app-sidebar__brand">
          <NavLink aria-label="PERLICA overview" className="wordmark" onClick={onNavigate} to="/overview">
            PERLICA
          </NavLink>
          <button
            aria-label="Close navigation menu"
            className="icon-button app-sidebar__close"
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" size={19} />
          </button>
        </div>
        <p className="app-sidebar__label">Workspace preview</p>
        <nav aria-label="Primary">
          <ul className="app-sidebar__links">
            {visibleItems.map(({ icon: Icon, label, path }) => (
              <li key={path}>
                <NavLink
                  className={({ isActive }) =>
                    `app-sidebar__link${isActive ? ' app-sidebar__link--active' : ''}`
                  }
                  onClick={onNavigate}
                  to={path}
                >
                  <Icon aria-hidden="true" size={18} strokeWidth={1.8} />
                  <span>{label}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="app-sidebar__footer">
          <ChartNoAxesCombined aria-hidden="true" size={18} />
          <span>Records stay reviewable</span>
        </div>
      </aside>
    </>
  )
}
