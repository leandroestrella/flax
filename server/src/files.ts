/**
 * The files kept on the app's own host — application records, cover letters,
 * the profile, evidence, voice and CVs — behind a small PHP endpoint
 * (cpanel/files.php) that trusts only this backend, through a shared secret.
 * None of them goes into the database or the sheet: they pass through here.
 */
import { ApiError } from '@lndrstrll/pomuku-server'

export interface FileHost {
  endpoint?: string
  secret?: string
  /** A folder every path is put under, so a development copy never touches the real files. */
  folder?: string
}

/**
 * A name a web server could act on rather than keep: a dot-file (`.htaccess`
 * would open the folder to anyone) or a script, also with another ending after
 * it (`cv.php.pdf`), which some servers run all the same.
 */
const ACTIVE_NAME = /^\.|\.(php\d*|phtml|phar|pht|phps|cgi|pl|py|rb|sh|shtml|asp|aspx|jsp|ini)(\.|$)/i

/** Relative, no `..`, plain characters only, nothing the host might run. The host checks again on its own. */
export function isValidPath(path: unknown): path is string {
  return typeof path === 'string' && path.length <= 255 && /^[A-Za-z0-9._/-]+$/.test(path)
    && path.split('/').every((segment) => segment !== '' && !segment.includes('..') && !ACTIVE_NAME.test(segment))
}

async function ask(host: FileHost, action: 'read' | 'write' | 'delete', path: unknown, request: typeof fetch, content?: string) {
  if (!host.endpoint || !host.secret) throw new ApiError(503, 'file storage is not configured (FILES_URL / FILES_SECRET)')
  if (!isValidPath(path)) throw new ApiError(422, `invalid file path: ${String(path)}`)
  const form = new FormData()
  form.set('action', action)
  form.set('path', host.folder ? `${host.folder}/${path}` : path)
  if (content !== undefined) form.set('content', content)
  const sent = await request(host.endpoint, { method: 'POST', headers: { 'X-Upload-Secret': host.secret }, body: form }).catch(() => null)
  const answer = (await sent?.json().catch(() => null)) as { ok?: boolean; content?: string; error?: string } | null
  if (sent?.status === 404 && answer?.error === 'not found') throw new ApiError(404, 'file not found')
  if (!sent?.ok || !answer?.ok) throw new ApiError(502, `the file host refused it: ${answer?.error ?? `HTTP ${sent?.status ?? '?'}`}`)
  return answer
}

/** A file's content, in base64. */
export const readFile = async (host: FileHost, path: unknown, request: typeof fetch) => (await ask(host, 'read', path, request)).content ?? ''

/** Writes a file whole, from base64; its folders are made as needed. */
export async function writeFile(host: FileHost, path: unknown, content: unknown, request: typeof fetch): Promise<void> {
  // An empty text is a file too: clearing the voice or a CV is a save like any other.
  if (typeof content !== 'string') throw new ApiError(422, 'content is required')
  await ask(host, 'write', path, request, content)
}

/** Deletes a file; one that's already gone is no error. */
export const deleteFile = async (host: FileHost, path: unknown, request: typeof fetch) => void (await ask(host, 'delete', path, request))
