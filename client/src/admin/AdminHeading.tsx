import { useEffect, useRef } from 'react'

import { Eyebrow } from '@/components/ui/eyebrow'
import { adminLabels } from '@/data/admin-ui'

/** Heading of each admin view. It takes the focus when the view opens, like a route change does. */
export function AdminHeading({ children, lead }: { children: string; lead?: string }) {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => ref.current?.focus(), [])

  return (
    <div>
      <Eyebrow className="mb-4">{adminLabels.eyebrow}</Eyebrow>
      <h1 ref={ref} tabIndex={-1} className="type-h2 break-words outline-none">
        {children}
      </h1>
      {lead ? <p className="type-body mt-4">{lead}</p> : null}
    </div>
  )
}
