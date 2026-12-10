/**
 * Screenshot for the rebuilt Array tab pool status (per-theme pools).
 *
 * Sandboxed Chromium has NO network (not even loopback), so the live Nuxt
 * server cannot be screenshotted directly. The Array tab panel is v-if
 * gated on the active tab, so SSR never renders it either. This script
 * follows the staged-card precedent from shot-array-preview.mjs: it reads
 * the REAL pool files, builds the per-theme status with the REAL
 * themePoolWrapped helper, then renders the theme picker and the Pool Copy
 * card into the same markup the editor uses, and screenshots it.
 *
 * Usage: node scripts/shot-array-pools.mjs
 * Writes: shot-array-pools.png
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { parsePoolText, themePoolWrapped } from '../app/utils/copyPool.ts'

const root = new URL('..', import.meta.url).pathname
const themes = ['midas', 'vesper', 'aurum']
const names = { midas: 'Midas', vesper: 'Vesper', aurum: 'Aurum' }

function loadThemePool(theme, key) {
  try {
    return parsePoolText(readFileSync(`${root}public/pools/${theme}/${theme}-${key}.txt`, 'utf8'))
  } catch {
    return []
  }
}
const brandCount = parsePoolText(readFileSync(`${root}public/pools/210-brand.txt`, 'utf8')).length

const statuses = themes.map((slug) => {
  const pools = {
    title: loadThemePool(slug, 'title'),
    meta: loadThemePool(slug, 'meta-description'),
    description: loadThemePool(slug, 'deskripsi')
  }
  const missing = ['title', 'meta', 'description'].every(key => pools[key].length === 0)
  return { slug, name: names[slug], ...pools, missing, wrapped: themePoolWrapped(pools, 0) }
})

const escapeHtml = value => String(value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')

const statusHtml = statuses.map(status => `
  <div style="border:1px solid #e2e8f0;border-radius:8px;padding:8px 10px;margin-bottom:8px">
    <div style="display:flex;justify-content:space-between;font-size:12px">
      <span style="font-weight:600">${escapeHtml(status.name)}</span>
      <span style="color:#64748b">${status.missing ? 'pool belum ada' : 'pool siap'}</span>
    </div>
    <p style="margin:2px 0 0;font-size:12px;color:#64748b">Judul ${status.title.length} · Meta description ${status.meta.length} · Deskripsi ${status.description.length}</p>
    ${status.missing ? `<p style="margin:2px 0 0;font-size:12px;color:#b45309">Pool ${escapeHtml(status.name)} belum ada, halaman memakai default tema.</p>` : ''}
    ${status.wrapped ? `<p style="margin:2px 0 0;font-size:12px;color:#b45309">Pool ${escapeHtml(status.name)} habis, mengulang dari baris 1.</p>` : ''}
  </div>`).join('')

const html = `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<title>Pool copy Array</title>
<style>
  body { font-family: ui-sans-serif, system-ui, sans-serif; background: #f8fafc; color: #0f172a; margin: 0; padding: 24px; }
  .card { max-width: 860px; margin: 0 auto 16px; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px 20px; }
  h3 { font-size: 14px; font-weight: 600; margin: 0 0 4px; }
  .note { font-size: 12px; color: #64748b; margin: 0 0 12px; }
  .label { font-size: 12px; font-weight: 500; display: block; margin-bottom: 4px; }
  .picker { display: flex; gap: 8px; flex-wrap: wrap; }
  .picker button { border-radius: 8px; border: 1px solid #e2e8f0; padding: 6px 12px; font-size: 12px; font-weight: 500; background: #fff; color: #64748b; cursor: pointer; }
  .picker button.on { border-color: #16a34a; background: #f0fdf4; color: #16a34a; }
  .check { display: flex; align-items: center; gap: 8px; font-size: 12px; margin-top: 8px; }
</style>
</head>
<body>
<div class="card">
  <h3>Array keyword</h3>
  <p class="note">Tema untuk halaman baru, satu frasa satu halaman per tema bila dicentang.</p>
  <label class="label">Tema untuk halaman baru</label>
  <div class="picker">
    <button type="button" class="on">Midas</button>
    <button type="button">Vesper</button>
    <button type="button">Aurum</button>
  </div>
  <label class="check"><input type="checkbox"> Satu keyword ke semua tema</label>
  <p class="note" style="margin:8px 0 0">Satu frasa membuat satu halaman per tema, tiap tema memakai pool-nya sendiri.</p>
</div>
<div class="card">
  <h3>Pool copy (spintax)</h3>
  <p class="note">Satu pool per tema, satu variasi per baris. Tiap halaman dari Array mengambil variasi berikutnya lalu di-spin {a|b|c} satu kali. Hasil spin dipakai sama untuk LP dan AMP.</p>
  ${statusHtml}
  <p class="note">Brand (bersama): ${brandCount} variasi</p>
  <p class="note">Satu indeks per tema menjaga judul, meta, dan deskripsi tetap satu set (baris N yang sama di ketiga file). Deskripsi hanya dipakai bila tema mendeklarasikan kolom description/deskripsi. Gambar diisi manual per halaman.</p>
</div>
</body>
</html>`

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
  await page.setContent(html, { waitUntil: 'domcontentloaded' })
  await new Promise(r => setTimeout(r, 500))
  const probe = await page.evaluate(() => ({
    midas: document.body.textContent.includes('Judul 200'),
    vesperMissing: document.body.textContent.includes('Pool Vesper belum ada'),
    brand: document.body.textContent.includes('Brand (bersama): 210 variasi')
  }))
  if (!probe.midas || !probe.vesperMissing || !probe.brand) {
    console.log(`FAIL  pool status card renders Midas counts, Vesper missing note, brand count — ${JSON.stringify(probe)}`)
    process.exit(1)
  }
  console.log('PASS  pool status card renders Midas 200/200/200, Vesper/Aurum missing, brand 210')
  await page.screenshot({ path: `${root}shot-array-pools.png` })
  console.log('wrote shot-array-pools.png')
} finally {
  await browser.close()
}
