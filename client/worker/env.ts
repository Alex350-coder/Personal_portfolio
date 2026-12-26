import { HttpError } from './http'

export interface Env {
  GITHUB_OWNER: string
  GITHUB_OWNER_ID: string
  GITHUB_REPO: string
  GITHUB_BRANCH: string
  GITHUB_CLIENT_ID: string
  GITHUB_CLIENT_SECRET: string
  SESSION_SECRET: string
}

const KEYS = [
  'GITHUB_OWNER',
  'GITHUB_OWNER_ID',
  'GITHUB_REPO',
  'GITHUB_BRANCH',
  'GITHUB_CLIENT_ID',
  'GITHUB_CLIENT_SECRET',
  'SESSION_SECRET',
] as const satisfies readonly (keyof Env)[]
const MIN_SECRET_LENGTH = 32

/** Fails with the variable name (never its value) when the Worker is not configured. */
export function readEnv(source: Partial<Env>): Env {
  const missing = KEYS.filter((key) => !source[key])
  if (missing.length > 0) throw new HttpError('config', `Falta configurar: ${missing.join(', ')}`)
  const env = source as Env
  if (env.SESSION_SECRET.length < MIN_SECRET_LENGTH) {
    throw new HttpError('config', `SESSION_SECRET debe tener al menos ${MIN_SECRET_LENGTH} caracteres`)
  }
  return env
}
