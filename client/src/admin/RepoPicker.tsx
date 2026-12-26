import { useEffect, useState } from 'react'

import { AdminHeading } from '@/admin/AdminHeading'
import { api, toApiError, type ApiError } from '@/admin/api'
import type { RepoSuggestion, RepoSummary } from '@/admin/contract'
import { ErrorNotice } from '@/admin/ErrorNotice'
import { Field } from '@/admin/fields'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { adminLabels } from '@/data/admin-ui'

const labels = adminLabels.repos

interface RepoPickerProps {
  onChoose: (suggestion: RepoSuggestion) => void
  onBack: () => void
}

export function RepoPicker({ onChoose, onBack }: RepoPickerProps) {
  const [repos, setRepos] = useState<RepoSummary[]>()
  const [error, setError] = useState<ApiError>()
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    api.repos().then(
      (list) => active && setRepos(list),
      (cause: unknown) => active && setError(toApiError(cause)),
    )
    return () => {
      active = false
    }
  }, [])

  async function choose(name: string) {
    setBusy(true)
    setError(undefined)
    try {
      onChoose(await api.suggestion(name))
    } catch (cause) {
      setError(toApiError(cause))
      setBusy(false)
    }
  }

  const needle = query.trim().toLowerCase()
  const matches = repos?.filter((repo) => `${repo.name} ${repo.description}`.toLowerCase().includes(needle))

  return (
    <div className="flex flex-col gap-8">
      <AdminHeading lead={labels.lead}>{labels.heading}</AdminHeading>
      <Button variant="ghost-hero" size="hero" className="self-start" onClick={onBack}>
        {labels.back}
      </Button>
      {error ? <ErrorNotice error={error} /> : null}
      {!repos && !error ? <p role="status">{adminLabels.loading}</p> : null}

      {matches ? (
        <>
          <Field label={labels.search} className="max-w-copy">
            {(control) => <input {...control} type="search" value={query} onChange={(event) => setQuery(event.target.value)} />}
          </Field>
          {matches.length === 0 ? <p role="status">{labels.empty}</p> : null}
          <ul role="list" aria-label={labels.label} className="border-t border-star-10">
            {matches.map((repo) => (
              <li key={repo.name} className="flex flex-wrap items-center justify-between gap-4 border-b border-star-10 py-4">
                <div className="min-w-0 max-w-copy">
                  <p className="font-semibold break-words">{repo.name}</p>
                  <p className="mt-1 text-sm break-words text-star-70">
                    {repo.year}
                    {repo.description ? ` · ${repo.description}` : ''}
                  </p>
                </div>
                {repo.added ? (
                  <Badge>{labels.added}</Badge>
                ) : (
                  <Button variant="ghost-hero" size="hero" disabled={busy} onClick={() => void choose(repo.name)}>
                    {labels.choose} <span className="sr-only">{repo.name}</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  )
}
