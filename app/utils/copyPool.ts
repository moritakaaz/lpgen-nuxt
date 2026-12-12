// Copy pools for LPGen (Nuxt).
// One theme = one pool: each theme keeps its own title, meta description,
// and description pools under /pools/<theme>/, one variant per line, with
// spintax {a|b|c}. The brand pool is shared across themes. Images are
// manual, so there is no image pool.
// Each page created from the Array tab takes the next variant from every
// theme pool (one shared sequential index per theme, modulo the pool
// length) and spins it once. The spun values fill only fields the theme's
// manifest declares. The brand pool has its own shared index.

export type PoolKey = 'title' | 'meta' | 'description' | 'brand'

/** How the Array tab picks pool lines: in order, or shuffled. */
export type PoolOrder = 'sequential' | 'random'

/** How the Array tab picks the brand: dealt from the pool, or one typed brand. */
export type BrandMode = 'pool' | 'custom'

export const POOL_KEYS: PoolKey[] = ['title', 'meta', 'description', 'brand']

/** The pools that live per theme. Brand is shared, not per theme. */
export const THEME_POOL_KEYS: Array<'title' | 'meta' | 'description'> = ['title', 'meta', 'description']

export const BRAND_POOL_FILE = '/pools/210-brand.txt'

export const POOL_LABELS: Record<PoolKey, string> = {
  title: 'Judul',
  meta: 'Meta description',
  description: 'Deskripsi',
  brand: 'Brand'
}

/** One theme's pool files: /pools/<theme>/<theme>-title.txt and friends. */
export function themePoolFile(themeSlug: string, key: 'title' | 'meta' | 'description'): string {
  const name = key === 'title' ? 'title' : key === 'meta' ? 'meta-description' : 'deskripsi'
  return `/pools/${themeSlug}/${themeSlug}-${name}.txt`
}

export interface ThemePoolSet {
  title: string[]
  meta: string[]
  description: string[]
}

export interface PoolSet extends ThemePoolSet {
  brand: string[]
}

/** One spun value per pool: the copy for a single generated page. */
export interface SpunPoolValues {
  title: string
  meta: string
  description: string
  brand: string
}

export function emptyThemePoolSet(): ThemePoolSet {
  return { title: [], meta: [], description: [] }
}

export function emptyPoolSet(): PoolSet {
  return { title: [], meta: [], description: [], brand: [] }
}

/** Split pool text into variants: strip a BOM, trim lines, skip empty lines. */
export function parsePoolText(text: string): string[] {
  const clean = text.replace(/^\uFEFF/, '')
  return clean.split(/\r?\n/).map(line => line.trim()).filter(line => line !== '')
}

/**
 * Spintax: {a|b|c} picks one option at random. The replace loops until no
 * group is left, so nested groups resolve innermost first. Ported from the
 * RANKORA generator spinText. Before spintax, every literal {keyword} is
 * replaced with the page keyword phrase, so pool lines can keep the Array
 * phrase in the spun copy. An empty keyword just drops the placeholder.
 */
export function spinText(text: string, keyword = ''): string {
  return spinWith(text, keyword, n => Math.floor(Math.random() * n))
}

/** FNV-1a hash of a string, as an unsigned 32-bit seed. */
export function hashSeed(text: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/** Deterministic PRNG (mulberry32) from a 32-bit seed. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Spintax with a deterministic seed: the same seed and text always pick
 * the same options, so LP, AMP, and BOT builds of one page agree. The
 * seed is usually `${slug}:${fieldKey}`.
 */
export function spinTextSeeded(text: string, seed: string, keyword = ''): string {
  const rand = seededRandom(hashSeed(seed))
  return spinWith(text, keyword, n => Math.floor(rand() * n))
}

function spinWith(text: string, keyword: string, pick: (count: number) => number): string {
  let prev = ''
  let out = text.split('{keyword}').join(keyword)
  while (prev !== out) {
    prev = out
    out = out.replace(/\{([^{}]*)\}/g, (match: string, group: string) => {
      // Only {a|b|c} groups spin. Single-brace placeholders like {brand}
      // and the inner braces of {{canonical}} stay untouched.
      if (!group.includes('|')) {
        return match
      }
      const options = group.split('|')
      return options[pick(options.length)] ?? ''
    })
  }
  return out
}

/** The page keyword from a slug: the last path segment, dashes as spaces. */
export function slugKeyword(slug: string): string {
  return slug.split('/').filter(Boolean).pop()?.replace(/-/g, ' ').replace(/\s+/g, ' ').trim() ?? ''
}

/** True when an unresolved spintax group is left (unbalanced braces stay as-is). */
export function hasUnresolvedSpintax(text: string): boolean {
  return /\{[^{}]*\}/.test(text)
}

/** Fetch one pool file and parse it. Empty on any fetch failure. */
export async function fetchPool(url: string): Promise<string[]> {
  try {
    const res = await fetch(url)
    if (!res.ok) {
      return []
    }
    return parsePoolText(await res.text())
  } catch {
    return []
  }
}

/**
 * Fetch one theme's three pools. A missing file loads as an empty pool,
 * so a theme without pools yet still works and falls back to its defaults.
 */
export async function fetchThemePools(themeSlug: string): Promise<ThemePoolSet> {
  const [title, meta, description] = await Promise.all([
    fetchPool(themePoolFile(themeSlug, 'title')),
    fetchPool(themePoolFile(themeSlug, 'meta')),
    fetchPool(themePoolFile(themeSlug, 'description'))
  ])
  return { title, meta, description }
}

/** Fetch the shared brand pool. Empty on any fetch failure. */
export async function fetchBrandPool(): Promise<string[]> {
  return fetchPool(BRAND_POOL_FILE)
}

/**
 * One spun variant set for page `index`: the same index across the theme
 * pools, modulo each pool length, so pools stay aligned until one wraps.
 * The brand pool has its own shared `brandIndex`. `keyword` is the page
 * Array phrase, substituted for {keyword} in the title, meta, and
 * description pools only.
 */
export function spinPoolSet(pools: PoolSet, index: number, brandIndex: number, keyword = ''): SpunPoolValues {
  const pick = (lines: string[], lineIndex: number, withKeyword: boolean): string => {
    if (lines.length === 0) {
      return ''
    }
    return spinText(lines[lineIndex % lines.length] ?? '', withKeyword ? keyword : '')
  }
  return {
    title: pick(pools.title, index, true),
    meta: pick(pools.meta, index, true),
    description: pick(pools.description, index, true),
    brand: pick(pools.brand, brandIndex, false)
  }
}

/**
 * True when the theme pool index reached the shortest non-empty theme
 * pool: the next page wraps to line 1. Empty pools never wrap, they
 * just fall back to the theme defaults.
 */
export function themePoolWrapped(pools: ThemePoolSet, index: number): boolean {
  const shortest = shortestThemePoolLength(pools)
  return shortest > 0 && index >= shortest
}

/** Shortest non-empty theme pool length, or 0 when every theme pool is empty. */
export function shortestThemePoolLength(pools: ThemePoolSet): number {
  const lengths = THEME_POOL_KEYS.map(key => pools[key].length).filter(len => len > 0)
  return lengths.length > 0 ? Math.min(...lengths) : 0
}

/** Fisher-Yates shuffle of the indexes [0..count). */
export function shuffledIndexes(count: number, rand: () => number = Math.random): number[] {
  const indexes = Array.from({ length: count }, (_, i) => i)
  for (let i = indexes.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    const temp = indexes[i] as number
    indexes[i] = indexes[j] as number
    indexes[j] = temp
  }
  return indexes
}

/**
 * Deal `total` line indexes from a shuffled deck of `count` lines. A
 * deck never repeats inside itself; when the batch needs more lines
 * than the deck holds, the deck is reshuffled and `reshuffled` is true.
 * An empty pool deals only 0, its spin is empty anyway.
 */
export function dealLineIndexes(count: number, total: number, rand: () => number = Math.random): { indexes: number[], reshuffled: boolean } {
  if (count <= 0) {
    return { indexes: Array.from({ length: total }, () => 0), reshuffled: false }
  }
  const indexes: number[] = []
  let reshuffled = false
  while (indexes.length < total) {
    if (indexes.length > 0) {
      reshuffled = true
    }
    indexes.push(...shuffledIndexes(count, rand))
  }
  return { indexes: indexes.slice(0, total), reshuffled }
}

/** One previewed Array page: the phrase plus its spun pool values. */
export interface ArrayPreviewRow {
  phrase: string
  title: string
  meta: string
  description: string
  brand: string
}

/**
 * Preview what Array pages would get: one row per phrase, spun from the
 * pool index onward. The rows are stored, so creating the pages uses
 * exactly the previewed values. Re-spinning the same rows re-rolls the
 * random picks without moving the pool index. Without pools, a row just
 * keeps the phrase as its title and the fallback brand.
 *
 * Pass `themeIndexes` / `brandIndexes` to deal explicit lines instead
 * of the sequential index: random mode shuffles a deck of line indexes
 * per pool and deals one per row, so no line repeats inside one deck.
 *
 * Pass `customBrand` to give every row the same typed brand instead of
 * a dealt pool brand. An empty or blank custom brand deals from the
 * pool as usual, so a batch never ends up brand-less.
 */
export function previewArrayPages(
  pools: PoolSet,
  phrases: string[],
  startIndex: number,
  brandIndex: number,
  fallbackBrand: string,
  options?: { themeIndexes?: number[], brandIndexes?: number[], customBrand?: string }
): ArrayPreviewRow[] {
  const customBrand = options?.customBrand?.trim() ?? ''
  return phrases.map((phrase, offset) => {
    const themeIndex = options?.themeIndexes?.[offset] ?? startIndex + offset
    const brandLine = options?.brandIndexes?.[offset] ?? brandIndex + offset
    const spun = spinPoolSet(pools, themeIndex, brandLine, phrase)
    return {
      phrase,
      title: spun.title || phrase,
      meta: spun.meta,
      description: spun.description,
      brand: customBrand || spun.brand || fallbackBrand
    }
  })
}
