/**
 * Screenshots pasted, dropped or picked into the guided flow, readied to send
 * to a model: downscaled and re-encoded as JPEG in the browser first, so a
 * full-resolution retina capture doesn't turn into a request the backend (or
 * a provider's inline-image limit) refuses. Text in a form screenshot stays
 * readable well below the cap.
 */
import type { PromptImage } from '@/api/types'

export interface LocalImage {
  id: string
  name: string
  /** A data: URL for the thumbnail. */
  previewUrl: string
  image: PromptImage
}

const MAX_DIMENSION = 1800
const JPEG_QUALITY = 0.85

/** Reads an image file, scales it to fit MAX_DIMENSION and returns it base64-encoded. */
export async function readImageFile(file: File): Promise<LocalImage> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Could not read the image')
  // Screenshots with transparency would otherwise turn black as JPEG.
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY)
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    name: file.name || 'screenshot',
    previewUrl: dataUrl,
    image: { mimeType: 'image/jpeg', data: dataUrl.slice(dataUrl.indexOf(',') + 1) },
  }
}

/** The image files among a clipboard or drop's items. */
export function imageFilesFrom(list: FileList | DataTransferItemList | null | undefined): File[] {
  if (!list) return []
  const files: File[] = []
  for (const entry of Array.from(list as ArrayLike<File | DataTransferItem>)) {
    const file = entry instanceof File ? entry : entry.kind === 'file' ? entry.getAsFile() : null
    if (file && file.type.startsWith('image/')) files.push(file)
  }
  return files
}
