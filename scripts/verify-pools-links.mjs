/**
 * Verify the copy pool + spintax and internal link features.
 * Imports the REAL utils (app/utils/copyPool.ts, app/utils/internalLinks.ts)
 * via Node type-stripping, checks pool loading, spintax expansion, distinct
 * Array pages, identical LP/AMP copy, the related-links block in human/BOT/
 * AMP and in the ZIP, then renders the built human page in sandboxed
 * Chromium via file:// and screenshots the related block.
 *
 * Usage: node scripts/verify-pools-links.mjs
 * Writes: .verify/pools-links/toto-4d.html, shot-related-links.png
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, symlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import { parsePoolText, spinText, hasUnresolvedSpintax, spinPoolSet } from '../app/utils/copyPool.ts'
import { injectRelatedLinks, pickRelatedPages, renderRelatedBlock, RELATED_BLOCK_MARKER } from '../app/utils/internalLinks.ts'
import { buildTheme, resolveAmpUrl } from '../app/utils/buildTheme.ts'
import { buildBot } from '../app/utils/buildBot.ts'
import { buildOutputsZip } from '../app/utils/zipExport.ts'
import { slugify } from '../app/utils/importExport.ts'
import JSZip from 'jszip'

const root = new URL('..', import.meta.url).pathname
const outDir = `${root}.verify/pools-links`
mkdirSync(outDir, { recursive: true })

const results = {}
const check = (name, ok, detail = '') => {
  results[name] = { ok: Boolean(ok), detail }
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

// --- Pool files on disk ---
const poolFiles = {
  title: readFileSync(`${root}public/pools/210-title.txt`, 'utf8'),
  meta: readFileSync(`${root}public/pools/210-meta-description.txt`, 'utf8'),
  description: readFileSync(`${root}public/pools/210-deskripsi.txt`, 'utf8'),
  brand: readFileSync(`${root}public/pools/210-brand.txt`, 'utf8'),
  image: readFileSync(`${root}public/pools/gambar.txt`, 'utf8')
}
const pools = {
  title: parsePoolText(poolFiles.title),
  meta: parsePoolText(poolFiles.meta),
  description: parsePoolText(poolFiles.description),
  brand: parsePoolText(poolFiles.brand),
  image: parsePoolText(poolFiles.image)
}
check('pools: 210 title variants', pools.title.length === 210, `${pools.title.length}`)
check('pools: 210 meta variants', pools.meta.length === 210, `${pools.meta.length}`)
check('pools: 210 description variants', pools.description.length === 210, `${pools.description.length}`)
check('pools: 210 brand variants', pools.brand.length === 210, `${pools.brand.length}`)
check('pools: 10 image variants', pools.image.length === 10, `${pools.image.length}`)
check('pools: BOM stripped from the first line', !pools.title[0].startsWith('\uFEFF') && !pools.brand[0].startsWith('\uFEFF'))
check('pools: no empty lines kept', Object.values(pools).every(lines => lines.every(line => line !== '')))
check('pools: brands are the owner brands', pools.brand.includes('MANCINGDFUIT') && pools.brand.includes('ROBOPRAGMA'))

// --- Spintax engine ---
check('spintax: plain text is unchanged', spinText('no spintax here') === 'no spintax here')
const twoOption = spinText('{Resmi|Legal|Sah}')
check('spintax: one option is picked', ['Resmi', 'Legal', 'Sah'].includes(twoOption), twoOption)
const nested = spinText('A {x|{y|z}} B')
check('spintax: nested groups resolve with no braces left', /^A [xyz] B$/.test(nested) && !hasUnresolvedSpintax(nested), nested)
const spunMany = new Set(Array.from({ length: 30 }, () => spinText('Situs {Gacor|Maxwin|Jackpot} {Hari Ini|Sekarang|2026}')))
check('spintax: repeated spins vary', spunMany.size >= 3, `${spunMany.size} distinct of 30 spins`)
check('spintax: spun line has no unresolved group', !hasUnresolvedSpintax(spinText(pools.title[0])))

// --- Pool set: sequential index, distinct pages ---
const spunFive = [0, 1, 2, 3, 4].map(i => spinPoolSet(pools, i))
const distinct = key => new Set(spunFive.map(spun => spun[key])).size
check('pool-set: 5 pages get 5 distinct titles', distinct('title') === 5)
check('pool-set: 5 pages get 5 distinct metas', distinct('meta') === 5)
check('pool-set: 5 pages get 5 distinct descriptions', distinct('description') === 5)
check('pool-set: 5 pages get 5 distinct brands', distinct('brand') === 5)
check('pool-set: index past the pool wraps instead of failing', spinPoolSet(pools, 211).title !== '' && spinPoolSet(pools, 211).brand !== '')
check('pool-set: empty pools spin to empty strings', JSON.stringify(spinPoolSet({ title: [], meta: [], description: [], brand: [], image: [] })) === JSON.stringify({ title: '', meta: '', description: '', brand: '', image: '' }))

// --- Array simulation: phrase becomes the slug, pool fills the copy ---
const phrases = ['toto 4d', 'slot gacor', 'toto macau', 'link alternatif', 'situs toto']
const arrayPages = phrases.map((phrase, i) => {
  const spun = spinPoolSet(pools, i)
  return { slug: slugify(phrase), title: spun.title, meta: spun.meta, brand: spun.brand }
})
check('array: phrase becomes the slug', arrayPages[0].slug === 'toto-4d' && arrayPages[3].slug === 'link-alternatif')
check('array: 5 pages get distinct titles', new Set(arrayPages.map(p => p.title)).size === 5)
check('array: 5 pages get distinct brands', new Set(arrayPages.map(p => p.brand)).size === 5)

// --- Spun copy is identical between LP and AMP ---
const manifest = JSON.parse(readFileSync(`${root}themes/midas/manifest.json`, 'utf8'))
const template = readFileSync(`${root}themes/midas/template.html`, 'utf8')
const amp = readFileSync(`${root}themes/midas/amp.html`, 'utf8')
const bot = readFileSync(`${root}themes/midas/bot.html`, 'utf8')

function defaultState(extra = {}) {
  const state = {}
  for (const field of manifest.fields) {
    if (field.default !== undefined) {
      state[field.key] = JSON.parse(JSON.stringify(field.default))
    }
  }
  return { ...state, ...extra }
}

const spun0 = spinPoolSet(pools, 0)
const pageState = defaultState({
  brand: spun0.brand,
  title: spun0.title,
  meta_description: spun0.meta,
  hero_image_url: spun0.image
})
const settings = {
  domainDasar: 'https://brandkamu.id',
  domainTujuan: 'https://tujuan.example',
  slug: 'toto-4d',
  assetBase: 'assets/'
}
const html = buildTheme(template, manifest, pageState, settings)
const ampHtml = buildTheme(amp, manifest, pageState, settings)
check('lp-amp: spun title is identical in LP and AMP', html.includes(spun0.title) && ampHtml.includes(spun0.title))
check('lp-amp: spun meta is identical in LP and AMP', html.includes(spun0.meta) && ampHtml.includes(spun0.meta))
check('lp-amp: spun brand is identical in LP and AMP', html.includes(spun0.brand) && ampHtml.includes(spun0.brand))
check('lp-amp: spun values carry no braces into LP and AMP',
  !hasUnresolvedSpintax(spun0.title) && !hasUnresolvedSpintax(spun0.meta)
  && !hasUnresolvedSpintax(spun0.brand) && !hasUnresolvedSpintax(spun0.description))

// --- Internal links: circular neighbor pick ---
const pageTitles = ['Toto 4D', 'Slot Gacor', 'Toto Macau', 'Link Alternatif', 'Situs Toto', 'Bandar Togel', 'Live Casino']
const relatedPages = pageTitles.map((title) => {
  const slug = slugify(title)
  const pageSettings = { ...settings, slug, ampPath: 'amp' }
  return { slug, title, ampUrl: resolveAmpUrl(defaultState(), pageSettings) }
})
const firstFive = pickRelatedPages(relatedPages, 0, 5)
check('links: page 0 links to the next 5 pages', firstFive.map(p => p.slug).join(',') === 'slot-gacor,toto-macau,link-alternatif,situs-toto,bandar-togel')
check('links: no self-link', !firstFive.some(p => p.slug === 'halaman-1' || p.slug === 'toto-4d'))
const wrapped = pickRelatedPages(relatedPages, 6, 5)
check('links: last page wraps around to the first pages', wrapped.map(p => p.slug).join(',') === 'toto-4d,slot-gacor,toto-macau,link-alternatif,situs-toto')
check('links: count caps at N-1', pickRelatedPages(relatedPages, 0, 99).length === 6)
check('links: one page links nowhere', pickRelatedPages([relatedPages[0]], 0, 5).length === 0)
check('links: count 0 links nowhere', pickRelatedPages(relatedPages, 0, 0).length === 0)

// --- Render + inject ---
const relatedBlockOf = html => html.match(/<nav class="lpgen-related"[\s\S]*?<\/nav>/)?.[0] ?? ''
const humanBlock = renderRelatedBlock(firstFive, false)
const ampBlock = renderRelatedBlock(firstFive, true)
check('links: block has 5 links and a heading', (humanBlock.match(/<li>/g) ?? []).length === 5 && humanBlock.includes('Halaman Terkait'))
check('links: human links are relative', humanBlock.includes('href="/slot-gacor/"') && !humanBlock.includes('https://brandkamu.id'))
check('links: AMP links point to AMP URLs', ampBlock.includes('/slot-gacor/amp/') && ampBlock.includes('/toto-macau/amp/'))
check('links: empty targets render no block', renderRelatedBlock([], false) === '')
const injected = injectRelatedLinks(html, humanBlock)
check('links: block sits before </body>', injected.indexOf(RELATED_BLOCK_MARKER) !== -1 && injected.indexOf(RELATED_BLOCK_MARKER) < injected.toLowerCase().lastIndexOf('</body>'))
check('links: double inject stays single', (injectRelatedLinks(injected, humanBlock).match(new RegExp(RELATED_BLOCK_MARKER, 'g')) ?? []).length === 1)
check('links: no body tag appends at the end', injectRelatedLinks('<p>hi</p>', humanBlock).endsWith(humanBlock))
check('links: empty block leaves HTML unchanged', injectRelatedLinks(html, '') === html)

// --- Build integration: human, BOT, AMP ---
const botHtml = buildBot(bot, manifest, pageState, settings)
const botLinked = injectRelatedLinks(botHtml, humanBlock)
const botBlock = relatedBlockOf(botLinked)
check('links: BOT page carries the block', botBlock !== '' && (botBlock.match(/<li>/g) ?? []).length === 5)
const ampLinked = injectRelatedLinks(ampHtml, ampBlock)
check('links: AMP page carries the block with AMP URLs', relatedBlockOf(ampLinked).includes('/slot-gacor/amp/'))
check('links: block absent when the feature is off', !html.includes(RELATED_BLOCK_MARKER) && !botHtml.includes(RELATED_BLOCK_MARKER))

// --- ZIP export with internal links ---
const zipPages = relatedPages.map(page => ({
  slug: page.slug,
  brand: 'Brand Kamu',
  state: defaultState({ title: page.title })
}))
const zipOn = await buildOutputsZip({
  templateHtml: template, ampHtml: amp, ampShared: false, manifest,
  pages: zipPages,
  domainBase: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example',
  geoMode: 'off', geoCountries: [], cloakOn: false, cloakUrl: '',
  mobileAmpOn: false, internalLinksOn: true, internalLinkCount: 5,
  assetFiles: [], fetchAsset: async () => null
})
const zip = await JSZip.loadAsync(await zipOn.blob.arrayBuffer())
const zipHuman = await zip.file('outputs/toto-4d/index.html').async('string')
const zipHumanBlock = relatedBlockOf(zipHuman)
check('links: ZIP human page has 5 links, no self-link',
  (zipHumanBlock.match(/<li>/g) ?? []).length === 5 && !zipHumanBlock.includes('href="/toto-4d/"'))
const zipAmp = await zip.file('outputs/toto-4d/amp/index.html').async('string')
check('links: ZIP AMP page links to AMP URLs',
  relatedBlockOf(zipAmp).includes('/slot-gacor/amp/'))
const zipOff = await buildOutputsZip({
  templateHtml: template, ampHtml: amp, ampShared: false, manifest,
  pages: zipPages,
  domainBase: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example',
  geoMode: 'off', geoCountries: [], cloakOn: false, cloakUrl: '',
  mobileAmpOn: false, internalLinksOn: false, internalLinkCount: 5,
  assetFiles: [], fetchAsset: async () => null
})
const zipOffFiles = await JSZip.loadAsync(await zipOff.blob.arrayBuffer())
const zipOffHuman = await zipOffFiles.file('outputs/toto-4d/index.html').async('string')
check('links: ZIP without the toggle has no block', !zipOffHuman.includes(RELATED_BLOCK_MARKER))

// --- Editor wiring (source checks) ---
const editorSrc = readFileSync(`${root}app/pages/index.vue`, 'utf8')
check('editor: Pool Copy card exists', editorSrc.includes('Pool copy (spintax)') && editorSrc.includes('spinPoolSet'))
check('editor: Array loads the 10.057 keyword file', editorSrc.includes('array-10057.txt') && editorSrc.includes('loadBigArray'))
check('editor: internal link settings exist', editorSrc.includes('Internal link') && editorSrc.includes('internalLinksOn') && editorSrc.includes('internalLinkCount'))
check('editor: ZIP passes the link settings', editorSrc.includes('internalLinksOn: internalLinksOn.value'))

// --- Write the staged page and screenshot the related block ---
writeFileSync(`${outDir}/toto-4d.html`, injected)
const assetsLink = `${outDir}/assets`
if (!existsSync(assetsLink)) {
  symlinkSync(`${root}themes/midas/assets`, assetsLink, 'dir')
}

const require = createRequire(import.meta.url)
const puppeteer = require('/home/hatch/workspace/.shot/node_modules/puppeteer-core')

const browser = await puppeteer.launch({
  executablePath: '/opt/hatch/bin/hatch-chromium-sandbox',
  headless: 'new',
  pipe: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--disable-extensions', '--no-first-run', '--force-device-scale-factor=1']
})
const sleep = ms => new Promise(r => setTimeout(r, ms))
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 1280, height: 900 })
  await page.goto(`file://${outDir}/toto-4d.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(2000)
  const probe = await page.evaluate((expectedTitle) => {
    document.querySelector('#gacorPopup')?.remove()
    const block = document.querySelector('[data-lpgen-related]')
    const links = block ? [...block.querySelectorAll('a')] : []
    return {
      title: document.title,
      titleMatchesPool: document.title === expectedTitle,
      blockPresent: Boolean(block),
      linkCount: links.length,
      hrefs: links.map(a => a.getAttribute('href')),
      heading: block?.querySelector('h2')?.textContent ?? ''
    }
  }, spun0.title)
  check('browser: related block renders with 5 links', probe.blockPresent && probe.linkCount === 5, JSON.stringify(probe.hrefs))
  check('browser: page title is the spun pool title', probe.titleMatchesPool, probe.title.slice(0, 80))
  check('browser: no self-link in the block', !probe.hrefs.includes('/toto-4d/'), probe.hrefs.join(','))
  await page.evaluate(() => document.querySelector('[data-lpgen-related]')?.scrollIntoView({ block: 'center' }))
  await sleep(500)
  await page.screenshot({ path: `${root}shot-related-links.png`, fullPage: true })
  console.log('wrote shot-related-links.png')
} finally {
  await browser.close()
}

const failed = Object.values(results).filter(r => !r.ok)
console.log(`\n${Object.keys(results).length - failed.length}/${Object.keys(results).length} checks passed.`)
if (failed.length) {
  process.exit(1)
}
