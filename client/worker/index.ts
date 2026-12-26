import { MAX_IMAGE_BYTES, MAX_UPLOADS, type ProjectEntry, type RepoSummary, type SessionInfo } from '@/admin/contract'

import { clearedSession, endSession, finishLogin, hasSessionCookie, requireSession, startLogin, type Session } from './auth'
import { readEnv, type Env } from './env'
import { createGraphQl, listRepos, readRepo, readSnapshot } from './github'
import { assertSameOrigin, errorResponse, HttpError, json, readJson } from './http'
import { isExcludedRepo, publish, toEntries } from './publish'
import { suggestProject } from './suggest'

/** Base64 images plus room for the text fields. */
const MAX_BODY = Math.ceil((MAX_IMAGE_BYTES * 4) / 3) * MAX_UPLOADS + 100 * 1024

interface Context {
  request: Request
  env: Env
  session: Session
  /** Last path segment of `/api/projects/:slug` and `/api/repos/:name`. */
  param: string
}

async function listProjects({ env, session }: Context): Promise<ProjectEntry[]> {
  // The image folder is only needed when publishing; `-` does not exist.
  const { projects } = await readSnapshot(createGraphQl(session.token), env, '-')
  return toEntries(projects).toSorted((a, b) => a.project.order - b.project.order)
}

async function listCandidates(context: Context): Promise<RepoSummary[]> {
  const { env, session } = context
  const [repos, entries] = await Promise.all([listRepos(createGraphQl(session.token), env), listProjects(context)])
  const added = new Set(entries.map((entry) => entry.project.links.repo.toLowerCase()))
  return repos
    .filter((repo) => !isExcludedRepo(repo.name))
    .map((repo) => ({
      name: repo.name,
      description: repo.description ?? '',
      url: repo.url,
      year: new Date(repo.createdAt).getUTCFullYear(),
      added: added.has(repo.url.toLowerCase()),
    }))
}

async function suggest({ env, session, param }: Context) {
  if (isExcludedRepo(param)) throw new HttpError('invalid', 'Ese repositorio está excluido del portafolio')
  return suggestProject(await readRepo(createGraphQl(session.token), env, param))
}

const sessionInfo = async ({ env, session }: Context): Promise<SessionInfo> => ({
  login: session.login,
  branch: env.GITHUB_BRANCH,
})

/** Everything here needs the owner's session. */
const routes: Record<string, (context: Context) => Promise<unknown>> = {
  'GET /api/session': sessionInfo,
  'GET /api/projects': listProjects,
  'POST /api/projects': async ({ request, env, session }) => publish(await readJson(request, MAX_BODY), session.token, env),
  'PUT /api/projects/:param': async ({ request, env, session, param }) =>
    publish(await readJson(request, MAX_BODY), session.token, env, param),
  'GET /api/repos': listCandidates,
  'GET /api/repos/:param': suggest,
}

function decodeParam(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    throw new HttpError('not-found', 'No existe')
  }
}

async function handle(request: Request, source: Partial<Env>): Promise<Response> {
  const { pathname } = new URL(request.url)
  const env = readEnv(source)
  if (request.method !== 'GET') assertSameOrigin(request)

  if (request.method === 'GET' && pathname === '/api/auth/login') return startLogin(request, env)
  if (request.method === 'GET' && pathname === '/api/auth/callback') return finishLogin(request, env)
  if (request.method === 'POST' && pathname === '/api/auth/logout') {
    await endSession(request, env)
    return json({ ok: true }, { headers: { 'Set-Cookie': clearedSession() } })
  }

  const [, base = pathname, raw] = /^(\/api\/(?:projects|repos))\/([^/]+)$/.exec(pathname) ?? []
  const route = routes[`${request.method} ${raw === undefined ? base : `${base}/:param`}`]
  if (!route) throw new HttpError('not-found', 'No existe')
  const session = await requireSession(request, env)
  return json(await route({ request, env, session, param: raw === undefined ? '' : decodeParam(raw) }))
}

export default {
  async fetch(request: Request, env: Partial<Env>): Promise<Response> {
    try {
      return await handle(request, env)
    } catch (error) {
      if (error instanceof HttpError) {
        return errorResponse(error, error.code === 'unauthorized' && hasSessionCookie(request) ? { 'Set-Cookie': clearedSession() } : undefined)
      }
      console.error('Unexpected error', error)
      return errorResponse(new HttpError('internal', 'Error inesperado en el servidor'))
    }
  },
}
