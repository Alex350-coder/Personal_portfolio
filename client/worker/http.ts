import type { ApiErrorBody, ErrorCode } from '@/admin/contract'

const STATUS: Record<ErrorCode, number> = {
  unauthorized: 401,
  forbidden: 403,
  'not-found': 404,
  invalid: 422,
  conflict: 409,
  github: 502,
  config: 503,
  internal: 500,
}

/** Expected failure: the message is written for the owner and is safe to show. */
export class HttpError extends Error {
  readonly code: ErrorCode
  readonly details?: string[]

  constructor(code: ErrorCode, message: string, details?: string[]) {
    super(message)
    this.code = code
    this.details = details
  }
}

const API_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
}

export function json(body: unknown, init: { status?: number; headers?: Record<string, string> } = {}): Response {
  return Response.json(body, { status: init.status ?? 200, headers: { ...API_HEADERS, ...init.headers } })
}

export function errorResponse(error: HttpError, headers?: Record<string, string>): Response {
  const body: ApiErrorBody = {
    error: { code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) },
  }
  return json(body, { status: STATUS[error.code], headers })
}

export function redirect(location: string, cookies: string[] = []): Response {
  const headers = new Headers({ ...API_HEADERS, Location: location })
  for (const cookie of cookies) headers.append('Set-Cookie', cookie)
  return new Response(null, { status: 302, headers })
}

/** Name → value of the request cookies. */
export function readCookie(request: Request, name: string): string | undefined {
  const prefix = `${name}=`
  return request.headers
    .get('Cookie')
    ?.split(/;\s*/)
    .find((part) => part.startsWith(prefix))
    ?.slice(prefix.length)
}

/** `__Host-` cookies need Secure + Path=/ and no Domain, so no other site or subdomain can set them. */
export function cookie(name: string, value: string, maxAge: number, sameSite: 'Strict' | 'Lax'): string {
  return `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=${sameSite}`
}

/** Writes are accepted only from our own pages (together with SameSite=Strict on the session). */
export function assertSameOrigin(request: Request): void {
  if (request.headers.get('Origin') !== new URL(request.url).origin) {
    throw new HttpError('forbidden', 'La petición no viene de esta web')
  }
}

export async function readJson(request: Request, maxBytes: number): Promise<unknown> {
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) {
    throw new HttpError('invalid', 'Se esperaba JSON')
  }
  const text = await request.text()
  if (text.length > maxBytes) throw new HttpError('invalid', 'La petición es demasiado grande')
  try {
    return JSON.parse(text)
  } catch {
    throw new HttpError('invalid', 'El JSON no es válido')
  }
}
