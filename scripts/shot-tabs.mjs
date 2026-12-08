import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildTheme } from '../app/utils/buildTheme.ts'

const root = new URL('..', import.meta.url).pathname
const base = 'http://127.0.0.1:3100'
const outDir = `${root}.verify`

const manifest = JSON.parse(readFileSync(`${root}themes/midas/manifest.json`, 'utf8'))
const template = readFileSync(`${root}themes/midas/template.html`, 'utf8')

const pageState = {}
for (const field of manifest.fields) {
  if (field.default !== undefined) {
    pageState[field.key] = JSON.parse(JSON.stringify(field.default))
  }
}
pageState.brand = 'Brand Kamu'
const settings = { domainDasar: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example', slug: 'toto-4d', assetBase: 'assets/' }
const builtHtml = buildTheme(template, manifest, pageState, settings)

const ssrRes = await fetch(`${base}/`)
if (!ssrRes.ok) {
  throw new Error(`preview server not reachable at ${base} (HTTP ${ssrRes.status})`)
}
let ssr = await ssrRes.text()

const cssHrefs = [...ssr.matchAll(/<link rel="stylesheet" href="([^"]+)"[^>]*>/g)].map(m => m[1])
for (const href of cssHrefs) {
  const css = await (await fetch(`${base}${href}`)).text()
  ssr = ssr.replace(
    new RegExp(`<link rel="stylesheet" href="${href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>`),
    () => `<style>\n${css}\n</style>`
  )
}
ssr = ssr.replace(/<link rel="modulepreload"[^>]*>/g, '')
ssr = ssr.replace(/<link rel="preload" as="fetch"[^>]*>/g, '')
ssr = ssr.replace(/<script type="module"[^>]*src="[^"]*"[^>]*>\s*<\/script>/g, '')

function escapeAttr(value) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

const loadingDiv = '<div class="flex h-[720px] items-center justify-center p-6 text-center"><p class="max-w-md text-sm text-muted">Memuat tema Midas…</p></div>'
if (!ssr.includes(loadingDiv)) {
  throw new Error('SSR preview placeholder not found — the page markup changed')
}
const iframe = `<iframe srcdoc="${escapeAttr(builtHtml)}" style="display:block;height:720px;width:100%;border:0;background:#fff"></iframe>`
ssr = ssr.replace(loadingDiv, () => iframe)
writeFileSync(`${outDir}/snap-tabs.html`, ssr)
console.log('snapshot written')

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
  await page.goto(`file://${outDir}/snap-tabs.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(2500)
  const desktop = await page.evaluate(() => {
    const asides = [...document.querySelectorAll('aside')]
    const right = asides[asides.length - 1]
    const grid = right?.querySelector('.grid')
    const buttons = grid ? [...grid.querySelectorAll('button')] : []
    return {
      pageScrolls: document.documentElement.scrollHeight > window.innerHeight,
      pageScrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
      rightScrollHeight: right?.scrollHeight,
      rightClientHeight: right?.clientHeight,
      rightScrolls: (right?.scrollHeight ?? 0) > (right?.clientHeight ?? 0),
      gridColumns: grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').length : 0,
      tabCount: buttons.length,
      tabLabels: buttons.map(b => b.textContent.trim()),
      tabIcons: buttons.map(b => !!b.querySelector('.iconify')),
      activeTab: buttons.find(b => b.className.includes('text-primary'))?.textContent.trim()
    }
  })
  console.log('desktop:', JSON.stringify(desktop, null, 2))
  await page.screenshot({ path: `${root}shot-tabs-icons-desktop.png` })
  console.log('shot-tabs-icons-desktop.png saved')

  await page.setViewport({ width: 390, height: 844 })
  await page.goto(`file://${outDir}/snap-tabs.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(2500)
  const mobile = await page.evaluate(() => {
    const asides = [...document.querySelectorAll('aside')]
    const right = asides[asides.length - 1]
    const grid = right?.querySelector('.grid')
    const buttons = grid ? [...grid.querySelectorAll('button')] : []
    const r = right?.getBoundingClientRect()
    return {
      gridColumns: grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').length : 0,
      tabCount: buttons.length,
      tabIcons: buttons.map(b => !!b.querySelector('.iconify')),
      rightTop: r?.top,
      rightVisible: !!r && r.top < 844 && r.bottom > 0
    }
  })
  console.log('mobile:', JSON.stringify(mobile, null, 2))
  await page.evaluate(() => {
    const asides = [...document.querySelectorAll('aside')]
    const right = asides[asides.length - 1]
    if (right) {
      window.scrollTo(0, right.getBoundingClientRect().top + window.scrollY - 8)
    }
  })
  await sleep(600)
  await page.screenshot({ path: `${root}shot-tabs-icons-mobile.png` })
  console.log('shot-tabs-icons-mobile.png saved')
} finally {
  await browser.close()
}
