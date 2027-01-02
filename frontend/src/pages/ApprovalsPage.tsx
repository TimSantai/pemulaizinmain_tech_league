import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ApprovalsQueueSection } from '../components/features/approvals/ApprovalsQueueSection'
import { ErrorBanner } from '../components/shared/ErrorBanner'
import { PageHeader } from '../components/shared/PageHeader'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Input } from '../components/ui/Input'
import { Select } from '../components/ui/Select'
import { useAuth } from '../hooks/authContext'
import { buttonStyles } from '../lib/buttonStyles'
import {
  approvePendingAction,
  fetchPendingActionsList,
  rejectPendingAction,
  type ApproveActionResolution,
} from '../lib/perlicaApi'
import {
  APPROVAL_CATEGORY_OPTIONS,
  approvalInboxItems,
  DEMO_USER_ROLE_LABELS,
  demoUsers,
  type ApprovalInboxItem,
} from '../mocks/perlicaMocks'
import type { PendingAction } from '../types/contracts'

interface ClarificationFormState {
  assignedCategory: string
  transactionType: 'income' | 'expense'
  keyword: string
  saveToMemory: boolean
}

function toInboxItem(action: PendingAction): ApprovalInboxItem {
  return {
    ...action,
    reasoningSummary: action.summary,
  }
}

export function ApprovalsPage() {
  const { getAccessToken, profile } = useAuth()
  const [activeUserId, setActiveUserId] = useState<string>(demoUsers[0]?.id ?? 'usr-owner-01')
  const [liveActions, setLiveActions] = useState<PendingAction[]>([])
  const [dataSource, setDataSource] = useState<'live' | 'fallback'>('fallback')
  const [queueVersion, setQueueVersion] = useState(0)
  const [busyActionId, setBusyActionId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionNotice, setActionNotice] = useState<string | null>(null)
  const [clarificationDrafts, setClarificationDrafts] = useState<
    Record<string, ClarificationFormState>
  >({})

  const activeUser = demoUsers.find((user) => user.id === activeUserId) ?? demoUsers[0]
  const activeRoleLabel = activeUser
    ? (DEMO_USER_ROLE_LABELS[activeUser.id] ?? activeUser.role)
    : 'Owner'
  const canDecide =
    profile?.permissions.can_approve ??
    (activeUser?.role === 'owner' || activeUser?.role === 'ops_manager')

  const loadLiveActions = useCallback(async () => {
    try {
      const actions = await fetchPendingActionsList(getAccessToken)
      setLiveActions(actions)
      setDataSource('live')
      setQueueVersion((v) => v + 1)
    } catch {
      setDataSource('fallback')
    }
  }, [getAccessToken])

  useEffect(() => {
    let active = true
    async function init() {
      try {
        const actions = await fetchPendingActionsList(getAccessToken)
        if (!active) return
        setLiveActions(actions)
        setDataSource('live')
        setQueueVersion((v) => v + 1)
      } catch {
        if (!active) return
        setDataSource('fallback')
      }
    }
    void init()
    return () => {
      active = false
    }
  }, [getAccessToken])

  function getClarificationDraft(actionId: string): ClarificationFormState {
    return (
      clarificationDrafts[actionId] ?? {
        assignedCategory: APPROVAL_CATEGORY_OPTIONS[0],
        transactionType: 'expense',
        keyword: '',
        saveToMemory: true,
      }
    )
  }

  function updateClarificationDraft(
    actionId: string,
    patch: Partial<ClarificationFormState>,
  ): void {
    setClarificationDrafts((prev) => ({
      ...prev,
      [actionId]: { ...getClarificationDraft(actionId), ...patch },
    }))
  }

  async function handleLiveApprove(action: PendingAction): Promise<void> {
    if (!canDecide) return
    setBusyActionId(action.id)
    setActionError(null)
    setActionNotice(null)
    try {
      let resolution: ApproveActionResolution | undefined
      if (action.actionType === 'clarify_transaction') {
        const draft = getClarificationDraft(action.id)
        resolution = {
          assigned_category: draft.assignedCategory,
          transaction_type: draft.transactionType,
          keyword: draft.keyword.trim() || undefined,
          save_to_memory: draft.saveToMemory,
        }
      }
      await approvePendingAction(action.id, getAccessToken, resolution)
      setActionNotice(`Approved action ${action.id.slice(0, 8)} on backend.`)
      await loadLiveActions()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to approve pending action.')
    } finally {
      setBusyActionId(null)
    }
  }

  async function handleLiveReject(action: PendingAction): Promise<void> {
    if (!canDecide) return
    setBusyActionId(action.id)
    setActionError(null)
    setActionNotice(null)
    try {
      await rejectPendingAction(action.id, getAccessToken, 'Rejected from Approval Inbox')
      setActionNotice(`Rejected action ${action.id.slice(0, 8)} on backend.`)
      await loadLiveActions()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to reject pending action.')
    } finally {
      setBusyActionId(null)
    }
  }

  const pendingLiveActions = liveActions.filter((item) => item.status === 'pending')
  const initialQueueItems =
    dataSource === 'live' && liveActions.length > 0
      ? liveActions.map(toInboxItem)
      : approvalInboxItems

  return (
    <div className="page-content">
      <PageHeader
        actions={
          <div className="flex items-center gap-2">
            <Button onClick={() => void loadLiveActions()} variant="secondary">
              Refresh queue
            </Button>
            <Link className={buttonStyles('secondary')} to="/audit">
              View audit trail
            </Link>
          </div>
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
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={dataSource === 'live' ? 'positive' : 'neutral'}>
              {dataSource === 'live' ? 'Live backend' : 'Offline preview'}
            </Badge>
            <span className="text-sm text-[var(--text-secondary)]">Approval authority:</span>
            <Badge tone={canDecide ? 'positive' : 'info'}>
              {canDecide ? `${activeRoleLabel} (Can approve)` : `${activeRoleLabel} (Read only)`}
            </Badge>
          </div>
        </div>
      </Card>

      {actionError && (
        <ErrorBanner
          message={actionError}
          onDismiss={() => setActionError(null)}
          title="Live approval error"
        />
      )}

      {actionNotice && (
        <Card className="border-zinc-300 bg-zinc-50">
          <p className="m-0 text-sm font-medium text-zinc-900">{actionNotice}</p>
        </Card>
      )}

      {dataSource === 'live' && pendingLiveActions.length > 0 && (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="m-0 text-base font-semibold text-[var(--text-primary)]">
                Live Backend Pending Actions ({pendingLiveActions.length})
              </h2>
              <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
                Approve or reject persisted actions directly through atomic RPC endpoints.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {pendingLiveActions.map((action) => {
              const isBusy = busyActionId === action.id
              const draft = getClarificationDraft(action.id)
              return (
                <div
                  className="space-y-3 rounded-lg border border-[var(--border-subtle)] p-4"
                  key={action.id}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <p className="m-0 font-[var(--font-mono)] text-xs text-[var(--text-muted)]">
                        {action.actionType} | {action.requestedBy} | {action.id.slice(0, 8)}
                      </p>
                      <p className="m-0 text-sm font-medium text-[var(--text-primary)]">
                        {action.summary}
                      </p>
                    </div>
                    <Badge tone="warning">Pending</Badge>
                  </div>

                  {action.actionType === 'clarify_transaction' && canDecide && (
                    <div className="grid gap-3 border-t border-[var(--border-subtle)] pt-3 sm:grid-cols-3">
                      <Select
                        id={`clarify-cat-${action.id}`}
                        label="Assigned category"
                        onChange={(e) =>
                          updateClarificationDraft(action.id, {
                            assignedCategory: e.currentTarget.value,
                          })
                        }
                        value={draft.assignedCategory}
                      >
                        {APPROVAL_CATEGORY_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </Select>
                      <Select
                        id={`clarify-type-${action.id}`}
                        label="Transaction type"
                        onChange={(e) =>
                          updateClarificationDraft(action.id, {
                            transactionType:
                              e.currentTarget.value === 'income' ? 'income' : 'expense',
                          })
                        }
                        value={draft.transactionType}
                      >
                        <option value="expense">Expense</option>
                        <option value="income">Income</option>
                      </Select>
                      <Input
                        id={`clarify-kw-${action.id}`}
                        label="Episodic memory keyword"
                        onChange={(e) =>
                          updateClarificationDraft(action.id, {
                            keyword: e.currentTarget.value,
                          })
                        }
                        placeholder="e.g. PAK DARMA"
                        value={draft.keyword}
                      />
                    </div>
                  )}

                  {canDecide && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        disabled={isBusy}
                        onClick={() => void handleLiveApprove(action)}
                        variant="primary"
                      >
                        {isBusy ? 'Processing...' : 'Approve & Execute'}
                      </Button>
                      <Button
                        disabled={isBusy}
                        onClick={() => void handleLiveReject(action)}
                        variant="secondary"
                      >
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </Card>
      )}

      <ApprovalsQueueSection
        activeRoleLabel={activeRoleLabel}
        canDecide={canDecide}
        initialItems={initialQueueItems}
        key={queueVersion}
      />
    </div>
  )
}
