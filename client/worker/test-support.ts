import { vi } from 'vitest'

import type { StoredProject } from '@/data/stored-project'

import type { Env } from './env'
import type { FileChanges } from './github'
import worker from './index'
import { seal } from './session'

export const ORIGIN = 'https://site.example'

export const env: Env = {
  GITHUB_OWNER: 'Alex350-coder',
  GITHUB_OWNER_ID: '1',
  GITHUB_REPO: 'Personal_portfolio',
  GITHUB_BRANCH: 'main',
  GITHUB_CLIENT_ID: 'client',
  GITHUB_CLIENT_SECRET: 'client-secret',
  SESSION_SECRET: 'x'.repeat(32),
}

export const demo: StoredProject = {
  slug: 'demo',
  order: 1,
  title: 'Demo',
  summary: 'Resumen',
  category: 'web',
  status: 'activo',
  year: 2026,
  stack: ['react'],
  links: { repo: 'https://github.com/Alex350-coder/demo' },
  problem: 'Problema',
}

/** Smallest header `jpegSize` understands: SOI + SOF0, then EOI. */
export function jpegBase64(width: number, height: number): string {
  const bytes = [0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, height >> 8, height & 255, width >> 8, width & 255, 3, 0, 0, 0, 0, 0, 0, 0xff, 0xd9]
  return btoa(String.fromCharCode(...bytes))
}

export interface FakeGitHub {
  projects: StoredProject[]
  images: string[]
  userId: number
  tokenResponse: Record<string, unknown>
  /** Answer of the GraphQL endpoint, when a test needs a failure. */
  failure?: Response
  repos: Record<string, unknown>[]
  repo: Record<string, unknown> | null
  revoked: string[]
  commits: { head: string; headline: string; branch: string; changes: FileChanges }[]
}

export function fakeGitHub(overrides: Partial<FakeGitHub> = {}): FakeGitHub {
  const github: FakeGitHub = {
    projects: [demo],
    images: [],
    userId: 1,
    tokenResponse: { access_token: 'user-token', expires_in: 28800 },
    repos: [],
    repo: null,
    revoked: [],
    commits: [],
    ...overrides,
  }

  const answer = (query: string, variables: Record<string, never>) => {
    if (query.includes('createCommitOnBranch')) {
      const input = variables.input as {
        expectedHeadOid: string
        message: { headline: string }
        branch: { branchName: string }
        fileChanges: FileChanges
      }
      github.commits.push({
        head: input.expectedHeadOid,
        headline: input.message.headline,
        branch: input.branch.branchName,
        changes: input.fileChanges,
      })
      return { createCommitOnBranch: { commit: { url: 'https://github.com/commit/1' } } }
    }
    if (query.includes('repositories(')) return { user: { repositories: { nodes: github.repos } } }
    if (query.includes('homepageUrl')) return { repository: github.repo }
    return {
      repository: {
        ref: { target: { oid: 'head-1' } },
        content: {
          entries: github.projects.map((project) => ({
            name: `${project.slug}.json`,
            oid: `oid-${project.slug}`,
            object: { text: JSON.stringify(project) },
          })),
        },
        images: { entries: github.images.map((name) => ({ name })) },
      },
    }
  }

  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === 'https://github.com/login/oauth/access_token') return Response.json(github.tokenResponse)
    if (url === 'https://api.github.com/user') return Response.json({ id: github.userId, login: 'Alex350-coder' })
    if (url === 'https://api.github.com/applications/client/token') {
      github.revoked.push((JSON.parse(String(init.body)) as { access_token: string }).access_token)
      return new Response(null, { status: 204 })
    }
    if (url !== 'https://api.github.com/graphql') throw new Error(`Unexpected request: ${url}`)
    if (github.failure) return github.failure
    const { query, variables } = JSON.parse(String(init.body)) as { query: string; variables: Record<string, never> }
    return Response.json({ data: answer(query, variables) })
  })
  return github
}

export async function sessionCookie(): Promise<string> {
  const value = await seal({ token: 'user-token', login: 'Alex350-coder' }, 60, env.SESSION_SECRET, 'session')
  return `__Host-admin=${value}`
}

interface CallOptions {
  method?: string
  body?: unknown
  headers?: Record<string, string>
  signedIn?: boolean
  env?: Partial<Env>
}

export async function call(path: string, options: CallOptions = {}): Promise<Response> {
  const { method = 'GET', body, headers, signedIn = true } = options
  return worker.fetch(
    new Request(`${ORIGIN}${path}`, {
      method,
      headers: {
        ...(method === 'GET' ? {} : { Origin: ORIGIN, 'Content-Type': 'application/json' }),
        ...(signedIn ? { Cookie: await sessionCookie() } : {}),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
    options.env ?? env,
  )
}

export function decodeFile(contents: string): string {
  return new TextDecoder().decode(Uint8Array.from(atob(contents), (char) => char.charCodeAt(0)))
}
