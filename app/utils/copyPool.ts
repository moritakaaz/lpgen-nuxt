// Copy pools for LPGen (Nuxt).
// A pool is a plain .txt file, one variant per line, with spintax {a|b|c}.
// Each page created from the Array tab takes the next variant from every
// pool (one shared sequential index, modulo the pool length) and spins it
// once. The spun values fill only fields the active manifest declares.

export type PoolKey = 'title' | 'meta' | 'description' | 'brand' | 'image'

export const POOL_KEYS: PoolKey[] = ['title', 'meta', 'description', 'brand', 'image']

export const POOL_FILES: Record<PoolKey, string> = {
  title: '/pools/210-title.txt',
  meta: '/pools/210-meta-description.txt',
  description: '/pools/210-deskripsi.txt',
  brand: '/pools/210-brand.txt',
  image: '/pools/gambar.txt'
}

export const POOL_LABELS: Record<PoolKey, string> = {
  title: 'Judul',
  meta: 'Meta description',
  description: 'Deskripsi',
  brand: 'Brand',
  image: 'Gambar'
}

export interface PoolSet {
  title: string[]
  meta: string[]
  description: string[]
  brand: string[]
  image: string[]
}

/** One spun value per pool: the copy for a single generated page. */
export interface SpunPoolValues {
  title: string
  meta: string
  description: string
  brand: string
  image: string
}

export function emptyPoolSet(): PoolSet {
  return { title: [], meta: [], description: [], brand: [], image: [] }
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
  let prev = ''
  let out = text.split('{keyword}').join(keyword)
  while (prev !== out) {
    prev = out
    out = out.replace(/\{([^{}]*)\}/g, (_match: string, group: string) => {
      const options = group.split('|')
      return options[Math.floor(Math.random() * options.length)] ?? ''
    })
  }
  return out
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

/** Fetch all five pools at once. A missing file loads as an empty pool. */
export async function fetchPoolSet(): Promise<PoolSet> {
  const [title, meta, description, brand, image] = await Promise.all([
    fetchPool(POOL_FILES.title),
    fetchPool(POOL_FILES.meta),
    fetchPool(POOL_FILES.description),
    fetchPool(POOL_FILES.brand),
    fetchPool(POOL_FILES.image)
  ])
  return { title, meta, description, brand, image }
}

/**
 * One spun variant set for page `index`: the same index across pools,
 * modulo each pool length, so pools stay aligned until one wraps.
 * `keyword` is the page Array phrase, substituted for {keyword} in the
 * title, meta, and description pools only.
 */
export function spinPoolSet(pools: PoolSet, index: number, keyword = ''): SpunPoolValues {
  const pick = (lines: string[], withKeyword: boolean): string => {
    if (lines.length === 0) {
      return ''
    }
    return spinText(lines[index % lines.length] ?? '', withKeyword ? keyword : '')
  }
  return {
    title: pick(pools.title, true),
    meta: pick(pools.meta, true),
    description: pick(pools.description, true),
    brand: pick(pools.brand, false),
    image: pick(pools.image, false)
  }
}
