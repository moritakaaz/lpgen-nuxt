// Internal links for LPGen (Nuxt).
// Builds a "Halaman Terkait" block from the current page list and injects
// it before </body> in the built human HTML, BOT page, and AMP page.

import { escapeHtml } from './buildTheme.ts'

export interface RelatedPage {
  slug: string
  title: string
  /** AMP URL of the page, used when the block goes into an AMP document. */
  ampUrl: string
}

export const RELATED_BLOCK_MARKER = 'lpgen-related-links'

/**
 * Circular neighbor pick: page i links to pages i+1..i+count (mod N), so
 * every page gets linked from `count` others and none is left out.
 */
export function pickRelatedPages(pages: RelatedPage[], currentIndex: number, count: number): RelatedPage[] {
  const total = pages.length
  if (total <= 1 || count <= 0) {
    return []
  }
  const max = Math.min(count, total - 1)
  const out: RelatedPage[] = []
  for (let n = 1; n <= max; n++) {
    const target = pages[(currentIndex + n) % total]
    if (target) {
      out.push(target)
    }
  }
  return out
}

/**
 * The related-pages block. The human and BOT variant links to the targets'
 * human URLs (relative); the AMP variant links to the targets' AMP URLs.
 */
export function renderRelatedBlock(targets: RelatedPage[], amp: boolean): string {
  if (targets.length === 0) {
    return ''
  }
  const items = targets.map((target) => {
    const href = amp ? target.ampUrl : `/${target.slug}/`
    const label = escapeHtml(target.title || target.slug)
    return `<li><a href="${escapeHtml(href)}">${label}</a></li>`
  }).join('')
  return `<nav class="lpgen-related" data-lpgen-related="${RELATED_BLOCK_MARKER}"><h2>Halaman Terkait</h2><ul>${items}</ul></nav>`
}

/**
 * Insert the block before the last </body>; append at the end when the
 * document has no body tag. Never injects twice.
 */
export function injectRelatedLinks(html: string, block: string): string {
  if (!block || html.includes(RELATED_BLOCK_MARKER)) {
    return html
  }
  const pattern = /<\/body\s*>/gi
  let last: RegExpExecArray | null = null
  let found: RegExpExecArray | null
  while ((found = pattern.exec(html)) !== null) {
    last = found
  }
  if (!last) {
    return `${html}${block}`
  }
  return `${html.slice(0, last.index)}${block}${html.slice(last.index)}`
}
