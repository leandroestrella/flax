/** Triggers a browser download of an in-memory blob — no existing file to link to. */
export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

/** Triggers a browser download of in-memory text. */
export function downloadTextFile(filename: string, content: string, mimeType = 'text/markdown'): void {
  downloadBlob(filename, new Blob([content], { type: mimeType }))
}
