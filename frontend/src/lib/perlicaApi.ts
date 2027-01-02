import { apiRequest, type AccessTokenProvider } from './apiClient'
import { API_BASE_URL } from './supabaseClient'
import type {
  AuditLogEntry,
  CashflowInsight,
  EpisodicRule,
  JournalEntryGroup,
  LedgerLine,
  PendingAction,
  TransactionRow,
  TransactionStatus,
} from '../types/contracts'

export interface BackendEnvelope<T> {
  success: boolean
  data: T
  meta?: Record<string, string>
}

export interface UploadResponseData {
  upload_batch_id: string
  source_file: string
  row_count: number
  status: string
  transaction_ids: string[]
}

export interface HealResponseData {
  run_id: string
  cleaned_transactions: Array<Record<string, unknown>>
  ambiguous_transactions: Array<Record<string, unknown>>
  duplicate_transactions: Array<Record<string, unknown>>
  pending_actions: Array<Record<string, unknown>>
  retry_count: number
  model_used: string
  used_fallback: boolean
}

export interface WhatIfApiResponseData {
  run_id: string
  what_if_result: Record<string, unknown>
  pending_actions: Array<Record<string, unknown>>
  model_used: string
  used_fallback: boolean
}

export interface AIProviderRecord {
  id: string
  slug: string
  display_name: string
  provider_type: 'gemini' | 'groq' | 'openai_compatible'
  model_name: string
  base_url: string | null
  env_var_name: string | null
  priority: number
  is_enabled: boolean
  has_api_key: boolean
  key_source: 'db' | 'env' | 'none'
  api_key_hint: string | null
  status:
    | 'AVAILABLE'
    | 'UNCONFIGURED'
    | 'RATE_LIMITED'
    | 'EXHAUSTED'
    | 'INVALID_KEY'
    | 'ERROR'
    | 'DISABLED'
  is_available: boolean
  failure_count: number
  cooldown_until: string | null
  last_error: string | null
  last_used_at: string | null
  last_verified_at: string | null
  updated_at: string
}

export interface AIProviderTestResponse {
  provider_id: string
  slug: string
  ok: boolean
  status: string
  latency_ms: number | null
  message?: string | null
  error?: string | null
}

export interface CreateAIProviderPayload {
  slug: string
  display_name: string
  provider_type: 'gemini' | 'groq' | 'openai_compatible'
  model_name: string
  base_url?: string | null
  api_key?: string | null
  env_var_name?: string | null
  priority?: number
  is_enabled?: boolean
}

export interface ApproveActionResolution {
  assigned_category?: string
  transaction_type?: 'income' | 'expense'
  keyword?: string
  save_to_memory?: boolean
  rule_description?: string
}

export interface ManualTransactionCreatePayload {
  transaction_date?: string | null
  transaction_type?: 'income' | 'expense' | null
  category?: string | null
  description: string
  raw_amount?: string | null
  amount?: number | null
  source_file?: string
}

export interface ManualTransactionCreateResult {
  id: string
  upload_batch_id: string
  validation_status: string
  description: string
  amount: number | null
  transaction_date: string | null
  transaction_type: string | null
  category: string | null
}

function asString(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value
  if (value === null || value === undefined) return fallback
  return String(value)
}

function asNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return fallback
}

function mapTransactionStatus(rawStatus: string): TransactionStatus {
  const normalized = rawStatus.toLowerCase()
  if (normalized === 'verified' || normalized === 'posted' || normalized === 'cleaned') {
    return 'processed'
  }
  if (normalized === 'raw' || normalized === 'ambiguous' || normalized === 'duplicate') {
    return 'needs_review'
  }
  if (normalized === 'rejected') return 'rejected'
  return 'pending_approval'
}

export function mapBackendTransaction(row: Record<string, unknown>): TransactionRow {
  const rawData =
    row.raw_data && typeof row.raw_data === 'object' && !Array.isArray(row.raw_data)
      ? (row.raw_data as Record<string, unknown>)
      : {}
  const amount = Math.abs(asNumber(row.amount ?? rawData.amount ?? rawData.nominal, 0))
  const txType = asString(
    row.transaction_type ?? row.type ?? rawData.transaction_type ?? rawData.type ?? 'expense',
  ).toLowerCase()
  return {
    id: asString(row.id),
    transactionDate: asString(
      row.transaction_date ?? rawData.date ?? rawData.tanggal ?? row.created_at,
      '-',
    ).slice(0, 10),
    description: asString(
      row.description ?? rawData.description ?? rawData.keterangan,
      'Untitled transaction',
    ),
    amount,
    direction: txType === 'income' ? 'income' : 'expense',
    category: row.category ? asString(row.category) : null,
    status: mapTransactionStatus(asString(row.validation_status ?? row.status, 'raw')),
    source: asString(row.source_file ?? 'upload'),
  }
}

export function mapBackendPendingAction(row: Record<string, unknown>): PendingAction {
  const payload =
    row.payload && typeof row.payload === 'object' && !Array.isArray(row.payload)
      ? (row.payload as Record<string, unknown>)
      : {}
  const rawStatus = asString(row.status, 'WAITING_APPROVAL').toUpperCase()
  let status: PendingAction['status'] = 'pending'
  if (rawStatus === 'EXECUTED' || rawStatus === 'APPROVED') status = 'approved'
  if (rawStatus === 'REJECTED') status = 'rejected'

  const summary =
    asString(payload.summary) ||
    asString(payload.title) ||
    asString(payload.question) ||
    asString(payload.recommendation) ||
    asString(row.summary) ||
    asString(row.reasoning) ||
    `${asString(row.action_type, 'action')} (${asString(row.id).slice(0, 8)})`

  return {
    id: asString(row.id),
    actionType: asString(row.action_type, 'approve_ledger'),
    summary,
    requestedBy: asString(
      row.requested_by_agent ?? row.created_by ?? row.agent_name ?? 'PERLICA Agent',
    ),
    requestedAt: asString(row.created_at, new Date().toISOString()),
    status,
  }
}

export function mapBackendEpisodicRule(row: Record<string, unknown>): EpisodicRule {
  const keyword = asString(row.keyword)
  const category = asString(row.assigned_category)
  const desc = asString(row.rule_description)
  return {
    id: asString(row.id),
    description: desc || `Keyword "${keyword}" -> ${category}`,
    sourceActionId: asString(row.source_action_id ?? row.keyword ?? 'manual'),
    createdAt: asString(row.created_at, new Date().toISOString()),
    updatedAt: asString(row.updated_at ?? row.created_at, new Date().toISOString()),
    enabled: true,
  }
}

export function mapBackendLedgerToGroups(
  rows: Array<Record<string, unknown>>,
): JournalEntryGroup[] {
  const groups = new Map<string, JournalEntryGroup>()

  for (const row of rows) {
    const journalId = asString(row.journal_id ?? row.id)
    const entryDate = asString(row.entry_date ?? row.created_at, '-').slice(0, 10)
    const entryType = asString(row.entry_type).toLowerCase()
    const debit = entryType === 'debit' ? asNumber(row.amount, 0) : asNumber(row.debit, 0)
    const credit = entryType === 'credit' ? asNumber(row.amount, 0) : asNumber(row.credit, 0)
    const memoRaw = row.notes ?? row.memo
    const memo = memoRaw ? asString(memoRaw) : null
    const postedAtRaw = row.approved_at ?? row.created_at

    const line: LedgerLine = {
      id: asString(row.id),
      journalEntryId: journalId,
      accountCode: asString(row.account_code, '0000'),
      accountName: asString(row.account_name, 'General Account'),
      debit,
      credit,
      memo,
      transactionDate: entryDate,
    }

    const existing = groups.get(journalId)
    if (existing) {
      existing.lines.push(line)
    } else {
      groups.set(journalId, {
        id: journalId,
        entryDate,
        description: asString(memo ?? row.description ?? `Journal ${journalId.slice(0, 8)}`),
        reference: row.transaction_id ? asString(row.transaction_id).slice(0, 12) : null,
        lines: [line],
        postedAt: postedAtRaw ? asString(postedAtRaw) : null,
      })
    }
  }

  return Array.from(groups.values())
}

export function mapBackendCashflowInsights(
  rows: Array<Record<string, unknown>>,
): CashflowInsight[] {
  return rows.flatMap((row) => {
    const income = asNumber(row.total_income, 0)
    const expense = asNumber(row.total_expense, 0)
    const net = asNumber(row.net_profit ?? row.net_cashflow, income - expense)
    const start = asString(row.start_date ?? row.period_start, '-').slice(0, 10)
    const end = asString(row.end_date ?? row.period_end, '-').slice(0, 10)
    const baseId = asString(row.id ?? `${start}-${end}`)
    const periodLabel = asString(row.period_label, start.slice(0, 7))
    const causalSummary = asString(
      row.causal_summary ??
        `Income Rp ${income.toLocaleString('id-ID')} | Expense Rp ${expense.toLocaleString('id-ID')}`,
    )

    return [
      {
        id: `${baseId}-inflow`,
        title: `${periodLabel} Inflow`,
        summary: `Total inflow Rp ${income.toLocaleString('id-ID')}`,
        periodStart: start,
        periodEnd: end,
        direction: 'inflow' as const,
        amount: income,
      },
      {
        id: `${baseId}-outflow`,
        title: `${periodLabel} Outflow`,
        summary: `Total outflow Rp ${expense.toLocaleString('id-ID')}`,
        periodStart: start,
        periodEnd: end,
        direction: 'outflow' as const,
        amount: expense,
      },
      {
        id: `${baseId}-net`,
        title: `${periodLabel} Net Profit`,
        summary: causalSummary,
        periodStart: start,
        periodEnd: end,
        direction: 'net' as const,
        amount: net,
      },
    ]
  })
}

export function mapBackendAuditLog(row: Record<string, unknown>): AuditLogEntry {
  const details =
    row.details && typeof row.details === 'object' && !Array.isArray(row.details)
      ? (row.details as Record<string, unknown>)
      : {}
  return {
    id: asString(row.id),
    actorId: row.actor_id ? asString(row.actor_id) : asString(row.actor_type, 'system'),
    action: asString(row.event_name ?? row.action, 'event'),
    entityType: asString(row.entity_type ?? row.actor_type, 'system'),
    entityId: row.entity_id ? asString(row.entity_id) : null,
    occurredAt: asString(row.created_at, new Date().toISOString()),
    metadata: details,
  }
}

export async function uploadTransactionsFile(
  file: File,
  getAccessToken: AccessTokenProvider,
): Promise<UploadResponseData> {
  const formData = new FormData()
  formData.append('file', file)
  const res = await apiRequest<BackendEnvelope<UploadResponseData>>(
    `${API_BASE_URL}/transactions/upload`,
    {
      method: 'POST',
      body: formData,
      getAccessToken,
    },
  )
  if (!res.data?.data) throw new Error('Upload succeeded without response payload.')
  return res.data.data
}

export async function runDataHealing(
  rawTransactions: Array<Record<string, unknown>>,
  getAccessToken: AccessTokenProvider,
): Promise<HealResponseData> {
  const res = await apiRequest<BackendEnvelope<HealResponseData>>(
    `${API_BASE_URL}/agent/heal`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw_transactions: rawTransactions, max_retries: 3 }),
      getAccessToken,
    },
  )
  if (!res.data?.data) throw new Error('Self-healing agent returned empty payload.')
  return res.data.data
}

export async function fetchTransactionsList(
  getAccessToken: AccessTokenProvider,
  status?: string,
): Promise<TransactionRow[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : ''
  const res = await apiRequest<BackendEnvelope<Array<Record<string, unknown>>>>(
    `${API_BASE_URL}/transactions${query}`,
    { getAccessToken },
  )
  return (res.data?.data ?? []).map(mapBackendTransaction)
}

export async function createManualTransaction(
  payload: ManualTransactionCreatePayload,
  getAccessToken: AccessTokenProvider,
): Promise<ManualTransactionCreateResult> {
  const res = await apiRequest<BackendEnvelope<ManualTransactionCreateResult>>(
    `${API_BASE_URL}/transactions`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      getAccessToken,
    },
  )
  if (!res.data?.data) throw new Error('Manual transaction creation returned empty payload.')
  return res.data.data
}

export async function fetchPendingActionsList(
  getAccessToken: AccessTokenProvider,
): Promise<PendingAction[]> {
  const res = await apiRequest<BackendEnvelope<Array<Record<string, unknown>>>>(
    `${API_BASE_URL}/agent/actions`,
    { getAccessToken },
  )
  return (res.data?.data ?? []).map(mapBackendPendingAction)
}

export async function approvePendingAction(
  actionId: string,
  getAccessToken: AccessTokenProvider,
  resolution?: ApproveActionResolution,
): Promise<void> {
  await apiRequest(`${API_BASE_URL}/agent/approve/${encodeURIComponent(actionId)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(resolution ?? {}),
    getAccessToken,
  })
}

export async function rejectPendingAction(
  actionId: string,
  getAccessToken: AccessTokenProvider,
  reason?: string,
): Promise<void> {
  await apiRequest(`${API_BASE_URL}/agent/reject/${encodeURIComponent(actionId)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(reason ? { reason } : {}),
    getAccessToken,
  })
}

export async function fetchEpisodicMemoryList(
  getAccessToken: AccessTokenProvider,
): Promise<EpisodicRule[]> {
  const res = await apiRequest<BackendEnvelope<Array<Record<string, unknown>>>>(
    `${API_BASE_URL}/episodic-memory`,
    { getAccessToken },
  )
  return (res.data?.data ?? []).map(mapBackendEpisodicRule)
}

export async function saveEpisodicMemoryRule(
  payload: {
    keyword: string
    assigned_category: string
    rule_description?: string
  },
  getAccessToken: AccessTokenProvider,
): Promise<EpisodicRule> {
  const res = await apiRequest<BackendEnvelope<Record<string, unknown>>>(
    `${API_BASE_URL}/episodic-memory/rules`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      getAccessToken,
    },
  )
  if (!res.data?.data) throw new Error('Rule creation returned empty payload.')
  return mapBackendEpisodicRule(res.data.data)
}

export async function deleteEpisodicMemoryRule(
  ruleId: string,
  getAccessToken: AccessTokenProvider,
): Promise<void> {
  await apiRequest(`${API_BASE_URL}/episodic-memory/rules/${encodeURIComponent(ruleId)}`, {
    method: 'DELETE',
    getAccessToken,
  })
}

export async function fetchLedgerGroups(
  getAccessToken: AccessTokenProvider,
): Promise<JournalEntryGroup[]> {
  const res = await apiRequest<BackendEnvelope<Array<Record<string, unknown>>>>(
    `${API_BASE_URL}/ledger`,
    { getAccessToken },
  )
  return mapBackendLedgerToGroups(res.data?.data ?? [])
}

export async function fetchCashflowInsightsList(
  getAccessToken: AccessTokenProvider,
  limit = 6,
): Promise<CashflowInsight[]> {
  const res = await apiRequest<BackendEnvelope<Array<Record<string, unknown>>>>(
    `${API_BASE_URL}/cashflow-insights?limit=${limit}`,
    { getAccessToken },
  )
  return mapBackendCashflowInsights(res.data?.data ?? [])
}

export async function fetchAuditLogsList(
  getAccessToken: AccessTokenProvider,
  limit = 100,
): Promise<AuditLogEntry[]> {
  const res = await apiRequest<BackendEnvelope<Array<Record<string, unknown>>>>(
    `${API_BASE_URL}/audit-logs?limit=${limit}`,
    { getAccessToken },
  )
  return (res.data?.data ?? []).map(mapBackendAuditLog)
}

export async function runWhatIfSandbox(
  payload: {
    instruction: string
    baseline_income: number
    baseline_expense: number
    price_change_pct: number
    volume_change_pct: number
    expense_change_pct: number
    stage_as_pending_action?: boolean
  },
  getAccessToken: AccessTokenProvider,
): Promise<WhatIfApiResponseData> {
  const res = await apiRequest<BackendEnvelope<WhatIfApiResponseData>>(
    `${API_BASE_URL}/agent/what-if`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      getAccessToken,
    },
  )
  if (!res.data?.data) throw new Error('What-If sandbox returned empty payload.')
  return res.data.data
}

export async function fetchAiProviders(
  getAccessToken: AccessTokenProvider,
): Promise<AIProviderRecord[]> {
  const res = await apiRequest<AIProviderRecord[]>(`${API_BASE_URL}/ai-providers`, {
    getAccessToken,
  })
  return res.data ?? []
}

export async function createAiProvider(
  payload: CreateAIProviderPayload,
  getAccessToken: AccessTokenProvider,
): Promise<AIProviderRecord> {
  const res = await apiRequest<AIProviderRecord>(`${API_BASE_URL}/ai-providers`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    getAccessToken,
  })
  if (!res.data) throw new Error('Provider creation returned empty payload.')
  return res.data
}

export async function deleteAiProvider(
  providerId: string,
  getAccessToken: AccessTokenProvider,
): Promise<void> {
  await apiRequest(`${API_BASE_URL}/ai-providers/${encodeURIComponent(providerId)}`, {
    method: 'DELETE',
    getAccessToken,
  })
}

export async function updateAiProvider(
  providerId: string,
  payload: {
    display_name?: string
    model_name?: string
    priority?: number
    is_enabled?: boolean
    api_key?: string | null
    base_url?: string | null
  },
  getAccessToken: AccessTokenProvider,
): Promise<AIProviderRecord> {
  const res = await apiRequest<AIProviderRecord>(
    `${API_BASE_URL}/ai-providers/${encodeURIComponent(providerId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      getAccessToken,
    },
  )
  if (!res.data) throw new Error('Provider update returned empty payload.')
  return res.data
}

export async function testAiProvider(
  providerId: string,
  getAccessToken: AccessTokenProvider,
): Promise<AIProviderTestResponse> {
  const res = await apiRequest<AIProviderTestResponse>(
    `${API_BASE_URL}/ai-providers/${encodeURIComponent(providerId)}/test`,
    {
      method: 'POST',
      getAccessToken,
    },
  )
  if (!res.data) throw new Error('Provider test returned empty payload.')
  return res.data
}
