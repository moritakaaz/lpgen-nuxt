import type { ThemeManifest } from './buildTheme'

export interface LoadedTheme {
  manifest: ThemeManifest
}

/**
 * Generic theme loader: every folder under `themes/<slug>/` that contains
 * a manifest.json is a theme. Adding a theme is adding a folder — no code
 * change here. The manifest is imported as data (small JSON, bundled).
 *
 * The big template documents (template.html / amp.html, ~1.2 MB) are NOT
 * bundled as JS strings: Nitro's prerender re-parse chokes on a 1.2 MB
 * string literal in the server chunk ("Expected a semicolon" from
 * @rollup/plugin-commonjs). They are fetched at runtime from
 * /themes/<slug>/ instead — the same public folder the assets are served
 * from (see scripts/sync-theme-assets.mjs).
 */
const manifestModules = import.meta.glob<ThemeManifest>('../../themes/*/manifest.json', {
  eager: true,
  import: 'default'
})

function slugFromPath(path: string): string {
  const parts = path.split('/')
  return parts[parts.length - 2] ?? ''
}

export function loadThemes(): LoadedTheme[] {
  const themes: LoadedTheme[] = []
  for (const [path, manifest] of Object.entries(manifestModules)) {
    const slug = manifest.slug || slugFromPath(path)
    themes.push({ manifest: { ...manifest, slug } })
  }
  return themes.sort((a, b) => a.manifest.name.localeCompare(b.manifest.name))
}

export interface ThemeContent {
  templateHtml: string
  ampHtml: string | null
  botHtml: string | null
  assetFiles: string[]
}

async function fetchText(url: string): Promise<string | null> {
  const res = await fetch(url)
  return res.ok ? await res.text() : null
}

let sharedAmpCache: string | null | undefined

/** The shared AMP fallback (themes/shared/amp.html), fetched once and cached. */
export async function fetchSharedAmp(): Promise<string | null> {
  if (sharedAmpCache !== undefined) {
    return sharedAmpCache
  }
  sharedAmpCache = await fetchText('/themes/shared/amp.html')
  return sharedAmpCache
}

/** Fetch a theme's HTML documents from the served public folder. */
export async function fetchThemeContent(slug: string): Promise<ThemeContent> {
  const templateHtml = await fetchText(`/themes/${slug}/template.html`)
  const ampHtml = await fetchText(`/themes/${slug}/amp.html`)
  const botHtml = await fetchText(`/themes/${slug}/bot.html`)
  const assetFiles = await fetchAssetList(slug)
  return { templateHtml: templateHtml ?? '', ampHtml, botHtml, assetFiles }
}

// Asset list written by scripts/sync-theme-assets.mjs (public copy only).
// Empty when the list is missing, e.g. a theme synced before it existed.
async function fetchAssetList(slug: string): Promise<string[]> {
  try {
    const res = await fetch(`/themes/${slug}/assets.json`)
    if (!res.ok) {
      return []
    }
    const list: unknown = await res.json()
    return Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string') : []
  } catch {
    return []
  }
}
