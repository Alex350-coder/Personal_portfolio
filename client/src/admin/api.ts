import {
  API,
  type ApiErrorBody,
  type ErrorCode,
  type ProjectEntry,
  type PublishRequest,
  type PublishResult,
  type RepoSuggestion,
  type RepoSummary,
  type SessionInfo,
} from '@/admin/contract'
import { adminLabels } from '@/data/admin-ui'
import { isRecord } from '@/data/stored-project'

export class ApiError extends Error {
  readonly code: ErrorCode | 'network'
  readonly details: readonly string[]

  constructor(code: ErrorCode | 'network', message: string, details: readonly string[] = []) {
    super(message)
    this.code = code
    this.details = details
  }
}

const isErrorBody = (body: unknown): body is ApiErrorBody =>
  isRecord(body) && isRecord(body.error) && typeof body.error.code === 'string' && typeof body.error.message === 'string'

async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      method,
      ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    })
  } catch {
    throw new ApiError('network', adminLabels.errors.network)
  }

  let content: unknown
  try {
    content = await response.json()
  } catch {
    // Without the Worker (plain `vite dev`) this path answers with index.html.
    throw new ApiError('network', adminLabels.errors.api)
  }
  if (response.ok) return content as T
  if (isErrorBody(content)) throw new ApiError(content.error.code, content.error.message, content.error.details)
  throw new ApiError('internal', adminLabels.errors.api)
}

export const api = {
  session: () => request<SessionInfo>(API.session),
  signOut: () => request<unknown>(API.logout, 'POST'),
  projects: () => request<ProjectEntry[]>(API.projects),
  repos: () => request<RepoSummary[]>(API.repos),
  suggestion: (name: string) => request<RepoSuggestion>(`${API.repos}/${encodeURIComponent(name)}`),
  create: (body: PublishRequest) => request<PublishResult>(API.projects, 'POST', body),
  update: (body: PublishRequest) => request<PublishResult>(`${API.projects}/${body.project.slug}`, 'PUT', body),
}

export function toApiError(error: unknown): ApiError {
  return error instanceof ApiError ? error : new ApiError('internal', adminLabels.errors.api)
}
