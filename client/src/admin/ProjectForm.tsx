import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'

import { AdminHeading } from '@/admin/AdminHeading'
import { api, toApiError, type ApiError } from '@/admin/api'
import type { ProjectEntry, PublishResult } from '@/admin/contract'
import { toPreview, toPublishRequest, validateDraft, type Draft, type DraftErrors } from '@/admin/draft'
import { ErrorNotice } from '@/admin/ErrorNotice'
import { Field, FieldError, FieldGroup, Notice } from '@/admin/fields'
import { ImagesField } from '@/admin/ImagesField'
import { ProjectCard } from '@/components/projects/ProjectCard'
import { Button } from '@/components/ui/button'
import { adminLabels } from '@/data/admin-ui'
import { categories, FEATURED_MAX, statuses, SUMMARY_MAX } from '@/data/project.schema'
import { categoryLabels, statusLabels } from '@/data/projects-ui'
import { techGroups, technologies, type TechId } from '@/data/technologies'

const labels = adminLabels.form

interface ProjectFormProps {
  initial: Draft
  /** Present when editing. */
  original?: ProjectEntry
  entries: readonly ProjectEntry[]
  onPublished: (title: string, result: PublishResult) => void
  onCancel: () => void
}

type TextField = 'title' | 'slug' | 'summary' | 'problem' | 'year' | 'repo' | 'live' | 'role' | 'highlights' | 'security'
type SelectField = 'category' | 'status' | 'featured'

/** Positions 1..5; the ones held by another visible project cannot be chosen. */
function featuredOptions(others: readonly ProjectEntry[]) {
  return Array.from({ length: FEATURED_MAX }, (_, index) => {
    const position = index + 1
    const owner = others.find(({ project }) => !project.hidden && project.featured === position)
    return {
      value: String(position),
      label: owner ? labels.taken(position, owner.project.title) : String(position),
      disabled: owner !== undefined,
    }
  })
}

function TechPicker({ selected, error, onToggle }: { selected: readonly TechId[]; error?: string; onToggle: (id: TechId) => void }) {
  return (
    <FieldGroup legend={labels.fields.stack} aria-describedby={error ? 'stack-error' : undefined} data-invalid={error ? true : undefined}>
      <div className="flex flex-col gap-5">
        {techGroups.map((group) => (
          <div key={group.id} role="group" aria-label={group.label}>
            <p aria-hidden="true" className="type-meta mb-1">
              {group.label}
            </p>
            <div className="flex flex-wrap gap-x-5">
              {technologies
                .filter((tech) => tech.group === group.id)
                .map((tech) => (
                  <label key={tech.id} className="inline-flex min-h-11 items-center gap-2 text-sm">
                    <input type="checkbox" className="size-4 accent-accent" checked={selected.includes(tech.id)} onChange={() => onToggle(tech.id)} />
                    {tech.label}
                  </label>
                ))}
            </div>
          </div>
        ))}
        {error ? <FieldError id="stack-error">{error}</FieldError> : null}
      </div>
    </FieldGroup>
  )
}

function Preview({ draft }: { draft: Draft }) {
  const project = toPreview(draft)
  const cards = [
    { variant: 'compact', caption: labels.previewCard },
    ...(draft.featured ? [{ variant: 'featured', caption: labels.previewFeatured } as const] : []),
  ] as const
  return (
    <section aria-label={labels.preview} className="flex flex-col gap-5 lg:sticky lg:top-6 lg:self-start">
      <h2 className="type-h3">{labels.preview}</h2>
      {cards.map(({ variant, caption }) => (
        <figure key={variant}>
          <figcaption className="type-label mb-2">{caption}</figcaption>
          {/* inert: the card links must not take you away from an unfinished form. */}
          <div inert>
            <ProjectCard project={project} variant={variant} />
          </div>
        </figure>
      ))}
    </section>
  )
}

export function ProjectForm({ initial, original, entries, onPublished, onCancel }: ProjectFormProps) {
  const [draft, setDraft] = useState(initial)
  const [errors, setErrors] = useState<DraftErrors>({})
  const [failure, setFailure] = useState<ApiError>()
  const [publishing, setPublishing] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)

  const others = entries.filter((entry) => entry.project.slug !== original?.project.slug)
  const change = (update: Partial<Draft>) => setDraft((current) => ({ ...current, ...update }))

  async function submit(event: FormEvent) {
    event.preventDefault()
    const found = validateDraft(draft, others.map((entry) => entry.project.slug))
    setErrors(found)
    setFailure(undefined)
    if (Object.keys(found).length > 0) {
      // After the errors are painted, take the user to the first one.
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid] input')?.focus())
      return
    }
    setPublishing(true)
    try {
      const request = toPublishRequest(draft, original)
      onPublished(draft.title.trim(), await (original ? api.update(request) : api.create(request)))
    } catch (cause) {
      setFailure(toApiError(cause))
      setPublishing(false)
    }
  }

  const input = (name: TextField, options: { hint?: string; type?: 'text' | 'url' | 'number'; rows?: number; disabled?: boolean } = {}) => (
    <Field label={labels.fields[name]} hint={options.hint} error={errors[name]}>
      {(control) => {
        const props = {
          ...control,
          value: draft[name],
          disabled: options.disabled,
          onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => change({ [name]: event.target.value }),
        }
        return options.rows ? <textarea {...props} rows={options.rows} /> : <input {...props} type={options.type ?? 'text'} />
      }}
    </Field>
  )

  const select = (name: SelectField, empty: string, options: { value: string; label: string; disabled?: boolean }[], hint?: string) => (
    <Field label={labels.fields[name]} hint={hint} error={errors[name]}>
      {(control) => (
        <select {...control} value={draft[name]} onChange={(event) => change({ [name]: event.target.value })}>
          <option value="">{empty}</option>
          {options.map((option) => (
            <option key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  )

  return (
    <div className="flex flex-col gap-8">
      <AdminHeading lead={labels.lead}>{original ? labels.editHeading(original.project.title) : labels.createHeading}</AdminHeading>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <form ref={formRef} noValidate onSubmit={(event) => void submit(event)} className="flex min-w-0 flex-col gap-6">
          {input('title')}
          {input('slug', { hint: original ? labels.hints.slugLocked : labels.hints.slug(draft.slug), disabled: original !== undefined })}
          {input('summary', { rows: 3, hint: labels.hints.summary(draft.summary.trim().length, SUMMARY_MAX) })}
          {input('problem', { rows: 4 })}
          <div className="grid gap-6 sm:grid-cols-2">
            {select('category', labels.choose, categories.map((value) => ({ value, label: categoryLabels[value] })))}
            {select('status', labels.choose, statuses.map((value) => ({ value, label: statusLabels[value] })))}
            {input('year', { type: 'number' })}
            {select('featured', labels.notFeatured, featuredOptions(others), labels.hints.featured)}
          </div>
          {input('repo', { type: 'url' })}
          {input('live', { type: 'url' })}
          <TechPicker
            selected={draft.stack}
            error={errors.stack}
            onToggle={(id) => change({ stack: draft.stack.includes(id) ? draft.stack.filter((item) => item !== id) : [...draft.stack, id] })}
          />
          <ImagesField
            images={draft.images}
            coverId={draft.coverId}
            error={errors.images}
            onImagesChange={(update) => setDraft((current) => ({ ...current, images: update(current.images) }))}
            onCoverChange={(coverId) => change({ coverId })}
          />
          {input('role')}
          {input('highlights', { rows: 4, hint: labels.hints.lines })}
          {input('security', { rows: 3, hint: labels.hints.lines })}
          <label className="inline-flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-accent" checked={draft.hidden} onChange={(event) => change({ hidden: event.target.checked })} />
            {labels.fields.hidden}
          </label>

          {Object.keys(errors).length > 0 ? <Notice tone="error">{labels.invalid}</Notice> : null}
          {failure ? (
            <ErrorNotice error={failure} message={failure.code === 'unauthorized' ? adminLabels.errors.sessionInForm : undefined} />
          ) : null}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" variant="hero" size="hero" disabled={publishing}>
              {publishing ? labels.publishing : labels.publish}
            </Button>
            <Button variant="ghost-hero" size="hero" disabled={publishing} onClick={onCancel}>
              {labels.cancel}
            </Button>
          </div>
        </form>
        <Preview draft={draft} />
      </div>
    </div>
  )
}
