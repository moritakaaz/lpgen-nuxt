/**
 * Screenshot proof that the Aurum popup is not closable by the end user.
 *
 * Builds Aurum with the real builder (brand BAJAWATOTO) and renders the
 * built HTML in sandboxed Chromium via file:// with local assets.
 * Checks: no X button, no visible footer button, static backdrop +
 * keyboard off, Escape does NOT close it, backdrop click does NOT close
 * it, and the editor postMessage hide/show still works.
 *
 * Usage: node scripts/verify-aurum.mjs (writes .verify/aurum/*.html first)
 *        node scripts/shot-aurum-popup-noclose.mjs
 * Writes: shot-aurum-popup-noclose.png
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
writeFileSync(`${outDir}/aurum-noclose.html`, html)

const require = createRequire(import.meta.url)
const puppeteer = require('/home/hatch/workspace/.shot/node_modules/puppeteer-core')

const browser = await puppeteer.launch({
  executablePath: '/opt/hatch/bin/hatch-chromium-sandbox',
  headless: 'new',
  pipe: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--disable-extensions', '--no-first-run', '--force-device-scale-factor=1']
})
const sleep = ms => new Promise(r => setTimeout(r, ms))
const isPopupVisible = () => {
  const el = document.getElementById('popup_modal')
  if (!el) return false
  const cs = getComputedStyle(el)
  return cs.display !== 'none' && el.classList.contains('in')
}
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 1280, height: 900 })
  await page.goto(`file://${outDir}/aurum-noclose.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(1500)
  const initial = await page.evaluate(() => {
    const modal = document.getElementById('popup_modal')
    const closeBtn = document.querySelector('#popup_modal .lpgen-popup-close')
    const dismiss = document.getElementById('popup_modal_dismiss_button')
    const cancel = document.getElementById('popup_modal_cancel_button')
    const visibleFooterBtns = [...document.querySelectorAll('#popup_modal .modal-footer .btn')].filter(b => getComputedStyle(b).display !== 'none')
    const popupEl = document.getElementById('popup_modal')
    const popupVisible = popupEl && getComputedStyle(popupEl).display !== 'none' && popupEl.classList.contains('in')
    return {
      popupVisible: !!popupVisible,
      hasCloseBtn: !!closeBtn,
      dismissDisplay: dismiss ? getComputedStyle(dismiss).display : 'missing',
      cancelDisplay: cancel ? getComputedStyle(cancel).display : 'missing',
      visibleFooterBtns: visibleFooterBtns.length,
      backdrop: modal?.getAttribute('data-backdrop'),
      keyboard: modal?.getAttribute('data-keyboard'),
      bsBackdrop: modal?.getAttribute('data-bs-backdrop'),
      bsKeyboard: modal?.getAttribute('data-bs-keyboard')
    }
  })
  console.log('initial:', JSON.stringify(initial))
  if (!initial.popupVisible) throw new Error('popup did not show on load')
  if (initial.hasCloseBtn) throw new Error('X close button still present')
  if (initial.dismissDisplay !== 'none' || initial.cancelDisplay !== 'none') throw new Error('footer dismiss/cancel button visible')
  if (initial.visibleFooterBtns !== 0) throw new Error('a footer button is visible')
  if (initial.backdrop !== 'static' || initial.keyboard !== 'false') throw new Error('modal is not static (Bootstrap 3 attrs missing)')

  // Escape must NOT close it.
  await page.keyboard.press('Escape')
  await sleep(500)
  const afterEscape = await page.evaluate(isPopupVisible)
  console.log('visible after Escape:', afterEscape)
  if (!afterEscape) throw new Error('Escape closed the popup')

  // Backdrop click must NOT close it (click the top-left corner of the viewport, outside the modal).
  await page.mouse.click(30, 30)
  await sleep(500)
  const afterBackdrop = await page.evaluate(isPopupVisible)
  console.log('visible after backdrop click:', afterBackdrop)
  if (!afterBackdrop) throw new Error('backdrop click closed the popup')

  // Editor postMessage hide/show must still work.
  await page.evaluate(() => window.postMessage({ type: 'lpgen-popup', action: 'hide' }, '*'))
  await sleep(600)
  const afterHide = await page.evaluate(isPopupVisible)
  console.log('visible after postMessage hide:', afterHide)
  if (afterHide) throw new Error('editor postMessage hide did not hide the popup')
  await page.evaluate(() => window.postMessage({ type: 'lpgen-popup', action: 'show' }, '*'))
  await sleep(900)
  const afterShow = await page.evaluate(isPopupVisible)
  console.log('visible after postMessage show:', afterShow)
  if (!afterShow) throw new Error('editor postMessage show did not re-show the popup')

  await page.screenshot({ path: `${root}shot-aurum-popup-noclose.png` })
  console.log('wrote shot-aurum-popup-noclose.png')
} finally {
  await browser.close()
}
