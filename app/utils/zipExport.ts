import JSZip from 'jszip'
import {
  ampPathFor,
  ampPlacementFor,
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
import { normalizeFolder, pagePath } from './importExport.ts'
import {
  injectRelatedLinks,
  pickRelatedPages,
  renderRelatedBlock,
  type RelatedPage
} from './internalLinks.ts'

export interface ZipPage {
  slug: string
  /** Subfolder under outputs/, e.g. "promo". Empty means root placement. */
  folder?: string
  brand: string
  state: PageState
}

export interface BuildOutputsZipInput {
  templateHtml: string
  ampHtml: string | null
  /** True when ampHtml is the shared AMP fallback (needs the game grid builder). */
  ampShared?: boolean
  manifest: ThemeManifest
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
    slug: pagePath(page.slug, page.folder),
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
      slug: pagePath(page.slug, page.folder),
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

// Asset paths referenced by built HTML/AMP (src/href="assets/...").
// Fallback when no asset list is available; the list from assets.json
// is the primary source.
export function collectAssetRefs(html: string, ampHtml: string): string[] {
  const found = new Set<string>()
  for (const text of [html, ampHtml]) {
    for (const match of text.matchAll(/(?:src|href)=["']assets\/([^"']+)["']/g)) {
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
      domainDasar: input.domainBase, domainTujuan: '', slug: pagePath(page.slug, page.folder), assetBase: '', ampPath
    })
    return { page, ampPath, placement }
  })
  const htaccessPages = placements.map(({ page, ampPath, placement }) => ({ slug: page.slug, path: pagePath(page.slug, page.folder), ampPath, ampTarget: placement.target }))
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
      slug: pagePath(page.slug, page.folder),
      assetBase: '',
      ampPath: ampPathFor(page.state)
    }
    const title = typeof page.state.title === 'string' && page.state.title ? page.state.title : page.slug
    return { slug: pagePath(page.slug, page.folder), title, brand: page.brand, ampUrl: resolveAmpUrl(page.state, settings) }
  })
  const linkCount = input.internalLinkCount ?? 5

  for (const [pageIndex, { page, ampPath, placement }] of placements.entries()) {
    const fullPath = pagePath(page.slug, page.folder)
    // The page sits one level below outputs/ per folder segment, plus one
    // for its own slug folder, so the asset base climbs that many levels.
    const pageDepth = normalizeFolder(page.folder ?? '').split('/').filter(Boolean).length + 1
    const htmlSettings: BuildSettings = {
      domainDasar: input.domainBase,
      domainTujuan: input.domainTujuan,
      slug: fullPath,
      assetBase: `${'../'.repeat(pageDepth)}assets/`,
      ampPath
    }
    let html = buildTheme(input.templateHtml, input.manifest, page.state, htmlSettings)
    if (input.cloakOn) {
      html = injectHumanRedirect(html, input.cloakUrl)
    }
    if (input.internalLinksOn) {
      html = injectRelatedLinks(html, renderRelatedBlock(pickRelatedPages(relatedPages, pageIndex, linkCount), false))
    }
    addFile(`outputs/${fullPath}/index.html`, html)
    if (input.ampHtml) {
      const depth = placement.dir.split('/').length
      const ampSettings: BuildSettings = { ...htmlSettings, assetBase: `${'../'.repeat(depth)}assets/` }
      let ampDoc = input.ampShared
        ? buildSharedAmp(input.ampHtml, input.manifest, page.state, ampSettings)
        : buildTheme(input.ampHtml, input.manifest, page.state, ampSettings)
      if (input.internalLinksOn) {
        ampDoc = injectRelatedLinks(ampDoc, renderRelatedBlock(pickRelatedPages(relatedPages, pageIndex, linkCount), true))
      }
      addFile(`outputs/${placement.dir}/index.html`, ampDoc)
    }
    const settings: BuildSettings = {
      domainDasar: input.domainBase,
      domainTujuan: '',
      slug: fullPath,
      assetBase: '',
      ampPath
    }
    const entries: SitemapEntry[] = [
      { loc: canonicalUrlFor(settings), lastmod },
      { loc: resolveAmpUrl(page.state, settings), lastmod }
    ]
    addFile(`outputs/${fullPath}/sitemap.xml`, buildSitemapXml(entries))
  }

  addFile('outputs/sitemap.xml', globalSitemapXml(input.pages, input.domainBase))
  addFile('outputs/robots.txt', buildRobotsTxt(input.domainBase))
  addFile('outputs/.htaccess', htaccess)

  let assetFiles = input.assetFiles
  if (assetFiles.length === 0) {
    const refs = new Set<string>()
    for (const page of input.pages) {
      const settings: BuildSettings = {
        domainDasar: input.domainBase,
        domainTujuan: input.domainTujuan,
        slug: page.slug,
        assetBase: '../assets/',
        ampPath: ampPathFor(page.state)
      }
      const html = buildTheme(input.templateHtml, input.manifest, page.state, settings)
      const amp = input.ampHtml
        ? input.ampShared
          ? buildSharedAmp(input.ampHtml, input.manifest, page.state, settings)
          : buildTheme(input.ampHtml, input.manifest, page.state, settings)
        : ''
      for (const ref of collectAssetRefs(html, amp)) {
        refs.add(ref)
      }
    }
    assetFiles = [...refs].sort()
  }
  const buffers = await Promise.all(assetFiles.map(file => input.fetchAsset(file)))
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
