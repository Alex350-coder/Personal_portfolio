import type { StoredProject } from '@/data/stored-project'
import type { TechId } from '@/data/technologies'

/** Types and limits shared by the admin page and the Worker API. */

export const API = {
  login: '/api/auth/login',
  logout: '/api/auth/logout',
  session: '/api/session',
  projects: '/api/projects',
  repos: '/api/repos',
} as const

/** `src` of an image that is still in the request: `upload:<index in images>`. */
export const UPLOAD_PREFIX = 'upload:'
export const MAX_UPLOADS = 6
export const MAX_IMAGE_BYTES = 400 * 1024
export const MAX_IMAGE_WIDTH = 1600

export interface SessionInfo {
  login: string
  /** Branch that receives the commits; shown so a test branch is never confused with the real site. */
  branch: string
}

export interface ProjectEntry {
  project: StoredProject
  /** Git blob id of the file: sent back when editing to detect changes made elsewhere. */
  version: string
}

export interface RepoSummary {
  name: string
  description: string
  url: string
  year: number
  /** Already in the portfolio, visible or hidden. */
  added: boolean
}

export interface RepoSuggestion {
  name: string
  description: string
  url: string
  live?: string
  year: number
  stack: TechId[]
}

export interface ImageUpload {
  /** Original file name; the Worker turns it into a safe one. */
  name: string
  /** JPEG bytes in base64. */
  data: string
}

export interface PublishRequest {
  /** The Worker sets `order` for new projects. */
  project: Omit<StoredProject, 'order'> & { order?: number }
  images: ImageUpload[]
  /** Required when editing. */
  version?: string
}

export interface PublishResult {
  commitUrl: string
}

export type ErrorCode = 'unauthorized' | 'forbidden' | 'not-found' | 'invalid' | 'conflict' | 'github' | 'config' | 'internal'

export interface ApiErrorBody {
  error: { code: ErrorCode; message: string; details?: string[] }
}
