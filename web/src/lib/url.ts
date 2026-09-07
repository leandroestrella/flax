/**
 * URL helpers for values typed into the application record.
 *
 * Ported from `georgie`'s `catalog/validation.ts`: anything that ends up in an
 * `href` (or, later, an iframe `src`) goes through `isSafeHttpUrl` first, so a
 * `javascript:` or `data:` value pasted into the form renders as plain text
 * instead of becoming a link.
 */
export function isSafeHttpUrl(url: string): boolean {
  try {
    const scheme = new URL(url.trim()).protocol
    return scheme === 'http:' || scheme === 'https:'
  } catch {
    return false
  }
}

/** The host of a URL, for showing a link as `example.com` rather than in full. */
export function urlHost(url: string): string {
  try {
    return new URL(url.trim()).host.replace(/^www\./, '')
  } catch {
    return url
  }
}
