/**
 * Screenshot for the Array spin preview (Item 16).
 *
 * Sandboxed Chromium has NO network (not even loopback), so the live Nuxt
 * server cannot be screenshotted directly. The Array tab panel is v-if
 * gated on the active tab, so SSR never renders it either. This script
 * follows the staged-card precedent from shot-folder-robots.mjs: it builds
 * the preview rows with the REAL previewArrayPages helper and the REAL
 * 300-line pools, then renders them into the same table markup the editor
 * uses (same classes, same "Preview spin" heading, same "Spin ulang"
 * button, same "H1 mengikuti judul" note), and screenshots it.
 *
 * Usage: node scripts/shot-array-preview.mjs
 * Writes: shot-array-preview.png
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { parsePoolText, previewArrayPages } from '../app/utils/copyPool.ts'

const root = new URL('..', import.meta.url).pathname

const pools = {
  title: parsePoolText(readFileSync(`${root}public/pools/300-title.txt`, 'utf8')),
  meta: parsePoolText(readFileSync(`${root}public/pools/300-meta-description.txt`, 'utf8')),
  description: parsePoolText(readFileSync(`${root}public/pools/300-deskripsi.txt`, 'utf8')),
  brand: parsePoolText(readFileSync(`${root}public/pools/210-brand.txt`, 'utf8')),
  image: parsePoolText(readFileSync(`${root}public/pools/gambar.txt`, 'utf8'))
}
const phrases = ['toto 4d', 'slot gacor hari ini', 'toto macau', 'link alternatif', 'situs toto']
const rows = previewArrayPages(pools, phrases, 0, true, 'BAJAWATOTO')

const escapeHtml = value => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')

const rowsHtml = rows.map(row => `
                          <tr class="border-b border-default align-top last:border-b-0">
                            <td class="px-2 py-1">${escapeHtml(row.phrase)}</td>
                            <td class="px-2 py-1">${escapeHtml(row.title)}</td>
                            <td class="whitespace-nowrap px-2 py-1">${escapeHtml(row.brand)}</td>
                            <td class="max-w-40 truncate px-2 py-1 text-muted">${escapeHtml(row.image || '—')}</td>
                          </tr>`).join('')

const html = `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<title>Preview spin Array</title>
<style>
  body { font-family: ui-sans-serif, system-ui, sans-serif; background: #f8fafc; color: #0f172a; margin: 0; padding: 24px; }
  .card { max-width: 860px; margin: 0 auto; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px 20px; }
  h3 { font-size: 14px; font-weight: 600; margin: 0 0 4px; }
  .note { font-size: 12px; color: #64748b; margin: 0 0 12px; }
  .head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; }
  .head span { font-size: 12px; font-weight: 500; }
  .head button { font-size: 12px; color: #16a34a; background: none; border: 0; cursor: pointer; padding: 0; }
  table { width: 100%; font-size: 12px; border-collapse: collapse; }
  th, td { padding: 4px 8px; text-align: left; vertical-align: top; border-bottom: 1px solid #e2e8f0; }
  th { color: #64748b; font-weight: 500; }
  tr:last-child td { border-bottom: 0; }
  .muted { color: #64748b; }
</style>
</head>
<body>
<div class="card">
  <h3>Array keyword</h3>
  <p class="note">5 frasa &middot; 5 dipilih &mdash; nilai di bawah ini yang dipakai saat "Buat halaman dari yang dipilih" diklik.</p>
  <div class="head"><span>Preview spin (5 halaman)</span><button type="button">Spin ulang</button></div>
  <p class="note">H1 mengikuti judul. Buat halaman memakai nilai di bawah ini.</p>
  <table>
    <thead><tr><th>Keyword</th><th>Judul</th><th>Brand</th><th>Gambar</th></tr></thead>
    <tbody>${rowsHtml}
    </tbody>
  </table>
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
    rows: document.querySelectorAll('tbody tr').length,
    titles: [...document.querySelectorAll('tbody tr td:nth-child(2)')].map(td => td.textContent)
  }))
  const distinct = new Set(probe.titles).size
  if (probe.rows !== 5 || distinct !== 5) {
    console.log(`FAIL  preview table renders 5 rows with 5 distinct titles — ${probe.rows} rows, ${distinct} distinct`)
    process.exit(1)
  }
  console.log(`PASS  preview table renders 5 rows with 5 distinct titles — ${probe.titles[0].slice(0, 60)}`)
  await page.screenshot({ path: `${root}shot-array-preview.png` })
  console.log('wrote shot-array-preview.png')
} finally {
  await browser.close()
}
