import { useId, useState } from 'react'

import { MAX_UPLOADS } from '@/admin/contract'
import type { DraftImage } from '@/admin/draft'
import { Field, FieldError, FieldGroup } from '@/admin/fields'
import { prepareImage } from '@/admin/image'
import { Button } from '@/components/ui/button'
import { linkClass } from '@/components/ui/link-styles'
import { adminLabels } from '@/data/admin-ui'
import { cn } from '@/lib/utils'

const labels = adminLabels.form

interface ImagesFieldProps {
  images: readonly DraftImage[]
  coverId: string
  error?: string
  onImagesChange: (update: (images: readonly DraftImage[]) => readonly DraftImage[]) => void
  onCoverChange: (id: string) => void
}

const sourceOf = ({ image }: DraftImage) => (image.kind === 'saved' ? image.media.src : image.upload.src)

export function ImagesField({ images, coverId, error, onImagesChange, onCoverChange }: ImagesFieldProps) {
  const id = useId()
  const [problems, setProblems] = useState<string[]>([])
  const [preparing, setPreparing] = useState(false)

  async function add(files: File[]) {
    setPreparing(true)
    const results = await Promise.allSettled(files.map(prepareImage))
    const added = results.flatMap((result): DraftImage[] =>
      result.status === 'fulfilled'
        ? [{ id: crypto.randomUUID(), alt: '', image: { kind: 'new', upload: result.value } }]
        : [],
    )
    setProblems(results.flatMap((result) => (result.status === 'rejected' ? [(result.reason as Error).message] : [])))
    onImagesChange((current) => [...current, ...added])
    // The first captures of a project without cover need one to look good on Home.
    if (images.length === 0 && added[0]) onCoverChange(added[0].id)
    setPreparing(false)
  }

  return (
    <FieldGroup legend={labels.fields.images} aria-describedby={`${id}-hint`} data-invalid={error ? true : undefined}>
      <div className="flex flex-col gap-5">
        <p id={`${id}-hint`} className="text-xs text-star-70">
          {labels.hints.images(MAX_UPLOADS)}
        </p>
        {images.length > 0 ? (
          <ul role="list" className="flex flex-col gap-5">
            {images.map((image, index) => (
              <li key={image.id} className="grid gap-4 border-b border-star-10 pb-5 sm:grid-cols-[12rem_1fr]">
                <img src={sourceOf(image)} alt="" className="aspect-video w-full border border-star-10 object-cover" />
                <div className="flex min-w-0 flex-col gap-3">
                  <Field label={labels.alt(index + 1)}>
                    {(control) => (
                      <input
                        {...control}
                        value={image.alt}
                        onChange={(event) => {
                          const alt = event.target.value
                          onImagesChange((current) => current.map((item) => (item.id === image.id ? { ...item, alt } : item)))
                        }}
                      />
                    )}
                  </Field>
                  <div className="flex flex-wrap items-center gap-5">
                    <label className="inline-flex min-h-11 items-center gap-2 text-sm">
                      <input type="radio" name={`${id}-cover`} className="size-4 accent-accent" checked={coverId === image.id} onChange={() => onCoverChange(image.id)} />
                      {labels.cover}
                    </label>
                    <Button
                      variant="ghost-hero"
                      size="hero"
                      onClick={() => {
                        onImagesChange((current) => current.filter((item) => item.id !== image.id))
                        if (coverId === image.id) onCoverChange('')
                      }}
                    >
                      {labels.remove} <span className="sr-only">{labels.removeSr(index + 1)}</span>
                    </Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
        {images.length > 0 ? (
          <label className="inline-flex min-h-11 items-center gap-2 self-start text-sm">
            <input type="radio" name={`${id}-cover`} className="size-4 accent-accent" checked={coverId === ''} onChange={() => onCoverChange('')} />
            {labels.noCover}
          </label>
        ) : null}

        <label className={cn(linkClass, 'cursor-pointer self-start focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent')}>
          {preparing ? labels.preparing : labels.addImages}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            disabled={preparing}
            className="sr-only"
            onChange={(event) => {
              const files = [...(event.target.files ?? [])]
              // Lets the same file be chosen again after removing it.
              event.target.value = ''
              if (files.length > 0) void add(files)
            }}
          />
        </label>
        {[...problems, ...(error ? [error] : [])].map((message) => (
          <FieldError key={message} role="alert">
            {message}
          </FieldError>
        ))}
      </div>
    </FieldGroup>
  )
}
