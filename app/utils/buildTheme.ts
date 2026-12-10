/**
 * Generic manifest-driven theme builder for LPGen (Nuxt).
 *
 * The builder knows NOTHING about any specific theme. It iterates the
 * manifest's declared field list and substitutes ONLY those exact tokens
 * (plus the two generic LPGen settings tokens {{domain_tujuan}} and
 * {{canonical_url}}). Anything else that looks like {{...}} in the template
 * — e.g. the original Samsung Angular-style bindings such as {{item.name}}
 * or {{ai:nav_footer3}} — is original template content and is left alone.
 *
 * Image-type fields whose value is a bare filename (no scheme, no leading
 * slash) are resolved against the theme's asset base, because the templates
 * use those tokens as bare `src="{{hero_image_url}}"` values.
 */

import { slugKeyword, spinTextSeeded } from './copyPool.ts'

export interface ThemeField {
  key: string
  label: string
  token: string
  type: string
  default?: unknown
  hint?: string
  options?: Array<{ label: string, value: string }>
  // Fields in one spin group share a seed, so one concept spins once:
  // title and H1 stay identical, FAQ question and answer stay paired.
  spinGroup?: string
}

export interface ThemePopup {
  type?: string
  id?: string
  close_function?: string
  show_delay_ms?: number
  banner_token?: string
  banner_alt?: string
  buttons?: string[]
  title_token?: string
}

export interface ThemeManifest {
  name: string
  slug: string
  version?: number
  source?: string
  popup?: ThemePopup
  hero?: { slot?: string, token?: string, default?: string, file?: string }
  asset_base?: string
  defaults?: { title?: string, meta_description?: string }
  fields: ThemeField[]
}

export interface ReviewItem {
  name: string
  role: string
  quote: string
  date: string
  stars: number
}

// One FAQ pair: question and answer spin with the same seed, so the
// answer always matches its question.
export interface FaqItem {
  q: string
  a: string
}

/** Values the editor holds for one page: manifest field key -> value. */
export type PageState = Record<string, unknown>

export interface BuildSettings {
  /** e.g. https://brandkamu.id */
  domainDasar: string
  /** e.g. https://tujuan.example (bare, no trailing slash) */
  domainTujuan: string
  /** e.g. toto-4d */
  slug: string
  /**
   * Path the template's {{asset_base}} resolves to, WITH trailing slash.
   * Preview: `/themes/<slug>/assets/` — Download: `assets/`.
   */
  assetBase: string
  /** AMP folder under the page slug, e.g. `amp`. Defaults to `amp`. */
  ampPath?: string
}

/** AMP path for one page, from its manifest `amp_path` value. */
export function ampPathFor(state: PageState): string {
  const raw = typeof state.amp_path === 'string' ? state.amp_path.trim().replace(/^\/+|\/+$/g, '') : ''
  return raw && !raw.includes('..') ? raw : 'amp'
}

/** e.g. https://brandkamu.id + toto-4d + amp -> https://brandkamu.id/toto-4d/amp/ */
export function ampUrlFor(settings: BuildSettings): string {
  return `${canonicalUrlFor(settings)}${trimSlashes(settings.ampPath || 'amp')}/`
}

/** The page's AMP URL: its custom `amphtml` value when set, else the AMP path default. A custom value only counts when it is usable as a link: a same-domain path or an absolute URL. A bare word (for example a slug left in the field) is not a URL, so it falls back to the AMP path default, matching ampPlacementFor. */
export function resolveAmpUrl(state: PageState, settings: BuildSettings): string {
  const custom = typeof state.amphtml === 'string' ? state.amphtml.trim() : ''
  if (custom.startsWith('/') || /^https?:\/\//i.test(custom)) {
    return custom
  }
  return ampUrlFor(settings)
}

export interface AmpPlacement {
  /** Directory of the AMP file inside outputs/, e.g. `memek` or `toto-4d/amp`. */
  dir: string
  /** Redirect target for the .htaccess mobile rule: a URL path like `/memek/`, or the full URL when the AMP lives on another domain. */
  target: string
  /** True when the AMP URL points to a different domain, so the file cannot be placed at that URL in this ZIP. */
  external: boolean
}

// Where the page's AMP file goes inside outputs/, derived from the resolved
// AMP URL. A custom same-domain AMP URL (absolute or root-relative) places
// the file at that URL's path, e.g. https://domain.com/memek/ -> outputs/memek/.
// A different-domain URL keeps the under-slug placement; no custom value
// keeps the default under-slug placement.
export function ampPlacementFor(state: PageState, settings: BuildSettings): AmpPlacement {
  const slug = trimSlashes(settings.slug)
  const underSlug = `${slug}/${ampPathFor(state)}`
  const fallback: AmpPlacement = { dir: underSlug, target: `/${underSlug}/`, external: false }
  const custom = typeof state.amphtml === 'string' ? state.amphtml.trim() : ''
  if (!custom) {
    return fallback
  }
  let path: string
  if (custom.startsWith('/')) {
    path = custom.split(/[?#]/)[0] ?? ''
  } else if (/^https?:\/\//i.test(custom)) {
    const url = tryParseUrl(custom)
    const base = tryParseUrl(settings.domainDasar)
    if (!url || !base) {
      return fallback
    }
    if (url.hostname !== base.hostname) {
      return { ...fallback, target: custom, external: true }
    }
    path = url.pathname
  } else {
    return fallback
  }
  const segments = path.split('/').filter(s => s !== '' && s !== '.')
  if (segments.length === 0 || segments.some(s => s === '..')) {
    return fallback
  }
  const last = segments[segments.length - 1]
  if (last === 'index.html' || last === 'index.htm') {
    segments.pop()
  }
  if (segments.length === 0) {
    return fallback
  }
  const dir = segments.join('/')
  if (dir === slug) {
    return fallback
  }
  return { dir, target: `/${dir}/`, external: false }
}

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, '')
}

function tryParseUrl(value: string): URL | null {
  try {
    return new URL(value)
  } catch {
    return null
  }
}

function trimSlashes(value: string): string {
  return value.replace(/^\/+|\/+$/g, '')
}

/** e.g. https://brandkamu.id + toto-4d -> https://brandkamu.id/toto-4d/ */
export function canonicalUrlFor(settings: BuildSettings): string {
  return `${trimTrailingSlash(settings.domainDasar)}/${trimSlashes(settings.slug)}/`
}

/** Asset base for a built page. The browser resolves relative asset URLs
 * against the clean page URL, so the climb uses the URL depth only. The
 * folder is where the assets live on the server, so it is appended after
 * the climb. No folder means the assets sit at the domain root. */
export function assetBaseFor(urlDepth: number, folder: string): string {
  const clean = folder.replace(/^\/+|\/+$/g, '')
  const target = clean ? `${clean}/assets/` : 'assets/'
  return `${'../'.repeat(Math.max(1, urlDepth))}${target}`
}

export function fieldByKey(manifest: ThemeManifest, key: string): ThemeField | undefined {
  return manifest.fields.find(field => field.key === key)
}

function deepClone<T>(value: T): T {
  return value === undefined ? value : JSON.parse(JSON.stringify(value)) as T
}

/** Fresh page state from the manifest defaults (deep-cloned, so edits never mutate the manifest). */
export function defaultPageState(manifest: ThemeManifest): PageState {
  const state: PageState = {}
  for (const field of manifest.fields) {
    if (field.default !== undefined) {
      state[field.key] = deepClone(field.default)
    }
  }
  return state
}

/** Overlay a sparse state on the manifest defaults, so a page built from
 * a partial state (Array, sitemap import) still gets every default. Keys
 * present in the overlay win; missing keys keep their default. */
export function mergePageState(manifest: ThemeManifest, overrides: Partial<PageState>): PageState {
  const state = defaultPageState(manifest)
  for (const [key, value] of Object.entries(overrides)) {
    if (value !== undefined) {
      state[key] = deepClone(value)
    }
  }
  return state
}

/** The theme slug for one page. A stored theme wins when it names a known
 * theme; a page from an old draft (no stored theme) falls back to the
 * draft's global theme, then to the first known theme. */
export function resolvePageThemeSlug(entryTheme: unknown, fallbackTheme: string, validSlugs: string[]): string {
  if (typeof entryTheme === 'string' && validSlugs.includes(entryTheme)) {
    return entryTheme
  }
  if (validSlugs.includes(fallbackTheme)) {
    return fallbackTheme
  }
  return validSlugs[0] ?? ''
}

export function applyBrand(value: string, brand: string): string {
  // A field value can carry the brand as {{brand}} (the template form)
  // or {brand} (the pool form). Replace the double form first: a plain
  // {brand} split on {{brand}} would leave stray braces behind.
  return value.split('{{brand}}').join(brand).split('{brand}').join(brand)
}

function isAbsoluteUrl(value: string): boolean {
  return /^(https?:)?\/\/|^data:|^#/.test(value) || value.startsWith('/')
}

/** Bare filenames resolve against the asset base; absolute/remote URLs pass through. */
export function resolveImageValue(value: string, assetBase: string): string {
  if (!value || isAbsoluteUrl(value)) {
    return value
  }
  const base = assetBase.endsWith('/') ? assetBase : `${assetBase}/`
  return `${base}${value}`
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return parts.slice(0, 2).map(part => part[0]!.toUpperCase()).join('') || '?'
}

function starsHtml(stars: number): string {
  const on = Math.max(0, Math.min(5, Math.round(stars)))
  const onStars = '★'.repeat(on)
  const offStars = '☆'.repeat(5 - on)
  return `<span class="dwtm-on">${onStars}</span><span class="dwtm-off">${offStars}</span>`
}

/**
 * Render the reviews array into the template's own `.dwtm__track` marquee
 * markup (`.dwtm-b` cards). The set is duplicated once so the CSS
 * `translate3d(-50%)` loop is seamless.
 */
export function renderReviews(items: ReviewItem[], brand: string, seedBase: string, keyword: string): string {
  if (!Array.isArray(items) || items.length === 0) {
    return ''
  }
  const cards = items.map((item, index) => {
    const name = escapeHtml(applyBrand(String(item.name ?? ''), brand))
    const role = escapeHtml(applyBrand(String(item.role ?? ''), brand))
    const quote = escapeHtml(applyBrand(spinTextSeeded(String(item.quote ?? ''), `${seedBase}:${index}`, keyword), brand))
    const date = escapeHtml(String(item.date ?? ''))
    return `<figure class="dwtm-b"><blockquote class="dwtm-b__bubble">${quote}</blockquote>`
      + `<figcaption class="dwtm-b__foot"><span class="dwtm-b__avatar">${escapeHtml(initials(item.name ?? ''))}</span>`
      + `<span class="dwtm-b__ident"><span class="dwtm-b__name">${name}<span class="dwtm-b__check">✓</span></span>`
      + `<span class="dwtm-b__sub"><span>${role}</span><i></i><span>${date}</span></span></span>`
      + `<span class="dwtm-b__stars">${starsHtml(Number(item.stars ?? 5))}</span></figcaption></figure>`
  }).join('')
  return `<div class="dwtm__track">${cards}${cards}</div>`
}

/**
 * Render FAQ pairs as one FAQPage JSON-LD object. Question and answer of
 * one pair share a seed, so variant N of the answer matches variant N of
 * the question. JSON.stringify escapes the spun text, so quotes and
 * backslashes in a variant cannot break the script block.
 */
export function renderFaqJsonLd(items: FaqItem[], brand: string, seedBase: string, keyword: string, canonical: string): string {
  if (!Array.isArray(items) || items.length === 0) {
    return ''
  }
  const mainEntity = items.map((item, index) => {
    const seed = `${seedBase}:${index}`
    const q = applyBrand(spinTextSeeded(String(item.q ?? ''), seed, keyword), brand)
    const a = applyBrand(spinTextSeeded(String(item.a ?? ''), seed, keyword), brand)
    return { '@type': 'Question', 'name': q, 'acceptedAnswer': { '@type': 'Answer', 'text': a } }
  })
  // The token sits indented inside the @graph array, so indent every
  // line after the first by 4 spaces to match the surrounding block.
  return JSON.stringify({ '@type': 'FAQPage', '@id': canonical, mainEntity }, null, 2)
    .split('\n').join('\n    ')
}

/** Resolve one manifest field to its final string for substitution. */
function resolveFieldValue(
  field: ThemeField,
  pageState: PageState,
  brand: string,
  settings: BuildSettings,
  resolved: Map<string, string>,
  keyword: string
): string {
  // asset_base is a settings token, not a page value.
  if (field.key === 'asset_base') {
    return settings.assetBase
  }

  const raw = pageState[field.key]
  const hasValue = raw !== undefined && raw !== null && raw !== ''
  const value: unknown = hasValue ? raw : field.default

  // Standard LPGen fallbacks for the canonical / AMP link fields.
  if (field.key === 'canonical' && (value === undefined || value === null || value === '')) {
    return canonicalUrlFor(settings)
  }
  // The amphtml href shares resolveAmpUrl with the sitemap, so a bare
  // word in the field and the AMP file placement never disagree.
  if (field.key === 'amphtml') {
    return applyBrand(resolveAmpUrl(pageState, settings), brand)
  }
  // An empty H1 falls back to the page title (per the manifest hint).
  if (field.key === 'h1' && (value === undefined || value === null || value === '')) {
    const title = resolved.get('title')
    if (title) {
      return title
    }
  }

  if (value === undefined || value === null) {
    return ''
  }
  if (field.type === 'reviews') {
    const items = typeof value === 'string'
      ? (safeParseJsonArray<ReviewItem>(value) ?? [])
      : (value as ReviewItem[])
    return renderReviews(items, brand, `${settings.slug}:${field.spinGroup ?? field.key}`, keyword)
  }
  if (field.type === 'faq') {
    const items = typeof value === 'string'
      ? (safeParseJsonArray<FaqItem>(value) ?? [])
      : (value as FaqItem[])
    const canonical = resolved.get('canonical') ?? canonicalUrlFor(settings)
    return renderFaqJsonLd(items, brand, `${settings.slug}:${field.spinGroup ?? field.key}`, keyword, canonical)
  }
  if (typeof value !== 'string') {
    return String(value)
  }
  let text = value
  // A text field typed with {a|b|c} spins once per page, seeded by the
  // page slug and the field's spin group (or its key when it has none),
  // so LP, AMP, and BOT all pick the same option, and fields in one
  // group (title and H1) spin to the same value.
  if (field.type === 'text' || field.type === 'textarea') {
    text = spinTextSeeded(text, `${settings.slug}:${field.spinGroup ?? field.key}`, keyword)
  }
  text = applyBrand(text, brand)
  if (field.type === 'image') {
    text = resolveImageValue(text, settings.assetBase)
  }
  return text
}

function safeParseJsonArray<T>(text: string): T[] | null {
  try {
    const parsed: unknown = JSON.parse(text)
    return Array.isArray(parsed) ? (parsed as T[]) : null
  } catch {
    return null
  }
}

/**
 * Build one HTML document from a template + manifest + page state.
 * Only the manifest's declared tokens are substituted, by exact-token
 * match; every other {{...}} in the template is preserved verbatim.
 */
export function buildTheme(
  templateText: string,
  manifest: ThemeManifest,
  pageState: PageState,
  settings: BuildSettings
): string {
  const brandField = fieldByKey(manifest, 'brand')
  const brandRaw = pageState.brand
  const brandDefault = typeof brandField?.default === 'string' ? brandField.default : ''
  const keyword = slugKeyword(settings.slug)
  const brand = spinTextSeeded(
    typeof brandRaw === 'string' && brandRaw !== '' ? brandRaw : brandDefault,
    `${settings.slug}:brand`,
    keyword
  )

  const resolved = new Map<string, string>()
  for (const field of manifest.fields) {
    resolved.set(field.key, resolveFieldValue(field, pageState, brand, settings, resolved, keyword))
  }

  let out = templateText
  // A field value can carry a nested token (an article paragraph links
  // with {{canonical}}), so repeat the pass until no manifest token is
  // left. Three passes cap the loop; one pass covers the plain case.
  for (let pass = 0; pass < 3; pass++) {
    let replaced = false
    for (const field of manifest.fields) {
      if (out.includes(field.token)) {
        out = out.split(field.token).join(resolved.get(field.key) ?? '')
        replaced = true
      }
    }
    if (!replaced) {
      break
    }
  }

  // If the manifest declares a gtag_id field and it resolves empty, the
  // <amp-analytics> block must not ship (an empty ID is worse than none).
  // Themes without a gtag_id field are untouched.
  if (resolved.get('gtag_id') === '') {
    out = out.replace(/<amp-analytics\b[^>]*>[\s\S]*?<\/amp-analytics>/g, '')
  }

  // Generic LPGen settings tokens (not per-theme fields).
  const canonicalUrl = canonicalUrlFor(settings)
  out = out.split('{{domain_tujuan}}').join(trimTrailingSlash(settings.domainTujuan))
  out = out.split('{{canonical_url}}').join(canonicalUrl)
  out = out.split('{{keyword}}').join(keyword)
  // An AMP description paragraph with no description value (or a theme
  // that declares no description field at all) leaves an empty paragraph
  // or the unresolved token behind; drop it instead of shipping it.
  out = out.replace(/<p\b[^>]*\blpgen-desc\b[^>]*>(?:\s*|\{\{description\}\})<\/p>/gi, '')
  return out
}

/** Manifest tokens still present in built HTML (should be empty). */
export function findUnresolvedManifestTokens(html: string, manifest: ThemeManifest): string[] {
  return manifest.fields
    .map(field => field.token)
    .filter(token => html.includes(token))
}

const SHARED_AMP_ACCENT = '#ff174b'

// Lighten a #rrggbb hex toward white by a factor.
export function lightenHex(hex: string, factor = 0.25): string {
  const match = /^#([0-9a-fA-F]{6})$/.exec(hex)
  if (!match) {
    return SHARED_AMP_ACCENT
  }
  const num = Number.parseInt(match[1]!, 16)
  const r = Math.round(((num >> 16) & 0xff) + (255 - ((num >> 16) & 0xff)) * factor)
  const g = Math.round(((num >> 8) & 0xff) + (255 - ((num >> 8) & 0xff)) * factor)
  const b = Math.round((num & 0xff) + (255 - (num & 0xff)) * factor)
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`
}

// The "r,g,b" channels of a #rrggbb hex, for rgba() tints.
export function hexToRgb(hex: string): string {
  const match = /^#([0-9a-fA-F]{6})$/.exec(hex)
  if (!match) {
    return '255,23,75'
  }
  const num = Number.parseInt(match[1]!, 16)
  return `${(num >> 16) & 0xff},${(num >> 8) & 0xff},${num & 0xff}`
}

// Darken a #rrggbb hex by a factor. The default factor keeps the red
// default close to the old hardcoded gradient ends.
export function darkenHex(hex: string, factor = 0.45): string {
  const match = /^#([0-9a-fA-F]{6})$/.exec(hex)
  if (!match) {
    return SHARED_AMP_ACCENT
  }
  const num = Number.parseInt(match[1]!, 16)
  const r = Math.round(((num >> 16) & 0xff) * factor)
  const g = Math.round(((num >> 8) & 0xff) * factor)
  const b = Math.round((num & 0xff) * factor)
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`
}

// The accent for the shared AMP: the page's amp_accent field when set to
// a hex color, else the manifest default, else the red fallback.
function sharedAmpAccent(manifest: ThemeManifest, pageState: PageState): string {
  const field = fieldByKey(manifest, 'amp_accent')
  const raw = pageState['amp_accent']
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw)) {
    return raw
  }
  if (typeof field?.default === 'string' && /^#[0-9a-fA-F]{6}$/.test(field.default)) {
    return field.default
  }
  return SHARED_AMP_ACCENT
}

/** Game images a theme declares for AMP, in numeric order (amp_game1_image, ...). */
function ampGameFields(manifest: ThemeManifest): { key: string, label: string, index: number }[] {
  return manifest.fields
    .map((field) => {
      const match = /^amp_game(\d+)_image$/.exec(field.key)
      return match ? { key: field.key, label: field.label ?? '', index: Number(match[1]) } : null
    })
    .filter((entry): entry is { key: string, label: string, index: number } => entry !== null)
    .sort((a, b) => a.index - b.index)
}

/** Game name from the field label ("Gambar game AMP 1 (Zeus)" -> "Zeus"). */
function gameNameFromLabel(label: string, index: number): string {
  const match = label.match(/\(([^)]+)\)/)
  return match ? (match[1] ?? `Game ${index}`) : `Game ${index}`
}

/** The game grid section for the shared AMP, or '' when the theme declares no game images. */
function renderAmpGameGrid(manifest: ThemeManifest, pageState: PageState, settings: BuildSettings): string {
  const brandField = fieldByKey(manifest, 'brand')
  const brandRaw = pageState.brand
  const brand = typeof brandRaw === 'string' && brandRaw !== ''
    ? brandRaw
    : (typeof brandField?.default === 'string' ? brandField.default : '')
  const tujuan = trimTrailingSlash(settings.domainTujuan)
  const keyword = slugKeyword(settings.slug)
  const cards: string[] = []
  for (const game of ampGameFields(manifest)) {
    const field = fieldByKey(manifest, game.key)
    const raw = pageState[game.key]
    const value = raw !== undefined && raw !== null && raw !== '' ? raw : field?.default
    if (typeof value !== 'string' || value === '') {
      continue
    }
    const src = resolveImageValue(applyBrand(value, brand), settings.assetBase)
    const name = gameNameFromLabel(game.label, game.index)
    const alt = keyword && brand
      ? escapeHtml(`${name} - ${keyword} di ${brand}`)
      : escapeHtml(name)
    cards.push(`<a href="${tujuan}" rel="nofollow" class="game-card"><amp-img src="${src}" width="472" height="400" layout="responsive" object-fit="cover" object-position="center" alt="${alt}"></amp-img></a>`)
  }
  if (cards.length === 0) {
    return ''
  }
  return `<div class="game-section"><div class="game-section-title">Game Populer Pilihan</div><div class="game-grid">${cards.join('')}</div></div>`
}

// The shared AMP hero image: the theme's popup banner (square) when it
// declares one, else the hero image. Resolved like an image field.
function sharedAmpHeroImage(manifest: ThemeManifest, pageState: PageState, settings: BuildSettings): string {
  const field = fieldByKey(manifest, 'popup_banner_image_url') ?? fieldByKey(manifest, 'hero_image_url')
  if (!field) {
    return ''
  }
  const raw = pageState[field.key]
  const value = raw !== undefined && raw !== null && raw !== '' ? raw : field.default
  if (value === undefined || value === null || value === '') {
    return ''
  }
  const brandField = fieldByKey(manifest, 'brand')
  const brandRaw = pageState.brand
  const brandDefault = typeof brandField?.default === 'string' ? brandField.default : ''
  const keyword = slugKeyword(settings.slug)
  const brand = spinTextSeeded(
    typeof brandRaw === 'string' && brandRaw !== '' ? brandRaw : brandDefault,
    `${settings.slug}:brand`,
    keyword
  )
  const text = typeof value === 'string' ? value : String(value)
  return resolveImageValue(applyBrand(text, brand), settings.assetBase)
}

/**
 * Build the SHARED AMP fallback: same generic builder, plus the game grid
 * generated from the theme's amp_game*_image fields, the accent color
 * (manifest `amp_accent` when declared, red otherwise; the gradient end
 * is the same accent darkened, the section header uses a darker stop, the
 * register border a lightened stop, all red tints the accent's rgb, and
 * the page backgrounds very dark tints of the accent), and the analytics
 * block removed when the theme has no gtag_id field.
 */
export function buildSharedAmp(
  sharedAmpTemplate: string,
  manifest: ThemeManifest,
  pageState: PageState,
  settings: BuildSettings
): string {
  let out = buildTheme(sharedAmpTemplate, manifest, pageState, settings)
  out = out.split('{{amp_game_grid}}').join(renderAmpGameGrid(manifest, pageState, settings))
  out = out.split('{{amp_hero_image_url}}').join(sharedAmpHeroImage(manifest, pageState, settings))
  const accent = sharedAmpAccent(manifest, pageState)
  out = out.split('{{amp_accent}}').join(accent)
  out = out.split('{{amp_accent_dark}}').join(darkenHex(accent))
  out = out.split('{{amp_accent_darker}}').join(darkenHex(accent, 0.28))
  out = out.split('{{amp_accent_light}}').join(lightenHex(accent))
  out = out.split('{{amp_accent_rgb}}').join(hexToRgb(accent))
  out = out.split('{{amp_base}}').join(darkenHex(accent, 0.05))
  out = out.split('{{amp_base_card}}').join(darkenHex(accent, 0.08))
  out = out.split('{{amp_base_soft}}').join(darkenHex(accent, 0.12))
  out = out.split('{{amp_base_glow}}').join(darkenHex(accent, 0.16))
  out = out.split('{{amp_base_deep}}').join(darkenHex(accent, 0.02))
  out = out.split('{{amp_base_rgb}}').join(hexToRgb(darkenHex(accent, 0.05)))
  if (out.includes('{{gtag_id}}')) {
    out = out.replace(/<amp-analytics\b[^>]*>[\s\S]*?<\/amp-analytics>/g, '')
  }
  return out
}

/** All {{...}} bindings left in built HTML, grouped by token (for reporting). */
export function findRemainingBindings(html: string): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const match of html.matchAll(/\{\{([^{}]+)\}\}/g)) {
    const token = match[1] ?? ''
    counts[token] = (counts[token] ?? 0) + 1
  }
  return counts
}
