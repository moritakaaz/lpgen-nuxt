/**
 * Verify the Midas spin-group build: fields in one spin group spin to
 * the same value across title, H1, meta, OG, and JSON-LD, and across the
 * human, AMP, and BOT builds. Also checks the FAQ JSON-LD pairs and
 * that every tokenised spot resolves.
 *
 * Usage: node scripts/verify-spingroup.mjs
 */
import { readFileSync } from 'node:fs'
import { applyBrand, buildTheme, findUnresolvedManifestTokens } from '../app/utils/buildTheme.ts'
import { buildBot } from '../app/utils/buildBot.ts'
import { spinTextSeeded } from '../app/utils/copyPool.ts'

const root = new URL('..', import.meta.url).pathname
const manifest = JSON.parse(readFileSync(`${root}themes/midas/manifest.json`, 'utf8'))
const template = readFileSync(`${root}themes/midas/template.html`, 'utf8')
const amp = readFileSync(`${root}themes/midas/amp.html`, 'utf8')
const bot = readFileSync(`${root}themes/midas/bot.html`, 'utf8')

let passed = 0
let failed = 0
function check(name, ok, detail = '') {
  if (ok) {
    passed++
    console.log(`PASS  ${name}`)
  } else {
    failed++
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

function pageStateWith(overrides = {}) {
  const state = {}
  for (const field of manifest.fields) {
    if (field.default !== undefined) {
      state[field.key] = JSON.parse(JSON.stringify(field.default))
    }
  }
  state.brand = 'Brand Kamu'
  return { ...state, ...overrides }
}

function settingsFor(slug) {
  return {
    domainDasar: 'https://brandkamu.id',
    domainTujuan: 'https://tujuan.example',
    slug,
    assetBase: 'assets/'
  }
}

const metaContent = (html, attr) => html.match(new RegExp(`<meta (?:name|property)="${attr}" content="([^"]*)">`))?.[1] ?? ''
const titleOf = html => html.match(/<title>([^<]*)<\/title>/)?.[1] ?? ''
const h1Of = html => (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? '').replace(/<[^>]+>/g, '').trim()
function jsonLd(html) {
  const m = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)
  return JSON.parse(m[1])
}
const graphByType = (data, type) => data['@graph'].find(entry => entry['@type'] === type)

// Spintax overrides: the known divergence case is slug slot-gacor,
// which used to spin title and H1 to different values.
const titleLine = '{Bandar Slot Gacor Terpercaya Gampang Maxwin|Link Slot777 Resmi Hari Ini|Situs Slot777 Gacor Viral Gampang Menang}'
const descLine = '{brand} {hadir sebagai situs Slot777 resmi yang menyediakan link slot gacor paling viral gampang menang hari ini|adalah situs Slot777 terpercaya dengan link slot gacor viral dan akses cepat} dengan sistem responsif untuk pengalaman bermain yang lancar.'

for (const slug of ['slot-gacor', 'slot777', 'situs-slot-gacor', 'gacor-hari-ini', 'slot-online']) {
  const state = pageStateWith({ title: titleLine, h1: titleLine, meta_description: descLine })
  const settings = settingsFor(slug)
  const html = buildTheme(template, manifest, state, settings)
  const ampHtml = buildTheme(amp, manifest, state, settings)
  const botHtml = buildBot(bot, manifest, state, settings)
  const ld = jsonLd(html)
  const article = graphByType(ld, 'Article')
  const product = graphByType(ld, 'Product')
  const title = titleOf(html)
  const h1 = h1Of(html)
  const desc = metaContent(html, 'description')
  check(`${slug}: title = H1 = og:title = twitter:title = JSON-LD headline`,
    title === h1 && h1 === metaContent(html, 'og:title') && h1 === metaContent(html, 'twitter:title') && h1 === article.headline,
    `title=${title} h1=${h1}`)
  check(`${slug}: title has no leftover braces`, !/[{}]/.test(title), title)
  check(`${slug}: meta = og:desc = twitter:desc = Article desc = Product desc`,
    desc === metaContent(html, 'og:description') && desc === metaContent(html, 'twitter:description')
    && desc === article.description && desc === product.description,
    desc.slice(0, 80))
  check(`${slug}: description has no leftover braces`, !/[{}]/.test(desc))
  check(`${slug}: AMP H1 = human H1`, h1Of(ampHtml) === h1, `amp h1=${h1Of(ampHtml)}`)
  check(`${slug}: AMP meta description = human meta description`, metaContent(ampHtml, 'description') === desc)
  check(`${slug}: BOT title = human title`, titleOf(botHtml) === title)
  check(`${slug}: BOT meta description = human meta description`, metaContent(botHtml, 'description') === desc)
}

// FAQ JSON-LD on the default build (slug toto-4d).
const faqState = pageStateWith()
const faqSettings = settingsFor('toto-4d')
const faqHtml = buildTheme(template, manifest, faqState, faqSettings)
const faq = graphByType(jsonLd(faqHtml), 'FAQPage')
check('faq: 12 pairs with name + answer',
  faq && faq.mainEntity.length === 12 && faq.mainEntity.every(q =>
    q['@type'] === 'Question' && typeof q.name === 'string' && q.name.length > 0
    && q.acceptedAnswer?.['@type'] === 'Answer' && typeof q.acceptedAnswer.text === 'string' && q.acceptedAnswer.text.length > 0))
check('faq: no leftover braces or tokens in any Q/A',
  faq.mainEntity.every(q => !/[{}]/.test(q.name) && !/[{}]/.test(q.acceptedAnswer.text)))
check('faq: @id is the canonical URL', faq['@id'] === 'https://brandkamu.id/toto-4d/')
check('faq: deterministic across builds',
  JSON.stringify(graphByType(jsonLd(buildTheme(template, manifest, pageStateWith(), faqSettings)), 'FAQPage')) === JSON.stringify(faq))
// Pair 0 reproduces from the manifest default with the pair seed, which
// proves question and answer of one pair spin together.
const faqField = manifest.fields.find(f => f.key === 'b_faq_items')
const pair0 = faqField.default[0]
const expectedQ = applyBrand(spinTextSeeded(pair0.q, 'toto-4d:faq:0', 'toto 4d'), 'Brand Kamu')
const expectedA = applyBrand(spinTextSeeded(pair0.a, 'toto-4d:faq:0', 'toto 4d'), 'Brand Kamu')
check('faq: pair 0 reproduces from the manifest default + seed',
  faq.mainEntity[0].name === expectedQ && faq.mainEntity[0].acceptedAnswer.text === expectedA,
  `q=${faq.mainEntity[0].name}`)

// Every tokenised spot resolves on the default build.
const ampHtml = buildTheme(amp, manifest, faqState, faqSettings)
const botHtml = buildBot(bot, manifest, faqState, faqSettings)
check('tokens: no {{art_p1}}..{{art_p5}} left in human or AMP',
  !/{{art_p[1-5]}}/.test(faqHtml) && !/{{art_p[1-5]}}/.test(ampHtml))
check('tokens: no {{b_art_h0}} / {{b_info_badge}} / {{b_faq_items}} / {{b_info5_label}} left in human',
  !faqHtml.includes('{{b_art_h0}}') && !faqHtml.includes('{{b_info_badge}}')
  && !faqHtml.includes('{{b_faq_items}}') && !faqHtml.includes('{{b_info5_label}}')
  && !faqHtml.includes('{{meta_description}}'))
check('tokens: no {{b_art_h0}}..{{b_art_h3}} left in AMP',
  !/{{b_art_h[0-3]}}/.test(ampHtml))
check('tokens: 0 unresolved manifest tokens in human + AMP + BOT',
  findUnresolvedManifestTokens(faqHtml, manifest).length === 0
  && findUnresolvedManifestTokens(ampHtml, manifest).length === 0
  && findUnresolvedManifestTokens(botHtml, manifest).length === 0)
check('tokens: no {{canonical}} left in human or AMP',
  !faqHtml.includes('{{canonical}}') && !ampHtml.includes('{{canonical}}'))
check('tokens: no stray {Brand Kamu} braces in human, AMP, or BOT',
  !faqHtml.includes('{Brand Kamu}') && !ampHtml.includes('{Brand Kamu}') && !botHtml.includes('{Brand Kamu}'))
check('article: 5 paragraphs link to the canonical URL in human',
  (faqHtml.match(/<a href="https:\/\/brandkamu\.id\/toto-4d\/" style="color: #f1cd00;">/g) ?? []).length >= 5)
check('badge: renders a spun variant',
  ['Informasi Situs Slot Gacor Hari Ini', 'Info Situs Slot Gacor Hari Ini', 'Data Situs Slot Gacor Hari Ini']
    .some(v => faqHtml.includes(`<div class="lx-badge">${v}</div>`)))
check('info label: 5th row renders a spun variant',
  faqHtml.includes('<span class="info-text">Platform</span>') || faqHtml.includes('<span class="info-text">Situs</span>'))
check('js: isPlatformReady is a fixed identifier (no field token in JS)',
  faqHtml.includes('let isPlatformReady = false;') && !faqHtml.includes('is{{b_info5_label}}Ready'))
check('reviews: first BOT quote = first human quote',
  (() => {
    const humanQuote = faqHtml.match(/class="dwtm-b__bubble">([\s\S]*?)<\/blockquote>/)?.[1] ?? ''
    const botQuote = botHtml.match(/<blockquote><p>([\s\S]*?)<\/p>/)?.[1] ?? ''
    return humanQuote.length > 0 && humanQuote === botQuote
  })())
check('bot: no FAQ section (FAQ is JSON-LD only)', !botHtml.includes('id="faq"'))
// AMP article links now point to the canonical URL instead of the
// destination, because human and AMP share the art_p tokens. Flagged
// for DIAN, not fixed here.
const ampCanonicalAnchors = (ampHtml.match(/<a href="https:\/\/brandkamu\.id\/toto-4d\/"/g) ?? []).length
console.log(`INFO  amp: ${ampCanonicalAnchors} anchors to the canonical URL (5 article paragraphs + description slot)`)

console.log(`\n${passed}/${passed + failed} checks passed.`)
process.exit(failed ? 1 : 0)
