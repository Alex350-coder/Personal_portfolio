import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

interface DatasetProject {
  title: string
  category: string
  status: string
  stack: string[]
  featured?: number
  hidden?: true
}

const DIR = join(import.meta.dirname, '../../src/content/projects')

/** Projects visible by default. Specs count from the files, so publishing in /admin does not break them. */
export const dataset = readdirSync(DIR)
  .map((file) => JSON.parse(readFileSync(join(DIR, file), 'utf8')) as DatasetProject)
  .filter((project) => !project.hidden && project.status !== 'archivado')

export function countLabel(matches: (project: DatasetProject) => boolean): string {
  const count = dataset.filter(matches).length
  return count === 1 ? '1 proyecto' : `${count} proyectos`
}
