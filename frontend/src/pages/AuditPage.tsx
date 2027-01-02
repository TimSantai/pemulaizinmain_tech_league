import { Link } from 'react-router-dom'
import { AuditHistorySection } from '../components/features/audit/AuditHistorySection'
import { PageHeader } from '../components/shared/PageHeader'
import { buttonStyles } from '../lib/buttonStyles'
import {
  auditTrailEntries,
  demoUsers,
  episodicMemoryMappings,
} from '../mocks/perlicaMocks'

export function AuditPage() {
  return (
    <div className="page-content">
      <PageHeader
        actions={
          <Link className={buttonStyles('secondary')} to="/approvals">
            Open approval inbox
          </Link>
        }
        description="Immutable governance audit trail and learned Episodic Memory keyword rules for UD Berkah Jaya Distribusi."
        eyebrow="Compliance"
        title="Audit Trail & Episodic Memory"
      />

      <AuditHistorySection
        entries={auditTrailEntries}
        episodicMappings={episodicMemoryMappings}
        users={demoUsers}
      />
    </div>
  )
}
