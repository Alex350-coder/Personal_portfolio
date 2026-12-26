import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'

import { AdminHeading } from '@/admin/AdminHeading'
import { api, toApiError, type ApiError } from '@/admin/api'
import { API, type ProjectEntry, type PublishResult, type SessionInfo } from '@/admin/contract'
import { draftFromProject, draftFromSuggestion, type Draft } from '@/admin/draft'
import { ErrorNotice } from '@/admin/ErrorNotice'
import { Notice } from '@/admin/fields'
import { ProjectForm } from '@/admin/ProjectForm'
import { ProjectList } from '@/admin/ProjectList'
import { RepoPicker } from '@/admin/RepoPicker'
import { Container } from '@/components/layout/Container'
import { ActionLink } from '@/components/ui/action-link'
import { Button } from '@/components/ui/button'
import { DotGrid } from '@/components/ui/dot-grid'
import { ExternalLink } from '@/components/ui/external-link'
import { linkClass } from '@/components/ui/link-styles'
import { adminLabels } from '@/data/admin-ui'
import { useDocumentTitle } from '@/hooks/use-document-title'

type State =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'failed'; error: ApiError }
  | { status: 'ready'; session: SessionInfo; entries: ProjectEntry[] }

type View = { name: 'list' } | { name: 'repos' } | { name: 'form'; draft: Draft; original?: ProjectEntry }

function SignIn() {
  const [params] = useSearchParams()
  const { errors, heading, lead, action } = adminLabels.signIn
  const reason = params.get('error')
  const message = reason === 'account' ? errors.account : reason === null ? undefined : errors.login

  return (
    <div className="flex flex-col items-start gap-8">
      <AdminHeading lead={lead}>{heading}</AdminHeading>
      {message ? <Notice tone="error">{message}</Notice> : null}
      {/* A real navigation: the Worker answers with a redirect to GitHub. */}
      <ActionLink href={API.login}>{action}</ActionLink>
    </div>
  )
}

function Published({ title, commitUrl }: { title: string; commitUrl: string }) {
  return (
    <Notice tone="success">
      {adminLabels.published.text(title)}{' '}
      <ExternalLink href={commitUrl} className="text-accent underline underline-offset-4">
        {adminLabels.published.link}
      </ExternalLink>
    </Notice>
  )
}

async function loadState(): Promise<State> {
  try {
    const [session, entries] = await Promise.all([api.session(), api.projects()])
    return { status: 'ready', session, entries }
  } catch (cause) {
    const error = toApiError(cause)
    return error.code === 'unauthorized' ? { status: 'signed-out' } : { status: 'failed', error }
  }
}

function Workspace({ entries, onChanged }: { entries: ProjectEntry[]; onChanged: () => Promise<void> }) {
  const [view, setView] = useState<View>({ name: 'list' })
  const [published, setPublished] = useState<{ title: string; commitUrl: string }>()

  function open(next: View) {
    setPublished(undefined)
    setView(next)
  }

  const finish = (title: string, { commitUrl }: PublishResult) => {
    setPublished({ title, commitUrl })
    setView({ name: 'list' })
    window.scrollTo(0, 0)
    void onChanged()
  }

  if (view.name === 'repos') {
    return (
      <RepoPicker
        onBack={() => open({ name: 'list' })}
        onChoose={(suggestion) => open({ name: 'form', draft: draftFromSuggestion(suggestion) })}
      />
    )
  }
  if (view.name === 'form') {
    return (
      <ProjectForm
        initial={view.draft}
        original={view.original}
        entries={entries}
        onPublished={finish}
        onCancel={() => open({ name: 'list' })}
      />
    )
  }
  return (
    <div className="flex flex-col gap-8">
      {published ? <Published {...published} /> : null}
      <ProjectList
        entries={entries}
        onAdd={() => open({ name: 'repos' })}
        onEdit={(original) => open({ name: 'form', original, draft: draftFromProject(original.project) })}
        onPublished={finish}
      />
    </div>
  )
}

/** `/admin`: owner-only panel (lazy chunk, not linked from the site). The Worker enforces the access. */
export default function AdminPage() {
  useDocumentTitle(adminLabels.documentTitle)
  const [state, setState] = useState<State>({ status: 'loading' })

  const reload = useCallback(async () => setState(await loadState()), [])
  useEffect(() => {
    let active = true
    void loadState().then((next) => active && setState(next))
    return () => {
      active = false
    }
  }, [])

  async function signOut() {
    try {
      await api.signOut()
      setState({ status: 'signed-out' })
    } catch (cause) {
      setState({ status: 'failed', error: toApiError(cause) })
    }
  }

  return (
    <main className="relative min-h-svh overflow-x-clip py-10 sm:py-14">
      <DotGrid />
      <Container className="relative flex flex-col gap-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Link to="/" className={linkClass}>
            {adminLabels.backToSite}
          </Link>
          {state.status === 'ready' ? (
            <div className="flex flex-wrap items-center gap-4">
              <p className="text-xs text-star-70">{adminLabels.signedInAs(state.session.login, state.session.branch)}</p>
              <Button variant="ghost-hero" size="hero" onClick={() => void signOut()}>
                {adminLabels.signOut}
              </Button>
            </div>
          ) : null}
        </div>

        {state.status === 'loading' ? <p role="status">{adminLabels.loading}</p> : null}
        {state.status === 'signed-out' ? <SignIn /> : null}
        {state.status === 'failed' ? (
          <div className="flex flex-col items-start gap-5">
            <ErrorNotice error={state.error} />
            <Button variant="ghost-hero" size="hero" onClick={() => void reload()}>
              {adminLabels.retry}
            </Button>
          </div>
        ) : null}
        {state.status === 'ready' ? <Workspace entries={state.entries} onChanged={reload} /> : null}
      </Container>
    </main>
  )
}
