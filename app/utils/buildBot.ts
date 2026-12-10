/**
 * Bot renderer for LPGen (Nuxt).
 *
 * Builds the lightweight bot variant from a theme's bot.html template.
 * The template itself is substituted with the generic buildTheme builder,
 * so every manifest token in it (title, canonical, images, buttons) is
 * resolved exactly like the human HTML. The {{bot_sections}} placeholder
 * is then filled from manifest field values: info, offers, article, faq,
 * games and reviews. Sections are discovered from the manifest's field
 * keys and labels, never from hardcoded theme copy, and a section whose
 * values are all empty is skipped.
 */
import {
  buildTheme,
  canonicalUrlFor,
  escapeHtml,
  fieldByKey,
  resolveImageValue,
  type BuildSettings,
  type PageState,
  type ReviewItem,
  type ThemeField,
  type ThemeManifest
} from './buildTheme.ts'
import { slugKeyword, spinTextSeeded } from './copyPool.ts'

function brandOf(manifest: ThemeManifest, pageState: PageState, settings: BuildSettings): string {
  const brandField = fieldByKey(manifest, 'brand')
  const raw = pageState.brand
  const value = typeof raw === 'string' && raw !== ''
    ? raw
    : (typeof brandField?.default === 'string' ? brandField.default : '')
  // Same seed as buildTheme, so the BOT brand matches the human and AMP pages.
  return spinTextSeeded(value, `${settings.slug}:brand`, slugKeyword(settings.slug))
}

function applyBrand(value: string, brand: string): string {
  // Same as buildTheme: replace the double form first, so {{brand}} in
  // a field value does not leave stray braces behind.
  return value.split('{{brand}}').join(brand).split('{brand}').join(brand)
}

/** Resolve one manifest field to its final display string. */
function fieldText(
  manifest: ThemeManifest,
  pageState: PageState,
  key: string,
  settings: BuildSettings,
  brand: string
): string {
  const field = fieldByKey(manifest, key)
  if (!field || field.type === 'reviews') {
    return ''
  }
  const raw = pageState[key]
  const hasValue = raw !== undefined && raw !== null && raw !== ''
  const value: unknown = hasValue ? raw : field.default
  if (field.key === 'canonical' && (value === undefined || value === null || value === '')) {
    return canonicalUrlFor(settings)
  }
  if (field.key === 'amphtml' && (value === undefined || value === null || value === '')) {
    return `${canonicalUrlFor(settings)}amp/`
  }
  if (field.key === 'h1' && (value === undefined || value === null || value === '')) {
    return fieldText(manifest, pageState, 'title', settings, brand)
  }
  if (value === undefined || value === null) {
    return ''
  }
  let text = String(value)
  // Same seeded spin as buildTheme, so the BOT copy matches LP and AMP.
  // Fields in one spin group share a seed, like title and H1 do.
  if (field.type === 'text' || field.type === 'textarea') {
    text = spinTextSeeded(text, `${settings.slug}:${field.spinGroup ?? key}`, slugKeyword(settings.slug))
  }
  text = applyBrand(text, brand)
  if (field.type === 'image') {
    text = resolveImageValue(text, settings.assetBase)
  }
  return text
}

/** Field keys matching a pattern, sorted by their trailing number. */
function numberedKeys(manifest: ThemeManifest, pattern: RegExp): string[] {
  return manifest.fields
    .map(field => field.key)
    .filter(key => pattern.test(key))
    .sort((a, b) => {
      const num = (key: string) => Number(key.match(/(\d+)(?!.*\d)/)?.[1] ?? 0)
      return num(a) - num(b)
    })
}

function renderInfo(manifest: ThemeManifest, pageState: PageState, settings: BuildSettings, brand: string): string {
  const title = fieldText(manifest, pageState, 'b_info_title', settings, brand)
  const rows = numberedKeys(manifest, /^b_info\d+_label$/).map((labelKey) => {
    const label = fieldText(manifest, pageState, labelKey, settings, brand)
    const value = fieldText(manifest, pageState, labelKey.replace(/_label$/, '_value'), settings, brand)
    return { label, value }
  }).filter(row => row.label !== '' || row.value !== '')
  if (rows.length === 0) {
    return ''
  }
  const body = rows.map(row => row.value !== ''
    ? `<tr><th>${escapeHtml(row.label)}</th><td>${escapeHtml(row.value)}</td></tr>`
    : `<tr><td colspan="2">${escapeHtml(row.label)}</td></tr>`).join('')
  return `<section id="info">${title !== '' ? `<h2>${escapeHtml(title)}</h2>` : ''}<table>${body}</table></section>`
}

function renderOffers(manifest: ThemeManifest, pageState: PageState, settings: BuildSettings, brand: string): string {
  const title = fieldText(manifest, pageState, 'b_offer_title', settings, brand)
  const items = numberedKeys(manifest, /^b_offer\d+$/)
    .map(key => fieldText(manifest, pageState, key, settings, brand))
    .filter(text => text !== '')
  if (items.length === 0) {
    return ''
  }
  const list = items.map(item => `<li>${escapeHtml(item)}</li>`).join('')
  return `<section id="pilihan">${title !== '' ? `<h2>${escapeHtml(title)}</h2>` : ''}<ul>${list}</ul></section>`
}

function renderArticle(manifest: ThemeManifest, pageState: PageState, settings: BuildSettings, brand: string): string {
  const title = fieldText(manifest, pageState, 'b_article_title', settings, brand)
  const headings = numberedKeys(manifest, /^b_art_h\d+$/)
    .map(key => fieldText(manifest, pageState, key, settings, brand))
    .filter(text => text !== '')
  if (title === '' && headings.length === 0) {
    return ''
  }
  const body = headings.map(heading => `<h3>${escapeHtml(heading)}</h3>`).join('')
  return `<section id="artikel">${title !== '' ? `<h2>${escapeHtml(title)}</h2>` : ''}${body}</section>`
}

// Game names live in the field label, e.g. "Gambar game AMP 1 (Zeus)".
function gameName(field: ThemeField, fallback: string): string {
  return field.label.match(/\(([^)]+)\)/)?.[1]?.trim() || fallback
}

function renderGames(manifest: ThemeManifest, pageState: PageState, settings: BuildSettings, brand: string): string {
  const keyword = slugKeyword(settings.slug)
  const games = numberedKeys(manifest, /^amp_game\d+_image$/).map((key, index) => {
    const field = fieldByKey(manifest, key)
    const src = fieldText(manifest, pageState, key, settings, brand)
    const name = field ? gameName(field, `Game ${index + 1}`) : `Game ${index + 1}`
    const alt = keyword && brand ? `${name} - ${keyword} di ${brand}` : name
    return { src, name, alt }
  }).filter(game => game.src !== '')
  if (games.length === 0) {
    return ''
  }
  const cards = games.map(game =>
    `<figure><img src="${escapeHtml(game.src)}" alt="${escapeHtml(game.alt)}"><figcaption>${escapeHtml(game.name)}</figcaption></figure>`).join('')
  return `<section id="permainan"><h2>Permainan Populer</h2><div class="games">${cards}</div></section>`
}

function reviewItems(manifest: ThemeManifest, pageState: PageState): ReviewItem[] {
  const field = manifest.fields.find(item => item.type === 'reviews')
  if (!field) {
    return []
  }
  const raw = pageState[field.key] ?? field.default
  if (Array.isArray(raw)) {
    return raw as ReviewItem[]
  }
  if (typeof raw === 'string') {
    try {
      const parsed: unknown = JSON.parse(raw)
      return Array.isArray(parsed) ? (parsed as ReviewItem[]) : []
    } catch {
      return []
    }
  }
  return []
}

function starsText(stars: number): string {
  const on = Math.max(0, Math.min(5, Math.round(stars)))
  return '★'.repeat(on) + '☆'.repeat(5 - on)
}

function renderReviews(manifest: ThemeManifest, pageState: PageState, settings: BuildSettings, brand: string): string {
  const items = reviewItems(manifest, pageState)
  if (items.length === 0) {
    return ''
  }
  const reviewsField = manifest.fields.find(item => item.type === 'reviews')
  const title = fieldText(manifest, pageState, 'b_review_title', settings, brand)
    || reviewsField?.label || ''
  const note = fieldText(manifest, pageState, 'b_review_note', settings, brand)
  const scoreValue = fieldText(manifest, pageState, 'b_score_value', settings, brand)
  const scoreLabel = fieldText(manifest, pageState, 'b_score_label', settings, brand)
  const score = scoreValue !== ''
    ? `<p>${escapeHtml(scoreLabel !== '' ? scoreLabel : 'Skor')}: ${escapeHtml(scoreValue)}</p>`
    : ''
  const cards = items.map((item, index) => {
    const name = escapeHtml(applyBrand(String(item.name ?? ''), brand))
    const role = escapeHtml(applyBrand(String(item.role ?? ''), brand))
    // Same seed per review as the human build, so the BOT quote matches
    // the LP quote on the same page.
    const quoteSeed = `${settings.slug}:${reviewsField?.spinGroup ?? reviewsField?.key ?? 'reviews'}:${index}`
    const quote = escapeHtml(applyBrand(spinTextSeeded(String(item.quote ?? ''), quoteSeed, slugKeyword(settings.slug)), brand))
    const date = escapeHtml(String(item.date ?? ''))
    const meta = [name, role, date].filter(part => part !== '').join(' — ')
    return `<blockquote><p>${quote}</p><footer>${meta} ${starsText(Number(item.stars ?? 5))}</footer></blockquote>`
  }).join('')
  return `<section id="ulasan">${title !== '' ? `<h2>${escapeHtml(title)}</h2>` : ''}`
    + `${note !== '' ? `<p>${escapeHtml(note)}</p>` : ''}${score}${cards}</section>`
}

function renderFaq(manifest: ThemeManifest, pageState: PageState, settings: BuildSettings, brand: string): string {
  const title = fieldText(manifest, pageState, 'faq_title', settings, brand)
  const items = numberedKeys(manifest, /^faq_q\d+$/).map((key) => {
    const question = fieldText(manifest, pageState, key, settings, brand)
    const answer = fieldText(manifest, pageState, key.replace(/^faq_q/, 'faq_a'), settings, brand)
    return { question, answer }
  }).filter(item => item.question !== '' || item.answer !== '')
  if (items.length === 0) {
    return ''
  }
  const body = items.map(item =>
    `${item.question !== '' ? `<h3>${escapeHtml(item.question)}</h3>` : ''}`
    + `${item.answer !== '' ? `<p>${escapeHtml(item.answer)}</p>` : ''}`).join('')
  return `<section id="faq">${title !== '' ? `<h2>${escapeHtml(title)}</h2>` : ''}${body}</section>`
}

function renderBotSections(manifest: ThemeManifest, pageState: PageState, settings: BuildSettings): string {
  const brand = brandOf(manifest, pageState, settings)
  return [
    renderInfo(manifest, pageState, settings, brand),
    renderOffers(manifest, pageState, settings, brand),
    renderArticle(manifest, pageState, settings, brand),
    renderFaq(manifest, pageState, settings, brand),
    renderGames(manifest, pageState, settings, brand),
    renderReviews(manifest, pageState, settings, brand)
  ].filter(section => section !== '').join('\n')
}

/**
 * Build the bot variant: substitute manifest tokens in the bot template
 * with the generic builder, then fill {{bot_sections}}.
 */
export function buildBot(
  templateText: string,
  manifest: ThemeManifest,
  pageState: PageState,
  settings: BuildSettings
): string {
  const sections = renderBotSections(manifest, pageState, settings)
  const out = buildTheme(templateText, manifest, pageState, settings)
  return out.split('{{bot_sections}}').join(sections)
}
