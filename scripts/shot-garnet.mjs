/**
 * Screenshot proof for the Garnet theme.
 *
 * Builds the Garnet theme with the real builder (brand BAJAWATOTO) and
 * renders the built HTML in sandboxed Chromium via file:// with local
 * assets. Desktop page, desktop popup, and mobile popup shots.
 *
 * Usage: node scripts/verify-garnet.mjs  (writes .verify/garnet/*.html first)
 *        node scripts/shot-garnet.mjs
 * Writes: shot-garnet.png, shot-garnet-popup.png, shot-garnet-mobile.png
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildTheme } from '../app/utils/buildTheme.ts'

const root = new URL('..', import.meta.url).pathname
const outDir = `${root}.verify/garnet`

const manifest = JSON.parse(readFileSync(`${root}themes/garnet/manifest.json`, 'utf8'))
const template = readFileSync(`${root}themes/garnet/template.html`, 'utf8')

const pageState = {}
for (const field of manifest.fields) {
  if (field.default !== undefined) {
    pageState[field.key] = JSON.parse(JSON.stringify(field.default))
  }
}
pageState.brand = 'BAJAWATOTO'
const settings = { domainDasar: 'https://bajawatoto.example', domainTujuan: 'https://tujuan.example', slug: 'toto-4d', assetBase: 'assets/' }
const html = buildTheme(template, manifest, pageState, settings)
if (!existsSync(`${outDir}/assets`)) {
  throw new Error('run scripts/verify-garnet.mjs first (it creates the assets symlink)')
}
writeFileSync(`${outDir}/garnet-bajawatoto.html`, html)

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
  await page.goto(`file://${outDir}/garnet-bajawatoto.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(2000)
  const state = await page.evaluate(() => {
    const el = document.getElementById('popupOverlay')
    return { popup: el ? getComputedStyle(el).opacity : 'missing', title: document.title }
  })
  console.log('state:', JSON.stringify(state))
  await page.screenshot({ path: `${root}shot-garnet-popup.png` })
  console.log('wrote shot-garnet-popup.png')
  await page.evaluate(() => window.closePopup())
  await sleep(700)
  await page.screenshot({ path: `${root}shot-garnet.png` })
  console.log('wrote shot-garnet.png')

  const mobile = await browser.newPage()
  await mobile.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true })
  await mobile.goto(`file://${outDir}/garnet-bajawatoto.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(2000)
  await mobile.screenshot({ path: `${root}shot-garnet-mobile.png` })
  console.log('wrote shot-garnet-mobile.png')
} finally {
  await browser.close()
}
