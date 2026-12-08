// Internal links for LPGen (Nuxt).
// Builds a "Halaman Terkait" block from the current page list and injects
// it before </body> in the built human HTML, BOT page, and AMP page.

import { applyBrand, escapeHtml } from './buildTheme.ts'
import { slugKeyword, spinTextSeeded } from './copyPool.ts'

export interface RelatedPage {
  slug: string
  title: string
  /** The target page's own brand. It resolves {brand} in the anchor title. */
  brand: string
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
 * human URLs (relative) and carries inline styles, since those pages have
 * no shared stylesheet for the block. The AMP variant links to the targets'
 * AMP URLs and has no inline style at all, since AMP forbids it. Its look
 * comes from the .lpgen-related rules in the AMP stylesheet.
 */
// The anchor shows the target page's own title. A spintax title spins
// with the same seed the target page build uses, so the anchor matches
// the page's own title. {brand} resolves to the target's brand, and a
// leftover {keyword} to the target slug as words.
function resolveLabel(target: RelatedPage): string {
  const keyword = slugKeyword(target.slug)
  const spun = spinTextSeeded(target.title || target.slug, `${target.slug}:title`, keyword)
  return applyBrand(spun, target.brand ?? '')
}

export function renderRelatedBlock(targets: RelatedPage[], amp: boolean): string {
  if (targets.length === 0) {
    return ''
  }
  const items = targets.map((target) => {
    const href = amp ? target.ampUrl : `/${target.slug}/`
    const label = escapeHtml(resolveLabel(target))
    const link = amp
      ? `<a href="${escapeHtml(href)}">${label}</a>`
      : `<a style="display:block;padding:6px 0;color:#f8ad17;text-decoration:none;" href="${escapeHtml(href)}">${label}</a>`
    return `<li>${link}</li>`
  }).join('')
  if (amp) {
    return `<nav class="lpgen-related" data-lpgen-related="${RELATED_BLOCK_MARKER}"><h2>Halaman Terkait</h2><ul>${items}</ul></nav>`
  }
  return `<nav class="lpgen-related" data-lpgen-related="${RELATED_BLOCK_MARKER}" style="box-sizing:border-box;max-width:900px;width:calc(100% - 20px);margin:24px auto;padding:16px 20px;background:#111111;border:1px solid #333333;border-top:3px solid #f8ad17;border-radius:8px;"><h2 style="margin:0 0 12px;font-size:1.1rem;font-weight:700;color:#f8ad17;">Halaman Terkait</h2><ul style="margin:0;padding:0;list-style:none;">${items}</ul></nav>`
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
