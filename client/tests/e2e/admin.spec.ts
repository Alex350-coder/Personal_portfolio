import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

/** The Worker is not part of `vite preview`: its API is mocked here and tested in client/worker. */
const project = {
  slug: 'demo',
  order: 1,
  title: 'Proyecto demo',
  summary: 'Resumen',
  category: 'web',
  status: 'activo',
  year: 2026,
  stack: ['react'],
  links: { repo: 'https://github.com/Alex350-coder/demo' },
  problem: 'Problema',
}
const repo = { name: 'nuevo', description: 'Desde GitHub', url: 'https://github.com/Alex350-coder/nuevo', year: 2026 }

interface Published {
  project: { media: { width: number }[] }
  images: { data: string }[]
}

async function mockApi(page: Page, signedIn = true) {
  const published: Published[] = []
  await page.route('**/api/**', async (route) => {
    const request = route.request()
    const { pathname } = new URL(request.url())
    if (!signedIn) return route.fulfill({ status: 401, json: { error: { code: 'unauthorized', message: 'x' } } })
    if (request.method() === 'POST') {
      published.push(request.postDataJSON() as Published)
      return route.fulfill({ json: { commitUrl: 'https://github.com/Alex350-coder/x/commit/1' } })
    }
    if (pathname === '/api/session') return route.fulfill({ json: { login: 'Alex350-coder', branch: 'main' } })
    if (pathname === '/api/projects') return route.fulfill({ json: [{ project, version: 'v1' }] })
    if (pathname === '/api/repos') return route.fulfill({ json: [{ ...repo, added: false }] })
    return route.fulfill({ json: { ...repo, stack: ['typescript'] } })
  })
  return published
}

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([])
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(0)
}

/** A real 2000 px wide PNG, made in the page. */
async function makePng(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 2000
    canvas.height = 1000
    const context = canvas.getContext('2d')
    context?.fillRect(0, 0, 900, 900)
    return canvas.toDataURL('image/png').split(',')[1] ?? ''
  })
  return Buffer.from(base64, 'base64')
}

test('visitors do not download the panel and see only the sign-in', async ({ page }) => {
  const scripts: string[] = []
  page.on('request', (request) => scripts.push(request.url()))
  await mockApi(page, false)
  await page.goto('/')
  await page.waitForLoadState('load')
  expect(scripts.filter((url) => url.includes('AdminPage'))).toEqual([])

  await page.goto('/admin')
  await expect(page.getByRole('link', { name: 'Entrar con GitHub' })).toHaveAttribute('href', '/api/auth/login')
  await expectAccessible(page)
})

for (const width of [375, 1280]) {
  test(`adds a project with a capture at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    const published = await mockApi(page)
    await page.goto('/admin')
    await expect(page.getByRole('list', { name: 'Proyectos del portafolio' })).toBeVisible()
    await expectAccessible(page)

    await page.getByRole('button', { name: 'Añadir proyecto' }).click()
    await expectAccessible(page)
    await page.getByRole('button', { name: 'Usar nuevo' }).click()
    await page.getByLabel('Qué problema resuelve *').fill('Resuelve algo')
    await page.getByLabel('Categoría *').selectOption('web')
    await page.getByLabel('Estado *').selectOption('completado')
    await page.getByLabel('Añadir capturas').setInputFiles({ name: 'grande.png', mimeType: 'image/png', buffer: await makePng(page) })
    await page.getByLabel('Descripción de la captura 1 *').fill('Pantalla de inicio')
    await page.getByLabel('Posición en la portada').selectOption('1')
    await expect(page.getByText('Tarjeta destacada')).toBeVisible()
    await expectAccessible(page)

    await page.getByRole('button', { name: 'Publicar' }).click()
    await expect(page.getByRole('link', { name: /Ver el commit/ })).toBeVisible()
    // Reduced in the browser and re-encoded as JPEG (FF D8 → "/9j/" in base64).
    expect(published[0]?.project.media[0]?.width).toBe(1600)
    expect(published[0]?.images[0]?.data.startsWith('/9j/')).toBe(true)
  })
}
