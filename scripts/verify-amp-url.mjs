/**
 * Verify the AMP URL: the generated rel="amphtml" href equals the custom
 * URL typed in that page's URL AMP field, per page and per theme. Covers:
 *
 * 1. resolveAmpUrl: a full custom URL and a same-domain path pass through
 *    exactly; a bare word (for example a slug left in the field) and an
 *    empty value fall back to the under-slug AMP URL, so a bare word can
 *    never ship as the href.
 * 2. Three pages built with the REAL builders (Vesper, Midas, Aurum),
 *    each with its own custom AMP URL: every generated page's amphtml
 *    href equals its own custom URL, not another page's.
 * 3. ampPlacementFor: a custom full URL places the AMP file at that
 *    URL's path; a bare word falls back to the under-slug placement, so
 *    the href and the file placement never disagree.
 * 4. A multi-theme ZIP built with the REAL buildOutputsZip: each page's
 *    amphtml href, AMP placement, and per-page sitemap AMP entry match
 *    its own custom URL; a page whose stored amphtml is a bare slug gets
 *    the fallback href and under-slug placement, never the bare word.
 * 5. Editor wiring (grep on app/pages/index.vue): the ZIP and sitemap
 *    downloads sync the live editor state first, and zipPages uses the
 *    live state for the active page and the stored state for the rest.
 *
 * Usage: node scripts/verify-amp-url.mjs
 * Writes: nothing (prints PASS/FAIL per check, exits 1 on any failure).
 */
import { readFileSync } from 'node:fs'
import {
  ampPlacementFor,
  buildTheme,
  defaultPageState,
  resolveAmpUrl
} from '../app/utils/buildTheme.ts'
import { buildOutputsZip } from '../app/utils/zipExport.ts'
import JSZip from 'jszip'

const root = new URL('..', import.meta.url).pathname
const results = {}
const check = (name, ok, detail = '') => {
  results[name] = Boolean(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

const DOMAIN = 'https://ideas.or.id'
const loadManifest = slug => JSON.parse(readFileSync(`${root}themes/${slug}/manifest.json`, 'utf8'))
const loadTemplate = slug => readFileSync(`${root}themes/${slug}/template.html`, 'utf8')
const sharedAmp = readFileSync(`${root}themes/shared/amp.html`, 'utf8')

// The amphtml href out of a built page, whatever attribute order the
// template uses for the link tag.
function amphtmlHref(html) {
  const tag = html.match(/<link[^>]*rel="amphtml"[^>]*>/i)
  if (!tag) return null
  const href = tag[0].match(/href="([^"]*)"/i)
  return href ? href[1] : null
}

function settingsFor(slug) {
  return { domainDasar: DOMAIN, domainTujuan: '', slug, assetBase: '../assets/', ampPath: 'amp' }
}

// --- 1. resolveAmpUrl ---
const base = settingsFor('about-us')
check('resolveAmpUrl: full custom URL passes through exactly',
  resolveAmpUrl({ amphtml: 'https://ideas.or.id/mistral/' }, base) === 'https://ideas.or.id/mistral/')
check('resolveAmpUrl: same-domain path passes through exactly',
  resolveAmpUrl({ amphtml: '/mistral/' }, base) === '/mistral/')
check('resolveAmpUrl: bare word falls back to the under-slug AMP URL',
  resolveAmpUrl({ amphtml: 'slot-gacor' }, base) === 'https://ideas.or.id/about-us/amp/',
  resolveAmpUrl({ amphtml: 'slot-gacor' }, base))
check('resolveAmpUrl: empty value falls back to the under-slug AMP URL',
  resolveAmpUrl({ amphtml: '' }, base) === 'https://ideas.or.id/about-us/amp/')
check('resolveAmpUrl: missing value falls back to the under-slug AMP URL',
  resolveAmpUrl({}, base) === 'https://ideas.or.id/about-us/amp/')
check('resolveAmpUrl: external absolute URL passes through exactly',
  resolveAmpUrl({ amphtml: 'https://cdn.example.com/amp/' }, base) === 'https://cdn.example.com/amp/')

// --- 2. Three pages, three themes, distinct custom AMP URLs ---
const pages = [
  { slug: 'about-us', theme: 'vesper', brand: 'POHONEMAS33', amphtml: 'https://ideas.or.id/mistral/' },
  { slug: 'layanan', theme: 'midas', brand: 'KAISAR328', amphtml: 'https://ideas.or.id/slot/' },
  { slug: 'contact-us', theme: 'aurum', brand: 'PADUKA500 X POHONEMAS33', amphtml: 'https://ideas.or.id/public/' }
]
const built = {}
for (const page of pages) {
  const manifest = loadManifest(page.theme)
  const state = defaultPageState(manifest)
  state.brand = page.brand
  state.amphtml = page.amphtml
  built[page.slug] = buildTheme(loadTemplate(page.theme), manifest, state, settingsFor(page.slug))
}
for (const page of pages) {
  check(`buildTheme: /${page.slug}/ (${page.theme}) amphtml href is its own custom URL`,
    amphtmlHref(built[page.slug]) === page.amphtml,
    amphtmlHref(built[page.slug]))
}
check('buildTheme: no page got another page amphtml URL',
  amphtmlHref(built['about-us']) !== pages[1].amphtml
  && amphtmlHref(built['layanan']) !== pages[2].amphtml
  && amphtmlHref(built['contact-us']) !== pages[0].amphtml)
check('buildTheme: no page got the bare slug as its href',
  !Object.values(built).some(html => amphtmlHref(html) === 'slot-gacor'))

// --- 3. ampPlacementFor ---
const placement = ampPlacementFor({ amphtml: 'https://ideas.or.id/mistral/' }, settingsFor('about-us'))
check('ampPlacementFor: custom full URL places the AMP at that path',
  placement.dir === 'mistral' && placement.target === '/mistral/' && placement.external === false,
  JSON.stringify(placement))
const placementBare = ampPlacementFor({ amphtml: 'slot-gacor' }, settingsFor('about-us'))
check('ampPlacementFor: bare word falls back to under-slug placement',
  placementBare.dir === 'about-us/amp' && placementBare.target === '/about-us/amp/',
  JSON.stringify(placementBare))
const placementEmpty = ampPlacementFor({ amphtml: '' }, settingsFor('about-us'))
check('ampPlacementFor: empty value falls back to under-slug placement',
  placementEmpty.dir === 'about-us/amp' && placementEmpty.target === '/about-us/amp/')

// --- 4. Multi-theme ZIP with the REAL buildOutputsZip ---
function readOptional(path) {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return null
  }
}
const themeContents = {}
for (const slug of ['vesper', 'midas', 'aurum']) {
  const ampHtml = readOptional(`${root}themes/${slug}/amp.html`)
  themeContents[slug] = {
    templateHtml: loadTemplate(slug),
    ampHtml: ampHtml ?? sharedAmp,
    ampShared: !ampHtml,
    manifest: loadManifest(slug),
    assetFiles: [],
    fetchAsset: async () => null
  }
}
const zipPages = pages.map((page) => {
  const manifest = loadManifest(page.theme)
  const state = defaultPageState(manifest)
  state.brand = page.brand
  state.amphtml = page.amphtml
  return { slug: page.slug, folder: '', brand: page.brand, state, theme: page.theme }
})
// One extra page whose stored amphtml is a bare slug: it must get the
// fallback href and under-slug placement, never the bare word.
const staleManifest = loadManifest('vesper')
const staleState = defaultPageState(staleManifest)
staleState.brand = 'STALEBRAND'
staleState.amphtml = 'slot-gacor'
zipPages.push({ slug: 'stale-page', folder: '', brand: 'STALEBRAND', state: staleState, theme: 'vesper' })

const result = await buildOutputsZip({
  templateHtml: themeContents.aurum.templateHtml,
  ampHtml: sharedAmp,
  ampShared: true,
  manifest: themeContents.aurum.manifest,
  themes: themeContents,
  pages: zipPages,
  domainBase: DOMAIN,
  domainTujuan: 'https://rahasiadapur.link/',
  geoMode: 'off',
  geoCountries: [],
  cloakOn: false,
  cloakUrl: '',
  mobileAmpOn: false,
  compressImages: false,
  internalLinksOn: false,
  internalLinkCount: 5,
  assetFiles: [],
  fetchAsset: async () => null
})
const zip = await JSZip.loadAsync(result.blob)
const zipText = async (path) => {
  const file = zip.file(path)
  return file ? file.async('string') : ''
}
const zipFiles = Object.keys(zip.files)
for (const page of pages) {
  const html = await zipText(`outputs/${page.slug}/index.html`)
  check(`zip: /${page.slug}/ amphtml href is its own custom URL`,
    amphtmlHref(html) === page.amphtml, amphtmlHref(html))
  check(`zip: /${page.slug}/ AMP file placed at its custom URL path`,
    zipFiles.includes(`outputs/${page.amphtml.replace('https://ideas.or.id/', '')}index.html`),
    page.amphtml)
  const sitemap = await zipText(`outputs/${page.slug}/sitemap.xml`)
  check(`zip: /${page.slug}/ sitemap AMP entry is its own custom URL`,
    sitemap.includes(`<loc>${page.amphtml}</loc>`))
}
const staleHtml = await zipText('outputs/stale-page/index.html')
check('zip: bare-slug amphtml gets the fallback href, never the bare word',
  amphtmlHref(staleHtml) === 'https://ideas.or.id/stale-page/amp/', amphtmlHref(staleHtml))
check('zip: bare-slug amphtml AMP file placed under the slug',
  zipFiles.includes('outputs/stale-page/amp/index.html'))
const staleSitemap = await zipText('outputs/stale-page/sitemap.xml')
check('zip: bare-slug amphtml sitemap AMP entry is the fallback URL',
  staleSitemap.includes('<loc>https://ideas.or.id/stale-page/amp/</loc>'))
const globalSitemap = await zipText('outputs/sitemap.xml')
check('zip: global sitemap lists each custom AMP URL',
  pages.every(page => globalSitemap.includes(`<loc>${page.amphtml}</loc>`)))
check('zip: no file anywhere carries the bare slug as an amphtml href',
  !zipFiles.some(path => path.includes('slot-gacor')))

// --- 5. Editor wiring (grep) ---
const editor = readFileSync(`${root}app/pages/index.vue`, 'utf8')
const fnBody = (name, endMarker) => {
  const start = editor.indexOf(name)
  if (start < 0) return ''
  const end = editor.indexOf(endMarker, start)
  return end < 0 ? '' : editor.slice(start, end)
}
check('editor: downloadZip syncs the live state before building',
  fnBody('async function downloadZip()', 'zipBusy.value = true').includes('saveCurrentPage()'))
check('editor: downloadSitemap syncs the live state before building',
  fnBody('function downloadSitemap()', 'globalSitemapXml(').includes('saveCurrentPage()'))
check('editor: zipPages uses live state for the active page, stored state for the rest',
  editor.includes('state: i === activePage.value ? pageState.value : page.state'))
check('editor: amphtml is resolved through resolveAmpUrl in the builder',
  readFileSync(`${root}app/utils/buildTheme.ts`, 'utf8').includes('return applyBrand(resolveAmpUrl(pageState, settings), brand)'))

const failed = Object.values(results).filter(ok => !ok).length
console.log(`\n${failed === 0 ? 'ALL PASS' : `${failed} FAILURES`} (${Object.keys(results).length} checks)`)
process.exit(failed === 0 ? 0 : 1)
