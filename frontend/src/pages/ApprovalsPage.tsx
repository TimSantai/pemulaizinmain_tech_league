import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ApprovalsQueueSection } from '../components/features/approvals/ApprovalsQueueSection'
import { PageHeader } from '../components/shared/PageHeader'
import { Badge } from '../components/ui/Badge'
import { Card } from '../components/ui/Card'
import { Select } from '../components/ui/Select'
import { buttonStyles } from '../lib/buttonStyles'
import {
  approvalInboxItems,
  DEMO_USER_ROLE_LABELS,
  demoUsers,
} from '../mocks/perlicaMocks'

export function ApprovalsPage() {
  const [activeUserId, setActiveUserId] = useState<string>(demoUsers[0]?.id ?? 'usr-owner-01')

  const activeUser = demoUsers.find((user) => user.id === activeUserId) ?? demoUsers[0]
  const activeRoleLabel = activeUser
    ? (DEMO_USER_ROLE_LABELS[activeUser.id] ?? activeUser.role)
    : 'Owner'
  const canDecide = activeUser?.role === 'owner' || activeUser?.role === 'ops_manager'

  return (
    <div className="page-content">
      <PageHeader
        actions={
          <Link className={buttonStyles('secondary')} to="/audit">
            View audit trail
          </Link>
        }
        description="Human-in-the-loop approval inbox for double-entry journals, ambiguous transactions, and spending policy recommendations."
        eyebrow="Governance"
        title="Approval Inbox (HITL)"
      />

      <Card>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="w-full max-w-sm">
            <Select
              id="approvals-active-demo-user"
              label="Active demo operator (RBAC preview)"
              onChange={(event) => setActiveUserId(event.currentTarget.value)}
              value={activeUserId}
            >
              {demoUsers.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.displayName}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm text-[var(--text-secondary)]">Approval authority:</span>
            <Badge tone={canDecide ? 'positive' : 'info'}>
              {canDecide ? `${activeRoleLabel} (Can approve)` : `${activeRoleLabel} (Read only)`}
            </Badge>
          </div>
        </div>
      </Card>

      <ApprovalsQueueSection
        activeRoleLabel={activeRoleLabel}
        canDecide={canDecide}
        initialItems={approvalInboxItems}
      />
    </div>
  )
}
