import type { Project } from '@/data/project.schema'
import { parseStoredProject, toPublicProjects } from '@/data/stored-project'

/**
 * Public project dataset, read at build time from `src/content/projects/*.json` (no request to GitHub
 * from the site). Projects are added, edited and hidden in `/admin`, or by editing those files.
 * `npm run build` runs `scripts/prepare-content.mjs` first, so an invalid file stops the deploy.
 */
const files = import.meta.glob<unknown>('../content/projects/*.json', { eager: true, import: 'default' })

const records = Object.entries(files).map(([path, content]) => {
  const parsed = parseStoredProject(content, path)
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
  return parsed.value
})

export const projects: readonly Project[] = toPublicProjects(records)
