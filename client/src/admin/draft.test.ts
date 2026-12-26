import { describe, expect, it } from 'vitest'

import {
  draftFromProject,
  draftFromSuggestion,
  slugify,
  toPreview,
  toPublishRequest,
  validateDraft,
  type Draft,
  type DraftImage,
} from '@/admin/draft'
import { adminLabels } from '@/data/admin-ui'
import type { StoredProject } from '@/data/stored-project'

const shot = { src: '/projects/demo/a.jpg', alt: 'Captura A', width: 800, height: 400 }
const stored: StoredProject = {
  slug: 'demo',
  order: 3,
  title: 'Demo',
  summary: 'Resumen',
  category: 'web',
  status: 'activo',
  year: 2026,
  role: 'Autoría',
  stack: ['react'],
  featured: 2,
  links: { repo: 'https://github.com/Alex350-coder/demo', live: 'https://demo.example' },
  cover: shot,
  media: [shot],
  problem: 'Problema',
  highlights: ['uno', 'dos'],
  security: ['tres'],
  decisions: [{ title: 'a', body: 'b' }],
}
const upload = { name: 'b.png', data: 'AAAA', src: 'data:image/jpeg;base64,AAAA', width: 100, height: 50 }
const added: DraftImage = { id: 'new-1', alt: ' Captura B ', image: { kind: 'new', upload } }
const draft = draftFromProject(stored)
const errors = (change: Partial<Draft>, taken: string[] = []) => validateDraft({ ...draft, ...change }, taken)

it('slugify makes kebab-case without accents', () => {
  expect(slugify('  Gestión_de Ñandúes 2.0! ')).toBe('gestion-de-nandues-2-0')
})

describe('round trip', () => {
  it('saving without changes gives back the same project, minus the order the Worker keeps', () => {
    const { order: _order, ...expected } = stored
    expect(toPublishRequest(draft, { project: stored, version: 'v1' })).toEqual({ project: expected, images: [], version: 'v1' })
  })

  it('keeps a cover that is not in the gallery', () => {
    const { media: _media, ...onlyCover } = stored
    expect(draftFromProject(onlyCover).images).toHaveLength(1)
  })
})

describe('toPublishRequest', () => {
  it('sends new images by reference and marks the cover', () => {
    const request = toPublishRequest({ ...draft, images: [...draft.images, added], coverId: 'new-1' })
    expect(request.images).toEqual([{ name: 'b.png', data: 'AAAA' }])
    expect(request.project.cover).toEqual({ src: 'upload:0', alt: 'Captura B', width: 100, height: 50 })
    expect(request.project.media).toHaveLength(2)
    expect(request).not.toHaveProperty('version')
  })

  it('leaves out empty optional fields', () => {
    const { project } = toPublishRequest({ ...draft, live: ' ', role: '', featured: '', highlights: '\n ', security: '', images: [] })
    expect(Object.keys(project).toSorted()).toEqual(['category', 'links', 'problem', 'slug', 'stack', 'status', 'summary', 'title', 'year'])
    expect(project.links).toEqual({ repo: stored.links.repo })
  })

  it('marks a hidden project', () => {
    expect(toPublishRequest({ ...draft, hidden: true }).project.hidden).toBe(true)
  })
})

describe('validateDraft', () => {
  it('accepts a complete draft', () => {
    expect(errors({})).toEqual({})
  })

  it('asks for what a repository cannot tell', () => {
    const fresh = draftFromSuggestion({ name: 'My_new-repo', description: '', url: stored.links.repo, year: 2026, stack: [] })
    expect(fresh).toMatchObject({ title: 'My new repo', slug: 'my-new-repo' })
    expect(Object.keys(validateDraft(fresh, [])).toSorted()).toEqual(['category', 'problem', 'stack', 'status', 'summary'])
  })

  it.each<[string, Partial<Draft>, keyof Draft]>([
    ['a bad slug', { slug: 'Mal Slug' }, 'slug'],
    ['a long summary', { summary: 'x'.repeat(161) }, 'summary'],
    ['a bad year', { year: '20' }, 'year'],
    ['an http demo', { live: 'http://demo.example' }, 'live'],
    ['a repeated line', { highlights: 'a\na' }, 'highlights'],
    ['a repeated security note', { security: 'a\na' }, 'security'],
    ['an image without description', { images: [{ ...added, alt: ' ' }] }, 'images'],
    ['too many uploads', { images: Array.from({ length: 7 }, () => added) }, 'images'],
  ])('rejects %s', (_name, change, field) => {
    expect(Object.keys(errors(change))).toEqual([field])
  })

  it('says when the slug is taken or empty', () => {
    expect(errors({}, ['demo']).slug).toBe(adminLabels.errors.slugTaken)
    expect(errors({ slug: '' }).slug).toBe(adminLabels.errors.required)
  })
})

it('toPreview shows local images and undecided selects', () => {
  const preview = toPreview({ ...draft, category: '', status: '', images: [added], coverId: 'new-1' })
  expect(preview.cover?.src).toBe(upload.src)
  expect(preview.category).toBe('web')
})
