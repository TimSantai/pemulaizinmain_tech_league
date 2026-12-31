import { useEffect } from 'react'
import {
  BrowserRouter,
  Link,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom'
import { EmptyState } from './components/shared/EmptyState'
import { PageHeader } from './components/shared/PageHeader'
import { Card } from './components/ui/Card'
import { WorkspaceLayout } from './components/features/layout/WorkspaceLayout'
import { AiOpsPage } from './pages/AiOpsPage'
import { LandingPage } from './pages/LandingPage'
import { TransactionsPage } from './pages/TransactionsPage'
import { buttonStyles } from './lib/buttonStyles'
import { useTheme } from './hooks/useTheme'
import './App.css'

interface PlaceholderPageProps {
  title: string
  description: string
}

function PlaceholderPage({ title, description }: PlaceholderPageProps) {
  return (
    <div className="page-content">
      <PageHeader description={description} eyebrow="Phase 2" title={title} />
      <Card className="placeholder-card">
        <EmptyState
          description={`${title} is not connected in this phase. This destination is reserved for the next frontend handoff.`}
          title="Coming soon"
          action={
            <Link className={buttonStyles('secondary')} to="/overview">
              Return to workspace overview
            </Link>
          }
        />
      </Card>
    </div>
  )
}

function LoginPage() {
  return (
    <div className="standalone-page">
      <header className="standalone-page__header">
        <Link aria-label="PERLICA home" className="wordmark" to="/">
          PERLICA
        </Link>
        <nav aria-label="Main navigation">
          <Link to="/">Home</Link>
        </nav>
      </header>
      <main className="login-page__content">
        <p className="section-kicker">Account access</p>
        <h1>Sign in to PERLICA</h1>
        <p>
          Sign-in is not connected in this frontend preview. Continue to the workspace
          preview or return when authentication is available.
        </p>
        <Link className={buttonStyles('primary')} to="/overview">
          Open workspace preview
        </Link>
      </main>
      <footer className="standalone-page__footer">
        <span className="wordmark wordmark--small">PERLICA</span>
        <span>Sign-in preview</span>
      </footer>
    </div>
  )
}

function NotFoundPage() {
  return (
    <div className="standalone-page">
      <header className="standalone-page__header">
        <Link aria-label="PERLICA home" className="wordmark" to="/">
          PERLICA
        </Link>
        <nav aria-label="Main navigation">
          <Link to="/">Home</Link>
        </nav>
      </header>
      <main className="login-page__content">
        <p className="section-kicker">Page not found</p>
        <h1>This address is not in the workspace.</h1>
        <Link className={buttonStyles('primary')} to="/">
          Return to PERLICA
        </Link>
      </main>
      <footer className="standalone-page__footer">
        <span className="wordmark wordmark--small">PERLICA</span>
        <span>Workspace preview</span>
      </footer>
    </div>
  )
}

function AppRoutes() {
  const location = useLocation()
  const { theme, toggleTheme } = useTheme()

  useEffect(() => {
    const pageTitles: Record<string, string> = {
      '/': 'Financial governance',
      '/login': 'Sign in',
      '/overview': 'Overview',
      '/transactions': 'Transactions',
      '/ai-ops': 'AI operations',
      '/what-if': 'What-if analysis',
      '/approvals': 'Approvals',
      '/ledger': 'Ledger',
      '/audit': 'Audit',
      '/settings': 'Settings',
    }
    const pageTitle = pageTitles[location.pathname] ?? 'Page not found'
    document.title = `${pageTitle} | PERLICA`
  }, [location.pathname])

  return (
    <Routes>
      <Route
        element={<LandingPage theme={theme} toggleTheme={toggleTheme} />}
        path="/"
      />
      <Route element={<LoginPage />} path="/login" />
      <Route
        element={
          <WorkspaceLayout
            onToggleTheme={toggleTheme}
            role="owner"
            theme={theme}
          />
        }
      >
        <Route
          element={
            <PlaceholderPage
              description="A decision-focused view of current financial activity and items that need attention."
              title="Overview"
            />
          }
          path="overview"
        />
        <Route element={<TransactionsPage />} path="transactions" />
        <Route element={<AiOpsPage />} path="ai-ops" />
        <Route
          element={
            <PlaceholderPage
              description="Compare cashflow outcomes by changing explicit assumptions."
              title="What-if analysis"
            />
          }
          path="what-if"
        />
        <Route
          element={
            <PlaceholderPage
              description="Review actions that require a person before they can proceed."
              title="Approvals"
            />
          }
          path="approvals"
        />
        <Route
          element={
            <PlaceholderPage
              description="Inspect journal entries and their source records."
              title="Ledger"
            />
          }
          path="ledger"
        />
        <Route
          element={
            <PlaceholderPage
              description="Follow recorded changes and decisions across the workspace."
              title="Audit"
            />
          }
          path="audit"
        />
        <Route
          element={
            <PlaceholderPage
              description="Workspace preferences and provider configuration."
              title="Settings"
            />
          }
          path="settings"
        />
      </Route>
      <Route element={<NotFoundPage />} path="*" />
    </Routes>
  )
}

function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  )
}

export default App
