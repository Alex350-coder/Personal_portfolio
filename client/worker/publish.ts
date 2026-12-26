import { MAX_UPLOADS, UPLOAD_PREFIX, type ImageUpload, type ProjectEntry, type PublishResult } from '@/admin/contract'
import type { Media } from '@/data/project.schema'
import { isRecord, mediaOf, parseStoredProject, validateStored, type StoredProject } from '@/data/stored-project'

import type { Env } from './env'
import { commitFiles, CONTENT_DIR, createGraphQl, PUBLIC_DIR, readSnapshot, type FileChanges, type RepoFile } from './github'
import { HttpError } from './http'
import { prepareUpload, type PreparedImage } from './images'

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/
/** Repositories the owner keeps off the portfolio (docs/ProfileData.md §7). */
const EXCLUDED_REPOS = /^(Italian_restaurant|Land_Rover)/i

export const isExcludedRepo = (name: string) => EXCLUDED_REPOS.test(name)

export function toEntries(files: readonly RepoFile[]): ProjectEntry[] {
  return files.map((file) => {
    let content: unknown
    try {
      content = JSON.parse(file.text)
    } catch {
      throw new HttpError('invalid', `El archivo ${file.name} del repositorio no es JSON válido`)
    }
    const parsed = parseStoredProject(content, file.name)
    if (!parsed.ok) throw new HttpError('invalid', `El archivo ${file.name} del repositorio no es válido`, parsed.errors)
    return { project: parsed.value, version: file.oid }
  })
}

interface ParsedRequest {
  slug: string
  project: Record<string, unknown>
  images: ImageUpload[]
  version?: string
}

const isUpload = (value: unknown): value is ImageUpload =>
  isRecord(value) && typeof value.name === 'string' && typeof value.data === 'string'

function parseRequest(body: unknown): ParsedRequest {
  if (!isRecord(body) || !isRecord(body.project) || !Array.isArray(body.images) || !body.images.every(isUpload)) {
    throw new HttpError('invalid', 'Faltan datos del proyecto')
  }
  const { slug } = body.project
  if (typeof slug !== 'string' || !SLUG.test(slug)) {
    throw new HttpError('invalid', 'La dirección solo admite minúsculas, números y guiones')
  }
  if (body.images.length > MAX_UPLOADS) throw new HttpError('invalid', `Máximo ${MAX_UPLOADS} imágenes nuevas por publicación`)
  return {
    slug,
    project: body.project,
    images: body.images,
    ...(typeof body.version === 'string' ? { version: body.version } : {}),
  }
}

/** `upload:N` → final path and real size of that image. Anything else is left for the validator. */
function resolveMedia(value: unknown, slug: string, images: readonly PreparedImage[]): unknown {
  if (!isRecord(value) || typeof value.src !== 'string' || !value.src.startsWith(UPLOAD_PREFIX)) return value
  const image = images[Number(value.src.slice(UPLOAD_PREFIX.length))]
  if (!image) throw new HttpError('invalid', 'Falta una de las imágenes')
  return { src: `/projects/${slug}/${image.file}`, alt: value.alt, width: image.width, height: image.height }
}

function parseProject(request: ParsedRequest, order: number, images: readonly PreparedImage[]): StoredProject {
  const { slug, project } = request
  const { cover, media } = project
  const parsed = parseStoredProject(
    {
      ...project,
      order,
      ...(cover === undefined ? {} : { cover: resolveMedia(cover, slug, images) }),
      ...(Array.isArray(media) ? { media: media.map((item) => resolveMedia(item, slug, images)) } : {}),
    },
    slug,
  )
  if (!parsed.ok) throw new HttpError('invalid', 'Hay datos que no son válidos', parsed.errors)
  return parsed.value
}

function assertOwnRepo(project: StoredProject, owner: string): void {
  const prefix = `https://github.com/${owner}/`
  const name = project.links.repo.slice(prefix.length)
  if (!project.links.repo.startsWith(prefix) || !/^[\w.-]+$/.test(name)) {
    throw new HttpError('invalid', `El repositorio debe ser de ${owner} en GitHub`)
  }
  if (isExcludedRepo(name)) throw new HttpError('invalid', 'Ese repositorio está excluido del portafolio')
}

/** An image that is not new must be one the project already had, unchanged; otherwise the build would fail later. */
function assertKnownMedia(project: StoredProject, known: readonly Media[], images: readonly PreparedImage[]): void {
  const allowed = new Set([
    ...known.map((media) => `${media.src} ${media.width} ${media.height}`),
    ...images.map((image) => `/projects/${project.slug}/${image.file} ${image.width} ${image.height}`),
  ])
  const foreign = mediaOf(project).find((media) => !allowed.has(`${media.src} ${media.width} ${media.height}`))
  if (foreign) throw new HttpError('invalid', `La imagen ${foreign.src} no pertenece al proyecto`)
}

/** Files of the images that the edit removed: the .jpg and its `-<width>.avif|webp` variants. */
function removedFiles(before: readonly Media[], after: readonly Media[], folder: string, files: readonly string[]): string[] {
  const kept = new Set(after.map((media) => media.src))
  const removed = before.filter((media) => !kept.has(media.src) && media.src.startsWith(`/projects/${folder}/`))
  const names = new Set(removed.map((media) => media.src.slice(`/projects/${folder}/`.length).replace(/\.[^.]+$/, '')))
  return files.filter((file) => names.has(file.replace(/(-\d+)?\.(avif|webp)$|\.[^.]+$/, '')))
}

function toBase64(text: string): string {
  return btoa(Array.from(new TextEncoder().encode(text), (byte) => String.fromCharCode(byte)).join(''))
}

const FIELD_ORDER = [
  'slug', 'order', 'hidden', 'title', 'summary', 'category', 'status', 'year', 'role', 'stack', 'featured',
  'links', 'cover', 'media', 'problem', 'highlights', 'decisions', 'security', 'placeholder',
] as const satisfies readonly (keyof StoredProject)[]

/** Stable field order, so a commit only shows what really changed. */
export function serialize(project: StoredProject): string {
  const sorted = Object.fromEntries(FIELD_ORDER.map((field) => [field, project[field]]))
  return `${JSON.stringify(sorted, null, 2)}\n`
}

function assertEditable(current: ProjectEntry | undefined, version: string | undefined): asserts current is ProjectEntry {
  if (!current) throw new HttpError('not-found', 'Ese proyecto ya no existe')
  if (current.version !== version) {
    throw new HttpError('conflict', 'El proyecto cambió desde que lo abriste. Recarga el panel y repite la edición.')
  }
}

/** Creates (`editing` undefined) or updates one project in a single commit on the publishing branch. */
export async function publish(body: unknown, token: string, env: Env, editing?: string): Promise<PublishResult> {
  const request = parseRequest(body)
  const { slug } = request
  if (editing !== undefined && editing !== slug) throw new HttpError('invalid', 'La dirección de un proyecto no se puede cambiar')

  const images = await Promise.all(request.images.map(prepareUpload))
  const graphql = createGraphQl(token)
  const snapshot = await readSnapshot(graphql, env, slug)
  const entries = toEntries(snapshot.projects)
  const current = entries.find((entry) => entry.project.slug === slug)

  if (editing !== undefined) assertEditable(current, request.version)
  else if (current) throw new HttpError('conflict', `Ya existe un proyecto con la dirección «${slug}»`)

  const first = Math.min(1, ...entries.map((entry) => entry.project.order)) - 1
  const project = parseProject(request, current?.project.order ?? first, images)
  const before = current ? mediaOf(current.project) : []
  assertOwnRepo(project, env.GITHUB_OWNER)
  assertKnownMedia(project, before, images)

  const others = entries.filter((entry) => entry !== current).map((entry) => entry.project)
  const errors = validateStored([...others, project])
  if (errors.length > 0) throw new HttpError('invalid', 'Hay datos que no son válidos', errors)

  const after = mediaOf(project)
  const used = new Set(after.map((media) => media.src))
  const imageDir = `${PUBLIC_DIR}/projects/${slug}`
  const changes: FileChanges = {
    additions: [
      { path: `${CONTENT_DIR}/${slug}.json`, contents: toBase64(serialize(project)) },
      ...[...new Map(images.map((image) => [image.file, image])).values()]
        .filter((image) => used.has(`/projects/${slug}/${image.file}`))
        .map((image) => ({ path: `${imageDir}/${image.file}`, contents: image.data })),
    ],
    deletions: removedFiles(before, after, slug, snapshot.images).map((file) => ({ path: `${imageDir}/${file}` })),
  }
  const verb = current ? 'update' : 'add'
  return { commitUrl: await commitFiles(graphql, env, snapshot.head, `content: ${verb} project ${slug}`, changes) }
}
