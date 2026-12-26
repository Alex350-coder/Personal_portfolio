// First step of `npm run build` (also in Cloudflare): makes src/content/projects/ safe to publish.
//   1. Validates every project file with the same code the site and the Worker use.
//   2. Checks that each local image exists and has the declared size.
//   3. Creates the AVIF/WebP derivatives that are missing (/admin only uploads the .jpg).
// Exit code 1 stops the deploy, so the previous version of the site stays online.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import sharp from 'sharp'
import { runnerImport } from 'vite'

import { widthsFor, writeDerivative } from './optimize-images.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))

function readJson(file) {
  try {
    return { value: JSON.parse(readFileSync(file, 'utf8')) }
  } catch (error) {
    return { error: `${basename(file)}: invalid JSON (${error.message})` }
  }
}

function readRecords(dir, parse) {
  const results = readdirSync(dir).toSorted().map((name) => {
    const { value, error } = readJson(join(dir, name))
    if (error) return { errors: [error] }
    const parsed = parse(value, name)
    if (!parsed.ok) return { errors: parsed.errors }
    return parsed.value.slug === basename(name, '.json')
      ? { record: parsed.value, errors: [] }
      : { errors: [`${name}: the file name must match its slug "${parsed.value.slug}"`] }
  })
  return { records: results.flatMap((r) => r.record ?? []), errors: results.flatMap((r) => r.errors) }
}

/** Returns the problems found; creates missing derivatives as a side effect. */
async function prepareImage(media, publicDir) {
  const file = join(publicDir, media.src)
  if (!existsSync(file)) return [`${media.src}: the image does not exist`]
  const { width, height } = await sharp(file).metadata()
  if (width !== media.width || height !== media.height) {
    return [`${media.src}: declared ${media.width}x${media.height} but the file is ${width}x${height}`]
  }
  const base = file.replace(/\.[^./\\]+$/, '')
  for (const target of widthsFor(width)) {
    for (const format of ['avif', 'webp']) {
      const output = `${base}-${target}.${format}`
      if (existsSync(output)) continue
      await writeDerivative(file, target, format, output)
      console.log(`created ${basename(output)}`)
    }
  }
  return []
}

export async function prepareContent({
  contentDir = join(root, 'src/content/projects'),
  publicDir = join(root, 'public'),
} = {}) {
  const { module } = await runnerImport(join(root, 'src/data/stored-project.ts'), {
    configFile: false,
    logLevel: 'error',
    resolve: { alias: { '@': join(root, 'src') } },
  })
  const { records, errors } = readRecords(contentDir, module.parseStoredProject)
  const ruleErrors = errors.length > 0 ? [] : module.validateStored(records)
  if (errors.length + ruleErrors.length > 0) return { count: records.length, errors: [...errors, ...ruleErrors] }

  const local = records.flatMap(module.mediaOf).filter((media) => media.src.startsWith('/'))
  const unique = [...new Map(local.map((media) => [`${media.src} ${media.width}x${media.height}`, media])).values()]
  const imageErrors = []
  for (const media of unique) imageErrors.push(...(await prepareImage(media, publicDir)))
  return { count: records.length, errors: imageErrors }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { count, errors } = await prepareContent()
  if (errors.length > 0) {
    console.error(`Project content is not valid:\n- ${errors.join('\n- ')}`)
    process.exit(1)
  }
  console.log(`${count} project files ready`)
}
