import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { SettingsGovernanceSection } from '../components/features/settings/SettingsGovernanceSection'
import { EmptyState } from '../components/shared/EmptyState'
import { ErrorBanner } from '../components/shared/ErrorBanner'
import { PageHeader } from '../components/shared/PageHeader'
import { Badge, type BadgeTone } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Input } from '../components/ui/Input'
import { Skeleton } from '../components/ui/Skeleton'
import { useAuth } from '../hooks/authContext'
import { buttonStyles } from '../lib/buttonStyles'
import {
  deleteAiProvider,
  fetchAiProviders,
  testAiProvider,
  updateAiProvider,
  type AIProviderRecord,
  type AIProviderTestResponse,
} from '../lib/perlicaApi'
import { DEMO_USER_ROLE_LABELS, demoUsers } from '../mocks/perlicaMocks'

const PROVIDER_STATUS_TONE: Record<AIProviderRecord['status'], BadgeTone> = {
  AVAILABLE: 'positive',
  UNCONFIGURED: 'neutral',
  RATE_LIMITED: 'warning',
  EXHAUSTED: 'warning',
  INVALID_KEY: 'critical',
  ERROR: 'critical',
  DISABLED: 'neutral',
}

export function SettingsPage() {
  const { getAccessToken, profile } = useAuth()
  const [providers, setProviders] = useState<AIProviderRecord[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({})
  const [busyId, setBusyId] = useState<string | null>(null)
  const [testResults, setTestResults] = useState<Record<string, AIProviderTestResponse>>({})

  const isOwner = profile?.primary_role === 'owner'

  const loadProviders = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const list = await fetchAiProviders(getAccessToken)
      setProviders(list)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not load AI provider settings from the backend.',
      )
    } finally {
      setIsLoading(false)
    }
  }, [getAccessToken])

  useEffect(() => {
    let active = true
    async function init() {
      try {
        const list = await fetchAiProviders(getAccessToken)
        if (!active) return
        setProviders(list)
      } catch (err) {
        if (!active) return
        setError(
          err instanceof Error
            ? err.message
            : 'Could not load AI provider settings from the backend.',
        )
      } finally {
        if (active) setIsLoading(false)
      }
    }
    void init()
    return () => {
      active = false
    }
  }, [getAccessToken])

  async function handleSaveKey(provider: AIProviderRecord): Promise<void> {
    const newKey = (keyDrafts[provider.id] ?? '').trim()
    if (!newKey) return
    setBusyId(provider.id)
    setError(null)
    setNotice(null)
    try {
      const updated = await updateAiProvider(
        provider.id,
        { api_key: newKey },
        getAccessToken,
      )
      setProviders((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
      setKeyDrafts((prev) => ({ ...prev, [provider.id]: '' }))
      setNotice(`Encrypted key saved for ${updated.display_name} (${updated.api_key_hint ?? 'masked'}).`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save encrypted API key.')
    } finally {
      setBusyId(null)
    }
  }

  async function handleClearKey(provider: AIProviderRecord): Promise<void> {
    setBusyId(provider.id)
    setError(null)
    setNotice(null)
    try {
      const updated = await updateAiProvider(
        provider.id,
        { api_key: '' },
        getAccessToken,
      )
      setProviders((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
      setNotice(`Stored DB key cleared for ${updated.display_name}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear API key.')
    } finally {
      setBusyId(null)
    }
  }

  async function handleToggleEnabled(provider: AIProviderRecord): Promise<void> {
    setBusyId(provider.id)
    setError(null)
    try {
      const updated = await updateAiProvider(
        provider.id,
        { is_enabled: !provider.is_enabled },
        getAccessToken,
      )
      setProviders((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update provider status.')
    } finally {
      setBusyId(null)
    }
  }

  async function handleTestProvider(provider: AIProviderRecord): Promise<void> {
    setBusyId(provider.id)
    setError(null)
    try {
      const result = await testAiProvider(provider.id, getAccessToken)
      setTestResults((prev) => ({ ...prev, [provider.id]: result }))
      await loadProviders()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection test failed.')
    } finally {
      setBusyId(null)
    }
  }

  async function handleDeleteProvider(provider: AIProviderRecord): Promise<void> {
    setBusyId(provider.id)
    setError(null)
    setNotice(null)
    try {
      await deleteAiProvider(provider.id, getAccessToken)
      setProviders((prev) => prev.filter((p) => p.id !== provider.id))
      setNotice(`Removed provider ${provider.display_name}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete AI provider.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="page-content">
      <PageHeader
        actions={
          <div className="flex items-center gap-2">
            <Button onClick={() => void loadProviders()} variant="secondary">
              Refresh providers
            </Button>
            <Link className={buttonStyles('secondary')} to="/audit">
              View audit trail
            </Link>
          </div>
        }
        description="Manage encrypted multi-AI provider routing (Gemini primary, Groq fallback, or OpenAI-compatible endpoints). API keys are encrypted with AES-256-GCM at rest."
        eyebrow="Administration"
        title="AI Provider & Workspace Settings"
      />

      {error && (
        <ErrorBanner
          message={error}
          onDismiss={() => setError(null)}
          title="AI provider management error"
        />
      )}

      {notice && (
        <Card className="border-[#BCE6FF] bg-[#F2FAFF]">
          <p className="m-0 text-sm font-medium text-[#006BB8]">{notice}</p>
        </Card>
      )}

      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-40" label="Loading AI providers" />
          <Skeleton className="h-40" label="Loading fallback providers" />
        </div>
      ) : providers.length === 0 ? (
        <Card>
          <EmptyState
            description="No AI providers were returned by GET /api/v1/ai-providers. Verify backend connection and owner role permissions."
            title="No AI providers configured"
          />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {providers.map((provider) => {
            const isBusy = busyId === provider.id
            const testResult = testResults[provider.id]
            return (
              <Card className="space-y-4" key={provider.id}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="m-0 font-[var(--font-mono)] text-xs text-[var(--text-muted)]">
                      Priority {provider.priority} · {provider.provider_type} · {provider.slug}
                    </p>
                    <h2 className="m-0 mt-1 text-base font-semibold text-[var(--text-primary)]">
                      {provider.display_name}
                    </h2>
                    <p className="m-0 mt-0.5 font-[var(--font-mono)] text-xs text-[var(--text-secondary)]">
                      Model: {provider.model_name}
                    </p>
                  </div>
                  <Badge tone={PROVIDER_STATUS_TONE[provider.status]}>
                    {provider.status}
                  </Badge>
                </div>

                <div className="flex flex-wrap gap-2 text-xs text-[var(--text-secondary)]">
                  <Badge tone={provider.has_api_key ? 'info' : 'neutral'}>
                    Key source: {provider.key_source}
                  </Badge>
                  {provider.api_key_hint && (
                    <Badge tone="neutral">Hint: {provider.api_key_hint}</Badge>
                  )}
                  <Badge tone="neutral">Failures: {provider.failure_count}</Badge>
                </div>

                {provider.last_error && (
                  <p className="m-0 rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-700">
                    Last error: {provider.last_error}
                  </p>
                )}

                {testResult && (
                  <p
                    className={`m-0 rounded-md px-3 py-2 text-xs font-medium ${
                      testResult.ok
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    Test: {testResult.ok ? 'Connected' : 'Failed'} ({testResult.status}
                    {testResult.latency_ms !== null ? ` | ${testResult.latency_ms}ms` : ''})
                    {testResult.message ?? testResult.error
                      ? `: ${testResult.message ?? testResult.error}`
                      : ''}
                  </p>
                )}

                {isOwner && (
                  <div className="space-y-3 border-t border-[var(--border-subtle)] pt-3">
                    <Input
                      disabled={isBusy}
                      id={`key-${provider.id}`}
                      label="Rotate / set API key (stored as AES-256-GCM)"
                      onChange={(e) =>
                        setKeyDrafts((prev) => ({
                          ...prev,
                          [provider.id]: e.currentTarget.value,
                        }))
                      }
                      placeholder="Paste new API key..."
                      type="password"
                      value={keyDrafts[provider.id] ?? ''}
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        disabled={isBusy || !(keyDrafts[provider.id] ?? '').trim()}
                        onClick={() => void handleSaveKey(provider)}
                        variant="primary"
                      >
                        Save key
                      </Button>
                      <Button
                        disabled={isBusy}
                        onClick={() => void handleTestProvider(provider)}
                        variant="secondary"
                      >
                        Test connection
                      </Button>
                      <Button
                        disabled={isBusy}
                        onClick={() => void handleToggleEnabled(provider)}
                        variant="quiet"
                      >
                        {provider.is_enabled ? 'Disable' : 'Enable'}
                      </Button>
                      {provider.key_source === 'db' && (
                        <Button
                          disabled={isBusy}
                          onClick={() => void handleClearKey(provider)}
                          variant="quiet"
                        >
                          Clear DB key
                        </Button>
                      )}
                      <Button
                        disabled={isBusy}
                        onClick={() => void handleDeleteProvider(provider)}
                        variant="quiet"
                      >
                        Remove
                      </Button>
                    </div>
                  </div>
                )}
              </Card>
            )
          })}
        </div>
      )}

      <SettingsGovernanceSection
        roleLabels={DEMO_USER_ROLE_LABELS}
        users={demoUsers}
      />
    </div>
  )
}
