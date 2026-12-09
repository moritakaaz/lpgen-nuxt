/**
 * Screenshot proof that the Aurum jackpot bar shows the live number.
 * Builds Aurum with the real builder and renders it in sandboxed
 * Chromium via file://. The sandbox has no internet, so the jackpot API
 * is stubbed with request interception using the real response format
 * (plain-text number, exactly what the live API returns).
 *
 * Usage: node scripts/verify-aurum.mjs (writes .verify/aurum/*.html first)
 *        node scripts/shot-aurum-jackpot.mjs
 * Writes: shot-aurum-jackpot.png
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
const settings = { domainDasar: 'https://bajawatoto.example', domainTujuan: 'https://tujuan.example', slug: 'toto-4d', assetBase: 'assets/' }
const html = buildTheme(template, manifest, pageState, settings)
if (!existsSync(`${outDir}/assets`)) {
  throw new Error('run scripts/verify-aurum.mjs first (it creates the assets symlink)')
}
writeFileSync(`${outDir}/aurum-jackpot.html`, html)

const require = createRequire(import.meta.url)
const puppeteer = require('/home/hatch/workspace/.shot/node_modules/puppeteer-core')

// Real API value fetched via curl (plain-text number response).
const STUB_VALUE = '14509297519.41'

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
  await page.setRequestInterception(true)
  page.on('request', (req) => {
    if (req.url() === 'https://jp-api.namesvr.dev/progressive-jackpot') {
      req.respond({
        status: 200,
        contentType: 'text/plain',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: STUB_VALUE
      })
    } else {
      req.continue()
    }
  })
  await page.goto(`file://${outDir}/aurum-jackpot.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(1500)
  const state = await page.evaluate(() => {
    const el = document.getElementById('progressive_jackpot')
    return { jackpotText: el ? el.innerText : 'ELEMENT MISSING' }
  })
  console.log('jackpot:', JSON.stringify(state))
  // Close the popup, scroll the jackpot bar into view, and shoot it.
  await page.evaluate(() => window.closePopup())
  await sleep(600)
  const bar = await page.$('.home-progressive-jackpot')
  if (bar) {
    await bar.scrollIntoView()
    await sleep(400)
    await bar.screenshot({ path: `${root}shot-aurum-jackpot.png` })
    console.log('wrote shot-aurum-jackpot.png')
  } else {
    console.log('jackpot bar element not found')
  }
} finally {
  await browser.close()
}
