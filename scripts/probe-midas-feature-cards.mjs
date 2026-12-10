// Probe: do the 5 Samsung Care feature-card phrases render visibly on the
// built Midas human page? Read-only on templates/manifest; writes only
// .verify/midas-feature-probe.html (+ reuses .verify/assets symlink).
// Usage: node scripts/probe-midas-feature-cards.mjs
import { readFileSync, writeFileSync, existsSync, mkdirSync, symlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildTheme } from '../app/utils/buildTheme.ts'

const root = new URL('..', import.meta.url).pathname
const outDir = `${root}.verify`
mkdirSync(outDir, { recursive: true })
const manifest = JSON.parse(readFileSync(`${root}themes/midas/manifest.json`, 'utf8'))
const template = readFileSync(`${root}themes/midas/template.html`, 'utf8')

const pageState = {}
for (const field of manifest.fields) {
  if (field.default !== undefined) pageState[field.key] = JSON.parse(JSON.stringify(field.default))
}
pageState.brand = 'Brand Kamu'
const settings = { domainDasar: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example', slug: 'toto-4d', assetBase: 'assets/' }
const html = buildTheme(template, manifest, pageState, settings)
writeFileSync(`${outDir}/midas-feature-probe.html`, html)
if (!existsSync(`${outDir}/assets`)) symlinkSync(`${root}themes/midas/assets`, `${outDir}/assets`)

const PHRASES = [
  'Akses Cepat & Stabil',
  'Banyak Provider & Game Populer',
  'Sistem Keamanan Berlapis',
  'Support 24/7 Ramah & Responsif',
  'Tampilan Bersih & Mudah Dipahami'
]

const require = createRequire(import.meta.url)
const puppeteer = require('/home/hatch/workspace/.shot/node_modules/puppeteer-core')

const browser = await puppeteer.launch({
  executablePath: '/opt/hatch/bin/hatch-chromium-sandbox',
  headless: 'new', pipe: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--disable-extensions', '--no-first-run', '--force-device-scale-factor=1']
})
const sleep = ms => new Promise(r => setTimeout(r, ms))
const errors = []
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 1280, height: 900 })
  page.on('pageerror', e => errors.push('pageerror: ' + e.message))
  await page.goto(`file://${outDir}/midas-feature-probe.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(2000)
  const results = await page.evaluate((phrases) => {
    const bodyText = document.body.innerText
    return phrases.map((phrase) => {
      // Deepest element whose textContent contains the exact phrase.
      let best = null
      for (const el of document.querySelectorAll('*')) {
        if ((el.textContent || '').includes(phrase)) {
          if (!best || best.contains(el)) best = el
        }
      }
      // best ends up the deepest element containing the phrase: each later
      // match replaces best only when it is a descendant of the current best.
      let r = null
      if (best) {
        const rect = best.getBoundingClientRect()
        const cs = getComputedStyle(best)
        let hiddenAncestor = null
        let inCare = false
        let node = best
        while (node && node !== document.body) {
          const ncs = getComputedStyle(node)
          if (ncs.display === 'none' || ncs.visibility === 'hidden' || node.hidden) {
            hiddenAncestor = { tag: node.tagName, cls: (node.className && node.className.baseVal !== undefined ? node.className.baseVal : node.className || '').toString().slice(0, 120), display: ncs.display, visibility: ncs.visibility, hiddenAttr: !!node.hidden }
            break
          }
          const cls = (node.className && node.className.baseVal !== undefined ? node.className.baseVal : node.className || '').toString()
          if (/pd-samsung-care|sdf-component-template|pd-select-option/.test(cls)) inCare = true
          node = node.parentElement
        }
        r = {
          tag: best.tagName,
          cls: (best.className && best.className.baseVal !== undefined ? best.className.baseVal : best.className || '').toString().slice(0, 160),
          rect: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) },
          display: cs.display,
          visibility: cs.visibility,
          offsetParentNull: best.offsetParent === null,
          hiddenAncestor,
          inCareAncestor: inCare,
          visibleByRect: rect.width > 0 && rect.height > 0
        }
      }
      return { phrase, inBodyInnerText: bodyText.includes(phrase), deepest: r }
    })
  }, PHRASES)
  for (const res of results) console.log(JSON.stringify(res, null, 2))
  console.log('PAGEERRORS (' + errors.length + '):')
  for (const e of errors) console.log(' -', e)
} finally {
  await browser.close()
}
