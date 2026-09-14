/**
 * A text box that also takes screenshots: pasted from the clipboard, dropped
 * on it, or picked from disk, shown as removable thumbnails underneath.
 */
import { useRef, useState, type ClipboardEvent, type DragEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ImagePlusIcon, XIcon } from 'lucide-react'
import { imageFilesFrom, readImageFile, type LocalImage } from '@/lib/images'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cn } from 'cn'

const MAX_IMAGES = 8

interface Props {
  text: string
  onTextChange: (text: string) => void
  images: LocalImage[]
  onImagesChange: (images: LocalImage[]) => void
  placeholder: string
}

export function TextAndImagesInput({ text, onTextChange, images, onImagesChange, placeholder }: Props) {
  const { t } = useTranslation()
  const fileInput = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function addFiles(files: File[]) {
    if (files.length === 0) return
    setError(null)
    try {
      const room = Math.max(0, MAX_IMAGES - images.length)
      const read = await Promise.all(files.slice(0, room).map(readImageFile))
      onImagesChange([...images, ...read])
      if (files.length > room) setError(t('guided.questions.tooManyImages', { count: MAX_IMAGES }))
    } catch (err) {
      setError(String(err))
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const files = imageFilesFrom(event.clipboardData.items)
    if (files.length === 0) return
    // A screenshot paste has no text worth keeping; a mixed paste keeps its text.
    if (!event.clipboardData.getData('text')) event.preventDefault()
    void addFiles(files)
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    const files = imageFilesFrom(event.dataTransfer.files)
    setDragging(false)
    if (files.length === 0) return
    event.preventDefault()
    void addFiles(files)
  }

  return (
    <div
      className={cn('flex flex-col gap-2 rounded-md', dragging && 'ring-2 ring-primary/50')}
      onDragOver={(e) => {
        if (Array.from(e.dataTransfer.types).includes('Files')) {
          e.preventDefault()
          setDragging(true)
        }
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
    >
      <Textarea value={text} onChange={(e) => onTextChange(e.target.value)} onPaste={handlePaste} placeholder={placeholder} className="min-h-28 text-sm" />
      <div className="flex flex-wrap items-center gap-2">
        {images.map((image) => (
          <div key={image.id} className="relative">
            <img src={image.previewUrl} alt={image.name} className="h-16 w-24 rounded border border-border object-cover object-top" />
            <button
              type="button"
              aria-label={t('guided.questions.removeImage')}
              onClick={() => onImagesChange(images.filter((i) => i.id !== image.id))}
              className="absolute -top-1.5 -right-1.5 rounded-full border border-border bg-background p-0.5 text-muted-foreground hover:text-foreground"
            >
              <XIcon className="size-3" />
            </button>
          </div>
        ))}
        <Button type="button" variant="ghost" size="sm" disabled={images.length >= MAX_IMAGES} onClick={() => fileInput.current?.click()}>
          <ImagePlusIcon />
          {t('guided.questions.addImages')}
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            void addFiles(imageFilesFrom(e.target.files))
            e.target.value = ''
          }}
        />
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  )
}
