import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider } from 'react-router/dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ProjectEntry, PublishRequest, RepoSuggestion } from '@/admin/contract'
import { prepareImage } from '@/admin/image'
import { createTestRouter } from '@/app/router'
import { adminLabels } from '@/data/admin-ui'
import { seriousViolations } from '@/test/axe'

vi.mock('@/components/ui/halftone-nebula', () => import('@/test/nebula-mock'))
vi.mock('@/admin/image', () => ({ prepareImage: vi.fn() }))

const entry = (slug: string, change: Partial<ProjectEntry['project']> = {}): ProjectEntry => ({
  version: `oid-${slug}`,
  project: {
    slug,
    order: 1,
    title: `Proyecto ${slug}`,
    summary: 'Resumen',
    category: 'web',
    status: 'activo',
    year: 2026,
    stack: ['react'],
    links: { repo: `https://github.com/Alex350-coder/${slug}` },
    problem: 'Problema',
    ...change,
  },
})
const suggestion: RepoSuggestion = {
  name: 'nuevo_repo',
  description: 'Descripción de GitHub',
  url: 'https://github.com/Alex350-coder/nuevo_repo',
  year: 2026,
  stack: ['typescript'],
}
const failure = (code: string, message: string, status: number, details?: string[]) =>
  Response.json({ error: { code, message, details } }, { status })

type Handler = () => Response
let handlers: Record<string, Handler>
let sent: { key: string; body: PublishRequest }[]

beforeEach(() => {
  sent = []
  handlers = {
    'GET /api/session': () => Response.json({ login: 'Alex350-coder', branch: 'main' }),
    'GET /api/projects': () => Response.json([entry('uno', { featured: 1 }), entry('dos', { hidden: true })]),
    'GET /api/repos': () =>
      Response.json([
        { name: 'nuevo_repo', description: 'Descripción de GitHub', url: suggestion.url, year: 2026, added: false },
        { name: 'uno', description: '', url: '', year: 2025, added: true },
      ]),
    'GET /api/repos/nuevo_repo': () => Response.json(suggestion),
    'POST /api/projects': () => Response.json({ commitUrl: 'https://github.com/c/1' }),
    'PUT /api/projects/uno': () => Response.json({ commitUrl: 'https://github.com/c/2' }),
    'PUT /api/projects/dos': () => Response.json({ commitUrl: 'https://github.com/c/3' }),
    'POST /api/auth/logout': () => Response.json({ ok: true }),
  }
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${path}`
    if (init?.body) sent.push({ key, body: JSON.parse(String(init.body)) as PublishRequest })
    const handler = handlers[key]
    if (!handler) throw new TypeError(`no handler for ${key}`)
    return handler()
  })
})
afterEach(() => vi.unstubAllGlobals())

const user = userEvent.setup()
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const field = (name: string) => screen.getByLabelText(name)
const { form } = adminLabels

async function open(path = '/admin') {
  const view = render(<RouterProvider router={createTestRouter([path])} />)
  await waitFor(() => expect(screen.queryByText(adminLabels.loading)).not.toBeInTheDocument())
  await screen.findByRole('main')
  return view
}

async function openList() {
  const view = await open()
  await screen.findByRole('list', { name: adminLabels.list.label })
  return view
}

async function openNewForm() {
  const view = await openList()
  await user.click(button(adminLabels.list.add))
  await user.click(await screen.findByRole('button', { name: 'Usar nuevo_repo' }))
  await screen.findByRole('heading', { level: 1, name: form.createHeading })
  return view
}

async function fillRequired() {
  await user.type(field(form.fields.problem), 'Resuelve algo')
  await user.selectOptions(field(form.fields.category), 'web')
  await user.selectOptions(field(form.fields.status), 'activo')
}

describe('access', () => {
  it('offers the GitHub sign-in without a session, and explains a rejected account', async () => {
    handlers['GET /api/session'] = () => failure('unauthorized', 'x', 401)
    const { container } = await open('/admin?error=account')
    expect(await screen.findByRole('link', { name: adminLabels.signIn.action })).toHaveAttribute('href', '/api/auth/login')
    expect(screen.getByRole('alert')).toHaveTextContent(adminLabels.signIn.errors.account)
    expect(await seriousViolations(container)).toEqual([])
  })

  it('shows a failure and recovers with retry', async () => {
    const working = handlers['GET /api/session'] as Handler
    handlers['GET /api/session'] = () => new Response('<!doctype html>')
    await open()
    expect(await screen.findByRole('alert')).toHaveTextContent(adminLabels.errors.api)
    handlers['GET /api/session'] = working
    await user.click(button(adminLabels.retry))
    expect(await screen.findByRole('list', { name: adminLabels.list.label })).toBeInTheDocument()
  })

  it('signs out', async () => {
    await openList()
    await user.click(button(adminLabels.signOut))
    expect(await screen.findByRole('link', { name: adminLabels.signIn.action })).toBeInTheDocument()
  })
})

describe('list', () => {
  it('hides and shows a project with its version', async () => {
    const { container } = await openList()
    expect(await seriousViolations(container)).toEqual([])
    await user.click(button('Ocultar Proyecto uno'))
    expect(await screen.findByRole('link', { name: /Ver el commit/ })).toHaveAttribute('href', 'https://github.com/c/2')
    await user.click(await screen.findByRole('button', { name: 'Mostrar Proyecto dos' }))
    await waitFor(() => expect(sent).toHaveLength(2))
    expect(sent[0]?.body).toMatchObject({ version: 'oid-uno', project: { hidden: true } })
    expect(sent[1]?.body.project).not.toHaveProperty('hidden')
  })

  it('reports a conflict', async () => {
    handlers['PUT /api/projects/uno'] = () => failure('conflict', 'Cambió', 409)
    await openList()
    await user.click(button('Ocultar Proyecto uno'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Cambió')
  })
})

describe('add', () => {
  it('goes from the repository to a published project', async () => {
    const { container } = await openNewForm()
    expect(field(form.fields.title)).toHaveValue('nuevo repo')
    expect(field(form.fields.slug)).toHaveValue('nuevo-repo')
    expect(screen.getByRole('checkbox', { name: 'TypeScript' })).toBeChecked()
    expect(await seriousViolations(container)).toEqual([])

    await user.click(button(form.publish))
    expect(sent).toEqual([])
    await waitFor(() => expect(field(form.fields.problem)).toHaveFocus())

    await fillRequired()
    await user.click(screen.getByRole('checkbox', { name: 'React' }))
    await user.click(button(form.publish))
    expect(await screen.findByRole('link', { name: /Ver el commit/ })).toBeInTheDocument()
    expect(sent[0]).toMatchObject({
      key: 'POST /api/projects',
      body: { project: { slug: 'nuevo-repo', stack: ['typescript', 'react'], problem: 'Resuelve algo' }, images: [] },
    })
  })

  it('filters repositories and marks the ones already added', async () => {
    await openList()
    await user.click(button(adminLabels.list.add))
    const list = await screen.findByRole('list', { name: adminLabels.repos.label })
    expect(within(list).getAllByRole('button')).toHaveLength(1)
    expect(within(list).getByText(adminLabels.repos.added)).toBeInTheDocument()
    await user.type(field(adminLabels.repos.search), 'zzz')
    expect(screen.getByText(adminLabels.repos.empty)).toBeInTheDocument()
    await user.click(button(adminLabels.repos.back))
    expect(screen.getByRole('list', { name: adminLabels.list.label })).toBeInTheDocument()
  })

  it('uploads images, asks for their description and makes the first one the cover', async () => {
    vi.mocked(prepareImage)
      .mockResolvedValueOnce({ name: 'a.png', data: 'AAAA', src: 'data:image/jpeg;base64,AAAA', width: 10, height: 5 })
      .mockRejectedValueOnce(new Error('No se pudo leer'))
    await openNewForm()
    await fillRequired()
    const files = [new File(['a'], 'a.png', { type: 'image/png' }), new File(['b'], 'b.png', { type: 'image/png' })]
    await user.upload(field(form.addImages), files)
    expect(await screen.findByText('No se pudo leer')).toBeInTheDocument()

    await user.click(button(form.publish))
    expect(await screen.findByText(adminLabels.errors.alt)).toBeInTheDocument()
    await user.type(field(form.alt(1)), 'Pantalla de inicio')
    await user.click(button(form.publish))
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]?.body.images).toEqual([{ name: 'a.png', data: 'AAAA' }])
    expect(sent[0]?.body.project.cover).toMatchObject({ src: 'upload:0', alt: 'Pantalla de inicio' })
  })

  it('keeps the form when the session expires or the server rejects the data', async () => {
    await openNewForm()
    await fillRequired()
    handlers['POST /api/projects'] = () => failure('unauthorized', 'x', 401)
    await user.click(button(form.publish))
    expect(await screen.findByText(adminLabels.errors.sessionInForm)).toBeInTheDocument()

    handlers['POST /api/projects'] = () => failure('invalid', 'Hay datos no válidos', 422, ['detalle'])
    await user.click(button(form.publish))
    expect(await screen.findByText('detalle')).toBeInTheDocument()
    expect(field(form.fields.problem)).toHaveValue('Resuelve algo')
  })
})

describe('edit', () => {
  it('locks the address, offers only free featured positions and saves', async () => {
    const shot = { src: '/projects/uno/a.jpg', alt: 'Captura', width: 10, height: 5 }
    handlers['GET /api/projects'] = () =>
      Response.json([entry('uno', { cover: shot, media: [shot] }), entry('tres', { featured: 1 })])
    await openList()
    await user.click(button('Editar Proyecto uno'))
    expect(field(form.fields.slug)).toBeDisabled()
    expect(screen.getByRole('option', { name: form.taken(1, 'Proyecto tres') })).toBeDisabled()

    await user.selectOptions(field(form.fields.featured), '2')
    expect(screen.getByText(form.previewFeatured)).toBeInTheDocument()
    await user.click(button('Quitar la captura 1'))
    await user.clear(field(form.fields.title))
    await user.type(field(form.fields.title), 'Otro título')
    await user.click(button(form.publish))
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toMatchObject({ key: 'PUT /api/projects/uno', body: { version: 'oid-uno', project: { title: 'Otro título', featured: 2 } } })
    expect(sent[0]?.body.project).not.toHaveProperty('cover')
  })

  it('cancels without saving', async () => {
    await openList()
    await user.click(button('Editar Proyecto uno'))
    await user.click(button(form.cancel))
    expect(await screen.findByRole('list', { name: adminLabels.list.label })).toBeInTheDocument()
    expect(sent).toEqual([])
  })
})
