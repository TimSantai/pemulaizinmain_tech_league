import { useMemo, useState } from 'react'
import { formatIdrCurrency, formatWibDateTime } from '../../../lib/formatters'
import {
  APPROVAL_CATEGORY_OPTIONS,
  type ApprovalClarificationDraft,
  type ApprovalInboxItem,
} from '../../../mocks/perlicaMocks'
import { EmptyState } from '../../shared/EmptyState'
import { ErrorBanner } from '../../shared/ErrorBanner'
import { Badge, type BadgeTone } from '../../ui/Badge'
import { Button } from '../../ui/Button'
import { Card } from '../../ui/Card'
import { Dialog } from '../../ui/Dialog'
import { Input } from '../../ui/Input'
import { Select } from '../../ui/Select'
import { Skeleton } from '../../ui/Skeleton'
import { Table } from '../../ui/Table'
import { Tabs } from '../../ui/Tabs'

interface ApprovalsQueueSectionProps {
  initialItems: ApprovalInboxItem[]
  canDecide: boolean
  activeRoleLabel: string
}

type ActionTypeFilter =
  | 'all'
  | 'approve_ledger'
  | 'clarify_transaction'
  | 'policy_recommendation'

const ACTION_TYPE_META: Record<string, { label: string; tone: BadgeTone }> = {
  approve_ledger: { label: 'Journal Approval', tone: 'info' },
  clarify_transaction: { label: 'Ambiguous Clarification', tone: 'warning' },
  policy_recommendation: { label: 'Policy Recommendation', tone: 'neutral' },
}

export function ApprovalsQueueSection({
  initialItems,
  canDecide,
  activeRoleLabel,
}: ApprovalsQueueSectionProps) {
  const [items, setItems] = useState<ApprovalInboxItem[]>(initialItems)
  const [actionFilter, setActionFilter] = useState<ActionTypeFilter>('all')
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [statusNotice, setStatusNotice] = useState<string | null>(null)

  const [rejectTargetId, setRejectTargetId] = useState<string | null>(null)
  const [rejectionReason, setRejectionReason] = useState('')
  const [rejectionValidationError, setRejectionValidationError] = useState<string | null>(null)

  function updateClarificationDraft(
    id: string,
    patch: Partial<ApprovalClarificationDraft>,
  ): void {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id || !item.clarificationDraft) return item
        return {
          ...item,
          clarificationDraft: { ...item.clarificationDraft, ...patch },
        }
      }),
    )
  }

  function handleApprove(item: ApprovalInboxItem): void {
    if (!canDecide) return
    setError(null)

    if (item.actionType === 'clarify_transaction' && item.clarificationDraft) {
      if (!item.clarificationDraft.keyword.trim()) {
        setError('Enter a keyword before approving an ambiguous transaction clarification.')
        return
      }
    }

    const now = new Date().toISOString()
    setItems((prev) =>
      prev.map((entry) =>
        entry.id === item.id
          ? {
              ...entry,
              status: 'approved',
              decidedBy: activeRoleLabel,
              decidedAt: now,
            }
          : entry,
      ),
    )

    const memoryNote =
      item.actionType === 'clarify_transaction' &&
      item.clarificationDraft?.saveRuleToEpisodicMemory
        ? ` Keyword "${item.clarificationDraft.keyword}" saved to Episodic Memory.`
        : ''
    setStatusNotice(`Executed action ${item.id}.${memoryNote}`)
  }

  function openRejectDialog(id: string): void {
    if (!canDecide) return
    setRejectionReason('')
    setRejectionValidationError(null)
    setRejectTargetId(id)
  }

  function handleConfirmReject(): void {
    if (!rejectTargetId || !canDecide) return
    const trimmed = rejectionReason.trim()
    if (!trimmed) {
      setRejectionValidationError('Provide a concise rejection reason for the audit trail.')
      return
    }

    const now = new Date().toISOString()
    setItems((prev) =>
      prev.map((entry) =>
        entry.id === rejectTargetId
          ? {
              ...entry,
              status: 'rejected',
              rejectionReason: trimmed,
              decidedBy: activeRoleLabel,
              decidedAt: now,
            }
          : entry,
      ),
    )
    setStatusNotice(`Rejected action ${rejectTargetId} and logged reason to audit trail.`)
    setRejectTargetId(null)
    setRejectionReason('')
    setRejectionValidationError(null)
  }

  function handleResetDemoQueue(): void {
    setError(null)
    setStatusNotice(null)
    setIsRefreshing(true)
    window.setTimeout(() => {
      setItems(initialItems)
      setActionFilter('all')
      setIsRefreshing(false)
    }, 250)
  }

  const counts = useMemo(
    () => ({
      pending: items.filter((item) => item.status === 'pending').length,
      approved: items.filter((item) => item.status === 'approved').length,
      rejected: items.filter((item) => item.status === 'rejected').length,
    }),
    [items],
  )

  function renderInboxList(targetStatus: ApprovalInboxItem['status']) {
    const filtered = items.filter((item) => {
      if (item.status !== targetStatus) return false
      if (actionFilter !== 'all' && item.actionType !== actionFilter) return false
      return true
    })

    if (isRefreshing) {
      return (
        <div className="space-y-4">
          <Skeleton className="h-48" label="Loading approval cards" />
          <Skeleton className="h-48" label="Loading approval queue" />
        </div>
      )
    }

    if (filtered.length === 0) {
      return (
        <Card>
          <EmptyState
            action={
              actionFilter !== 'all' ? (
                <Button onClick={() => setActionFilter('all')} variant="secondary">
                  Show all action types
                </Button>
              ) : undefined
            }
            description="No governance actions match this status tab and action-type filter."
            title="No actions in this queue"
          />
        </Card>
      )
    }

    return (
      <div className="space-y-4">
        {filtered.map((item) => {
          const actionMeta = ACTION_TYPE_META[item.actionType] ?? {
            label: item.actionType,
            tone: 'neutral' as BadgeTone,
          }

          const ledgerTotals = item.ledgerLines?.reduce(
            (acc, line) => ({
              debit: acc.debit + line.debit,
              credit: acc.credit + line.credit,
            }),
            { debit: 0, credit: 0 },
          )
          const isBalanced =
            ledgerTotals !== undefined && ledgerTotals.debit === ledgerTotals.credit

          return (
            <Card key={item.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={actionMeta.tone}>{actionMeta.label}</Badge>
                    <span className="font-mono text-xs text-[var(--text-muted)]">{item.id}</span>
                    <span className="text-xs text-[var(--text-secondary)]">
                      Requested by {item.requestedBy}
                    </span>
                  </div>
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">
                    {item.summary}
                  </h2>
                </div>
                <span className="text-xs tabular-nums text-[var(--text-secondary)]">
                  {formatWibDateTime(item.requestedAt)}
                </span>
              </div>

              <div className="mt-3 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] p-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Glass-Box Reasoning
                </p>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">
                  {item.reasoningSummary}
                </p>
              </div>

              {item.actionType === 'approve_ledger' && item.ledgerLines && ledgerTotals && (
                <div className="mt-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Double-Entry Journal Preview
                    </span>
                    <Badge tone={isBalanced ? 'positive' : 'critical'}>
                      {isBalanced ? 'Balanced (Debit = Credit)' : 'Imbalanced'}
                    </Badge>
                  </div>
                  <Table caption={`Journal preview for ${item.id}`}>
                    <thead>
                      <tr>
                        <th scope="col">Code</th>
                        <th scope="col">Account</th>
                        <th className="text-right" scope="col">
                          Debit
                        </th>
                        <th className="text-right" scope="col">
                          Credit
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {item.ledgerLines.map((line) => (
                        <tr key={`${item.id}-${line.accountCode}`}>
                          <td className="font-mono text-xs text-[var(--text-secondary)]">
                            {line.accountCode}
                          </td>
                          <td className="text-sm font-medium text-[var(--text-primary)]">
                            {line.accountName}
                          </td>
                          <td className="text-right font-mono text-sm tabular-nums text-[var(--text-primary)]">
                            {formatIdrCurrency(line.debit)}
                          </td>
                          <td className="text-right font-mono text-sm tabular-nums text-[var(--text-primary)]">
                            {formatIdrCurrency(line.credit)}
                          </td>
                        </tr>
                      ))}
                      <tr>
                        <td className="text-sm font-semibold text-[var(--text-primary)]" colSpan={2}>
                          Total
                        </td>
                        <td className="text-right font-mono text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                          {formatIdrCurrency(ledgerTotals.debit)}
                        </td>
                        <td className="text-right font-mono text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                          {formatIdrCurrency(ledgerTotals.credit)}
                        </td>
                      </tr>
                    </tbody>
                  </Table>
                </div>
              )}

              {item.actionType === 'clarify_transaction' && item.clarificationDraft && (
                <div className="mt-4 space-y-3 rounded-md border border-[var(--border)] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs text-[var(--text-secondary)]">
                      {item.clarificationDraft.rawDescription}
                    </span>
                    <span className="font-mono text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                      {formatIdrCurrency(item.clarificationDraft.amountIdr)}
                    </span>
                  </div>

                  <div className="grid gap-3 md:grid-cols-3">
                    <Select
                      disabled={!canDecide || item.status !== 'pending'}
                      id={`clarify-cat-${item.id}`}
                      label="Assigned category"
                      onChange={(event) =>
                        updateClarificationDraft(item.id, {
                          suggestedCategory: event.currentTarget.value,
                        })
                      }
                      value={item.clarificationDraft.suggestedCategory}
                    >
                      {APPROVAL_CATEGORY_OPTIONS.map((category) => (
                        <option key={category} value={category}>
                          {category}
                        </option>
                      ))}
                    </Select>

                    <Select
                      disabled={!canDecide || item.status !== 'pending'}
                      id={`clarify-dir-${item.id}`}
                      label="Transaction type"
                      onChange={(event) =>
                        updateClarificationDraft(item.id, {
                          direction: event.currentTarget.value as 'income' | 'expense',
                        })
                      }
                      value={item.clarificationDraft.direction}
                    >
                      <option value="expense">expense</option>
                      <option value="income">income</option>
                    </Select>

                    <Input
                      disabled={!canDecide || item.status !== 'pending'}
                      id={`clarify-kw-${item.id}`}
                      label="Matching keyword"
                      onChange={(event) =>
                        updateClarificationDraft(item.id, {
                          keyword: event.currentTarget.value,
                        })
                      }
                      value={item.clarificationDraft.keyword}
                    />
                  </div>

                  <label
                    className="inline-flex items-center gap-2 text-sm text-[var(--text-primary)]"
                    htmlFor={`clarify-mem-${item.id}`}
                  >
                    <input
                      checked={item.clarificationDraft.saveRuleToEpisodicMemory}
                      className="h-4 w-4 accent-[var(--accent)]"
                      disabled={!canDecide || item.status !== 'pending'}
                      id={`clarify-mem-${item.id}`}
                      onChange={(event) =>
                        updateClarificationDraft(item.id, {
                          saveRuleToEpisodicMemory: event.currentTarget.checked,
                        })
                      }
                      type="checkbox"
                    />
                    Save keyword rule to Episodic Memory
                  </label>
                </div>
              )}

              {item.actionType === 'policy_recommendation' && item.policyDraft && (
                <div className="mt-4 rounded-md border border-[var(--border)] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-medium text-[var(--text-primary)]">
                      Target category: {item.policyDraft.targetCategory}
                    </span>
                    <span className="font-mono text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                      Threshold: {formatIdrCurrency(item.policyDraft.thresholdIdr)}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-[var(--text-secondary)]">
                    {item.policyDraft.enforcementRule}
                  </p>
                </div>
              )}

              {item.status === 'rejected' && item.rejectionReason && (
                <div className="mt-3 rounded-md border border-[var(--critical)] bg-[var(--critical-surface)] p-3">
                  <p className="text-xs font-semibold text-[var(--critical)]">Rejection Reason</p>
                  <p className="mt-1 text-sm text-[var(--text-primary)]">{item.rejectionReason}</p>
                </div>
              )}

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3">
                <div className="text-xs text-[var(--text-secondary)]">
                  {item.decidedBy && item.decidedAt ? (
                    <span className="tabular-nums">
                      Decided by {item.decidedBy} at {formatWibDateTime(item.decidedAt)}
                    </span>
                  ) : (
                    <span>Awaiting human governance decision</span>
                  )}
                </div>

                {item.status === 'pending' && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      disabled={!canDecide}
                      onClick={() => openRejectDialog(item.id)}
                      variant="quiet"
                    >
                      Reject
                    </Button>
                    <Button
                      className="bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                      disabled={!canDecide || (item.actionType === 'approve_ledger' && !isBalanced)}
                      onClick={() => handleApprove(item)}
                      variant="primary"
                    >
                      Approve &amp; Execute
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          )
        })}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {!canDecide && (
        <Card className="border-[var(--border)] bg-[var(--surface-muted)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Read-Only Approval View
              </h2>
              <p className="text-sm text-[var(--text-secondary)]">
                Signed in as {activeRoleLabel}. Approval execution and policy rejection are restricted to Owner and Ops Manager.
              </p>
            </div>
            <Badge tone="info">Read Only</Badge>
          </div>
        </Card>
      )}

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="w-full max-w-xs">
          <Select
            id="approvals-action-filter"
            label="Filter by action type"
            onChange={(event) => setActionFilter(event.currentTarget.value as ActionTypeFilter)}
            value={actionFilter}
          >
            <option value="all">All action types</option>
            <option value="approve_ledger">Journal Approval</option>
            <option value="clarify_transaction">Ambiguous Clarification</option>
            <option value="policy_recommendation">Policy Recommendation</option>
          </Select>
        </div>
        <Button onClick={handleResetDemoQueue} variant="secondary">
          Reset demo inbox
        </Button>
      </div>

      {error && (
        <ErrorBanner
          message={error}
          onDismiss={() => setError(null)}
          title="Approval action blocked"
        />
      )}

      {statusNotice && (
        <Card aria-live="polite" className="border-[var(--positive)] bg-[var(--positive-surface)]">
          <p className="text-sm font-medium text-[var(--positive)]">{statusNotice}</p>
        </Card>
      )}

      <Tabs
        items={[
          {
            label: `Waiting Approval (${counts.pending})`,
            content: renderInboxList('pending'),
          },
          {
            label: `Executed (${counts.approved})`,
            content: renderInboxList('approved'),
          },
          {
            label: `Rejected (${counts.rejected})`,
            content: renderInboxList('rejected'),
          },
        ]}
        label="Approval inbox status tabs"
      />

      <Dialog
        onOpenChange={(open) => {
          if (!open) {
            setRejectTargetId(null)
            setRejectionValidationError(null)
          }
        }}
        open={rejectTargetId !== null}
        title="Reject Governance Action"
      >
        <div className="space-y-4">
          <p className="text-sm text-[var(--text-secondary)]">
            Provide a reason for rejecting action <span className="font-mono">{rejectTargetId}</span>. This reason is recorded in the immutable audit trail.
          </p>
          <div>
            <label
              className="mb-1.5 block text-sm font-medium text-[var(--text-primary)]"
              htmlFor="reject-reason-input"
            >
              Rejection reason
            </label>
            <textarea
              className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
              id="reject-reason-input"
              onChange={(event) => {
                setRejectionReason(event.currentTarget.value)
                if (rejectionValidationError) setRejectionValidationError(null)
              }}
              placeholder="e.g. Duplicate entry already settled via corporate fleet card"
              rows={3}
              value={rejectionReason}
            />
            {rejectionValidationError && (
              <p className="mt-1 text-xs text-[var(--critical)]" role="alert">
                {rejectionValidationError}
              </p>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <Button
              onClick={() => {
                setRejectTargetId(null)
                setRejectionValidationError(null)
              }}
              variant="quiet"
            >
              Cancel
            </Button>
            <Button onClick={handleConfirmReject} variant="primary">
              Confirm Rejection
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  )
}
