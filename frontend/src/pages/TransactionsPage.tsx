import { useCallback, useEffect, useState, type ChangeEvent } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState } from '../components/shared/EmptyState'
import { ErrorBanner } from '../components/shared/ErrorBanner'
import { MoneyCell } from '../components/shared/MoneyCell'
import { PageHeader } from '../components/shared/PageHeader'
import { StatusBadge } from '../components/shared/StatusBadge'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Input } from '../components/ui/Input'
import { Skeleton } from '../components/ui/Skeleton'
import { Table } from '../components/ui/Table'
import { useAuth } from '../hooks/authContext'
import { buttonStyles } from '../lib/buttonStyles'
import {
  fetchTransactionsList,
  runDataHealing,
  uploadTransactionsFile,
  type HealResponseData,
  type UploadResponseData,
} from '../lib/perlicaApi'
import type { TransactionRow } from '../types/contracts'

function parseCsvRows(text: string): Array<Record<string, string>> {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length < 2) return []

  const splitLine = (line: string): string[] => {
    const fields: string[] = []
    let field = ''
    let quoted = false
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i]
      if (ch === '"' && line[i + 1] === '"' && quoted) {
        field += '"'
        i += 1
      } else if (ch === '"') {
        quoted = !quoted
      } else if (ch === ',' && !quoted) {
        fields.push(field.trim())
        field = ''
      } else {
        field += ch
      }
    }
    fields.push(field.trim())
    return fields
  }

  const headers = splitLine(lines[0])
  return lines.slice(1).map((line) => {
    const cols = splitLine(line)
    const row: Record<string, string> = {}
    headers.forEach((h, idx) => {
      if (h) row[h] = cols[idx] ?? ''
    })
    return row
  })
}

export function TransactionsPage() {
  const { getAccessToken } = useAuth()
  const [transactions, setTransactions] = useState<TransactionRow[]>([])
  const [isLoadingList, setIsLoadingList] = useState(true)
  const [isUploading, setIsUploading] = useState(false)
  const [isHealing, setIsHealing] = useState(false)
  const [uploadResult, setUploadResult] = useState<UploadResponseData | null>(null)
  const [lastParsedRows, setLastParsedRows] = useState<Array<Record<string, string>>>([])
  const [healResult, setHealResult] = useState<HealResponseData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dataSource, setDataSource] = useState<'live' | 'offline'>('live')

  const loadTransactions = useCallback(async () => {
    setIsLoadingList(true)
    try {
      const rows = await fetchTransactionsList(getAccessToken)
      setTransactions(rows)
      setDataSource('live')
    } catch {
      setDataSource('offline')
    } finally {
      setIsLoadingList(false)
    }
  }, [getAccessToken])

  useEffect(() => {
    let active = true
    async function init() {
      try {
        const rows = await fetchTransactionsList(getAccessToken)
        if (!active) return
        setTransactions(rows)
        setDataSource('live')
      } catch {
        if (!active) return
        setDataSource('offline')
      } finally {
        if (active) setIsLoadingList(false)
      }
    }
    void init()
    return () => {
      active = false
    }
  }, [getAccessToken])

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.currentTarget.files?.[0]
    if (!file) return
    event.currentTarget.value = ''

    const lower = file.name.toLowerCase()
    if (!lower.endsWith('.csv') && !lower.endsWith('.xlsx')) {
      setError('Only .csv and .xlsx files are supported.')
      return
    }

    setError(null)
    setUploadResult(null)
    setHealResult(null)
    setIsUploading(true)

    try {
      if (lower.endsWith('.csv')) {
        const text = await file.text()
        setLastParsedRows(parseCsvRows(text))
      } else {
        setLastParsedRows([])
      }

      const uploaded = await uploadTransactionsFile(file, getAccessToken)
      setUploadResult(uploaded)
      await loadTransactions()
    } catch (uploadErr) {
      setError(
        uploadErr instanceof Error
          ? uploadErr.message
          : 'Could not upload the selected file.',
      )
    } finally {
      setIsUploading(false)
    }
  }

  async function handleRunSelfHealing(): Promise<void> {
    if (lastParsedRows.length === 0) return
    setError(null)
    setIsHealing(true)
    try {
      const enrichedRows: Array<Record<string, unknown>> = lastParsedRows.map((row, index) => {
        const persistedId = uploadResult?.transaction_ids[index]
        const batchId = uploadResult?.upload_batch_id
        return {
          ...row,
          ...(persistedId ? { id: persistedId } : {}),
          ...(batchId ? { upload_batch_id: batchId } : {}),
        }
      })
      const healed = await runDataHealing(enrichedRows, getAccessToken)
      setHealResult(healed)
      await loadTransactions()
    } catch (healErr) {
      setError(
        healErr instanceof Error
          ? healErr.message
          : 'Self-healing agent could not process the uploaded rows.',
      )
    } finally {
      setIsHealing(false)
    }
  }

  return (
    <div className="page-content">
      <PageHeader
        actions={
          <Link className={buttonStyles('secondary')} to="/approvals">
            Open approval queue
          </Link>
        }
        description="Upload messy CSV or Excel field records, preserve raw values, and trigger deterministic self-healing before human sign-off."
        eyebrow="Records"
        title="Transactions"
      />

      <Card className="grid gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="m-0 text-base font-semibold text-[var(--text-primary)]">
              Upload transaction batch (CSV / XLSX)
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-[var(--text-secondary)]">
              Raw rows are stored unchanged in `raw_data` with status `raw`. Agents stage
              cleaned postings and ambiguities into the Approval Inbox.
            </p>
          </div>
          <Badge tone={dataSource === 'live' ? 'positive' : 'neutral'}>
            {dataSource === 'live' ? 'Live backend' : 'Offline preview'}
          </Badge>
        </div>

        <Input
          accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          disabled={isUploading}
          id="transaction-csv"
          label="Transaction file (.csv or .xlsx)"
          name="transaction-csv"
          onChange={(e) => void handleFileChange(e)}
          type="file"
        />

        {isUploading && <Skeleton className="h-16 max-w-md" label="Uploading transaction batch" />}

        {error && (
          <ErrorBanner
            message={error}
            onDismiss={() => setError(null)}
            title="Transaction workflow error"
          />
        )}

        {uploadResult && (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#BCE6FF] bg-[#F2FAFF] p-4">
            <div className="space-y-1">
              <p className="m-0 font-[var(--font-mono)] text-xs font-medium text-[#006BB8]">
                Batch {uploadResult.upload_batch_id.slice(0, 8)} · {uploadResult.row_count} rows stored
              </p>
              <p className="m-0 text-sm font-semibold text-[var(--text-primary)]">
                {uploadResult.source_file}
              </p>
            </div>
            {lastParsedRows.length > 0 && (
              <Button
                disabled={isHealing}
                onClick={() => void handleRunSelfHealing()}
                variant="primary"
              >
                {isHealing ? 'Running Data Engineer...' : 'Run Self-Healing Agent'}
              </Button>
            )}
          </div>
        )}

        {healResult && (
          <div className="grid gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 sm:grid-cols-4">
            <div>
              <p className="m-0 text-xs text-[var(--text-muted)]">Cleaned</p>
              <p className="m-0 mt-1 text-lg font-bold tabular-nums text-[var(--text-primary)]">
                {healResult.cleaned_transactions.length}
              </p>
            </div>
            <div>
              <p className="m-0 text-xs text-[var(--text-muted)]">Ambiguous</p>
              <p className="m-0 mt-1 text-lg font-bold tabular-nums text-[#B45309]">
                {healResult.ambiguous_transactions.length}
              </p>
            </div>
            <div>
              <p className="m-0 text-xs text-[var(--text-muted)]">Duplicates</p>
              <p className="m-0 mt-1 text-lg font-bold tabular-nums text-[var(--text-secondary)]">
                {healResult.duplicate_transactions.length}
              </p>
            </div>
            <div>
              <p className="m-0 text-xs text-[var(--text-muted)]">Staged for approval</p>
              <p className="m-0 mt-1 text-lg font-bold tabular-nums text-[#006BB8]">
                {healResult.pending_actions.length}
              </p>
            </div>
          </div>
        )}
      </Card>

      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="m-0 text-base font-semibold text-[var(--text-primary)]">
              Ingested Transactions
            </h2>
            <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
              Showing persisted records from `GET /api/v1/transactions`.
            </p>
          </div>
          <Button onClick={() => void loadTransactions()} variant="secondary">
            Refresh
          </Button>
        </div>

        {isLoadingList ? (
          <Skeleton className="h-32" label="Loading transactions" />
        ) : transactions.length === 0 ? (
          <EmptyState
            action={
              <Link className={buttonStyles('secondary')} to="/ai-ops">
                Open AI operations
              </Link>
            }
            description="Upload a CSV/XLSX batch above to populate the raw transaction queue."
            title="No transactions recorded yet"
          />
        ) : (
          <Table caption="Persisted transactions">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Description</th>
                <th scope="col">Category</th>
                <th scope="col">Source</th>
                <th scope="col">Amount</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((tx) => (
                <tr key={tx.id}>
                  <td className="tabular-nums text-sm text-[var(--text-secondary)]">
                    {tx.transactionDate}
                  </td>
                  <td className="text-sm text-[var(--text-primary)]">{tx.description}</td>
                  <td className="text-sm text-[var(--text-secondary)]">{tx.category ?? '-'}</td>
                  <td className="text-sm text-[var(--text-secondary)]">{tx.source}</td>
                  <MoneyCell amount={tx.direction === 'expense' ? -tx.amount : tx.amount} />
                  <td>
                    <StatusBadge status={tx.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  )
}
