// Probe: render current Aurum, capture console errors, check key sections,
// and take a full-page screenshot for comparison with the original site.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildTheme } from '../app/utils/buildTheme.ts'

const root = new URL('..', import.meta.url).pathname
const outDir = `${root}.verify/aurum`
const manifest = JSON.parse(readFileSync(`${root}themes/aurum/manifest.json`, 'utf8'))
const template = readFileSync(`${root}themes/aurum/template.html`, 'utf8')

const pageState = {}
for (const field of manifest.fields) {
  if (field.default !== undefined) pageState[field.key] = JSON.parse(JSON.stringify(field.default))
}
pageState.brand = 'BAJAWATOTO'
const settings = { domainDasar: 'https://bajawatoto.example', domainTujuan: 'https://tujuan.example', slug: 'toto-4d', assetBase: 'assets/' }
const html = buildTheme(template, manifest, pageState, settings)
if (!existsSync(`${outDir}/assets`)) throw new Error('run scripts/verify-aurum.mjs first')
writeFileSync(`${outDir}/aurum-probe.html`, html)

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
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text())
  })
  page.on('pageerror', e => errors.push('pageerror: ' + e.message))
  page.on('requestfailed', r => errors.push('reqfail: ' + r.url().slice(0, 120) + ' ' + (r.failure()?.errorText || '')))
  await page.goto(`file://${outDir}/aurum-probe.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(2500)
  await page.evaluate(() => window.closePopup && window.closePopup())
  await sleep(800)
  const info = await page.evaluate(() => {
    const q = s => [...document.querySelectorAll(s)]
    const vis = (el) => {
      if (!el) return 'missing'
      const r = el.getBoundingClientRect()
      const cs = getComputedStyle(el)
      return { display: cs.display, h: Math.round(r.height), w: Math.round(r.width), top: Math.round(r.top + scrollY) }
    }
    const txt = (s) => {
      const el = document.querySelector(s)
      return el ? el.textContent.trim().slice(0, 80) : 'missing'
    }
    return {
      title: document.title,
      bodyH: document.body.scrollHeight,
      jq: typeof window.jQuery,
      slick: !!(window.jQuery && window.jQuery.fn && window.jQuery.fn.slick),
      gameGrid: { count: q('[data-section="game"], .home-game, .game-list, .slick-slider').length },
      videoSlots: vis([...document.querySelectorAll('*')].find(e => e.children.length === 0 && /Video Slots Popular/i.test(e.textContent || ''))?.closest('section,div')),
      winners: { ticker: vis(document.getElementById('winners_ticker')), items: q('#winners_ticker > *').length, text: txt('#winners_ticker') },
      appDl: vis([...document.querySelectorAll('*')].find(e => e.children.length === 0 && /Unduh aplikasi gratis/i.test(e.textContent || ''))?.closest('section,div')),
      footer: vis(document.querySelector('footer, .footer, #footer')),
      articleH1: txt('h1'),
      imgs: { total: q('img').length, broken: q('img').filter(i => i.complete && i.naturalWidth === 0).length, cloudfront: q('img').filter(i => (i.currentSrc || i.src || '').includes('cloudfront')).length },
      jackpot: document.getElementById('progressive_jackpot')?.textContent || 'missing'
    }
  })
  console.log(JSON.stringify(info, null, 2))
  console.log('ERRORS (' + errors.length + '):')
  for (const e of errors.slice(0, 25)) console.log(' -', e)
  await page.screenshot({ path: `${root}shot-aurum-fixed-full.png`, fullPage: true })
  console.log('wrote shot-aurum-fixed-full.png')
} finally {
  await browser.close()
}
