import { useState, type ChangeEvent } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState } from '../components/shared/EmptyState'
import { ErrorBanner } from '../components/shared/ErrorBanner'
import { PageHeader } from '../components/shared/PageHeader'
import { Skeleton } from '../components/ui/Skeleton'
import { Input } from '../components/ui/Input'
import { Button } from '../components/ui/Button'
import { buttonStyles } from '../lib/buttonStyles'
import { Card } from '../components/ui/Card'

interface CsvPreview {
  fileName: string
  headers: string[]
}

function readCsvHeaders(text: string): string[] {
  let record = ''
  let quoted = false
  let index = 0

  while (index < text.length) {
    const character = text[index]
    if (character === '"' && text[index + 1] === '"' && quoted) {
      record += '""'
      index += 2
      continue
    }
    if (character === '"') quoted = !quoted
    if ((character === '\n' || character === '\r') && !quoted) break
    record += character
    index += 1
  }

  if (quoted) throw new Error('The CSV header has an unmatched quotation mark.')

  const fields: string[] = []
  let field = ''
  quoted = false
  for (let cursor = 0; cursor < record.length; cursor += 1) {
    const character = record[cursor]
    if (character === '"' && record[cursor + 1] === '"' && quoted) {
      field += '"'
      cursor += 1
    } else if (character === '"') {
      quoted = !quoted
    } else if (character === ',' && !quoted) {
      fields.push(field.trim())
      field = ''
    } else {
      field += character
    }
  }
  fields.push(field.trim())

  return fields.filter(Boolean)
}

export function TransactionsPage() {
  const [preview, setPreview] = useState<CsvPreview | null>(null)
  const [isReading, setIsReading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.currentTarget.files?.[0]
    if (!file) return
    event.currentTarget.value = ''

    setError(null)
    setPreview(null)
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setError('Choose a CSV file to check its header row.')
      return
    }

    setIsReading(true)
    try {
      const text = await file.text()
      const headers = readCsvHeaders(text)
      if (headers.length === 0) {
        setError('The selected file does not contain a readable header row.')
        return
      }
      setPreview({ fileName: file.name, headers })
    } catch (fileError) {
      setError(
        fileError instanceof Error
          ? fileError.message
          : 'The selected file could not be read.',
      )
    } finally {
      setIsReading(false)
    }
  }

  return (
    <div className="page-content">
      <PageHeader
        description="Check a transaction file before connecting it to a governed import workflow."
        eyebrow="Records"
        title="Transactions"
      />
      <Card className="upload-card">
        <div className="upload-card__intro">
          <h2>Check a CSV header</h2>
          <p>
            This local preview reads only the first row. It does not upload, save, or
            import the file.
          </p>
        </div>
        <Input
          accept=".csv,text/csv"
          id="transaction-csv"
          label="CSV file to check"
          name="transaction-csv"
          onChange={handleFileChange}
          type="file"
        />
        {isReading && <Skeleton className="upload-card__loading" label="Reading CSV file" />}
        {error && (
          <ErrorBanner
            message={error}
            onDismiss={() => setError(null)}
            title="File could not be checked"
          />
        )}
        {preview ? (
          <section aria-live="polite" className="csv-preview">
            <div className="csv-preview__heading">
              <div>
                <p className="section-kicker">Local header check</p>
                <h3>{preview.fileName}</h3>
              </div>
              <Button onClick={() => setPreview(null)} variant="quiet">
                Clear preview
              </Button>
            </div>
            <ul aria-label="CSV column names" className="csv-preview__headers">
              {preview.headers.map((header, index) => (
                <li key={`${header}-${index}`}>{header}</li>
              ))}
            </ul>
          </section>
        ) : (
          !isReading &&
          !error && (
            <EmptyState
              description="No transaction records are connected. Select a CSV to inspect its column names in this browser."
              title="No transactions to review"
              action={
                <Link className={buttonStyles('secondary')} to="/ai-ops">
                  View AI operations
                </Link>
              }
            />
          )
        )}
      </Card>
    </div>
  )
}
