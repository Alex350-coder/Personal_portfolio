import { useId, type ComponentProps, type ReactNode } from 'react'

import { cn } from '@/lib/utils'

const CONTROL =
  'w-full border border-star-25 bg-void px-3 py-2.5 text-sm text-star transition-colors hover:border-accent-50 aria-invalid:border-destructive disabled:opacity-60'

interface FieldProps {
  label: string
  hint?: string
  error?: string
  className?: string
  children: (control: { id: string; className: string; 'aria-invalid': boolean; 'aria-describedby': string | undefined }) => ReactNode
}

/** Label, control, hint and error, connected for assistive tech. */
export function Field({ label, hint, error, className, children }: FieldProps) {
  const id = useId()
  const describedBy = [error ? `${id}-error` : '', hint ? `${id}-hint` : ''].filter(Boolean).join(' ')
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <label htmlFor={id} className="type-label">
        {label}
      </label>
      {children({ id, className: CONTROL, 'aria-invalid': error !== undefined, 'aria-describedby': describedBy || undefined })}
      {error ? <FieldError id={`${id}-error`}>{error}</FieldError> : null}
      {hint ? (
        <p id={`${id}-hint`} className="text-xs break-words text-star-70">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

export function FieldError({ className, ...props }: ComponentProps<'p'>) {
  return <p className={cn('text-xs text-destructive', className)} {...props} />
}

/** Fieldset with the look of the form sections. */
export function FieldGroup({ legend, children, ...props }: ComponentProps<'fieldset'> & { legend: string }) {
  return (
    <fieldset className="min-w-0 border border-star-10 p-4 sm:p-5" {...props}>
      <legend className="type-label px-2">{legend}</legend>
      {children}
    </fieldset>
  )
}

/** Error or confirmation; `role` makes screen readers announce it when it appears. */
export function Notice({ tone, children }: { tone: 'error' | 'success'; children: ReactNode }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'border bg-void/80 p-4 text-sm leading-relaxed',
        tone === 'error' ? 'border-destructive text-destructive' : 'border-accent-50 text-star',
      )}
    >
      {children}
    </div>
  )
}
