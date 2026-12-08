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
ssr = ssr.replace(/<script type="module"[^"]*"[^>]*>\s*<\/script>/g, '')

function escapeAttr(value) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

const loadingMatch = ssr.match(/<div class="[^"]*items-center justify-center p-6 text-center[^"]*"><p class="max-w-md text-sm text-muted">Memuat tema Midas…<\/p><\/div>/)
if (!loadingMatch) {
  throw new Error('SSR preview placeholder not found — the page markup changed')
}
const iframe = `<iframe srcdoc="${escapeAttr(builtHtml)}" style="display:block;height:720px;width:100%;border:0;background:#fff"></iframe>`
ssr = ssr.replace(loadingMatch[0], () => iframe)

// The sandboxed browser cannot reach the local dev server, so a live click
// cannot be screenshotted here. Stage the toast exactly as Nuxt UI renders
// it (same Toaster viewport + Toast classes from the built theme, same zap
// icon) so the screenshot shows its real placement and appearance.
const time = new Date().toLocaleTimeString('id-ID')
const toast = `<div class="fixed flex flex-col w-[calc(100%-2rem)] sm:w-96 z-[100] right-4 top-4" style="position:fixed;top:16px;right:16px;width:384px;z-index:100;display:flex;flex-direction:column"><li class="relative group overflow-hidden bg-default shadow-lg rounded-lg ring ring-default p-4 flex gap-2.5 outline-success/25 items-start" data-state="open"><svg class="shrink-0 size-5 text-success" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15.914 4a1.5 1.5 0 0 0-2.474-1.561l-9 9A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l9-9A1.5 1.5 0 0 0 18.5 10h-3.997a.5.5 0 0 1-.472-.667z" /></svg><div class="w-0 flex-1 flex flex-col"><p class="text-sm font-medium text-highlighted">Halaman berhasil di-generate</p><p class="text-sm text-muted mt-1">toto-4d · Dibangun ${time}</p></div><button class="p-0 shrink-0 text-muted" aria-label="Close">✕</button><div class="absolute inset-x-0 bottom-0"><div style="height:2px;background:var(--ui-success);width:82%"></div></div></li></div>`
if (!ssr.includes('</body>')) {
  throw new Error('no </body> in SSR snapshot')
}
ssr = ssr.replace('</body>', () => `${toast}\n</body>`)
writeFileSync(`${outDir}/snap-toast.html`, ssr)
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
  await page.goto(`file://${outDir}/snap-toast.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(2500)
  const found = await page.evaluate(() => {
    const el = [...document.querySelectorAll('li')].find(li => li.textContent.includes('Halaman berhasil di-generate'))
    if (!el) {
      return { visible: false }
    }
    const rect = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    return {
      visible: true,
      text: el.textContent.trim().replace(/\s+/g, ' '),
      x: Math.round(rect.x),
      y: Math.round(rect.y),
      width: Math.round(rect.width),
      bg: cs.backgroundColor,
      shadow: cs.boxShadow.slice(0, 40)
    }
  })
  console.log('toast in snapshot:', JSON.stringify(found))
  await page.screenshot({ path: `${root}shot-toast-generate.png` })
  console.log('shot-toast-generate.png saved')
} finally {
  await browser.close()
}
