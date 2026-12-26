import type { RepoSuggestion } from '@/admin/contract'
import { SUMMARY_MAX } from '@/data/project.schema'
import { isRecord } from '@/data/stored-project'
import { technologies, type TechId } from '@/data/technologies'
import { isHttpsUrl } from '@/lib/url'

import type { RepoDetails } from './github'

const BY_LANGUAGE: Record<string, TechId> = {
  TypeScript: 'typescript',
  JavaScript: 'javascript',
  Java: 'java',
  Python: 'python',
  Rust: 'rust',
  Shell: 'bash',
}

const BY_PACKAGE: Record<string, TechId> = {
  react: 'react',
  next: 'nextjs',
  vite: 'vite',
  tailwindcss: 'tailwindcss',
  shadcn: 'shadcn-ui',
  '@tanstack/react-query': 'tanstack-query',
  zustand: 'zustand',
  'react-hook-form': 'react-hook-form',
  zod: 'zod',
  '@xyflow/react': 'react-flow',
  reactflow: 'react-flow',
  gsap: 'gsap',
  '@nestjs/core': 'nestjs',
  '@tauri-apps/api': 'tauri',
  'socket.io': 'socketio',
  bullmq: 'bullmq',
  '@prisma/client': 'prisma',
  'drizzle-orm': 'drizzle',
  typeorm: 'typeorm',
  pg: 'postgresql',
  mysql2: 'mysql',
  'better-sqlite3': 'sqlite',
  redis: 'redis',
  ioredis: 'redis',
  vitest: 'vitest',
  '@playwright/test': 'playwright',
  supertest: 'supertest',
}

const TECH_IDS: ReadonlySet<string> = new Set(technologies.map((tech) => tech.id))
const isTechId = (value: string): value is TechId => TECH_IDS.has(value)

function packagesIn(manifest: string): string[] {
  try {
    const content: unknown = JSON.parse(manifest)
    if (!isRecord(content)) return []
    return [content.dependencies, content.devDependencies].filter(isRecord).flatMap(Object.keys)
  } catch {
    // Another repository's broken package.json only means fewer suggestions.
    return []
  }
}

function shorten(text: string): string {
  return text.length <= SUMMARY_MAX ? text : `${text.slice(0, SUMMARY_MAX - 1).trimEnd()}…`
}

/** Facts GitHub knows about the repository; the owner reviews them and writes the rest. */
export function suggestProject(repo: RepoDetails): RepoSuggestion {
  const packages = repo.manifests.flatMap(packagesIn)
  const stack = [
    ...repo.languages.map((language) => BY_LANGUAGE[language]),
    ...packages.map((name) => BY_PACKAGE[name]),
    ...repo.topics.filter(isTechId),
  ].filter((id) => id !== undefined)

  return {
    name: repo.name,
    description: shorten(repo.description?.trim() ?? ''),
    url: repo.url,
    ...(repo.homepageUrl && isHttpsUrl(repo.homepageUrl) ? { live: repo.homepageUrl } : {}),
    year: new Date(repo.createdAt).getUTCFullYear(),
    stack: [...new Set(stack)],
  }
}
