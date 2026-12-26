import { validateProjects, type Media, type Project } from '@/data/project.schema'

/**
 * One file per project in `src/content/projects/<slug>.json`. The admin panel commits these files, so
 * their content is untrusted: `parseStoredProject` checks the shape and `validateProjects` the rules.
 * The same code runs in the site, in the build check and in the Worker (client/worker).
 */
export interface StoredProject extends Project {
  /** Position in the index, ascending. New projects go first, so the value may be zero or negative. */
  order: number
  /** Kept in the repository but left out of the site. */
  hidden?: true
}

export type ParseResult = { ok: true; value: StoredProject } | { ok: false; errors: string[] }

type Check = (value: unknown) => boolean
type Shape = Record<string, { check: Check; expected: string; optional?: true }>

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const isString: Check = (value) => typeof value === 'string'
const isInteger: Check = (value) => Number.isSafeInteger(value)
const isTrue: Check = (value) => value === true
const isListOf = (check: Check): Check => (value) => Array.isArray(value) && value.every(check)
const matches =
  (shape: Shape): Check =>
  (value) =>
    shapeErrors(value, shape, '').length === 0

const text = { check: isString, expected: 'a string' }
const integer = { check: isInteger, expected: 'an integer' }
const texts = { check: isListOf(isString), expected: 'a list of strings' }
const flag = { check: isTrue, expected: 'true or absent' }

const MEDIA: Shape = { src: text, alt: text, width: integer, height: integer }
const LINKS: Shape = { repo: text, live: { ...text, optional: true } }
const DECISION: Shape = { title: text, body: text }

const PROJECT: Shape = {
  slug: text,
  order: integer,
  hidden: { ...flag, optional: true },
  title: text,
  summary: text,
  category: text,
  status: text,
  year: integer,
  role: { ...text, optional: true },
  stack: texts,
  featured: { ...integer, optional: true },
  links: { check: matches(LINKS), expected: '{ repo, live? }' },
  cover: { check: matches(MEDIA), expected: '{ src, alt, width, height }', optional: true },
  media: { check: isListOf(matches(MEDIA)), expected: 'a list of { src, alt, width, height }', optional: true },
  problem: text,
  highlights: { ...texts, optional: true },
  decisions: { check: isListOf(matches(DECISION)), expected: 'a list of { title, body }', optional: true },
  security: { ...texts, optional: true },
  placeholder: { ...flag, optional: true },
}

/** Unknown keys are errors: a typo must not silently drop content. */
function shapeErrors(value: unknown, shape: Shape, where: string): string[] {
  if (!isRecord(value)) return [`${where}must be an object`]
  const unknown = Object.keys(value).filter((key) => !Object.hasOwn(shape, key))
  return [
    ...unknown.map((key) => `${where}unknown field "${key}"`),
    ...Object.entries(shape).flatMap(([key, { check, expected, optional }]) => {
      if (value[key] === undefined) return optional ? [] : [`${where}${key} is required`]
      return check(value[key]) ? [] : [`${where}${key} must be ${expected}`]
    }),
  ]
}

/** Shape only; category, status, URLs, lengths… are checked by {@link validateStored}. */
export function parseStoredProject(value: unknown, name: string): ParseResult {
  const errors = shapeErrors(value, PROJECT, `${name}: `)
  return errors.length > 0 ? { ok: false, errors } : { ok: true, value: value as StoredProject }
}

/** Rules over the whole set. A hidden project does not hold its featured position. */
export function validateStored(records: readonly StoredProject[], now?: Date): string[] {
  const forRules = records.map(({ featured, ...record }): Project =>
    record.hidden || featured === undefined ? record : { ...record, featured },
  )
  return validateProjects(forRules, now)
}

function toProject({ order: _order, hidden: _hidden, ...project }: StoredProject): Project {
  return project
}

/** What visitors see: hidden projects removed, sorted by `order` (slug breaks ties). */
export function toPublicProjects(records: readonly StoredProject[]): Project[] {
  return records
    .filter((record) => !record.hidden)
    .toSorted((a, b) => a.order - b.order || a.slug.localeCompare(b.slug))
    .map(toProject)
}

/** Every image a project refers to (the cover usually repeats a gallery entry). */
export function mediaOf(project: Pick<Project, 'cover' | 'media'>): Media[] {
  return [...(project.cover ? [project.cover] : []), ...(project.media ?? [])]
}
