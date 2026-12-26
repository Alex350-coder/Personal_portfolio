import { isRecord } from '@/data/stored-project'

/**
 * Encrypted cookies (AES-GCM, key derived from SESSION_SECRET). The GitHub token never reaches page
 * scripts, and the Worker stores nothing.
 */
const encoder = new TextEncoder()
const IV_BYTES = 12

function toBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (char) => char.charCodeAt(0))
}

/** `purpose` separates the cookies: one sealed for the login cannot be used as a session. */
async function deriveKey(secret: string, purpose: string): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', encoder.encode(secret), 'HKDF', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: encoder.encode(purpose) },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function seal(data: Record<string, unknown>, maxAge: number, secret: string, purpose: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES))
  const plain = encoder.encode(JSON.stringify({ data, expires: Date.now() + maxAge * 1000 }))
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await deriveKey(secret, purpose), plain)
  return `${toBase64Url(iv)}.${toBase64Url(new Uint8Array(sealed))}`
}

/** Undefined when the value was altered, has expired or was sealed for something else. */
export async function unseal(
  value: string | undefined,
  secret: string,
  purpose: string,
): Promise<Record<string, unknown> | undefined> {
  const [iv, sealed] = value?.split('.') ?? []
  if (!iv || !sealed) return undefined
  try {
    const key = await deriveKey(secret, purpose)
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64Url(iv) }, key, fromBase64Url(sealed))
    const content: unknown = JSON.parse(new TextDecoder().decode(plain))
    if (!isRecord(content) || typeof content.expires !== 'number' || content.expires <= Date.now()) return undefined
    return isRecord(content.data) ? content.data : undefined
  } catch {
    // A tampered or old cookie is the same as having no session.
    return undefined
  }
}

export function randomToken(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)))
}

/** PKCE S256 challenge. */
export async function challengeFor(verifier: string): Promise<string> {
  return toBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(verifier))))
}
