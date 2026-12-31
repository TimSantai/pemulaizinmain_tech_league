import type { ApiResponse, ProblemDetail } from '../types/contracts'

export type AccessTokenProvider = () => string | null | Promise<string | null>

export interface ApiRequestOptions extends Omit<RequestInit, 'headers'> {
  headers?: HeadersInit
  getAccessToken?: AccessTokenProvider
}

export class ApiClientError extends Error {
  readonly status: number
  readonly problem: ProblemDetail | null

  constructor(status: number, message: string, problem: ProblemDetail | null) {
    super(message)
    this.name = 'ApiClientError'
    this.status = status
    this.problem = problem
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseProblemDetail(value: unknown): ProblemDetail | null {
  if (!isRecord(value)) return null

  const record = value
  const validStringFields = ['type', 'title', 'detail', 'instance']
  if (validStringFields.some((field) => field in record && typeof record[field] !== 'string')) {
    return null
  }
  if ('status' in record && typeof record.status !== 'number') {
    return null
  }

  return record as ProblemDetail
}

export async function apiRequest<T>(
  input: RequestInfo | URL,
  options: ApiRequestOptions = {},
): Promise<ApiResponse<T>> {
  const { getAccessToken, headers: initialHeaders, ...requestInit } = options
  const headers = new Headers(initialHeaders)
  headers.set('Accept', 'application/json, application/problem+json')

  const token = await getAccessToken?.()
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const response = await fetch(input, { ...requestInit, headers })
  const responseText = await response.text()
  if (response.ok && responseText.length === 0) {
    return {
      data: null,
      status: response.status,
      requestId: response.headers.get('x-request-id'),
    }
  }

  let body: unknown = null

  try {
    body = JSON.parse(responseText)
  } catch {
    if (response.ok) {
      throw new Error(`The API returned invalid JSON (HTTP ${response.status}).`)
    }
  }

  if (!response.ok) {
    const problem = parseProblemDetail(body)
    const message =
      problem?.detail ??
      problem?.title ??
      `The API request failed (HTTP ${response.status}).`
    throw new ApiClientError(response.status, message, problem)
  }

  return {
    data: body as T,
    status: response.status,
    requestId: response.headers.get('x-request-id'),
  }
}
