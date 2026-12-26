import { describe, expect, it } from 'vitest'

import { validateProjects } from '@/data/project.schema'
import { projects } from '@/data/projects'

describe('projects dataset', () => {
  it('passes the schema validation', () => {
    expect(validateProjects(projects)).toEqual([])
  })

  it('never features the sensitive index-only entry', () => {
    expect(projects.find((project) => project.slug === 'p2p-exchange-simulado')?.featured).toBeUndefined()
  })

  it('excludes the repos the owner removed from the site', () => {
    const repos = projects.map((project) => project.links.repo).join(' ')
    expect(repos).not.toMatch(/Italian_restaurant|Land_Rover/)
  })

  it('links only to the owner GitHub account', () => {
    for (const project of projects) expect(project.links.repo).toMatch(/^https:\/\/github\.com\/Alex350-coder\/[\w.-]+$/)
  })

  it('never mentions certifications (ADR-008) nor betting imagery fields', () => {
    expect(JSON.stringify(projects)).not.toMatch(/certific|eJPT|Security\+/i)
    expect(projects.find((project) => project.slug === 'p2p-exchange-simulado')?.cover).toBeUndefined()
  })

  it('marks no project as a placeholder: every entry is owner-confirmed', () => {
    expect(projects.filter((project) => project.placeholder)).toEqual([])
  })
})
