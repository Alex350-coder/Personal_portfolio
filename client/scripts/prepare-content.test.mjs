// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { prepareContent } from './prepare-content.mjs'

const media = { src: '/projects/demo/shot.jpg', alt: 'Captura', width: 600, height: 300 }
const project = {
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
  media: [media],
}

let root
let dirs

function writeProject(content, name = 'demo.json') {
  writeFileSync(join(dirs.contentDir, name), typeof content === 'string' ? content : JSON.stringify(content))
}

beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  root = mkdtempSync(join(tmpdir(), 'content-'))
  dirs = { contentDir: join(root, 'content'), publicDir: join(root, 'public') }
  mkdirSync(dirs.contentDir)
  mkdirSync(join(dirs.publicDir, 'projects/demo'), { recursive: true })
  await sharp({ create: { width: 600, height: 300, channels: 3, background: '#0f8f9f' } })
    .jpeg()
    .toFile(join(dirs.publicDir, 'projects/demo/shot.jpg'))
})

afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('prepareContent', () => {
  it('accepts valid content and creates the missing derivatives', async () => {
    writeProject(project)
    expect(await prepareContent(dirs)).toEqual({ count: 1, errors: [] })
    for (const name of ['shot-480.avif', 'shot-480.webp', 'shot-600.avif', 'shot-600.webp']) {
      expect(existsSync(join(dirs.publicDir, 'projects/demo', name)), name).toBe(true)
    }
  })

  it.each([
    ['broken JSON', '{', /invalid JSON/],
    ['a wrong shape', { slug: 'demo' }, /title is required/],
    ['a broken rule', { ...project, category: 'nope' }, /unknown category/],
    ['a missing image', { ...project, media: [{ ...media, src: '/projects/demo/none.jpg' }] }, /does not exist/],
    ['a wrong size', { ...project, media: [{ ...media, width: 601 }] }, /declared 601x300/],
  ])('rejects %s', async (_name, content, message) => {
    writeProject(content)
    expect((await prepareContent(dirs)).errors.join('\n')).toMatch(message)
  })

  it('rejects a file whose name is not its slug', async () => {
    writeProject(project, 'other.json')
    expect((await prepareContent(dirs)).errors[0]).toMatch(/must match its slug/)
  })
})
