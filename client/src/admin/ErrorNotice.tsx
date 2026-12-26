import type { ApiError } from '@/admin/api'
import { Notice } from '@/admin/fields'

export function ErrorNotice({ error, message = error.message }: { error: ApiError; message?: string }) {
  return (
    <Notice tone="error">
      <p>{message}</p>
      {error.details.length > 0 ? (
        <ul className="mt-2 list-disc pl-5">
          {error.details.map((detail) => (
            <li key={detail}>{detail}</li>
          ))}
        </ul>
      ) : null}
    </Notice>
  )
}
