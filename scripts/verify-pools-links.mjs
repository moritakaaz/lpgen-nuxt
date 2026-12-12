/**
 * Verify the copy pool + spintax and internal link features.
 * Imports the REAL utils (app/utils/copyPool.ts, app/utils/internalLinks.ts)
 * via Node type-stripping, checks pool loading, spintax expansion, distinct
 * Array pages, identical LP/AMP copy, the related-links block in human/BOT/
 * AMP and in the ZIP, then renders the built human page in sandboxed
 * Chromium via file:// and screenshots the related block.
 * It also covers the three follow-up fixes: the description field in both
 * manifests (Fix 1), the {keyword} placeholder in spun copy (Fix 2), and
 * the styled Halaman Terkait block in human/BOT/AMP (Fix 3). It also covers
 * the related-anchor fix: {brand} and {keyword} in a target title resolve
 * to the target page's own brand and slug (Fix 4).
 *
 * Usage: node scripts/verify-pools-links.mjs
 * Writes: .verify/pools-links/toto-4d.html,
 *         .verify/pools-links/keyword-toto-4d.html,
 *         .verify/pools-links/brand-about-us.html,
 *         .verify/pools-links/h1-toto-4d.html,
 *         shot-related-links.png, shot-pool-keyword.png, shot-related-brand.png,
 *         shot-h1-pool.png
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, symlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import { emptyPoolSet, parsePoolText, spinText, hasUnresolvedSpintax, spinPoolSet, spinTextSeeded, slugKeyword, previewArrayPages } from '../app/utils/copyPool.ts'
import { injectRelatedLinks, pickRelatedPages, renderRelatedBlock, RELATED_BLOCK_MARKER } from '../app/utils/internalLinks.ts'
import { buildTheme, buildSharedAmp, resolveAmpUrl, canonicalUrlFor } from '../app/utils/buildTheme.ts'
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

// --- Pool files on disk: one pool per theme (Midas first), brand shared ---
const poolFiles = {
  title: readFileSync(`${root}public/pools/midas/midas-title.txt`, 'utf8'),
  meta: readFileSync(`${root}public/pools/midas/midas-meta-description.txt`, 'utf8'),
  description: readFileSync(`${root}public/pools/midas/midas-deskripsi.txt`, 'utf8'),
  brand: readFileSync(`${root}public/pools/210-brand.txt`, 'utf8')
}
const pools = {
  title: parsePoolText(poolFiles.title),
  meta: parsePoolText(poolFiles.meta),
  description: parsePoolText(poolFiles.description),
  brand: parsePoolText(poolFiles.brand)
}
check('pools: 220 Midas title variants', pools.title.length === 220, `${pools.title.length}`)
check('pools: 220 Midas meta variants', pools.meta.length === 220, `${pools.meta.length}`)
check('pools: 220 Midas description variants', pools.description.length === 220, `${pools.description.length}`)
check('pools: 210 brand variants', pools.brand.length === 210, `${pools.brand.length}`)
check('pools: BOM stripped from the first line', !pools.title[0].startsWith('\uFEFF') && !pools.brand[0].startsWith('\uFEFF'))
check('pools: no empty lines kept', Object.values(pools).every(lines => lines.every(line => line !== '')))
check('pools: brands are the owner brands', pools.brand.includes('MANCINGDFUIT') && pools.brand.includes('ROBOPRAGMA'))
// Midas lines carry spintax groups within the per-file range. Title lines
// are short, meta and description lines are denser after the enrichments.
// No line repeats another line in its file.
const spintaxGroups = line => (line.match(/\{[^{}]*\|[^{}]*\}/g) ?? []).length
// Title rule: every title line spins to at least 13 words at minimum.
// Each {a|b} group contributes its fewest-word option, {brand} counts as
// 1 word, a token that is pure punctuation (':' after {brand}, '-', the
// trophy emoji) counts as 0.
const wordCount = text => text.split(/\s+/).filter(t => /[A-Za-z0-9]/.test(t)).length
const minSpunWords = line => wordCount(line.replace(/\{([^{}]*)\}/g, (_m, g) =>
  g.split('|').reduce((a, b) => (wordCount(a) <= wordCount(b) ? a : b))))
// Keyword rule: every pool line contains the exact phrase "slot gacor"
// in every possible spin. The phrase is guaranteed when it sits in fixed
// text, in every option of a group, or across a boundary in every
// combination. {brand} and {{canonical}} placeholders are not words.
const slotGacorPhrase = /\bslot\s+gacor\b/i
const poolParts = (line) => {
  const parts = []
  let i = 0
  let buf = ''
  const flush = () => {
    if (buf) {
      parts.push(['fixed', buf])
      buf = ''
    }
  }
  while (i < line.length) {
    if (line.startsWith('{{', i)) {
      const j = line.indexOf('}}', i)
      flush()
      parts.push(['ph', line.slice(i, j + 2)])
      i = j + 2
    } else if (line[i] === '{') {
      let depth = 0
      let j = i
      while (j < line.length) {
        if (line[j] === '{') depth++
        else if (line[j] === '}' && --depth === 0) break
        j++
      }
      const inner = line.slice(i + 1, j)
      flush()
      if (inner.includes('|')) {
        const opts = []
        let d = 0
        let cur = ''
        for (const ch of inner) {
          if (ch === '{') d++
          else if (ch === '}') d--
          if (ch === '|' && d === 0) {
            opts.push(cur)
            cur = ''
          } else cur += ch
        }
        opts.push(cur)
        parts.push(['group', opts])
      } else {
        parts.push(['ph', line.slice(i, j + 1)])
      }
      i = j + 1
    } else {
      buf += line[i]
      i++
    }
  }
  flush()
  return parts
}
const guaranteesSlotGacor = (line) => {
  const parts = poolParts(line)
  const endsSlot = ([kind, val]) => kind === 'fixed'
    ? /\bslot\s*$/i.test(val)
    : kind === 'group' && val.every(o => /\bslot\s*$/i.test(o.trim()))
  const startsGacor = ([kind, val]) => kind === 'fixed'
    ? /^\s*gacor\b/i.test(val)
    : kind === 'group' && val.every(o => /^\s*gacor\b/i.test(o))
  return parts.some(([kind, val], idx) =>
    (kind === 'fixed' && slotGacorPhrase.test(val))
    || (kind === 'group' && val.every(o => slotGacorPhrase.test(o)))
    || (idx + 1 < parts.length && endsSlot([kind, val]) && startsGacor(parts[idx + 1])))
}
const groupRange = { title: [2, 6], meta: [10, 20], description: [12, 20] }
for (const key of ['title', 'meta', 'description']) {
  const [min, max] = groupRange[key]
  check(`pools: Midas ${key} lines carry ${min} to ${max} spintax groups each`,
    pools[key].every(line => spintaxGroups(line) >= min && spintaxGroups(line) <= max),
    `min ${Math.min(...pools[key].map(spintaxGroups))}, max ${Math.max(...pools[key].map(spintaxGroups))}`)
  check(`pools: no duplicate ${key} lines`, new Set(pools[key]).size === pools[key].length)
}
check('pools: every Midas title line spins to at least 13 words',
  pools.title.every(line => minSpunWords(line) >= 13),
  `min ${Math.min(...pools.title.map(minSpunWords))} words`)
for (const key of ['title', 'meta', 'description']) {
  check(`pools: every Midas ${key} line contains "slot gacor" in every spin`,
    pools[key].every(guaranteesSlotGacor),
    `${pools[key].filter(guaranteesSlotGacor).length}/${pools[key].length} lines`)
}

// --- Spintax engine ---
check('spintax: plain text is unchanged', spinText('no spintax here') === 'no spintax here')
const twoOption = spinText('{Resmi|Legal|Sah}')
check('spintax: one option is picked', ['Resmi', 'Legal', 'Sah'].includes(twoOption), twoOption)
const nested = spinText('A {x|{y|z}} B')
check('spintax: nested groups resolve with no braces left', /^A [xyz] B$/.test(nested) && !hasUnresolvedSpintax(nested), nested)
const spunMany = new Set(Array.from({ length: 30 }, () => spinText('Situs {Gacor|Maxwin|Jackpot} {Hari Ini|Sekarang|2026}')))
check('spintax: repeated spins vary', spunMany.size >= 3, `${spunMany.size} distinct of 30 spins`)
check('spintax: spun line has no unresolved group', !/\{[^{}]*\|[^{}]*\}/.test(spinText(pools.title[0])))

// --- Fix 2: {keyword} placeholder, replaced before spintax ---
check('keyword: plain text keeps the phrase',
  spinText('Main {keyword} hari ini', 'toto 4d') === 'Main toto 4d hari ini')
const kwSpun = spinText('{Situs|Bandar} {keyword} {Gacor|Maxwin}', 'slot gacor')
check('keyword: spintax still spins around the phrase',
  /^(Situs|Bandar) slot gacor (Gacor|Maxwin)$/.test(kwSpun), kwSpun)
check('keyword: empty keyword drops the placeholder',
  spinText('A {keyword} B') === 'A  B' && !spinText('A {keyword} B').includes('{keyword}'))
const kwPools = {
  title: ['{keyword} {Gacor|Maxwin} Terpercaya'],
  meta: ['Main {keyword} {hari ini|sekarang} di situs resmi'],
  description: ['Panduan {keyword} terlengkap untuk pemain baru'],
  brand: ['ROBOPRAGMA']
}
const kwSet = spinPoolSet(kwPools, 0, 0, 'toto 4d')
check('keyword: pool set puts the phrase in title, meta, and description',
  kwSet.title.startsWith('toto 4d') && kwSet.meta.includes('toto 4d') && kwSet.description.includes('toto 4d'),
  JSON.stringify(kwSet))
check('keyword: no literal placeholder left in the spun set',
  !Object.values(kwSet).some(value => value.includes('{keyword}')))
const kwSetNoPhrase = spinPoolSet(kwPools, 0, 0)
check('keyword: no phrase means no placeholder left',
  !Object.values(kwSetNoPhrase).some(value => value.includes('{keyword}')))
check('keyword: real spun values carry no placeholder',
  [0, 1, 2, 3, 4].every(i => !Object.values(spinPoolSet(pools, i, i)).some(value => value.includes('{keyword}'))))

// --- Pool set: sequential index, distinct pages ---
const spunFive = [0, 1, 2, 3, 4].map(i => spinPoolSet(pools, i, i))
const distinct = key => new Set(spunFive.map(spun => spun[key])).size
check('pool-set: 5 pages get 5 distinct titles', distinct('title') === 5)
check('pool-set: 5 pages get 5 distinct metas', distinct('meta') === 5)
check('pool-set: 5 pages get 5 distinct descriptions', distinct('description') === 5)
check('pool-set: 5 pages get 5 distinct brands', distinct('brand') === 5)
check('pool-set: index past the pool wraps instead of failing', spinPoolSet(pools, 211, 211).title !== '' && spinPoolSet(pools, 211, 211).brand !== '')
check('pool-set: empty pools spin to empty strings', JSON.stringify(spinPoolSet(emptyPoolSet(), 0, 0)) === JSON.stringify({ title: '', meta: '', description: '', brand: '' }))

// --- Array simulation: phrase becomes the slug, pool fills the copy ---
const phrases = ['toto 4d', 'slot gacor', 'toto macau', 'link alternatif', 'situs toto']
const arrayPages = phrases.map((phrase, i) => {
  const spun = spinPoolSet(pools, i, i)
  return { slug: slugify(phrase), title: spun.title, meta: spun.meta, brand: spun.brand }
})
check('array: phrase becomes the slug', arrayPages[0].slug === 'toto-4d' && arrayPages[3].slug === 'link-alternatif')
check('array: 5 pages get distinct titles', new Set(arrayPages.map(p => p.title)).size === 5)
check('array: 5 pages get distinct brands', new Set(arrayPages.map(p => p.brand)).size === 5)

// --- Fix 1 + Fix 2: Array pages take the phrase through spinPoolSet ---
const arrayPagesKw = phrases.map((phrase, i) => {
  const spun = spinPoolSet(pools, i, i, phrase)
  return { slug: slugify(phrase), title: spun.title, meta: spun.meta, description: spun.description, brand: spun.brand }
})
check('array: keyword pages get distinct descriptions',
  new Set(arrayPagesKw.map(p => p.description)).size === 5)
check('array: keyword pages carry no literal placeholder',
  arrayPagesKw.every(p => !Object.values(p).some(value => value.includes('{keyword}'))))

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

const spun0 = spinPoolSet(pools, 0, 0)
// Pool lines carry {brand} and {{canonical}} as placeholders; the build
// resolves both, so comparisons against built HTML use the resolved values.
const canonical0 = canonicalUrlFor({ domainDasar: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example', slug: 'toto-4d', assetBase: 'assets/' })
for (const key of ['title', 'meta', 'description']) {
  spun0[key] = spun0[key].split('{brand}').join(spun0.brand).split('{{canonical}}').join(canonical0)
}
// The description carries an HTML link, so browser textContent checks use
// the tag-stripped form.
const spunDescriptionText = spun0.description.replace(/<[^>]*>/g, '')
const pageState = defaultState({
  brand: spun0.brand,
  title: spun0.title,
  meta_description: spun0.meta,
  description: spun0.description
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

// --- Fix 1: description field in both manifests, tokenised in both templates ---
const descFieldOf = manifestJson => manifestJson.fields.find(field => field.key === 'description')
const midasDesc = descFieldOf(manifest)
const vesperManifest = JSON.parse(readFileSync(`${root}themes/vesper/manifest.json`, 'utf8'))
const vesperTemplate = readFileSync(`${root}themes/vesper/template.html`, 'utf8')
const vesperDesc = descFieldOf(vesperManifest)
check('fix1: Midas declares 58 fields with a description field',
  manifest.fields.length === 58 && midasDesc?.label === 'Deskripsi'
  && midasDesc?.token === '{{description}}' && midasDesc?.type === 'textarea',
  `${manifest.fields.length} fields`)
check('fix1: Vesper declares 48 fields with a description field',
  vesperManifest.fields.length === 48 && vesperDesc?.label === 'Deskripsi'
  && vesperDesc?.token === '{{description}}' && vesperDesc?.type === 'textarea',
  `${vesperManifest.fields.length} fields`)
check('fix1: description sits right after meta_description in both manifests',
  manifest.fields[3]?.key === 'description' && manifest.fields[2]?.key === 'meta_description'
  && vesperManifest.fields[3]?.key === 'description' && vesperManifest.fields[2]?.key === 'meta_description')
check('fix1: defaults use the single-brace brand form',
  midasDesc?.default.includes('{brand}') && !midasDesc?.default.includes('{{brand}}')
  && vesperDesc?.default.includes('{brand}') && !vesperDesc?.default.includes('{{brand}}'))
check('fix1: both templates carry exactly one description token',
  template.split('{{description}}').length - 1 === 1
  && vesperTemplate.split('{{description}}').length - 1 === 1)
check('fix1: Vesper FAQ answer is untouched by the token swap',
  vesperTemplate.includes('{{faq_a1}}') && vesperTemplate.includes('{{description}}</p>'))
check('fix1: spun description fills the Midas article paragraph',
  html.includes(`<p>${spun0.description}</p>`))
// One spin fills both themes, so the same spun description lands in each human page.
const vesperState = {}
for (const field of vesperManifest.fields) {
  if (field.default !== undefined) {
    vesperState[field.key] = JSON.parse(JSON.stringify(field.default))
  }
}
Object.assign(vesperState, {
  brand: spun0.brand, title: spun0.title, meta_description: spun0.meta, description: spun0.description
})
const vesperHtml = buildTheme(vesperTemplate, vesperManifest, vesperState, settings)
check('fix1: same spun description fills the Vesper article paragraph',
  vesperHtml.includes(spun0.description))
// Both AMP templates now carry a description slot (Item 14), so the spun
// description lands in the AMP article too. The check guards against a
// leaked token instead.
check('fix1: built AMP carries no unresolved description token',
  !ampHtml.includes('{{description}}') && !html.includes('{{description}}'))

// --- Internal links: circular neighbor pick ---
const pageTitles = ['Toto 4D', 'Slot Gacor', 'Toto Macau', 'Link Alternatif', 'Situs Toto', 'Bandar Togel', 'Live Casino']
const pageBrands = ['BAJAWATOTO', 'OLLO4D', 'BAJAWATOTO', 'KASKUS777', 'OLLO4D', 'BAJAWATOTO', 'KASKUS777']
const relatedPages = pageTitles.map((title, i) => {
  const slug = slugify(title)
  const pageSettings = { ...settings, slug, ampPath: 'amp' }
  return { slug, title, brand: pageBrands[i], ampUrl: resolveAmpUrl(defaultState(), pageSettings) }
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

// --- Fix 3: styled related block, inline styles for human/BOT, none for AMP ---
const styleCount = block => (block.match(/style="/g) ?? []).length
check('fix3: human block carries inline styles on nav, heading, list, and links',
  styleCount(humanBlock) === 8, `${styleCount(humanBlock)} style attributes`)
check('fix3: human block uses the dark card with a gold top border',
  humanBlock.includes('background:#111111') && humanBlock.includes('border-top:3px solid #f8ad17'))
check('fix3: AMP block carries zero inline style attributes',
  styleCount(ampBlock) === 0 && ampBlock.includes('class="lpgen-related"'))
check('fix3: AMP block keeps the heading and all 5 links',
  (ampBlock.match(/<li>/g) ?? []).length === 5 && ampBlock.includes('Halaman Terkait'))

// --- Build integration: human, BOT, AMP ---
const botHtml = buildBot(bot, manifest, pageState, settings)
const botLinked = injectRelatedLinks(botHtml, humanBlock)
const botBlock = relatedBlockOf(botLinked)
check('links: BOT page carries the block', botBlock !== '' && (botBlock.match(/<li>/g) ?? []).length === 5)
const ampLinked = injectRelatedLinks(ampHtml, ampBlock)
check('links: AMP page carries the block with AMP URLs', relatedBlockOf(ampLinked).includes('/slot-gacor/amp/'))
check('links: block absent when the feature is off', !html.includes(RELATED_BLOCK_MARKER) && !botHtml.includes(RELATED_BLOCK_MARKER))

// --- Fix 3: styling holds in BOT, in the AMP stylesheets, and in the ZIP ---
check('fix3: BOT block carries the same inline styles as the human block',
  botBlock.includes('style=') && botBlock.includes('background:#111111'))
check('fix3: injected AMP block carries zero inline style attributes',
  styleCount(relatedBlockOf(ampLinked)) === 0)
const sharedAmpHtml = buildSharedAmp(readFileSync(`${root}themes/shared/amp.html`, 'utf8'), manifest, pageState, settings)
check('fix3: shared AMP stylesheet styles the block in cyber red',
  sharedAmpHtml.includes('.lpgen-related') && sharedAmpHtml.includes('#ff174b'))
check('fix3: Midas AMP stylesheet styles the block in gold',
  ampHtml.includes('.lpgen-related') && ampHtml.includes('#f8ad17'))

// --- ZIP export with internal links ---
const zipPages = relatedPages.map(page => ({
  slug: page.slug,
  brand: page.brand,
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
check('fix3: ZIP human block is styled, ZIP AMP block has no inline style',
  styleCount(zipHumanBlock) > 0 && styleCount(relatedBlockOf(zipAmp)) === 0)

// --- Fix 4: {brand} and {keyword} in a related anchor resolve to the target ---
// The owner case: the /about-us/ page (brand OLLO4D X KASKUS777) links to
// /order/, whose title holds {brand}. The anchor must show the target's own
// brand BAJAWATOTO, never the literal placeholder or the active page brand.
const brandPages = [
  { slug: 'about-us', title: '{brand} Situs Toto Slot Gacor', brand: 'OLLO4D X KASKUS777', ampUrl: '/about-us/amp/' },
  { slug: 'order', title: '{brand} 🏆 Univer Situs Toto Slot Gacor #1 Server Thailand Gampang Maxwin Hari Ini', brand: 'BAJAWATOTO', ampUrl: '/order/amp/' },
  { slug: 'toto-4d', title: 'Main {keyword} di {brand}', brand: 'ROBOPRAGMA', ampUrl: '/toto-4d/amp/' }
]
const brandTargets = pickRelatedPages(brandPages, 0, 2)
const brandHumanBlock = renderRelatedBlock(brandTargets, false)
const brandAmpBlock = renderRelatedBlock(brandTargets, true)
check('fix4: anchor resolves {brand} to the target page brand',
  brandHumanBlock.includes('BAJAWATOTO 🏆 Univer Situs Toto Slot Gacor #1 Server Thailand Gampang Maxwin Hari Ini'))
check('fix4: anchor resolves a leftover {keyword} to the target slug as words',
  brandHumanBlock.includes('Main toto 4d di ROBOPRAGMA'))
check('fix4: no literal placeholder stays in the human block',
  !brandHumanBlock.includes('{brand}') && !brandHumanBlock.includes('{keyword}'))
check('fix4: the active page brand never leaks into the anchors',
  !brandHumanBlock.includes('OLLO4D X KASKUS777'))
check('fix4: AMP anchors resolve the placeholders too',
  brandAmpBlock.includes('BAJAWATOTO 🏆 Univer') && brandAmpBlock.includes('Main toto 4d di ROBOPRAGMA')
  && !brandAmpBlock.includes('{brand}') && !brandAmpBlock.includes('{keyword}'))
check('fix4: AMP anchors point to the AMP URLs',
  brandAmpBlock.includes('href="/order/amp/"') && brandAmpBlock.includes('href="/toto-4d/amp/"'))
const brandBotLinked = injectRelatedLinks(botHtml, brandHumanBlock)
check('fix4: BOT page carries the block with resolved anchors',
  relatedBlockOf(brandBotLinked).includes('BAJAWATOTO 🏆 Univer')
  && !relatedBlockOf(brandBotLinked).includes('{brand}'))
const brandZipPages = brandPages.map(page => ({
  slug: page.slug, brand: page.brand, state: defaultState({ title: page.title })
}))
const brandZip = await buildOutputsZip({
  templateHtml: template, ampHtml: amp, ampShared: false, manifest,
  pages: brandZipPages,
  domainBase: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example',
  geoMode: 'off', geoCountries: [], cloakOn: false, cloakUrl: '',
  mobileAmpOn: false, internalLinksOn: true, internalLinkCount: 5,
  assetFiles: [], fetchAsset: async () => null
})
const brandZipFiles = await JSZip.loadAsync(await brandZip.blob.arrayBuffer())
const brandZipHuman = await brandZipFiles.file('outputs/about-us/index.html').async('string')
const brandZipHumanBlock = relatedBlockOf(brandZipHuman)
check('fix4: ZIP human page shows the target brand in the anchor',
  brandZipHumanBlock.includes('BAJAWATOTO 🏆 Univer Situs Toto Slot Gacor #1 Server Thailand Gampang Maxwin Hari Ini')
  && !brandZipHumanBlock.includes('{brand}') && !brandZipHumanBlock.includes('{keyword}'))
const brandZipAmp = await brandZipFiles.file('outputs/about-us/amp/index.html').async('string')
check('fix4: ZIP AMP page shows the target brand in the anchor',
  relatedBlockOf(brandZipAmp).includes('BAJAWATOTO 🏆 Univer')
  && !relatedBlockOf(brandZipAmp).includes('{brand}'))
check('fix4: ZIP human block carries no literal placeholder',
  !zipHumanBlock.includes('{brand}') && !zipHumanBlock.includes('{keyword}'))

// --- Item 9 (H1 from the pool title) + Item 16 (Array spin preview) ---
// Expand one spintax line into every possible spin, to prove a previewed
// title really came from the pool line at its index.
function expandSpintax(text, keyword = '') {
  const out = text.split('{keyword}').join(keyword)
  // Only {a|b|c} groups expand. Single-brace placeholders like {brand}
  // stay untouched, like spinWith leaves them.
  const match = out.match(/\{([^{}]*\|[^{}]*)\}/)
  if (!match) {
    return [out]
  }
  return [...new Set(match[1].split('|'))]
    .flatMap(option => expandSpintax(out.replace(match[0], option), keyword))
}
const previewPhrases = ['toto 4d', 'slot gacor', 'toto macau', 'link alternatif', 'situs toto']
const previewRows = previewArrayPages(pools, previewPhrases, 0, 0, 'BAJAWATOTO')
check('preview: one row per selected phrase', previewRows.length === previewPhrases.length)
check('preview: rows keep the phrase and a spun title',
  previewRows.every(row => row.phrase !== '' && row.title !== ''))
check('preview: 5 rows get 5 distinct titles', new Set(previewRows.map(row => row.title)).size === 5)
check('preview: rows carry a pool brand',
  previewRows.every(row => pools.brand.includes(row.brand)))
check('preview: each row title is a valid spin of its pool line',
  previewRows.every((row, i) => expandSpintax(pools.title[i], row.phrase).includes(row.title)))
const previewAgain = previewArrayPages(pools, previewPhrases, 0, 0, 'BAJAWATOTO')
check('preview: re-spin stays on the same pool lines',
  previewAgain.every((row, i) => expandSpintax(pools.title[i], row.phrase).includes(row.title)))
const previewNoPool = previewArrayPages(emptyPoolSet(), previewPhrases, 0, 0, 'BAJAWATOTO')
check('preview: empty pools keep the phrase as the title',
  previewNoPool.every(row => row.title === row.phrase && row.brand === 'BAJAWATOTO'))
// The editor sets H1 to the previewed title per page, so H1 equals the
// spun title and stays unique across Array pages like the title.
const h1Pages = previewRows.map(row => ({ slug: slugify(row.phrase), title: row.title, h1: row.title }))
check('h1: H1 equals the spun title per Array page', h1Pages.every(p => p.h1 === p.title))
check('h1: H1 is unique across Array pages', new Set(h1Pages.map(p => p.h1)).size === h1Pages.length)
const h1State = defaultState({ brand: spun0.brand, title: spun0.title, h1: spun0.title, meta_description: spun0.meta, description: spun0.description })
const h1Html = buildTheme(template, manifest, h1State, settings)
const h1Amp = buildTheme(amp, manifest, h1State, settings)
const h1Bot = buildBot(bot, manifest, h1State, settings)
check('h1: built LP, AMP, and BOT all show the spun H1',
  h1Html.includes(spun0.title) && h1Amp.includes(spun0.title) && h1Bot.includes(spun0.title))

// --- Item 10: spintax in any field, seeded per page ---
const seededA = spinTextSeeded('Situs {Gacor|Maxwin|Jackpot} {Hari Ini|Sekarang}', 'toto-4d:title', 'toto 4d')
const seededB = spinTextSeeded('Situs {Gacor|Maxwin|Jackpot} {Hari Ini|Sekarang}', 'toto-4d:title', 'toto 4d')
check('seeded: same seed and text always pick the same options', seededA === seededB, seededA)
const seededMany = new Set(Array.from({ length: 10 }, (_, i) =>
  spinTextSeeded('Situs {Gacor|Maxwin|Jackpot} {Hari Ini|Sekarang|2026}', `page-${i}:title`)))
check('seeded: different seeds vary the picks', seededMany.size >= 3, `${seededMany.size} distinct`)
check('seeded: plain text is unchanged', spinTextSeeded('no spintax here', 'x:y') === 'no spintax here')
check('seeded: {brand} survives the spin',
  spinTextSeeded('{brand} situs {Gacor|Maxwin}', 'toto-4d:title').startsWith('{brand}'))
check('seeded: {{canonical}} survives the spin',
  spinTextSeeded('<a href="{{canonical}}">{brand}</a> hadir', 'toto-4d:description').includes('{{canonical}}'))
check('seeded: {keyword} resolves to the slug as words',
  /Main toto 4d (hari ini|sekarang)/.test(spinTextSeeded('Main {keyword} {hari ini|sekarang}', 'toto-4d:faq_a1', 'toto 4d')))
const spinState = defaultState({
  brand: spun0.brand,
  title: spun0.title,
  meta_description: spun0.meta,
  description: spun0.description,
  button2_text: 'DAFTAR {SEKARANG|DISINI|GRATIS}',
  h1: 'H1 {Gacor|Maxwin} Hari Ini'
})
const spinHtml = buildTheme(template, manifest, spinState, settings)
const spinAmp = buildTheme(amp, manifest, spinState, settings)
const spinShared = buildSharedAmp(readFileSync(`${root}themes/shared/amp.html`, 'utf8'), manifest, spinState, settings)
const spinBot = buildBot(bot, manifest, spinState, settings)
const buttonPick = spinHtml.match(/DAFTAR (SEKARANG|DISINI|GRATIS)/)?.[0] ?? ''
check('seeded: button spintax spins once in LP', buttonPick !== '', buttonPick)
check('seeded: button spintax matches in shared AMP and BOT',
  buttonPick !== '' && spinShared.includes(buttonPick) && spinBot.includes(buttonPick))
const h1Pick = spinHtml.match(/H1 (Gacor|Maxwin) Hari Ini/)?.[0] ?? ''
check('seeded: H1 spintax spins once in LP', h1Pick !== '', h1Pick)
check('seeded: H1 spintax matches in AMP and BOT',
  h1Pick !== '' && spinAmp.includes(h1Pick) && spinBot.includes(h1Pick))
check('seeded: no literal spintax group from the test fields survives',
  !spinHtml.includes('{SEKARANG|DISINI|GRATIS}') && !spinHtml.includes('{Gacor|Maxwin}')
  && !spinShared.includes('{SEKARANG|DISINI|GRATIS}') && !spinBot.includes('{SEKARANG|DISINI|GRATIS}'))
check('seeded: slug keyword helper reads the last segment as words',
  slugKeyword('toto-4d') === 'toto 4d' && slugKeyword('promo/order') === 'order'
  && slugKeyword('slot-gacor-hari-ini') === 'slot gacor hari ini')

// --- Item 11: Vesper FAQ answers vary per page through field spintax ---
const vesperBot = readFileSync(`${root}themes/vesper/bot.html`, 'utf8')
const faqAnswerLine = '{brand} merupakan platform {terbaik|terpercaya|paling gacor|paling mantap|paling cuan} untuk {keyword}.'
const faqSlugs = ['toto-4d', 'slot-gacor', 'toto-macau', 'link-alternatif', 'situs-toto', 'bandar-togel', 'live-casino', 'slot-777']
const faqPages = faqSlugs.map((slug) => {
  const faqState = {}
  for (const field of vesperManifest.fields) {
    if (field.default !== undefined) {
      faqState[field.key] = JSON.parse(JSON.stringify(field.default))
    }
  }
  faqState.brand = 'BAJAWATOTO'
  faqState.faq_a1 = faqAnswerLine
  const pageSettings = { ...settings, slug }
  const faqHtml = buildTheme(vesperTemplate, vesperManifest, faqState, pageSettings)
  const faqBot = buildBot(vesperBot, vesperManifest, faqState, pageSettings)
  const pick = doc => doc.match(/merupakan platform (terbaik|terpercaya|paling gacor|paling mantap|paling cuan) untuk [a-z0-9 ]+\./)?.[0] ?? ''
  const expected = spinTextSeeded(faqAnswerLine, `${slug}:faq-1`, slugKeyword(slug))
    .replace('{brand}', 'BAJAWATOTO')
  return { slug, lp: pick(faqHtml), bot: pick(faqBot), expected: expected.match(/merupakan platform [^.]*\./)?.[0] ?? '' }
})
check('faq: spun answer matches the seeded spin per page',
  faqPages.every(page => page.lp === page.expected), faqPages[0]?.lp ?? '')
check('faq: spun answer matches in human LP and BOT per page',
  faqPages.every(page => page.lp !== '' && page.lp === page.bot))
check('faq: answers vary across pages',
  new Set(faqPages.map(page => page.lp)).size >= 2, `${new Set(faqPages.map(page => page.lp)).size} distinct of ${faqPages.length}`)

// --- Item 12: alt text carries the keyword and brand ---
check('alt: shared AMP game alt is "<game> - <keyword> di <brand>"',
  sharedAmpHtml.includes(`alt="Zeus - toto 4d di ${spun0.brand}"`)
  && sharedAmpHtml.includes(`alt="Gatotkaca - toto 4d di ${spun0.brand}"`))
check('alt: shared AMP hero alt carries the keyword',
  sharedAmpHtml.includes(`alt="Banner ${spun0.brand} - toto 4d"`))
check('alt: Midas AMP game alt is "<game> - <keyword> di <brand>"',
  ampHtml.includes(`alt="Zeus - toto 4d di ${spun0.brand}"`)
  && ampHtml.includes(`alt="Gatotkaca - toto 4d di ${spun0.brand}"`))
check('alt: Midas AMP hero alt carries the keyword',
  ampHtml.includes(`alt="Banner ${spun0.brand} Slot Gacor - toto 4d"`))
check('alt: human LP hero alt carries the keyword',
  html.includes(`alt="Banner ${spun0.brand} - toto 4d"`))
check('alt: BOT game alt is "<game> - <keyword> di <brand>"',
  botHtml.includes(`alt="Zeus - toto 4d di ${spun0.brand}"`))

// --- Item 14: AMP description slot ---
check('amp-desc: Midas AMP opens the article with the spun description',
  ampHtml.includes(`<p class="lpgen-desc">${spun0.description}</p>`))
check('amp-desc: shared AMP opens the article with the spun description',
  sharedAmpHtml.includes(`<p class="lpgen-desc">${spun0.description}</p>`))
check('amp-desc: both AMPs keep the meta description',
  ampHtml.includes(spun0.meta) && sharedAmpHtml.includes(`<p>${spun0.meta}</p>`))
check('amp-desc: no unresolved description token in either AMP',
  !ampHtml.includes('{{description}}') && !sharedAmpHtml.includes('{{description}}'))

// --- Item 15: Midas og:image matches twitter:image ---
const midasTemplate = readFileSync(`${root}themes/midas/template.html`, 'utf8')
check('og: Midas template og:image uses the hero image token',
  midasTemplate.includes('<meta property="og:image" content="{{hero_image_url}}">')
  && !midasTemplate.includes('og:image" content="{{gal0_image_url}}"'))
const ogImage = html.match(/<meta property="og:image" content="([^"]*)">/)?.[1] ?? ''
const twitterImage = html.match(/<meta name="twitter:image" content="([^"]*)">/)?.[1] ?? ''
check('og: built og:image equals the default hero image URL', ogImage === 'assets/placeholder-phone.jpg', ogImage)
check('og: built og:image matches twitter:image', ogImage !== '' && ogImage === twitterImage)

// --- Editor wiring (source checks) ---
const editorSrc = readFileSync(`${root}app/pages/index.vue`, 'utf8')
check('editor: Pool Copy card exists', editorSrc.includes('Pool copy (spintax)') && editorSrc.includes('previewArrayPages'))
check('editor: built-in 10.057 keyword button is gone', !editorSrc.includes('loadBigArray') && !editorSrc.includes('Muat array 10.057'))
check('editor: internal link settings exist', editorSrc.includes('Internal link') && editorSrc.includes('internalLinksOn') && editorSrc.includes('internalLinkCount'))
check('editor: ZIP passes the link settings', editorSrc.includes('internalLinksOn: internalLinksOn.value'))
check('editor: Array preview shows spun values before creation',
  editorSrc.includes('Preview spin') && editorSrc.includes('arrayPreview')
  && editorSrc.includes('Spin ulang') && editorSrc.includes('generateArrayPreview'))
check('editor: Array creates pages from the previewed rows',
  editorSrc.includes('for (const row of arrayPreview.value)')
  && editorSrc.includes('brandPoolIndex.value += arrayPreview.value.length'))
check('editor: Array applies the spun description when the theme declares it',
  editorSrc.includes('state[descField.key] = row.description'))
check('editor: Array fills H1 from the pool title',
  editorSrc.includes('state.h1 = row.title') && editorSrc.includes('H1 mengikuti judul'))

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
  const probe = await page.evaluate((expectedTitle, expectedDescription) => {
    document.querySelector('#gacorPopup')?.remove()
    const block = document.querySelector('[data-lpgen-related]')
    const links = block ? [...block.querySelectorAll('a')] : []
    const blockStyle = block ? getComputedStyle(block) : null
    const heading = block?.querySelector('h2')
    return {
      title: document.title,
      titleMatchesPool: document.title === expectedTitle,
      descriptionShown: [...document.querySelectorAll('p')].some(p => p.textContent.includes(expectedDescription)),
      blockPresent: Boolean(block),
      linkCount: links.length,
      hrefs: links.map(a => a.getAttribute('href')),
      heading: block?.querySelector('h2')?.textContent ?? '',
      blockBackground: blockStyle?.backgroundColor ?? '',
      blockBorderTop: blockStyle?.borderTopColor ?? '',
      headingColor: heading ? getComputedStyle(heading).color : ''
    }
  }, spun0.title, spunDescriptionText)
  check('browser: related block renders with 5 links', probe.blockPresent && probe.linkCount === 5, JSON.stringify(probe.hrefs))
  check('browser: page title is the spun pool title', probe.titleMatchesPool, probe.title.slice(0, 80))
  check('browser: pool description shows in the article paragraph', probe.descriptionShown)
  check('browser: related block renders dark with a gold top border',
    probe.blockBackground === 'rgb(17, 17, 17)' && probe.blockBorderTop === 'rgb(248, 173, 23)',
    `${probe.blockBackground} / ${probe.blockBorderTop}`)
  check('browser: related heading renders gold', probe.headingColor === 'rgb(248, 173, 23)', probe.headingColor)
  check('browser: no self-link in the block', !probe.hrefs.includes('/toto-4d/'), probe.hrefs.join(','))
  await page.evaluate(() => document.querySelector('[data-lpgen-related]')?.scrollIntoView({ block: 'center' }))
  await sleep(500)
  await page.screenshot({ path: `${root}shot-related-links.png`, fullPage: true })
  console.log('wrote shot-related-links.png')
  await page.close()

  // Second staged page: synthetic pools with {keyword}, so the shot shows
  // a title and a description that keep the Array phrase.
  const kwState = defaultState({
    brand: kwSet.brand,
    title: kwSet.title,
    meta_description: kwSet.meta,
    description: kwSet.description
  })
  const kwInjected = injectRelatedLinks(buildTheme(template, manifest, kwState, settings), humanBlock)
  writeFileSync(`${outDir}/keyword-toto-4d.html`, kwInjected)
  const kwPage = await browser.newPage()
  await kwPage.setViewport({ width: 1280, height: 900 })
  await kwPage.goto(`file://${outDir}/keyword-toto-4d.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(2000)
  const kwProbe = await kwPage.evaluate(() => {
    document.querySelector('#gacorPopup')?.remove()
    return {
      title: document.title,
      descriptionShown: [...document.querySelectorAll('p')].some(p => p.textContent.includes('toto 4d'))
    }
  })
  check('browser: keyword title keeps the Array phrase', kwProbe.title.toLowerCase().includes('toto 4d'), kwProbe.title.slice(0, 80))
  check('browser: keyword description keeps the Array phrase', kwProbe.descriptionShown)
  await kwPage.evaluate(() => document.querySelector('[data-lpgen-related]')?.scrollIntoView({ block: 'center' }))
  await sleep(500)
  await kwPage.screenshot({ path: `${root}shot-pool-keyword.png`, fullPage: true })
  console.log('wrote shot-pool-keyword.png')
  await kwPage.close()

  // Third staged page: the Fix 4 owner case, so the shot shows a resolved
  // anchor. The /about-us/ page (brand OLLO4D X KASKUS777) links to /order/,
  // whose title holds {brand}. The anchor must read BAJAWATOTO.
  const brandState = defaultState({
    brand: 'OLLO4D X KASKUS777',
    title: brandPages[0].title,
    meta_description: spun0.meta,
    description: spun0.description
  })
  const brandInjected = injectRelatedLinks(
    buildTheme(template, manifest, brandState, { ...settings, slug: 'about-us' }), brandHumanBlock)
  writeFileSync(`${outDir}/brand-about-us.html`, brandInjected)
  const brandPage = await browser.newPage()
  await brandPage.setViewport({ width: 1280, height: 900 })
  await brandPage.goto(`file://${outDir}/brand-about-us.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(2000)
  const brandProbe = await brandPage.evaluate(() => {
    document.querySelector('#gacorPopup')?.remove()
    const links = [...document.querySelectorAll('[data-lpgen-related] a')]
    return { texts: links.map(a => a.textContent), hrefs: links.map(a => a.getAttribute('href')) }
  })
  check('browser: related anchor shows the resolved target brand',
    brandProbe.texts.some(text => text.startsWith('BAJAWATOTO')), JSON.stringify(brandProbe.texts))
  check('browser: related anchors carry no literal placeholder',
    brandProbe.texts.every(text => !text.includes('{brand}') && !text.includes('{keyword}')))
  check('browser: related anchor links to the target page',
    brandProbe.hrefs.includes('/order/'), brandProbe.hrefs.join(','))
  await brandPage.evaluate(() => document.querySelector('[data-lpgen-related]')?.scrollIntoView({ block: 'center' }))
  await sleep(500)
  await brandPage.screenshot({ path: `${root}shot-related-brand.png`, fullPage: true })
  console.log('wrote shot-related-brand.png')
  await brandPage.close()

  // Fourth staged page: H1 from the pool title (Item 9). The state sets
  // h1 to the same spun title, so the article H1 and the document title
  // match, and the spun description fills the paragraph right below it.
  const h1Injected = injectRelatedLinks(buildTheme(template, manifest, h1State, settings), humanBlock)
  writeFileSync(`${outDir}/h1-toto-4d.html`, h1Injected)
  const h1Page = await browser.newPage()
  await h1Page.setViewport({ width: 1280, height: 900 })
  await h1Page.goto(`file://${outDir}/h1-toto-4d.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(2000)
  const h1Probe = await h1Page.evaluate((expectedTitle, expectedDescription) => {
    document.querySelector('#gacorPopup')?.remove()
    const headings = [...document.querySelectorAll('h1')].map(h => h.textContent.trim())
    return {
      title: document.title,
      titleMatchesPool: document.title === expectedTitle,
      h1MatchesPool: headings.some(text => text === expectedTitle),
      descriptionShown: [...document.querySelectorAll('p')].some(p => p.textContent.includes(expectedDescription))
    }
  }, spun0.title, spunDescriptionText)
  check('browser: H1 equals the spun pool title', h1Probe.titleMatchesPool && h1Probe.h1MatchesPool, h1Probe.title.slice(0, 80))
  check('browser: spun description shows under the H1', h1Probe.descriptionShown)
  await h1Page.evaluate(() => {
    const heading = [...document.querySelectorAll('h1')].find(h => h.textContent.includes('Slot'))
    heading?.scrollIntoView({ block: 'center' })
  })
  await sleep(500)
  await h1Page.screenshot({ path: `${root}shot-h1-pool.png` })
  console.log('wrote shot-h1-pool.png')
  await h1Page.close()
} finally {
  await browser.close()
}

const failed = Object.values(results).filter(r => !r.ok)
console.log(`\n${Object.keys(results).length - failed.length}/${Object.keys(results).length} checks passed.`)
if (failed.length) {
  process.exit(1)
}
