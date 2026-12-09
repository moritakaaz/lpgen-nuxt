/**
 * Screenshot proof that the Aurum main banner and popup banner are
 * independent fields. Builds Aurum with two different images: the
 * main banner uses the template slot banner (bhaZK7P.png) while the
 * popup banner uses the phone placeholder. Screenshots the page with
 * the popup closed, then the popup open.
 *
 * Usage: node scripts/verify-aurum.mjs (writes .verify/aurum/*.html first)
 *        node scripts/shot-aurum-popup-split.mjs
 * Writes: shot-aurum-banner-split.png, shot-aurum-popup-split.png
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildTheme } from '../app/utils/buildTheme.ts'

const root = new URL('..', import.meta.url).pathname
const outDir = `${root}.verify/aurum`

const manifest = JSON.parse(readFileSync(`${root}themes/aurum/manifest.json`, 'utf8'))
const template = readFileSync(`${root}themes/aurum/template.html`, 'utf8')

const pageState = {}
for (const field of manifest.fields) {
  if (field.default !== undefined) {
    pageState[field.key] = JSON.parse(JSON.stringify(field.default))
  }
}
pageState.brand = 'BAJAWATOTO'
pageState.hero_image_url = 'bhaZK7P.png'
pageState.popup_banner_image_url = 'placeholder-phone.jpg'
const settings = { domainDasar: 'https://bajawatoto.example', domainTujuan: 'https://tujuan.example', slug: 'toto-4d', assetBase: 'assets/' }
const html = buildTheme(template, manifest, pageState, settings)
if (!existsSync(`${outDir}/assets`)) {
  throw new Error('run scripts/verify-aurum.mjs first (it creates the assets symlink)')
}
writeFileSync(`${outDir}/aurum-split.html`, html)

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
  await page.goto(`file://${outDir}/aurum-split.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(1500)
  const srcs = await page.evaluate(() => {
    const main = document.querySelector('.banner-group-vertical img')
    const pop = document.querySelector('#popup_modal .lpgen-promo-banner')
    return { main: main?.getAttribute('src'), pop: pop?.getAttribute('src') }
  })
  console.log('banner srcs:', JSON.stringify(srcs))
  // Close the popup and shoot the main banner.
  await page.evaluate(() => window.closePopup())
  await sleep(600)
  await page.screenshot({ path: `${root}shot-aurum-banner-split.png` })
  console.log('wrote shot-aurum-banner-split.png')
  await page.evaluate(() => window.postMessage({ type: 'lpgen-popup', action: 'show' }, '*'))
  await sleep(900)
  await page.screenshot({ path: `${root}shot-aurum-popup-split.png` })
  console.log('wrote shot-aurum-popup-split.png')
} finally {
  await browser.close()
}
