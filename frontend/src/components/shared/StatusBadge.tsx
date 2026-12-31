import { Badge, type BadgeTone } from '../ui/Badge'
import type { TransactionStatus } from '../../types/contracts'

const statusLabels: Record<TransactionStatus, { label: string; tone: BadgeTone }> = {
  processed: { label: 'Processed', tone: 'positive' },
  needs_review: { label: 'Needs review', tone: 'warning' },
  rejected: { label: 'Rejected', tone: 'critical' },
  pending_approval: { label: 'Pending approval', tone: 'info' },
}

interface StatusBadgeProps {
  status: TransactionStatus
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const { label, tone } = statusLabels[status]
  return <Badge tone={tone}>{label}</Badge>
}
