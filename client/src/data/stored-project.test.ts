import { describe, expect, it } from 'vitest'

import { projects } from '@/data/projects'
import { mediaOf, parseStoredProject, toPublicProjects, validateStored, type StoredProject } from '@/data/stored-project'

const base: StoredProject = {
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
const image = { src: '/projects/demo/a.jpg', alt: 'Captura', width: 10, height: 5 }

function errorsOf(value: unknown): string[] {
  const result = parseStoredProject(value, 'demo.json')
  return result.ok ? [] : result.errors
}

describe('parseStoredProject', () => {
  it('accepts a minimal and a complete record', () => {
    expect(errorsOf(base)).toEqual([])
    expect(
      errorsOf({ ...base, hidden: true, cover: image, media: [image], decisions: [{ title: 'a', body: 'b' }], highlights: ['x'] }),
    ).toEqual([])
  })

  it.each([null, [], 'text', 3])('rejects %j as a record', (value) => {
    expect(errorsOf(value)).toEqual(['demo.json: must be an object'])
  })

  it('reports missing, mistyped and unknown fields', () => {
    const { title: _title, ...untitled } = base
    expect(errorsOf({ ...untitled, year: '2026', extra: 1 })).toEqual([
      'demo.json: unknown field "extra"',
      'demo.json: title is required',
      'demo.json: year must be an integer',
    ])
  })

  it('checks nested values', () => {
    expect(errorsOf({ ...base, links: {} })).toHaveLength(1)
    expect(errorsOf({ ...base, media: [{ ...image, width: '10' }] })).toHaveLength(1)
    expect(errorsOf({ ...base, stack: [1] })).toHaveLength(1)
    expect(errorsOf({ ...base, hidden: false })).toHaveLength(1)
  })
})

describe('validateStored', () => {
  it('applies the project rules', () => {
    expect(validateStored([{ ...base, summary: '' }])).toEqual(['project "demo": summary must not be empty'])
  })

  it('lets a hidden project keep a featured position that another one uses', () => {
    const visible = { ...base, slug: 'other', featured: 1 }
    expect(validateStored([{ ...base, featured: 1 }, visible])).toHaveLength(1)
    expect(validateStored([{ ...base, featured: 1, hidden: true }, visible])).toEqual([])
  })
})

describe('toPublicProjects', () => {
  it('drops hidden projects, sorts by order and strips the file-only fields', () => {
    const result = toPublicProjects([
      { ...base, slug: 'c', order: 2 },
      { ...base, slug: 'hidden', hidden: true },
      { ...base, slug: 'a', order: 0 },
      { ...base, slug: 'b', order: 2 },
    ])
    expect(result.map((project) => project.slug)).toEqual(['a', 'b', 'c'])
    expect(result[0]).not.toHaveProperty('order')
  })

  it('feeds the site dataset', () => {
    expect(projects.length).toBeGreaterThan(0)
  })
})

it('mediaOf lists the cover and the gallery', () => {
  expect(mediaOf({ cover: image, media: [image] })).toHaveLength(2)
  expect(mediaOf({})).toEqual([])
})
