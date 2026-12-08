import { readFileSync, writeFileSync, mkdirSync, symlinkSync, existsSync } from 'node:fs'
import { buildTheme } from '../app/utils/buildTheme.ts'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const puppeteer = require('/home/hatch/workspace/.shot/node_modules/puppeteer-core')

const root = new URL('..', import.meta.url).pathname
const outDir = `${root}.verify/vesper`
mkdirSync(outDir, { recursive: true })
const manifest = JSON.parse(readFileSync(`${root}themes/vesper/manifest.json`, 'utf8'))
const template = readFileSync(`${root}themes/vesper/template.html`, 'utf8')
const pageState = {}
for (const field of manifest.fields) {
  if (field.default !== undefined) pageState[field.key] = JSON.parse(JSON.stringify(field.default))
}
pageState.brand = 'BAJAWATOTO'
// Custom logo: use a local file that loads offline to prove the field drives the header.
pageState.logo_image_url = 'placeholder-phone.jpg'
const settings = { domainDasar: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example', slug: 'toto-4d', assetBase: 'assets/' }
const html = buildTheme(template, manifest, pageState, settings)
writeFileSync(`${outDir}/logo-custom.html`, html)
const assetsLink = `${outDir}/assets`
if (!existsSync(assetsLink)) symlinkSync(`${root}themes/vesper/assets`, assetsLink, 'dir')
const browser = await puppeteer.launch({
  executablePath: '/opt/hatch/bin/hatch-chromium-sandbox',
  headless: 'new',
  pipe: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--disable-extensions', '--no-first-run', '--force-device-scale-factor=1']
})
const page = await browser.newPage()
await page.setViewport({ width: 1280, height: 900 })
await page.goto(`file://${outDir}/logo-custom.html`, { waitUntil: 'networkidle0', timeout: 60000 })
await page.evaluate(() => window.scrollTo(0, 0))
await new Promise(r => setTimeout(r, 800))
const logo = await page.evaluate(() => {
  const img = document.querySelector('img[width="155"]')
  return img ? { src: img.getAttribute('src'), w: img.naturalWidth, h: img.naturalHeight } : null
})
console.log('header logo:', JSON.stringify(logo))
await page.screenshot({ path: `${root}shot-vesper-logo.png`, clip: { x: 0, y: 0, width: 1280, height: 260 } })
await browser.close()
console.log('saved shot-vesper-logo.png')
