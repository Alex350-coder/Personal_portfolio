import { isRecord } from '@/data/stored-project'

import type { Env } from './env'
import { HttpError } from './http'

export const CONTENT_DIR = 'client/src/content/projects'
export const PUBLIC_DIR = 'client/public'

export interface RepoFile {
  name: string
  oid: string
  text: string
}

export interface Snapshot {
  head: string
  projects: RepoFile[]
  /** File names in the image folder of the requested project. */
  images: string[]
}

export interface FileChanges {
  additions: { path: string; contents: string }[]
  deletions: { path: string }[]
}

export interface OwnedRepo {
  name: string
  description: string | null
  url: string
  createdAt: string
}

export interface RepoDetails extends OwnedRepo {
  homepageUrl: string | null
  languages: string[]
  topics: string[]
  /** Text of the package.json files found in the usual folders. */
  manifests: string[]
}

type GraphQl = <T>(query: string, variables: Record<string, unknown>) => Promise<T>

function throwGraphQlErrors(errors: unknown[]): never {
  const details = errors.filter(isRecord)
  const types = details.map((error) => error.type)
  console.error('GitHub GraphQL errors', JSON.stringify(details.map(({ type, message }) => ({ type, message }))))
  if (types.includes('STALE_DATA')) {
    throw new HttpError('conflict', 'El repositorio cambió mientras publicabas. Vuelve a intentarlo.')
  }
  if (types.includes('FORBIDDEN')) {
    throw new HttpError('github', 'La GitHub App no puede escribir en el repositorio. Revisa que esté instalada en él con permiso «Contents: Read and write».')
  }
  if (types.includes('NOT_FOUND')) throw new HttpError('not-found', 'GitHub no encontró el repositorio')
  throw new HttpError('github', 'GitHub rechazó la operación')
}

export function createGraphQl(token: string): GraphQl {
  return async <T>(query: string, variables: Record<string, unknown>) => {
    const response = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'portfolio-admin' },
      body: JSON.stringify({ query, variables }),
    })
    if (response.status === 401) throw new HttpError('unauthorized', 'La sesión de GitHub caducó. Vuelve a entrar.')
    if (!response.ok) {
      console.error('GitHub GraphQL status', response.status)
      throw new HttpError('github', `GitHub respondió con un error (${response.status})`)
    }
    const body: unknown = await response.json()
    if (!isRecord(body)) throw new HttpError('github', 'GitHub devolvió una respuesta inesperada')
    if (Array.isArray(body.errors) && body.errors.length > 0) throwGraphQlErrors(body.errors)
    return body.data as T
  }
}

const SNAPSHOT = `query ($owner: String!, $repo: String!, $ref: String!, $content: String!, $images: String!) {
  repository(owner: $owner, name: $repo) {
    ref(qualifiedName: $ref) { target { oid } }
    content: object(expression: $content) { ... on Tree { entries { name oid object { ... on Blob { text } } } } }
    images: object(expression: $images) { ... on Tree { entries { name } } }
  }
}`

interface SnapshotData {
  repository: {
    ref: { target: { oid: string } } | null
    content: { entries?: { name: string; oid: string; object: { text?: string | null } | null }[] } | null
    images: { entries?: { name: string }[] } | null
  } | null
}

/** Current state of the content on the publishing branch, in one request. */
export async function readSnapshot(graphql: GraphQl, env: Env, slug: string): Promise<Snapshot> {
  const { repository } = await graphql<SnapshotData>(SNAPSHOT, {
    owner: env.GITHUB_OWNER,
    repo: env.GITHUB_REPO,
    ref: `refs/heads/${env.GITHUB_BRANCH}`,
    content: `${env.GITHUB_BRANCH}:${CONTENT_DIR}`,
    images: `${env.GITHUB_BRANCH}:${PUBLIC_DIR}/projects/${slug}`,
  })
  if (!repository?.ref) throw new HttpError('not-found', `No existe la rama ${env.GITHUB_BRANCH} en el repositorio`)
  if (!repository.content?.entries) {
    throw new HttpError('not-found', `La rama ${env.GITHUB_BRANCH} aún no tiene la carpeta ${CONTENT_DIR}`)
  }
  return {
    head: repository.ref.target.oid,
    projects: repository.content.entries.map(({ name, oid, object }) => ({ name, oid, text: object?.text ?? '' })),
    images: repository.images?.entries?.map((entry) => entry.name) ?? [],
  }
}

const COMMIT = `mutation ($input: CreateCommitOnBranchInput!) {
  createCommitOnBranch(input: $input) { commit { url } }
}`

/** One atomic commit; GitHub rejects it when the branch moved past `head`. */
export async function commitFiles(graphql: GraphQl, env: Env, head: string, headline: string, changes: FileChanges): Promise<string> {
  const { createCommitOnBranch } = await graphql<{ createCommitOnBranch: { commit: { url: string } } }>(COMMIT, {
    input: {
      branch: { repositoryNameWithOwner: `${env.GITHUB_OWNER}/${env.GITHUB_REPO}`, branchName: env.GITHUB_BRANCH },
      expectedHeadOid: head,
      message: { headline },
      fileChanges: changes,
    },
  })
  return createCommitOnBranch.commit.url
}

const REPOS = `query ($owner: String!) {
  user(login: $owner) {
    repositories(first: 100, privacy: PUBLIC, isFork: false, ownerAffiliations: OWNER, orderBy: { field: CREATED_AT, direction: DESC }) {
      nodes { name description url createdAt }
    }
  }
}`

export async function listRepos(graphql: GraphQl, env: Env): Promise<OwnedRepo[]> {
  const { user } = await graphql<{ user: { repositories: { nodes: OwnedRepo[] } } | null }>(REPOS, { owner: env.GITHUB_OWNER })
  return user?.repositories.nodes ?? []
}

const MANIFEST_DIRS = ['', 'client/', 'frontend/', 'web/', 'server/', 'backend/']

const REPO = `query ($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    name description url createdAt homepageUrl isPrivate
    languages(first: 20, orderBy: { field: SIZE, direction: DESC }) { nodes { name } }
    repositoryTopics(first: 20) { nodes { topic { name } } }
    ${MANIFEST_DIRS.map((dir, index) => `m${index}: object(expression: "HEAD:${dir}package.json") { ... on Blob { text } }`).join('\n    ')}
  }
}`

type RepoData = OwnedRepo & {
  homepageUrl: string | null
  isPrivate: boolean
  languages: { nodes: { name: string }[] }
  repositoryTopics: { nodes: { topic: { name: string } }[] }
}

export async function readRepo(graphql: GraphQl, env: Env, name: string): Promise<RepoDetails> {
  const { repository } = await graphql<{ repository: RepoData | null }>(REPO, { owner: env.GITHUB_OWNER, name })
  if (!repository || repository.isPrivate) throw new HttpError('not-found', 'Ese repositorio no existe o no es público')
  const aliases = repository as unknown as Record<string, { text?: string | null } | null>
  return {
    name: repository.name,
    description: repository.description,
    url: repository.url,
    createdAt: repository.createdAt,
    homepageUrl: repository.homepageUrl,
    languages: repository.languages.nodes.map((language) => language.name),
    topics: repository.repositoryTopics.nodes.map(({ topic }) => topic.name),
    manifests: MANIFEST_DIRS.flatMap((_, index) => aliases[`m${index}`]?.text ?? []),
  }
}
