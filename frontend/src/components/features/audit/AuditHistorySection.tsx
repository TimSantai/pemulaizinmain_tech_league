import { useMemo, useState } from 'react'
import { formatWibDateTime } from '../../../lib/formatters'
import type { EpisodicMemoryMapping } from '../../../mocks/perlicaMocks'
import type { AuditLogEntry, UserProfile } from '../../../types/contracts'
import { EmptyState } from '../../shared/EmptyState'
import { ErrorBanner } from '../../shared/ErrorBanner'
import { Badge } from '../../ui/Badge'
import { Button } from '../../ui/Button'
import { Card } from '../../ui/Card'
import { Input } from '../../ui/Input'
import { Select } from '../../ui/Select'
import { Skeleton } from '../../ui/Skeleton'
import { Table } from '../../ui/Table'
import { Tabs } from '../../ui/Tabs'

interface AuditHistorySectionProps {
  entries: AuditLogEntry[]
  episodicMappings: EpisodicMemoryMapping[]
  users: UserProfile[]
}

type ActorKindFilter = 'all' | 'human' | 'agent'

export function AuditHistorySection({
  entries,
  episodicMappings,
  users,
}: AuditHistorySectionProps) {
  const [actorFilter, setActorFilter] = useState<ActorKindFilter>('all')
  const [auditSearch, setAuditSearch] = useState('')
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})

  const [ruleSearch, setRuleSearch] = useState('')
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const userLookup = useMemo(() => {
    const map = new Map<string, string>()
    for (const user of users) {
      map.set(user.id, user.displayName)
    }
    return map
  }, [users])

  const filteredEntries = useMemo(() => {
    const query = auditSearch.trim().toLowerCase()
    return entries.filter((entry) => {
      const isHuman = entry.actorId !== null
      if (actorFilter === 'human' && !isHuman) return false
      if (actorFilter === 'agent' && isHuman) return false
      if (!query) return true

      const actorLabel = entry.actorId
        ? (userLookup.get(entry.actorId) ?? entry.actorId)
        : String(entry.metadata.agentName ?? 'AI Agent')
      return (
        entry.action.toLowerCase().includes(query) ||
        entry.entityType.toLowerCase().includes(query) ||
        (entry.entityId ?? '').toLowerCase().includes(query) ||
        actorLabel.toLowerCase().includes(query)
      )
    })
  }, [actorFilter, auditSearch, entries, userLookup])

  const filteredRules = useMemo(() => {
    const query = ruleSearch.trim().toLowerCase()
    if (!query) return episodicMappings
    return episodicMappings.filter(
      (rule) =>
        rule.keyword.toLowerCase().includes(query) ||
        rule.assignedCategory.toLowerCase().includes(query) ||
        rule.sourceActionId.toLowerCase().includes(query) ||
        rule.description.toLowerCase().includes(query),
    )
  }, [episodicMappings, ruleSearch])

  function toggleExpanded(id: string): void {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  function handleResetAuditFilters(): void {
    setError(null)
    setActorFilter('all')
    setAuditSearch('')
    setIsRefreshing(true)
    window.setTimeout(() => setIsRefreshing(false), 220)
  }

  function handleResetRuleSearch(): void {
    setError(null)
    setRuleSearch('')
  }

  const auditTrailTab = (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-3">
        <Input
          id="audit-trail-search"
          label="Search event, actor, or entity"
          onChange={(event) => setAuditSearch(event.currentTarget.value)}
          placeholder="e.g. ACTION_APPROVED or SELF_HEALING"
          value={auditSearch}
        />
        <Select
          id="audit-actor-filter"
          label="Actor filter"
          onChange={(event) => setActorFilter(event.currentTarget.value as ActorKindFilter)}
          value={actorFilter}
        >
          <option value="all">All actors ({entries.length})</option>
          <option value="human">Human operators</option>
          <option value="agent">AI Agents</option>
        </Select>
        <div className="flex items-end">
          <Button onClick={handleResetAuditFilters} variant="secondary">
            Refresh audit log
          </Button>
        </div>
      </div>

      {isRefreshing ? (
        <div className="space-y-3">
          <Skeleton className="h-24" label="Loading audit trail rows" />
          <Skeleton className="h-24" label="Loading audit metadata" />
        </div>
      ) : filteredEntries.length === 0 ? (
        <Card>
          <EmptyState
            action={
              <Button onClick={handleResetAuditFilters} variant="secondary">
                Show all audit events
              </Button>
            }
            description="No audit trail events match the selected actor filter or search query."
            title="No matching audit events"
          />
        </Card>
      ) : (
        <Card className="p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Immutable Audit Trail
              </h2>
              <p className="text-sm text-[var(--text-secondary)]">
                Chronological ledger of Human approvals and AI Agent executions.
              </p>
            </div>
            <Badge tone="neutral">
              <span className="tabular-nums">{filteredEntries.length} event(s)</span>
            </Badge>
          </div>

          <ul className="divide-y divide-zinc-200/60 dark:divide-zinc-700/60">
            {filteredEntries.map((entry) => {
              const isHuman = entry.actorId !== null
              const actorName = entry.actorId
                ? (userLookup.get(entry.actorId) ?? entry.actorId)
                : String(entry.metadata.agentName ?? 'Perlica AI Agent')
              const isExpanded = Boolean(expandedIds[entry.id])

              return (
                <li className="px-5 py-4" key={entry.id}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={isHuman ? 'info' : 'positive'}>
                          {isHuman ? 'Human' : 'AI Agent'}
                        </Badge>
                        <span className="font-mono text-sm font-semibold text-[var(--text-primary)]">
                          {entry.action}
                        </span>
                        <span className="text-xs text-[var(--text-secondary)]">
                          by {actorName}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Entity: <span className="font-mono">{entry.entityType}</span>
                        {entry.entityId ? ` (${entry.entityId})` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                        {formatWibDateTime(entry.occurredAt)}
                      </span>
                      <Button
                        aria-expanded={isExpanded}
                        onClick={() => toggleExpanded(entry.id)}
                        variant="quiet"
                      >
                        {isExpanded ? 'Hide JSON' : 'Inspect JSON'}
                      </Button>
                    </div>
                  </div>

                  {isExpanded && (
                    <pre className="mt-3 overflow-x-auto rounded-md border border-[var(--border)] bg-[var(--surface-muted)] p-3 font-mono text-xs text-[var(--text-primary)]">
                      {JSON.stringify(
                        {
                          id: entry.id,
                          actorKind: isHuman ? 'Human' : 'AI Agent',
                          actor: actorName,
                          action: entry.action,
                          entityType: entry.entityType,
                          entityId: entry.entityId,
                          occurredAt: entry.occurredAt,
                          metadata: entry.metadata,
                        },
                        null,
                        2,
                      )}
                    </pre>
                  )}
                </li>
              )
            })}
          </ul>
        </Card>
      )}
    </div>
  )

  const episodicMemoryTab = (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="w-full max-w-sm">
          <Input
            id="episodic-rule-search"
            label="Search keyword, category, or source action"
            onChange={(event) => setRuleSearch(event.currentTarget.value)}
            placeholder="e.g. PERTAMINA or Wholesale Sales"
            value={ruleSearch}
          />
        </div>
        {ruleSearch && (
          <Button onClick={handleResetRuleSearch} variant="secondary">
            Clear search
          </Button>
        )}
      </div>

      {isRefreshing ? (
        <Skeleton className="h-44" label="Loading episodic memory rules" />
      ) : filteredRules.length === 0 ? (
        <Card>
          <EmptyState
            action={
              <Button onClick={handleResetRuleSearch} variant="secondary">
                Show all episodic rules
              </Button>
            }
            description="No learned keyword mappings match your search filter."
            title="No matching episodic rules"
          />
        </Card>
      ) : (
        <Card>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Episodic Memory Rules
              </h2>
              <p className="text-sm text-[var(--text-secondary)]">
                Learned keyword-to-category mappings promoted from HITL approvals.
              </p>
            </div>
            <Badge tone="neutral">
              <span className="tabular-nums">{filteredRules.length} rule(s)</span>
            </Badge>
          </div>

          <Table caption="Episodic memory keyword to category mappings">
            <thead>
              <tr>
                <th scope="col">Keyword</th>
                <th scope="col">Assigned Category</th>
                <th scope="col">Type</th>
                <th scope="col">Source Action</th>
                <th scope="col">Created (WIB)</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredRules.map((rule) => (
                <tr key={rule.id}>
                  <td className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                    {rule.keyword}
                  </td>
                  <td>
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      {rule.assignedCategory}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">{rule.description}</p>
                  </td>
                  <td>
                    <Badge tone={rule.direction === 'income' ? 'positive' : 'neutral'}>
                      {rule.direction}
                    </Badge>
                  </td>
                  <td className="font-mono text-xs text-[var(--text-secondary)]">
                    {rule.sourceActionId}
                  </td>
                  <td className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                    {formatWibDateTime(rule.createdAt)}
                  </td>
                  <td>
                    <Badge tone={rule.enabled ? 'positive' : 'warning'}>
                      {rule.enabled ? 'Active' : 'Paused'}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
    </div>
  )

  return (
    <div className="space-y-6">
      {error && (
        <ErrorBanner
          message={error}
          onDismiss={() => setError(null)}
          title="Unable to load audit data"
        />
      )}

      <Tabs
        items={[
          {
            label: `Immutable Audit Trail (${entries.length})`,
            content: auditTrailTab,
          },
          {
            label: `Episodic Memory Rules (${episodicMappings.length})`,
            content: episodicMemoryTab,
          },
        ]}
        label="Audit trail and episodic memory tabs"
      />
    </div>
  )
}
