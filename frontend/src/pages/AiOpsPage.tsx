import { Link } from 'react-router-dom'
import { EmptyState } from '../components/shared/EmptyState'
import { PageHeader } from '../components/shared/PageHeader'
import { Card } from '../components/ui/Card'
import { buttonStyles } from '../lib/buttonStyles'

export function AiOpsPage() {
  return (
    <div className="page-content">
      <PageHeader
        description="Review agent activity and its human checkpoints before allowing work to proceed."
        eyebrow="Governance"
        title="AI operations"
      />
      <Card className="ops-card">
        <p className="section-kicker">Trace and approval controls</p>
        <h2>Automation should leave a record.</h2>
        <p>
          PERLICA is designed to show the steps behind a result and pause actions that
          need a person. This workspace preview is not connected to an agent provider.
        </p>
        <EmptyState
          description="No live runs or trace events are available in this preview. No agent has been started."
          title="No agent activity"
          action={
            <Link className={buttonStyles('secondary')} to="/transactions">
              Check a transaction file
            </Link>
          }
        />
      </Card>
    </div>
  )
}
