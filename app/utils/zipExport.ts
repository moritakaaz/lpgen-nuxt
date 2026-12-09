import JSZip from 'jszip'
import {
  ampPathFor,
  ampPlacementFor,
  assetBaseFor,
  buildSharedAmp,
  buildTheme,
  canonicalUrlFor,
  resolveAmpUrl,
  type BuildSettings,
  type PageState,
  type ThemeManifest
} from './buildTheme.ts'
import { buildHtaccess, injectHumanRedirect, type GeoMode } from './geoCloak.ts'
import { compressImageAsset } from './imageCompress.ts'
import { normalizeFolder } from './importExport.ts'
import {
  injectRelatedLinks,
  pickRelatedPages,
  renderRelatedBlock,
  type RelatedPage
} from './internalLinks.ts'

export interface ZipPage {
  slug: string
  /** Deployment subfolder on the server, e.g. "wp-content/directions".
   * It only feeds the .htaccess rewrite rules. The URL and the ZIP
   * placement use the slug alone. Empty means no deployment folder. */
  folder?: string
  brand: string
  state: PageState
  /** The page's own theme slug. Empty means the input's default theme. */
  theme?: string
}

/** The documents and assets of one theme, for a multi-theme ZIP. */
export interface ZipThemeContent {
  templateHtml: string
  ampHtml: string | null
  /** True when ampHtml is the shared AMP fallback (needs the game grid builder). */
  ampShared?: boolean
  manifest: ThemeManifest
  assetFiles: string[]
  fetchAsset: (relPath: string) => Promise<ArrayBuffer | null>
}

export interface BuildOutputsZipInput {
  templateHtml: string
  ampHtml: string | null
  /** True when ampHtml is the shared AMP fallback (needs the game grid builder). */
  ampShared?: boolean
  manifest: ThemeManifest
  /** Per-theme content for a multi-theme ZIP, keyed by theme slug. A page
   * whose theme is missing here falls back to the default theme above. */
  themes?: Record<string, ZipThemeContent>
  pages: ZipPage[]
  domainBase: string
  domainTujuan: string
  geoMode: GeoMode
  geoCountries: string[]
  cloakOn: boolean
  cloakUrl: string
  mobileAmpOn: boolean
  /** Compress image assets before adding them. Default true. */
  compressImages?: boolean
  internalLinksOn?: boolean
  internalLinkCount?: number
  assetFiles: string[]
  fetchAsset: (relPath: string) => Promise<ArrayBuffer | null>
}

export interface OutputsZipResult {
  blob: Blob
  pageCount: number
  assetCount: number
  fileCount: number
  /** Bytes saved by image compression across all assets. */
  savedBytes: number
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10)
}

function escapeXml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export interface SitemapEntry {
  loc: string
  lastmod: string
}

export function buildSitemapXml(entries: SitemapEntry[]): string {
  const urls = entries.map(entry =>
    `  <url>\n    <loc>${escapeXml(entry.loc)}</loc>\n    <lastmod>${entry.lastmod}</lastmod>\n  </url>`).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
}

function pageUrls(page: ZipPage, settings: BuildSettings): SitemapEntry[] {
  const lastmod = todayIso()
  return [
    { loc: canonicalUrlFor(settings), lastmod },
    { loc: resolveAmpUrl(page.state, settings), lastmod }
  ]
}

export function pageSitemapXml(page: ZipPage, domainBase: string): string {
  const settings: BuildSettings = {
    domainDasar: domainBase,
    domainTujuan: '',
    slug: page.slug,
    assetBase: '',
    ampPath: ampPathFor(page.state)
  }
  return buildSitemapXml(pageUrls(page, settings))
}

export function globalSitemapXml(pages: ZipPage[], domainBase: string): string {
  const entries: SitemapEntry[] = []
  for (const page of pages) {
    const settings: BuildSettings = {
      domainDasar: domainBase,
      domainTujuan: '',
      slug: page.slug,
      assetBase: '',
      ampPath: ampPathFor(page.state)
    }
    entries.push(...pageUrls(page, settings))
  }
  return buildSitemapXml(entries)
}

// Minimal robots.txt for the exported site. It points crawlers at the
// global sitemap. The file in the ZIP is for the owner to merge: when the
// domain already has a robots.txt, add this Sitemap line to that file
// instead of overwriting it.
export function buildRobotsTxt(domainBase: string): string {
  const base = String(domainBase ?? '').trim().replace(/\/+$/, '')
  return `User-agent: *\nAllow: /\n\nSitemap: ${base}/sitemap.xml\n`
}

// Asset paths referenced by built HTML/AMP (src/href="...assets/...").
// Fallback when no asset list is available; the list from assets.json
// is the primary source. The asset base may carry a deployment folder
// (../wp-content/directions/assets/...), so match `assets/` anywhere in
// a relative URL and ignore remote URLs.
export function collectAssetRefs(html: string, ampHtml: string): string[] {
  const found = new Set<string>()
  for (const text of [html, ampHtml]) {
    for (const match of text.matchAll(/(?:src|href)=["'](?!https?:|\/\/|data:)[^"']*?assets\/([^"']+)["']/g)) {
      const path = match[1]?.split(/[?#]/)[0]
      if (path) {
        found.add(path)
      }
    }
  }
  return [...found].sort()
}

export async function buildOutputsZip(input: BuildOutputsZipInput): Promise<OutputsZipResult> {
  const zip = new JSZip()
  const lastmod = todayIso()
  let fileCount = 0
  const addFile = (path: string, content: string | ArrayBuffer) => {
    zip.file(path, content)
    fileCount++
  }

  const placements = input.pages.map((page) => {
    const ampPath = ampPathFor(page.state)
    const placement = ampPlacementFor(page.state, {
      domainDasar: input.domainBase, domainTujuan: '', slug: page.slug, assetBase: '', ampPath
    })
    return { page, ampPath, placement }
  })

  // The theme content for one page: its own theme when the input carries
  // it, else the default (single-theme) content. Every page is built
  // with its own theme's template, AMP, and manifest.
  const defaultContent: ZipThemeContent = {
    templateHtml: input.templateHtml,
    ampHtml: input.ampHtml,
    ampShared: input.ampShared ?? false,
    manifest: input.manifest,
    assetFiles: input.assetFiles,
    fetchAsset: input.fetchAsset
  }
  const contentFor = (page: ZipPage): ZipThemeContent =>
    (page.theme && input.themes?.[page.theme]) || defaultContent
  const htaccessPages = placements.map(({ page, ampPath, placement }) => ({
    slug: page.slug,
    folder: normalizeFolder(page.folder ?? ''),
    ampPath,
    ampTarget: placement.target,
    ampDir: placement.dir
  }))
  const htaccess = buildHtaccess({
    geoMode: input.geoMode,
    geoCountries: input.geoCountries,
    cloakOn: input.cloakOn,
    cloakUrl: input.cloakUrl,
    mobileAmpOn: input.mobileAmpOn,
    pages: htaccessPages
  })

  // Internal links: one related block per page, built from the full page
  // list. Human links are relative; AMP links point to the AMP URLs.
  const relatedPages: RelatedPage[] = input.pages.map((page) => {
    const settings: BuildSettings = {
      domainDasar: input.domainBase,
      domainTujuan: '',
      slug: page.slug,
      assetBase: '',
      ampPath: ampPathFor(page.state)
    }
    const title = typeof page.state.title === 'string' && page.state.title ? page.state.title : page.slug
    return { slug: page.slug, title, brand: page.brand, ampUrl: resolveAmpUrl(page.state, settings) }
  })
  const linkCount = input.internalLinkCount ?? 5

  for (const [pageIndex, { page, ampPath, placement }] of placements.entries()) {
    const content = contentFor(page)
    // The asset base climbs out of the clean URL (one segment for the
    // human page) and then into the deployed assets folder. A foldered
    // page's assets live in the folder with it, so the base points there;
    // a folder-less page keeps the root assets base.
    const folder = normalizeFolder(page.folder ?? '')
    const htmlSettings: BuildSettings = {
      domainDasar: input.domainBase,
      domainTujuan: input.domainTujuan,
      slug: page.slug,
      assetBase: assetBaseFor(1, folder),
      ampPath
    }
    let html = buildTheme(content.templateHtml, content.manifest, page.state, htmlSettings)
    if (input.cloakOn) {
      html = injectHumanRedirect(html, input.cloakUrl)
    }
    if (input.internalLinksOn) {
      html = injectRelatedLinks(html, renderRelatedBlock(pickRelatedPages(relatedPages, pageIndex, linkCount), false))
    }
    addFile(`outputs/${page.slug}/index.html`, html)
    if (content.ampHtml) {
      const depth = placement.dir.split('/').length
      const ampSettings: BuildSettings = { ...htmlSettings, assetBase: assetBaseFor(depth, folder) }
      let ampDoc = content.ampShared
        ? buildSharedAmp(content.ampHtml, content.manifest, page.state, ampSettings)
        : buildTheme(content.ampHtml, content.manifest, page.state, ampSettings)
      if (input.internalLinksOn) {
        ampDoc = injectRelatedLinks(ampDoc, renderRelatedBlock(pickRelatedPages(relatedPages, pageIndex, linkCount), true))
      }
      addFile(`outputs/${placement.dir}/index.html`, ampDoc)
    }
    const settings: BuildSettings = {
      domainDasar: input.domainBase,
      domainTujuan: '',
      slug: page.slug,
      assetBase: '',
      ampPath
    }
    const entries: SitemapEntry[] = [
      { loc: canonicalUrlFor(settings), lastmod },
      { loc: resolveAmpUrl(page.state, settings), lastmod }
    ]
    addFile(`outputs/${page.slug}/sitemap.xml`, buildSitemapXml(entries))
  }

  addFile('outputs/sitemap.xml', globalSitemapXml(input.pages, input.domainBase))
  addFile('outputs/robots.txt', buildRobotsTxt(input.domainBase))
  addFile('outputs/.htaccess', htaccess)

  // Assets are gathered per theme into the one shared outputs/assets/
  // folder: each page contributes its own theme's asset list (or, when a
  // theme has no list, the files its built pages reference). A filename
  // provided by two themes keeps the first page's copy; today the only
  // such file is the Cloudflare beacon, which is a tracker, not content.
  const assetFetch = new Map<string, (relPath: string) => Promise<ArrayBuffer | null>>()
  const collectRefs = (content: ZipThemeContent, themePages: ZipPage[]): Set<string> => {
    const refs = new Set<string>()
    for (const page of themePages) {
      const settings: BuildSettings = {
        domainDasar: input.domainBase,
        domainTujuan: input.domainTujuan,
        slug: page.slug,
        assetBase: assetBaseFor(1, normalizeFolder(page.folder ?? '')),
        ampPath: ampPathFor(page.state)
      }
      const html = buildTheme(content.templateHtml, content.manifest, page.state, settings)
      const amp = content.ampHtml
        ? content.ampShared
          ? buildSharedAmp(content.ampHtml, content.manifest, page.state, settings)
          : buildTheme(content.ampHtml, content.manifest, page.state, settings)
        : ''
      for (const ref of collectAssetRefs(html, amp)) {
        refs.add(ref)
      }
    }
    return refs
  }
  if (input.themes) {
    const pagesByContent = new Map<ZipThemeContent, ZipPage[]>()
    for (const page of input.pages) {
      const content = contentFor(page)
      const list = pagesByContent.get(content)
      if (list) {
        list.push(page)
      } else {
        pagesByContent.set(content, [page])
      }
    }
    for (const [content, themePages] of pagesByContent) {
      const files = content.assetFiles.length > 0
        ? content.assetFiles
        : [...collectRefs(content, themePages)].sort()
      for (const file of files) {
        if (!assetFetch.has(file)) {
          assetFetch.set(file, content.fetchAsset)
        }
      }
    }
  } else {
    let files = input.assetFiles
    if (files.length === 0) {
      files = [...collectRefs(defaultContent, input.pages)].sort()
    }
    for (const file of files) {
      assetFetch.set(file, input.fetchAsset)
    }
  }
  const assetFiles = [...assetFetch.keys()]
  const buffers = await Promise.all(assetFiles.map(file => assetFetch.get(file)!(file)))
  let assetCount = 0
  let savedBytes = 0
  for (const [i, file] of assetFiles.entries()) {
    const buf = buffers[i]
    if (!buf) continue
    let data: ArrayBuffer = buf
    if (input.compressImages !== false) {
      data = await compressImageAsset(buf, file)
      savedBytes += buf.byteLength - data.byteLength
      // Let the UI breathe between heavy assets (GIF re-encode).
      await new Promise(resolve => setTimeout(resolve, 0))
    }
    addFile(`outputs/assets/${file}`, data)
    assetCount++
  }
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } })
  return { blob, pageCount: input.pages.length, assetCount, fileCount, savedBytes }
}
