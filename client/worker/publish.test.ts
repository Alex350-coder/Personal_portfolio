// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ApiErrorBody, ProjectEntry, RepoSuggestion, RepoSummary } from '@/admin/contract'
import type { StoredProject } from '@/data/stored-project'

import { jpegSize } from './images'
import { call, decodeFile, demo, fakeGitHub, jpegBase64 } from './test-support'

const { order: _order, ...draft } = { ...demo, slug: 'nuevo', links: { repo: 'https://github.com/Alex350-coder/nuevo' } }
const shot = { src: '/projects/demo/01-shot.jpg', alt: 'Captura', width: 1600, height: 900 }
const upload = { name: 'Mi Captura Ñ.PNG', data: jpegBase64(800, 400) }

const create = (project: unknown, images: unknown[] = []) => call('/api/projects', { method: 'POST', body: { project, images } })
const update = (project: unknown, version = 'oid-demo', images: unknown[] = [], slug = 'demo') =>
  call(`/api/projects/${slug}`, { method: 'PUT', body: { project, images, version } })
const errorOf = async (response: Response) => ((await response.json()) as ApiErrorBody).error

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('create', () => {
  it('commits the file, first in the index, to the configured branch', async () => {
    const github = fakeGitHub()
    const response = await create({ ...draft, title: 'Título con ñ' })
    expect(await response.json()).toEqual({ commitUrl: 'https://github.com/commit/1' })

    const [commit] = github.commits
    expect(commit).toMatchObject({ head: 'head-1', branch: 'main', headline: 'content: add project nuevo' })
    expect(commit?.changes.deletions).toEqual([])
    expect(commit?.changes.additions.map((file) => file.path)).toEqual(['client/src/content/projects/nuevo.json'])
    const saved = JSON.parse(decodeFile(commit?.changes.additions[0]?.contents ?? '')) as StoredProject
    expect(saved).toEqual({ ...draft, title: 'Título con ñ', order: 0 })
    expect(Object.keys(saved).slice(0, 3)).toEqual(['slug', 'order', 'title'])
  })

  it('stores uploads under a safe name with the size read from the file', async () => {
    const github = fakeGitHub()
    const media = { src: 'upload:0', alt: 'Captura', width: 1, height: 1 }
    expect((await create({ ...draft, cover: media, media: [media] }, [upload])).status).toBe(200)

    const additions = github.commits[0]?.changes.additions ?? []
    expect(additions).toHaveLength(2)
    expect(additions[1]?.path).toMatch(/^client\/public\/projects\/nuevo\/mi-captura-n-[0-9a-f]{8}\.jpg$/)
    const saved = JSON.parse(decodeFile(additions[0]?.contents ?? '')) as StoredProject
    expect(saved.cover).toMatchObject({ width: 800, height: 400, alt: 'Captura' })
    expect(`client/public${saved.cover?.src}`).toBe(additions[1]?.path)
  })

  it.each([
    ['an existing slug', { ...draft, slug: 'demo' }, 409],
    ['a slug that is a path', { ...draft, slug: '../x' }, 422],
    ['another owner', { ...draft, links: { repo: 'https://github.com/other/repo' } }, 422],
    ['a nested repo path', { ...draft, links: { repo: 'https://github.com/Alex350-coder/a/b' } }, 422],
    ['an excluded repo', { ...draft, links: { repo: 'https://github.com/Alex350-coder/Land_Rover_x' } }, 422],
    ['a broken rule', { ...draft, summary: 'x'.repeat(161) }, 422],
    ['an unknown field', { ...draft, extra: 1 }, 422],
    ['an image of another project', { ...draft, media: [shot] }, 422],
    ['a missing upload', { ...draft, media: [{ ...shot, src: 'upload:3' }] }, 422],
  ])('rejects %s without committing', async (_name, project, status) => {
    const github = fakeGitHub()
    expect((await create(project)).status).toBe(status)
    expect(github.commits).toEqual([])
  })

  it.each([
    ['not an image', btoa('<svg onload=alert(1)>')],
    ['not base64', '%%%%'],
    ['cut short', jpegBase64(800, 400).slice(0, -4)],
    ['too wide', jpegBase64(1601, 10)],
    ['too heavy', 'A'.repeat(560 * 1024)],
  ])('rejects an upload that is %s', async (_name, data) => {
    const github = fakeGitHub()
    expect((await create({ ...draft, media: [{ ...shot, src: 'upload:0' }] }, [{ name: 'a.jpg', data }])).status).toBe(422)
    expect(github.commits).toEqual([])
  })

  it('rejects malformed bodies', async () => {
    fakeGitHub()
    expect((await call('/api/projects', { method: 'POST', body: [] })).status).toBe(422)
    expect((await create(draft, Array.from({ length: 7 }, () => upload))).status).toBe(422)
    const form = await call('/api/projects', { method: 'POST', body: {}, headers: { 'Content-Type': 'text/plain' } })
    expect(form.status).toBe(422)
  })
})

describe('edit', () => {
  it('hides a project and keeps its position', async () => {
    const github = fakeGitHub()
    expect((await update({ ...demo, order: 99, hidden: true })).status).toBe(200)
    const [commit] = github.commits
    expect(commit?.headline).toBe('content: update project demo')
    expect(JSON.parse(decodeFile(commit?.changes.additions[0]?.contents ?? ''))).toEqual({ ...demo, hidden: true })
  })

  it('deletes the files of a removed image, and only those', async () => {
    const other = { ...shot, src: '/projects/demo/01-shot-b.jpg' }
    const github = fakeGitHub({
      projects: [{ ...demo, media: [shot, other] }],
      images: ['01-shot.jpg', '01-shot-480.avif', '01-shot-1600.webp', '01-shot-b.jpg', '01-shot-b-480.avif'],
    })
    expect((await update({ ...demo, media: [other] })).status).toBe(200)
    expect(github.commits[0]?.changes.deletions.map((file) => file.path.split('/').at(-1))).toEqual([
      '01-shot.jpg',
      '01-shot-480.avif',
      '01-shot-1600.webp',
    ])
  })

  it('rejects an outdated version, a missing project, a slug change and a changed image size', async () => {
    const github = fakeGitHub({ projects: [{ ...demo, media: [shot] }] })
    expect((await update(demo, 'old')).status).toBe(409)
    expect((await update({ ...demo, slug: 'gone' }, 'x', [], 'gone')).status).toBe(404)
    expect((await update({ ...demo, slug: 'renamed' })).status).toBe(422)
    expect((await update({ ...demo, media: [{ ...shot, width: 10 }] })).status).toBe(422)
    expect(github.commits).toEqual([])
  })

  it('refuses a featured position that is taken', async () => {
    fakeGitHub({ projects: [demo, { ...demo, slug: 'other', featured: 1 }] })
    const error = await errorOf(await update({ ...demo, featured: 1 }))
    expect(error.details?.[0]).toMatch(/featured order 1/)
  })
})

describe('GitHub failures', () => {
  it.each([
    ['STALE_DATA', 409],
    ['FORBIDDEN', 502],
    ['NOT_FOUND', 404],
    ['OTHER', 502],
  ])('maps the GraphQL error %s to %i', async (type, status) => {
    fakeGitHub({ failure: Response.json({ errors: [{ type, message: 'internal detail' }] }) })
    const response = await create(draft)
    expect(response.status).toBe(status)
    expect(await response.text()).not.toContain('internal detail')
  })

  it('ends the session when the token is no longer valid', async () => {
    fakeGitHub({ failure: new Response('', { status: 401 }) })
    const response = await call('/api/projects')
    expect(response.status).toBe(401)
    expect(response.headers.get('Set-Cookie')).toMatch(/Max-Age=0/)
  })

  it('reports an outage and an unexpected failure', async () => {
    fakeGitHub({ failure: new Response('', { status: 500 }) })
    expect((await call('/api/projects')).status).toBe(502)
    vi.stubGlobal('fetch', () => Promise.reject(new Error('network')))
    expect((await call('/api/projects')).status).toBe(500)
  })

  it('names an invalid file of the repository', async () => {
    fakeGitHub({ projects: [{ ...demo, title: 3 } as unknown as StoredProject] })
    expect((await errorOf(await call('/api/projects'))).message).toContain('demo.json')
  })
})

describe('reading', () => {
  it('lists projects in site order, hidden ones included', async () => {
    fakeGitHub({ projects: [{ ...demo, slug: 'b', order: 2 }, { ...demo, slug: 'a', hidden: true }] })
    const entries = (await (await call('/api/projects')).json()) as ProjectEntry[]
    expect(entries.map((entry) => [entry.project.slug, entry.version])).toEqual([['a', 'oid-a'], ['b', 'oid-b']])
  })

  it('lists repositories without the excluded ones and marks those already added', async () => {
    const repo = (name: string) => ({ name, description: null, url: `https://github.com/Alex350-coder/${name}`, createdAt: '2026-01-02T00:00:00Z' })
    fakeGitHub({ repos: [repo('Demo'), repo('nuevo'), repo('Italian_restaurant')] })
    const repos = (await (await call('/api/repos')).json()) as RepoSummary[]
    expect(repos.map(({ name, added }) => [name, added])).toEqual([['Demo', true], ['nuevo', false]])
  })

  it('suggests what GitHub knows about a repository', async () => {
    fakeGitHub({
      repo: {
        name: 'nuevo',
        description: 'd'.repeat(200),
        url: 'https://github.com/Alex350-coder/nuevo',
        createdAt: '2025-12-31T23:00:00Z',
        homepageUrl: 'http://not-https.example',
        isPrivate: false,
        languages: { nodes: [{ name: 'TypeScript' }, { name: 'CSS' }] },
        repositoryTopics: { nodes: [{ topic: { name: 'docker' } }, { topic: { name: 'other' } }] },
        m0: { text: '{ broken' },
        m1: { text: JSON.stringify({ dependencies: { react: '1' }, devDependencies: { vite: '1', react: '1' } }) },
        m2: null,
      },
    })
    const suggestion = (await (await call('/api/repos/nuevo')).json()) as RepoSuggestion
    expect(suggestion).toMatchObject({ year: 2025, stack: ['typescript', 'react', 'vite', 'docker'] })
    expect(suggestion.description).toHaveLength(160)
    expect(suggestion.live).toBeUndefined()
  })

  it('hides private, missing and excluded repositories', async () => {
    fakeGitHub()
    expect((await call('/api/repos/nope')).status).toBe(404)
    expect((await call('/api/repos/Italian_restaurant')).status).toBe(422)
  })
})

it('jpegSize ignores data without a frame header', () => {
  expect(jpegSize(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]))).toBeUndefined()
  expect(jpegSize(new Uint8Array())).toBeUndefined()
})
