import { useState } from 'react'

import { AdminHeading } from '@/admin/AdminHeading'
import { api, toApiError, type ApiError } from '@/admin/api'
import type { ProjectEntry, PublishResult } from '@/admin/contract'
import { ErrorNotice } from '@/admin/ErrorNotice'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { adminLabels } from '@/data/admin-ui'
import { categoryLabels, statusLabels } from '@/data/projects-ui'
import type { StoredProject } from '@/data/stored-project'
import { cn } from '@/lib/utils'

const labels = adminLabels.list

interface ProjectListProps {
  entries: readonly ProjectEntry[]
  onAdd: () => void
  onEdit: (entry: ProjectEntry) => void
  onPublished: (title: string, result: PublishResult) => void
}

function withVisibility({ hidden: _hidden, ...project }: StoredProject, hidden: boolean): StoredProject {
  return hidden ? { ...project, hidden: true } : project
}

export function ProjectList({ entries, onAdd, onEdit, onPublished }: ProjectListProps) {
  const [busy, setBusy] = useState<string>()
  const [error, setError] = useState<ApiError>()

  async function toggle({ project, version }: ProjectEntry) {
    setBusy(project.slug)
    setError(undefined)
    try {
      const result = await api.update({ project: withVisibility(project, !project.hidden), images: [], version })
      onPublished(project.title, result)
    } catch (cause) {
      setError(toApiError(cause))
    } finally {
      setBusy(undefined)
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <AdminHeading lead={labels.lead}>{labels.heading}</AdminHeading>
        <Button variant="hero" size="hero" onClick={onAdd}>
          {labels.add}
        </Button>
      </div>
      {error ? <ErrorNotice error={error} /> : null}

      <ul role="list" aria-label={labels.label} className="border-t border-star-10">
        {entries.map((entry) => {
          const { project } = entry
          return (
            <li key={project.slug} className="flex flex-wrap items-center justify-between gap-4 border-b border-star-10 py-4">
              <div className="min-w-0">
                <p className={cn('font-semibold break-words', project.hidden && 'text-star-70')}>{project.title}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {project.hidden ? <Badge variant="dashed">{labels.hidden}</Badge> : null}
                  {project.featured && !project.hidden ? <Badge variant="accent">{labels.featured(project.featured)}</Badge> : null}
                  <Badge>{categoryLabels[project.category]}</Badge>
                  <Badge>{statusLabels[project.status]}</Badge>
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="ghost-hero" size="hero" disabled={busy !== undefined} onClick={() => onEdit(entry)}>
                  {labels.edit} <span className="sr-only">{project.title}</span>
                </Button>
                <Button variant="ghost-hero" size="hero" disabled={busy !== undefined} onClick={() => void toggle(entry)}>
                  {busy === project.slug ? labels.working : project.hidden ? labels.show : labels.hide}{' '}
                  <span className="sr-only">{project.title}</span>
                </Button>
              </div>
            </li>
          )
        })}
      </ul>
      <p className="text-xs text-star-70">{labels.hideNote}</p>
    </div>
  )
}
