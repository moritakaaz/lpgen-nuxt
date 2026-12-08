/**
 * Staged screenshot of the Midas AMP header logo after the object-fit
 * contain fix. Same staging as shot-fixes.mjs: the sandboxed Chromium has
 * no internet, so the AMP runtime + Font Awesome are copied locally
 * (staging only — the template still points at the CDNs).
 *
 * Usage: node scripts/shot-midas-logo.mjs
 * Writes: shot-midas-amp-logo.png
 */
import { cpSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildTheme } from '../app/utils/buildTheme.ts'

const root = new URL('..', import.meta.url).pathname
const stage = `${root}.verify/shot-midas-logo`
const localLibs = '/tmp/amp-stage'
const sleep = ms => new Promise(r => setTimeout(r, ms))

const manifest = JSON.parse(readFileSync(`${root}themes/midas/manifest.json`, 'utf8'))
const amp = readFileSync(`${root}themes/midas/amp.html`, 'utf8')
const pageState = {}
for (const field of manifest.fields) {
  if (field.default !== undefined) {
    pageState[field.key] = JSON.parse(JSON.stringify(field.default))
  }
}
pageState.brand = 'Brand Kamu'
const settings = { domainDasar: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example', slug: 'toto-4d', assetBase: 'assets/' }
const ampHtml = buildTheme(amp, manifest, pageState, settings)

const dir = `${stage}/midas`
mkdirSync(`${dir}/css`, { recursive: true })
mkdirSync(`${dir}/webfonts`, { recursive: true })
for (const file of ['v0.js', 'amp-animation-0.1.js', 'amp-position-observer-0.1.js', 'amp-analytics-0.1.js']) {
  cpSync(`${localLibs}/${file}`, `${dir}/${file}`)
}
cpSync(`${localLibs}/all.min.css`, `${dir}/css/all.min.css`)
cpSync(`${localLibs}/webfonts/fa-solid-900.woff2`, `${dir}/webfonts/fa-solid-900.woff2`)
const assetsLink = `${dir}/assets`
if (!existsSync(assetsLink)) {
  symlinkSync(`${root}themes/midas/assets`, assetsLink, 'dir')
}
const staged = ampHtml
  .replaceAll('https://cdn.ampproject.org/v0.js', './v0.js')
  .replaceAll('https://cdn.ampproject.org/v0/amp-animation-0.1.js', './amp-animation-0.1.js')
  .replaceAll('https://cdn.ampproject.org/v0/amp-position-observer-0.1.js', './amp-position-observer-0.1.js')
  .replaceAll('https://cdn.ampproject.org/v0/amp-analytics-0.1.js', './amp-analytics-0.1.js')
  .replaceAll('https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.2/css/all.min.css', './css/all.min.css')
writeFileSync(`${dir}/index.html`, staged)

const require = createRequire(import.meta.url)
const puppeteer = require('/home/hatch/workspace/.shot/node_modules/puppeteer-core')

const browser = await puppeteer.launch({
  executablePath: '/opt/hatch/bin/hatch-chromium-sandbox',
  headless: 'new',
  pipe: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--disable-extensions', '--no-first-run', '--force-device-scale-factor=1']
})
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 1280, height: 900 })
  await page.goto(`file://${dir}/index.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(4000)
  const probe = await page.evaluate(() => {
    const logo = document.querySelector('amp-img.site-logo')
    const img = logo?.querySelector('img')
    const box = img?.getBoundingClientRect()
    return {
      logoBox: box ? { w: Math.round(box.width), h: Math.round(box.height) } : null,
      logoObjectFit: img ? getComputedStyle(img).objectFit : null,
      logoNatural: img ? { w: img.naturalWidth, h: img.naturalHeight } : null,
      logoSrc: img?.getAttribute('src')?.split('/').pop(),
      bodyVisible: getComputedStyle(document.body).visibility
    }
  })
  console.log('midas-amp-logo', JSON.stringify(probe))
  await page.screenshot({ path: `${root}shot-midas-amp-logo.png` })
  console.log('wrote shot-midas-amp-logo.png')
  await page.close()
} finally {
  await browser.close()
}
