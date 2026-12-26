import { MAX_IMAGE_BYTES, MAX_IMAGE_WIDTH } from '@/admin/contract'
import type { UploadedImage } from '@/admin/draft'
import { adminLabels } from '@/data/admin-ui'

/** Same budget as `npm run images`; lower qualities are tried until the file fits. */
const TARGET_BYTES = 200 * 1024
const QUALITIES = [0.85, 0.75, 0.65, 0.5]
/** JPEG has no transparency: transparent areas take the site background. */
const backgroundColor = () => getComputedStyle(document.documentElement).getPropertyValue('--color-void')

const toJpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => reject(reader.error ?? new Error('read failed'))
    reader.readAsDataURL(blob)
  })
}

async function drawScaled(file: File): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error(adminLabels.errors.imageType(file.name))
  })
  const canvas = document.createElement('canvas')
  canvas.width = Math.min(bitmap.width, MAX_IMAGE_WIDTH)
  canvas.height = Math.max(1, Math.round((bitmap.height * canvas.width) / bitmap.width))
  const context = canvas.getContext('2d')
  if (!context) throw new Error(adminLabels.errors.imageType(file.name))
  context.fillStyle = backgroundColor()
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas
}

/** Resizes and re-encodes in the browser, which also removes metadata such as the GPS position. */
export async function prepareImage(file: File): Promise<UploadedImage> {
  const canvas = await drawScaled(file)
  let blob: Blob | null = null
  for (const quality of QUALITIES) {
    blob = await toJpeg(canvas, quality)
    if (blob && blob.size <= TARGET_BYTES) break
  }
  if (!blob) throw new Error(adminLabels.errors.imageType(file.name))
  if (blob.size > MAX_IMAGE_BYTES) throw new Error(adminLabels.errors.imageSize(file.name))

  const data = await toBase64(blob)
  return { name: file.name, data, src: `data:image/jpeg;base64,${data}`, width: canvas.width, height: canvas.height }
}
