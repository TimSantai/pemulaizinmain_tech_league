import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AuditHistorySection } from '../components/features/audit/AuditHistorySection'
import { PageHeader } from '../components/shared/PageHeader'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { useAuth } from '../hooks/authContext'
import { buttonStyles } from '../lib/buttonStyles'
import { fetchAuditLogsList, fetchEpisodicMemoryList } from '../lib/perlicaApi'
import {
  auditTrailEntries,
  demoUsers,
  episodicMemoryMappings,
  type EpisodicMemoryMapping,
} from '../mocks/perlicaMocks'
import type { AuditLogEntry, EpisodicRule } from '../types/contracts'

function toEpisodicMapping(rule: EpisodicRule): EpisodicMemoryMapping {
  const match = /^Keyword "([^"]+)" -> (.+)$/.exec(rule.description)
  const keyword = match?.[1] ?? rule.sourceActionId
  const assignedCategory = match?.[2] ?? 'Learned Rule'
  return {
    id: rule.id,
    keyword,
    assignedCategory,
    direction: 'expense',
    sourceActionId: rule.sourceActionId,
    description: rule.description,
    createdAt: rule.createdAt,
    enabled: rule.enabled,
  }
}

export function AuditPage() {
  const { getAccessToken } = useAuth()
  const [entries, setEntries] = useState<AuditLogEntry[]>(auditTrailEntries)
  const [mappings, setMappings] = useState<EpisodicMemoryMapping[]>(episodicMemoryMappings)
  const [dataSource, setDataSource] = useState<'live' | 'fallback'>('fallback')

  const loadAuditData = useCallback(async () => {
    try {
      const [liveLogs, liveRules] = await Promise.all([
        fetchAuditLogsList(getAccessToken),
        fetchEpisodicMemoryList(getAccessToken),
      ])
      setEntries(liveLogs.length > 0 ? liveLogs : auditTrailEntries)
      setMappings(liveRules.length > 0 ? liveRules.map(toEpisodicMapping) : episodicMemoryMappings)
      setDataSource('live')
    } catch {
      setDataSource('fallback')
    }
  }, [getAccessToken])

  useEffect(() => {
    let active = true
    async function init() {
      try {
        const [liveLogs, liveRules] = await Promise.all([
          fetchAuditLogsList(getAccessToken),
          fetchEpisodicMemoryList(getAccessToken),
        ])
        if (!active) return
        setEntries(liveLogs.length > 0 ? liveLogs : auditTrailEntries)
        setMappings(
          liveRules.length > 0 ? liveRules.map(toEpisodicMapping) : episodicMemoryMappings,
        )
        setDataSource('live')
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

  return (
    <div className="page-content">
      <PageHeader
        actions={
          <div className="flex items-center gap-2">
            <Badge tone={dataSource === 'live' ? 'positive' : 'neutral'}>
              {dataSource === 'live' ? 'Live backend' : 'Offline preview'}
            </Badge>
            <Button onClick={() => void loadAuditData()} variant="secondary">
              Refresh
            </Button>
            <Link className={buttonStyles('secondary')} to="/approvals">
              Open approval inbox
            </Link>
          </div>
        }
        description="Immutable governance audit trail and learned Episodic Memory keyword rules for UD Berkah Jaya Distribusi."
        eyebrow="Compliance"
        title="Audit Trail & Episodic Memory"
      />

      <AuditHistorySection
        entries={entries}
        episodicMappings={mappings}
        users={demoUsers}
      />
    </div>
  )
}
