import { MAX_IMAGE_BYTES, MAX_IMAGE_WIDTH, type ImageUpload } from '@/admin/contract'

import { HttpError } from './http'

/** Enough for the JPEG headers: the panel re-encodes images, so there are no long metadata blocks. */
const HEADER_CHARS = 16 * 1024
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/
const HASH_CHARS = 8

/** The end-of-image marker is missing when a file was cut short; such a file would break the build. */
function isComplete(data: string): boolean {
  return atob(data.slice(-8)).endsWith('\xff\xd9')
}

/** Width and height from the start-of-frame segment; undefined when the bytes are not a JPEG. */
export function jpegSize(bytes: Uint8Array): { width: number; height: number } | undefined {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return undefined
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let offset = 2
  while (offset + 9 <= bytes.length && bytes[offset] === 0xff) {
    const marker = view.getUint8(offset + 1)
    // SOF0..SOF15, except DHT (C4), JPG (C8) and DAC (CC), which share the range.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: view.getUint16(offset + 5), width: view.getUint16(offset + 7) }
    }
    offset += 2 + view.getUint16(offset + 2)
  }
  return undefined
}

function safeName(name: string): string {
  const base = name
    .replace(/\.[^.]*$/, '')
    .normalize('NFD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40)
    .replace(/^-|-$/g, '')
  return base || 'captura'
}

async function shortHash(text: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('').slice(0, HASH_CHARS)
}

export interface PreparedImage {
  /** File name with a content hash: a replaced image never collides with a cached one. */
  file: string
  data: string
  width: number
  height: number
}

/** Checks one upload. Size comes from the file itself, never from the request. */
export async function prepareUpload({ name, data }: ImageUpload): Promise<PreparedImage> {
  const invalid = (reason: string) => new HttpError('invalid', `La imagen «${name}» ${reason}`)
  if ((data.length * 3) / 4 > MAX_IMAGE_BYTES + 2) throw invalid('pesa demasiado')
  if (data.length % 4 !== 0 || !BASE64.test(data)) throw invalid('no se recibió bien')

  const size = jpegSize(Uint8Array.from(atob(data.slice(0, HEADER_CHARS)), (char) => char.charCodeAt(0)))
  if (!size || size.width === 0 || size.height === 0 || !isComplete(data)) throw invalid('no es un JPEG válido')
  if (size.width > MAX_IMAGE_WIDTH) throw invalid(`supera los ${MAX_IMAGE_WIDTH} px de ancho`)
  return { file: `${safeName(name)}-${await shortHash(data)}.jpg`, data, ...size }
}
