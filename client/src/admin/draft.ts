import { MAX_UPLOADS, UPLOAD_PREFIX, type PublishRequest, type RepoSuggestion } from '@/admin/contract'
import { adminLabels } from '@/data/admin-ui'
import {
  categories,
  MIN_YEAR,
  statuses,
  SUMMARY_MAX,
  type Category,
  type Media,
  type Project,
  type Status,
} from '@/data/project.schema'
import type { StoredProject } from '@/data/stored-project'
import type { TechId } from '@/data/technologies'
import { isHttpsUrl } from '@/lib/url'

export interface UploadedImage {
  name: string
  data: string
  /** data: URL for the preview. */
  src: string
  width: number
  height: number
}

export interface DraftImage {
  id: string
  alt: string
  image: { kind: 'saved'; media: Media } | { kind: 'new'; upload: UploadedImage }
}

/** Form state: text as typed. It becomes a project only through {@link toPublishRequest}. */
export interface Draft {
  title: string
  slug: string
  summary: string
  problem: string
  category: string
  status: string
  year: string
  repo: string
  live: string
  role: string
  featured: string
  stack: readonly TechId[]
  highlights: string
  security: string
  images: readonly DraftImage[]
  coverId: string
  hidden: boolean
}

export type DraftErrors = Partial<Record<keyof Draft, string>>

export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

export function draftFromSuggestion(suggestion: RepoSuggestion): Draft {
  return {
    title: suggestion.name.replace(/[-_]+/g, ' ').trim(),
    slug: slugify(suggestion.name),
    summary: suggestion.description,
    problem: '',
    category: '',
    status: '',
    year: String(suggestion.year),
    repo: suggestion.url,
    live: suggestion.live ?? '',
    role: '',
    featured: '',
    stack: suggestion.stack,
    highlights: '',
    security: '',
    images: [],
    coverId: '',
    hidden: false,
  }
}

export function draftFromProject(project: StoredProject): Draft {
  const { cover, media = [] } = project
  // A cover outside the gallery is listed too, so it is never lost.
  const gallery = cover && !media.some((item) => item.src === cover.src) ? [cover, ...media] : media
  return {
    title: project.title,
    slug: project.slug,
    summary: project.summary,
    problem: project.problem,
    category: project.category,
    status: project.status,
    year: String(project.year),
    repo: project.links.repo,
    live: project.links.live ?? '',
    role: project.role ?? '',
    featured: project.featured === undefined ? '' : String(project.featured),
    stack: project.stack,
    highlights: (project.highlights ?? []).join('\n'),
    security: (project.security ?? []).join('\n'),
    images: gallery.map((item) => ({ id: item.src, alt: item.alt, image: { kind: 'saved', media: item } })),
    coverId: cover?.src ?? '',
    hidden: project.hidden === true,
  }
}

const linesOf = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')

const hasDuplicates = (values: readonly string[]) => new Set(values).size !== values.length
const newImages = (draft: Draft) => draft.images.flatMap(({ image }) => (image.kind === 'new' ? [image.upload] : []))

/** Messages for the form. The Worker repeats every check with the project schema. */
export function validateDraft(draft: Draft, takenSlugs: readonly string[], now = new Date()): DraftErrors {
  const { errors } = adminLabels
  const year = Number(draft.year)
  const isBlank = (key: 'title' | 'slug' | 'summary' | 'problem' | 'category' | 'status' | 'repo') => draft[key].trim() === ''
  const required = (['title', 'slug', 'summary', 'problem', 'category', 'status', 'repo'] as const).filter(isBlank)

  return {
    ...(slugify(draft.slug) === draft.slug ? {} : { slug: errors.slug }),
    ...(takenSlugs.includes(draft.slug) ? { slug: errors.slugTaken } : {}),
    ...(draft.summary.trim().length > SUMMARY_MAX ? { summary: errors.summary(SUMMARY_MAX) } : {}),
    ...(Number.isInteger(year) && year >= MIN_YEAR && year <= now.getFullYear() + 1 ? {} : { year: errors.year }),
    ...(isHttpsUrl(draft.repo.trim()) ? {} : { repo: errors.url }),
    ...(draft.live.trim() === '' || isHttpsUrl(draft.live.trim()) ? {} : { live: errors.url }),
    ...(draft.stack.length > 0 ? {} : { stack: errors.stack }),
    ...(hasDuplicates(linesOf(draft.highlights)) ? { highlights: errors.duplicateLine } : {}),
    ...(hasDuplicates(linesOf(draft.security)) ? { security: errors.duplicateLine } : {}),
    ...(newImages(draft).length > MAX_UPLOADS ? { images: errors.tooManyUploads(MAX_UPLOADS) } : {}),
    ...(draft.images.some((image) => image.alt.trim() === '') ? { images: errors.alt } : {}),
    ...Object.fromEntries(required.map((key) => [key, errors.required])),
  }
}

/** Optional fields are left out when empty: the schema has no blank values. */
function toProject(draft: Draft, mediaFor: (image: DraftImage) => Media): Omit<Project, 'placeholder' | 'decisions'> {
  const media = draft.images.map(mediaFor)
  const cover = media[draft.images.findIndex((image) => image.id === draft.coverId)]
  const highlights = linesOf(draft.highlights)
  const security = linesOf(draft.security)
  const live = draft.live.trim()
  const role = draft.role.trim()
  return {
    slug: draft.slug,
    title: draft.title.trim(),
    summary: draft.summary.trim(),
    category: draft.category as Category,
    status: draft.status as Status,
    year: Number(draft.year),
    ...(role ? { role } : {}),
    stack: draft.stack,
    ...(draft.featured ? { featured: Number(draft.featured) } : {}),
    links: { repo: draft.repo.trim(), ...(live ? { live } : {}) },
    ...(cover ? { cover } : {}),
    ...(media.length > 0 ? { media } : {}),
    problem: draft.problem.trim(),
    ...(highlights.length > 0 ? { highlights } : {}),
    ...(security.length > 0 ? { security } : {}),
  }
}

/** `original` keeps what the form does not edit (`decisions`). */
export function toPublishRequest(draft: Draft, original?: { project: StoredProject; version: string }): PublishRequest {
  const uploads = newImages(draft)
  const project = toProject(draft, ({ alt, image }) =>
    image.kind === 'saved'
      ? { ...image.media, alt: alt.trim() }
      : {
          src: `${UPLOAD_PREFIX}${uploads.indexOf(image.upload)}`,
          alt: alt.trim(),
          width: image.upload.width,
          height: image.upload.height,
        },
  )
  const decisions = original?.project.decisions
  return {
    project: { ...project, ...(decisions ? { decisions } : {}), ...(draft.hidden ? { hidden: true } : {}) },
    images: uploads.map(({ name, data }) => ({ name, data })),
    ...(original ? { version: original.version } : {}),
  }
}

/** Project for the preview card; undecided selects fall back to the first option. */
export function toPreview(draft: Draft): Project {
  const project = toProject(draft, ({ alt, image }) =>
    image.kind === 'saved' ? { ...image.media, alt } : { src: image.upload.src, alt, width: image.upload.width, height: image.upload.height },
  )
  return { ...project, category: project.category || categories[0], status: project.status || statuses[0] }
}
