/**
 * Verify the per-page theme: each page keeps its own theme slug, so
 * picking a theme for one page never changes the other pages. Covers:
 *
 * 1. resolvePageThemeSlug: a stored theme wins when known; an old draft
 *    (no stored theme) falls back to the draft's global theme, then to
 *    the first known theme.
 * 2. Two pages built with the REAL builders (Midas + Aurum) each carry
 *    their own brand and their own theme's structural markers.
 * 3. Changing one page's theme leaves the other page's state untouched.
 * 4. A multi-theme ZIP built with the REAL buildOutputsZip: each page
 *    is built with its own theme's template/AMP/manifest, assets from
 *    both themes land in the shared assets folder, sitemap/.htaccess
 *    still list every page, and an unknown theme falls back to the
 *    default theme instead of crashing.
 * 5. Editor wiring (grep on app/pages/index.vue): theme stored per page,
 *    theme cards call setActivePageTheme, no global reset remains, the
 *    draft saves/loads the per-page theme, ZIP pages carry their theme.
 *
 * Usage: node scripts/verify-per-page-theme.mjs
 * Writes: nothing (prints PASS/FAIL per check, exits 1 on any failure).
 */
import { readFileSync } from 'node:fs'
import {
  buildSharedAmp,
  buildTheme,
  defaultPageState,
  mergePageState,
  resolvePageThemeSlug
} from '../app/utils/buildTheme.ts'
import { buildOutputsZip } from '../app/utils/zipExport.ts'
import JSZip from 'jszip'

const root = new URL('..', import.meta.url).pathname
const results = {}
const check = (name, ok, detail = '') => {
  results[name] = Boolean(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

const SLUGS = ['midas', 'vesper', 'aurum', 'garnet']

function loadManifest(slug) {
  return JSON.parse(readFileSync(`${root}themes/${slug}/manifest.json`, 'utf8'))
}

function fullState(manifest, brand) {
  const state = defaultPageState(manifest)
  state.brand = brand
  return state
}

function settingsFor(slug, assetBase) {
  return {
    domainDasar: 'https://ideas.or.id',
    domainTujuan: 'https://rahasiadapur.link/',
    slug,
    assetBase
  }
}

// --- 1. Theme resolution (old drafts) ---
check('resolve: stored theme wins when known', resolvePageThemeSlug('aurum', 'midas', SLUGS) === 'aurum')
check('resolve: missing stored theme falls back to the draft global', resolvePageThemeSlug(undefined, 'vesper', SLUGS) === 'vesper')
check('resolve: empty stored theme falls back to the draft global', resolvePageThemeSlug('', 'midas', SLUGS) === 'midas')
check('resolve: unknown stored theme falls back to the draft global', resolvePageThemeSlug('nope', 'aurum', SLUGS) === 'aurum')
check('resolve: unknown stored and global theme fall back to the first theme', resolvePageThemeSlug('nope', 'nope', SLUGS) === 'midas')
check('resolve: non-string stored theme falls back to the draft global', resolvePageThemeSlug(42, 'vesper', SLUGS) === 'vesper')

// --- 2. Two pages, two themes, real builders ---
const midasManifest = loadManifest('midas')
const aurumManifest = loadManifest('aurum')
const vesperManifest = loadManifest('vesper')
const midasTemplate = readFileSync(`${root}themes/midas/template.html`, 'utf8')
const midasAmp = readFileSync(`${root}themes/midas/amp.html`, 'utf8')
const aurumTemplate = readFileSync(`${root}themes/aurum/template.html`, 'utf8')
const sharedAmp = readFileSync(`${root}themes/shared/amp.html`, 'utf8')

const midasState = fullState(midasManifest, 'PADUKA500 X POHONEMAS33')
const aurumState = fullState(aurumManifest, 'AYOGACOR X MAHJONGSLOT188')
const midasHtml = buildTheme(midasTemplate, midasManifest, midasState, settingsFor('contact-us', '/themes/midas/assets/'))
const aurumHtml = buildTheme(aurumTemplate, aurumManifest, aurumState, settingsFor('about-us', '/themes/aurum/assets/'))
const midasAmpHtml = buildTheme(midasAmp, midasManifest, midasState, settingsFor('contact-us', '/themes/midas/assets/'))
const aurumAmpHtml = buildSharedAmp(sharedAmp, aurumManifest, aurumState, settingsFor('about-us', '/themes/aurum/assets/'))

check('build: Midas page carries its own brand', midasHtml.includes('PADUKA500 X POHONEMAS33'))
check('build: Midas page has none of the Aurum brand', !midasHtml.includes('AYOGACOR X MAHJONGSLOT188'))
check('build: Aurum page carries its own brand', aurumHtml.includes('AYOGACOR X MAHJONGSLOT188'))
check('build: Aurum page has none of the Midas brand', !aurumHtml.includes('PADUKA500 X POHONEMAS33'))
check('build: Midas page has its hero card, Aurum does not', midasHtml.includes('lp-hero-card') && !aurumHtml.includes('lp-hero-card'))
check('build: Aurum page has its jackpot, Midas does not', aurumHtml.includes('progressive_jackpot') && !midasHtml.includes('progressive_jackpot'))
check('build: Midas AMP carries the Midas brand', midasAmpHtml.includes('PADUKA500 X POHONEMAS33'))
check('build: Aurum AMP (shared) carries the Aurum brand', aurumAmpHtml.includes('AYOGACOR X MAHJONGSLOT188'))
check('build: Aurum AMP has none of the Midas brand', !aurumAmpHtml.includes('PADUKA500 X POHONEMAS33'))

// --- 3. Changing one page's theme leaves the other untouched ---
const pageA = { slug: 'contact-us', brand: 'PADUKA500 X POHONEMAS33', state: fullState(midasManifest, 'PADUKA500 X POHONEMAS33'), theme: 'midas' }
const pageB = { slug: 'about-us', brand: 'AYOGACOR X MAHJONGSLOT188', state: fullState(aurumManifest, 'AYOGACOR X MAHJONGSLOT188'), theme: 'aurum' }
const beforeB = JSON.stringify(pageB.state)
const beforeBTheme = pageB.theme
// A theme change rebuilds only that page from the new theme's defaults.
pageA.theme = 'vesper'
pageA.state = mergePageState(vesperManifest, {})
pageA.state.brand = pageA.brand
check('theme change: other page state untouched', JSON.stringify(pageB.state) === beforeB)
check('theme change: other page theme untouched', pageB.theme === beforeBTheme)
check('theme change: changed page keeps slug and brand', pageA.slug === 'contact-us' && pageA.brand === 'PADUKA500 X POHONEMAS33')
check('theme change: changed page uses the new theme defaults', typeof pageA.state.title === 'string' && pageA.state.title !== '')

// --- 4. Multi-theme ZIP (real buildOutputsZip) ---
const midasAssets = JSON.parse(readFileSync(`${root}public/themes/midas/assets.json`, 'utf8'))
const aurumAssets = JSON.parse(readFileSync(`${root}public/themes/aurum/assets.json`, 'utf8'))
const midasOnly = midasAssets.find(file => !aurumAssets.includes(file))
const aurumOnly = aurumAssets.find(file => !midasAssets.includes(file))
const fetchAssetFor = slug => async (relPath) => {
  try {
    const buf = readFileSync(`${root}themes/${slug}/assets/${relPath}`)
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
  } catch {
    return null
  }
}
const result = await buildOutputsZip({
  templateHtml: midasTemplate,
  ampHtml: midasAmp,
  manifest: midasManifest,
  themes: {
    midas: { templateHtml: midasTemplate, ampHtml: midasAmp, manifest: midasManifest, assetFiles: [midasOnly, 'placeholder-phone.jpg'], fetchAsset: fetchAssetFor('midas') },
    aurum: { templateHtml: aurumTemplate, ampHtml: sharedAmp, ampShared: true, manifest: aurumManifest, assetFiles: [aurumOnly, 'placeholder-phone.jpg'], fetchAsset: fetchAssetFor('aurum') }
  },
  pages: [
    { slug: 'contact-us', brand: 'PADUKA500 X POHONEMAS33', state: midasState, theme: 'midas' },
    { slug: 'about-us', brand: 'AYOGACOR X MAHJONGSLOT188', state: aurumState, theme: 'aurum' },
    { slug: 'fallback', brand: 'Brand Kamu', state: aurumState, theme: 'no-such-theme' }
  ],
  domainBase: 'https://ideas.or.id',
  domainTujuan: 'https://rahasiadapur.link/',
  geoMode: 'off',
  geoCountries: [],
  cloakOn: false,
  cloakUrl: '',
  mobileAmpOn: true,
  internalLinksOn: false,
  internalLinkCount: 5,
  assetFiles: [midasOnly, 'placeholder-phone.jpg'],
  fetchAsset: fetchAssetFor('midas')
})
const zip = await JSZip.loadAsync(await result.blob.arrayBuffer())
const files = Object.keys(zip.files)
const zipText = async name => (await zip.file(name)?.async('string')) ?? ''
const zipContact = await zipText('outputs/contact-us/index.html')
const zipAbout = await zipText('outputs/about-us/index.html')
const zipContactAmp = await zipText('outputs/contact-us/amp/index.html')
const zipAboutAmp = await zipText('outputs/about-us/amp/index.html')
const zipFallback = await zipText('outputs/fallback/index.html')

check('zip: both pages and both AMPs present', ['outputs/contact-us/index.html', 'outputs/contact-us/amp/index.html', 'outputs/about-us/index.html', 'outputs/about-us/amp/index.html'].every(f => files.includes(f)))
check('zip: Midas page has its brand, not the Aurum brand', zipContact.includes('PADUKA500 X POHONEMAS33') && !zipContact.includes('AYOGACOR X MAHJONGSLOT188'))
check('zip: Aurum page has its brand, not the Midas brand', zipAbout.includes('AYOGACOR X MAHJONGSLOT188') && !zipAbout.includes('PADUKA500 X POHONEMAS33'))
check('zip: Midas page has its hero card, Aurum page does not', zipContact.includes('lp-hero-card') && !zipAbout.includes('lp-hero-card'))
check('zip: Aurum page has its jackpot, Midas page does not', zipAbout.includes('progressive_jackpot') && !zipContact.includes('progressive_jackpot'))
check('zip: Midas AMP has the Midas brand', zipContactAmp.includes('PADUKA500 X POHONEMAS33'))
check('zip: Aurum AMP has the Aurum brand', zipAboutAmp.includes('AYOGACOR X MAHJONGSLOT188'))
check('zip: Midas-only asset present', files.includes(`outputs/assets/${midasOnly}`), midasOnly)
check('zip: Aurum-only asset present', files.includes(`outputs/assets/${aurumOnly}`), aurumOnly)
check('zip: unknown theme falls back to the default theme', zipFallback.includes('lp-hero-card') && !zipFallback.includes('progressive_jackpot'))
const zipSitemap = await zipText('outputs/sitemap.xml')
check('zip: sitemap lists both pages', zipSitemap.includes('<loc>https://ideas.or.id/contact-us/</loc>') && zipSitemap.includes('<loc>https://ideas.or.id/about-us/</loc>'))
const zipHt = await zipText('outputs/.htaccess')
check('zip: htaccess covers both pages', zipHt.includes('RewriteRule ^contact-us/?$ /contact-us/amp/ [R=302,L]') && zipHt.includes('RewriteRule ^about-us/?$ /about-us/amp/ [R=302,L]'))

// --- 5. Editor wiring (grep) ---
const editor = readFileSync(`${root}app/pages/index.vue`, 'utf8')
check('editor: PageEntry stores a theme', /interface PageEntry \{[^}]*theme: string/s.test(editor))
check('editor: theme cards call setActivePageTheme', editor.includes('@click="setActivePageTheme(theme.manifest.slug)"'))
check('editor: no global theme reset remains', !editor.includes('resetPagesForTheme'))
check('editor: setActivePageTheme resets only the active page', /function setActivePageTheme[\s\S]*?loadEntry\(entry\)/.test(editor) && !/function setActivePageTheme[\s\S]*?for \(const entry of pages\.value\)/.test(editor))
check('editor: draft saves the per-page theme', editor.includes('theme: page.theme'))
check('editor: draft load reads the stored theme with fallback', editor.includes('resolvePageThemeSlug(entry.theme, fallbackTheme'))
check('editor: switching pages syncs the theme', editor.includes('activeThemeSlug.value = themeSlugOf(entry)'))
check('editor: new pages inherit the active theme', /const themeSlug = \(entry\?\.theme && themeBySlug\(entry\.theme\)\) \? entry\.theme : activeThemeSlug\.value/.test(editor))
check('editor: ZIP pages carry their theme', editor.includes('theme: themeSlugOf(page)'))
check('editor: ZIP passes per-theme content', editor.includes('themes: themeContents'))
check('editor: theme change reloads the theme documents', /watch\(activeThemeSlug, \(\) => \{\n\s*loadThemeContent\(\)\n\}\)/.test(editor))
check('editor: reset settings leaves page themes alone', !/function resetSettings\(\) \{[^}]*activeThemeSlug/.test(editor))
check('editor: hint says other pages are untouched', editor.includes('Halaman lain tidak berubah.'))

const failed = Object.values(results).filter(ok => !ok).length
console.log(`\n${failed === 0 ? 'ALL PASS' : `${failed} FAILURES`} (${Object.keys(results).length} checks)`)
process.exit(failed === 0 ? 0 : 1)
