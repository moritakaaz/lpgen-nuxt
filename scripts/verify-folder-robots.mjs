/**
 * Verify the corrected Folder semantics (Feature 4, fixed) and robots.txt
 * (Feature 5). The slug alone denotes the page: the URL, the ZIP placement,
 * canonical, sitemap, related links, and assetBase all use the slug only.
 * The Folder is a deployment path on the server and only feeds the
 * .htaccess rewrite rules, which map the clean slug URL to the deployed
 * file location and come after the redirect rules. Imports the REAL utils
 * (app/utils/importExport.ts, app/utils/zipExport.ts, app/utils/geoCloak.ts,
 * app/utils/buildTheme.ts) via Node type-stripping.
 *
 * Usage: node scripts/verify-folder-robots.mjs
 */
import { readFileSync } from 'node:fs'
import { normalizeFolder } from '../app/utils/importExport.ts'
import { buildRobotsTxt, buildOutputsZip, globalSitemapXml, pageSitemapXml } from '../app/utils/zipExport.ts'
import { buildHtaccess } from '../app/utils/geoCloak.ts'
import { canonicalUrlFor, ampPlacementFor } from '../app/utils/buildTheme.ts'
import JSZip from 'jszip'

const root = new URL('..', import.meta.url).pathname

const results = {}
const check = (name, ok, detail = '') => {
  results[name] = { ok: Boolean(ok), detail }
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

// normalizeFolder cases
check('folder: empty', normalizeFolder('') === '')
check('folder: undefined', normalizeFolder(undefined) === '')
check('folder: plain', normalizeFolder('promo') === 'promo')
check('folder: leading/trailing slashes', normalizeFolder('/promo/') === 'promo')
check('folder: nested a/b/c', normalizeFolder('a/b/c') === 'a/b/c')
check('folder: double slashes + dots', normalizeFolder('//a//b//') === 'a/b')
check('folder: .. segments dropped', normalizeFolder('../promo/../order') === 'promo/order')
check('folder: only .. falls back to root', normalizeFolder('../..') === '')
check('folder: only dots falls back to root', normalizeFolder('./.') === '')
check('folder: spaces trimmed', normalizeFolder('  promo / order  ') === 'promo/order')

// canonical + sitemap: slug only, folder never enters the URL
check('canonical: slug only', canonicalUrlFor({ domainDasar: 'https://brandkamu.id', domainTujuan: '', slug: 'order', assetBase: '' }) === 'https://brandkamu.id/order/')
const pages = [
  { slug: 'order', folder: 'promo', brand: 'Brand Kamu', state: {} },
  { slug: 'toto-4d', brand: 'Brand Kamu', state: {} }
]
const gs = globalSitemapXml(pages, 'https://brandkamu.id/')
check('sitemap: global has slug-only canonical', gs.includes('<loc>https://brandkamu.id/order/</loc>'))
check('sitemap: global has slug-only AMP', gs.includes('<loc>https://brandkamu.id/order/amp/</loc>'))
check('sitemap: global has no foldered URL', !gs.includes('promo/order'))
check('sitemap: global keeps root page', gs.includes('<loc>https://brandkamu.id/toto-4d/</loc>'))
const ps = pageSitemapXml(pages[0], 'https://brandkamu.id/')
check('sitemap: per-page slug only', ps.includes('<loc>https://brandkamu.id/order/</loc>') && ps.includes('<loc>https://brandkamu.id/order/amp/</loc>') && !ps.includes('promo'))

// htaccess: redirects match the slug, rewrite rules map slug to folder
const ht = buildHtaccess({ geoMode: 'block', geoCountries: ['ID'], cloakOn: true, cloakUrl: 'https://tujuan.example/', mobileAmpOn: true, pages: [{ slug: 'order', folder: 'promo', ampPath: 'amp', ampUnderSlug: true }, { slug: 'toto-4d', ampPath: 'amp' }] })
check('htaccess: geo group slug only', ht.includes('(order|toto-4d)') && ht.includes('RewriteRule ^(order|toto-4d)(/.*)?$ - [F,L]'))
const mobileCond = ht.split('\n').find(l => l.startsWith('RewriteCond %{HTTP_USER_AGENT} (android'))
const mobilePattern = mobileCond ? mobileCond.slice(mobileCond.indexOf('(') + 1, mobileCond.indexOf(')')) : ''
check('htaccess: mobile pattern has no literal space', mobilePattern !== '' && !mobilePattern.includes(' '))
check('htaccess: mobile pattern uses opera.mini', ht.includes('opera.mini') && !ht.includes('opera mini'))
check('htaccess: mobile rule slug only', ht.includes('RewriteRule ^order/?$ /order/amp/ [R=302,L]'))
check('htaccess: cloak rule slug only', ht.includes('RewriteRule ^order/?$ https://tujuan.example/ [R=302,L]'))
check('htaccess: human rewrite to folder', ht.includes('RewriteRule ^order/?$ /promo/order/ [L]'))
check('htaccess: AMP rewrite to folder', ht.includes('RewriteRule ^order/amp/?$ /promo/order/amp/ [L]'))
const totoRewrite = ht.split('\n').some(l => /^RewriteRule \^toto-4d\/\?\$ \/[^ ]+ \[L\]$/.test(l))
check('htaccess: no rewrite for folder-less page', !totoRewrite)
const lastRedirect = Math.max(ht.indexOf('[R=302,L]'), ht.indexOf('[F,L]'))
const firstRewrite = ht.indexOf('RewriteRule ^order/?$ /promo/order/ [L]')
check('htaccess: rewrite rules come after redirects', lastRedirect !== -1 && firstRewrite !== -1 && firstRewrite > lastRedirect)
const htRoot = buildHtaccess({ geoMode: 'block', geoCountries: ['ID'], cloakOn: true, cloakUrl: 'https://tujuan.example/', mobileAmpOn: true, pages: [{ slug: 'rootamp', folder: 'promo', ampPath: 'amp', ampTarget: '/memek/', ampUnderSlug: false }] })
check('htaccess: root-level AMP page keeps human rewrite', htRoot.includes('RewriteRule ^rootamp/?$ /promo/rootamp/ [L]'))
check('htaccess: root-level AMP page has no AMP rewrite', !htRoot.includes('RewriteRule ^rootamp/amp/'))
const htNoFolder = buildHtaccess({ geoMode: 'off', geoCountries: [], cloakOn: false, cloakUrl: '', mobileAmpOn: false, pages: [{ slug: 'toto-4d', ampPath: 'amp' }] })
check('htaccess: no folder means no rewrite rules', htNoFolder.includes('# No custom deployment folders') && !htNoFolder.includes('RewriteRule'))
const htOld = buildHtaccess({ geoMode: 'block', geoCountries: ['ID'], cloakOn: false, cloakUrl: '', mobileAmpOn: true, pages: [{ slug: 'toto-4d', ampPath: 'amp' }] })
check('htaccess: no-path pages still work', htOld.includes('RewriteRule ^toto-4d/?$ /toto-4d/amp/ [R=302,L]'))

// robots
check('robots: exact content', buildRobotsTxt('https://brandkamu.id') === 'User-agent: *\nAllow: /\n\nSitemap: https://brandkamu.id/sitemap.xml\n', JSON.stringify(buildRobotsTxt('https://brandkamu.id')))
check('robots: trailing slash domain trimmed', buildRobotsTxt('https://brandkamu.id/').includes('Sitemap: https://brandkamu.id/sitemap.xml'))

// ampPlacementFor with a slug-only slug
const place = ampPlacementFor({}, { domainDasar: 'https://brandkamu.id', domainTujuan: '', slug: 'order', assetBase: '', ampPath: 'amp' })
check('amp: under-slug placement', place.dir === 'order/amp' && place.target === '/order/amp/', JSON.stringify(place))
const rootPlace = ampPlacementFor({ amphtml: 'https://brandkamu.id/memek/' }, { domainDasar: 'https://brandkamu.id', domainTujuan: '', slug: 'order', assetBase: '', ampPath: 'amp' })
check('amp: root-level AMP still works', rootPlace.dir === 'memek' && rootPlace.target === '/memek/', JSON.stringify(rootPlace))
const extPlace = ampPlacementFor({ amphtml: 'https://amp.contoh.id/x/' }, { domainDasar: 'https://brandkamu.id', domainTujuan: '', slug: 'order', assetBase: '', ampPath: 'amp' })
check('amp: external AMP keeps under-slug placement', extPlace.dir === 'order/amp' && extPlace.external === true, JSON.stringify(extPlace))

// ZIP with real midas theme
const manifest = JSON.parse(readFileSync(`${root}themes/midas/manifest.json`, 'utf8'))
const template = readFileSync(`${root}themes/midas/template.html`, 'utf8')
const amp = readFileSync(`${root}themes/midas/amp.html`, 'utf8')
const pageState = {}
for (const field of manifest.fields) {
  if (field.default !== undefined) pageState[field.key] = JSON.parse(JSON.stringify(field.default))
}
pageState.brand = 'Brand Kamu'
const zipPages = [
  { slug: 'order', folder: 'promo', brand: 'Brand Kamu', state: pageState },
  { slug: 'deep', folder: 'a/b', brand: 'Brand Kamu', state: pageState },
  { slug: 'toto-4d', brand: 'Brand Kamu', state: pageState },
  { slug: 'rootamp', folder: 'promo', brand: 'Brand Kamu', state: { ...pageState, amphtml: 'https://brandkamu.id/memek/' } }
]
const result = await buildOutputsZip({
  templateHtml: template, ampHtml: amp, manifest, pages: zipPages,
  domainBase: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example',
  geoMode: 'block', geoCountries: ['ID'], cloakOn: true, cloakUrl: 'https://tujuan.example/',
  mobileAmpOn: true, internalLinksOn: true, internalLinkCount: 2,
  assetFiles: ['placeholder-phone.jpg'],
  fetchAsset: async () => new TextEncoder().encode('fake-asset').buffer
})
const zip = await JSZip.loadAsync(await result.blob.arrayBuffer())
const files = Object.keys(zip.files)
const expect = [
  'outputs/order/index.html', 'outputs/order/amp/index.html', 'outputs/order/sitemap.xml',
  'outputs/deep/index.html', 'outputs/deep/amp/index.html', 'outputs/deep/sitemap.xml',
  'outputs/toto-4d/index.html', 'outputs/toto-4d/amp/index.html', 'outputs/toto-4d/sitemap.xml',
  'outputs/rootamp/index.html', 'outputs/memek/index.html', 'outputs/rootamp/sitemap.xml',
  'outputs/sitemap.xml', 'outputs/robots.txt', 'outputs/.htaccess', 'outputs/assets/placeholder-phone.jpg'
]
check('zip: all expected files present', expect.every(f => files.includes(f)), files.join(', '))
check('zip: no folder nesting in ZIP', !files.some(f => f.startsWith('outputs/promo/') || f.startsWith('outputs/a/b/') || f.startsWith('outputs/wp-content/')), files.filter(f => f.includes('promo') || f.includes('a/b')).join(', '))
const html1 = await zip.file('outputs/order/index.html').async('string')
check('zip: foldered page assetBase ../assets/', html1.includes('../assets/placeholder-phone.jpg') && !html1.includes('../../assets/placeholder-phone.jpg'), 'slug depth is 1, folder is not part of the URL')
check('zip: foldered page canonical slug only', html1.includes('https://brandkamu.id/order/') && !html1.includes('https://brandkamu.id/promo/order/'))
const html2 = await zip.file('outputs/deep/index.html').async('string')
check('zip: nested-folder page assetBase still ../assets/', html2.includes('../assets/placeholder-phone.jpg') && !html2.includes('../../assets/placeholder-phone.jpg'))
const amp1 = await zip.file('outputs/order/amp/index.html').async('string')
check('zip: foldered AMP assetBase ../../assets/', amp1.includes('../../assets/placeholder-phone.jpg'))
const ampRoot = await zip.file('outputs/memek/index.html').async('string')
check('zip: root AMP for foldered page uses ../assets/', ampRoot.includes('../assets/placeholder-phone.jpg') && !ampRoot.includes('../../assets/'))
const htmlRoot = await zip.file('outputs/toto-4d/index.html').async('string')
check('zip: root page assetBase unchanged ../assets/', htmlRoot.includes('../assets/placeholder-phone.jpg') && !htmlRoot.includes('../../assets/placeholder-phone.jpg'))
check('zip: related links use slug-only hrefs', html1.includes('href="/deep/"') || html1.includes('href="/toto-4d/"'), 'related block present')
const zipSitemap = await zip.file('outputs/sitemap.xml').async('string')
check('zip: global sitemap slug-only URLs', zipSitemap.includes('<loc>https://brandkamu.id/order/</loc>') && zipSitemap.includes('<loc>https://brandkamu.id/deep/</loc>') && zipSitemap.includes('<loc>https://brandkamu.id/memek/</loc>') && !zipSitemap.includes('promo/'))
const zipPageSitemap = await zip.file('outputs/order/sitemap.xml').async('string')
check('zip: per-page sitemap slug only', zipPageSitemap.includes('<loc>https://brandkamu.id/order/</loc>') && !zipPageSitemap.includes('promo/'))
const zipRobots = await zip.file('outputs/robots.txt').async('string')
check('zip: robots.txt in ZIP matches builder', zipRobots === buildRobotsTxt('https://brandkamu.id'), JSON.stringify(zipRobots))
const zipHt = await zip.file('outputs/.htaccess').async('string')
check('zip: htaccess redirect rules slug only', zipHt.includes('RewriteRule ^order/?$ /order/amp/ [R=302,L]') && zipHt.includes('RewriteRule ^rootamp/?$ /memek/ [R=302,L]') && zipHt.includes('RewriteRule ^deep/?$ /deep/amp/ [R=302,L]'))
check('zip: htaccess geo group slug only', zipHt.includes('(order|deep|toto-4d|rootamp)'))
check('zip: htaccess rewrite rules to folders', zipHt.includes('RewriteRule ^order/?$ /promo/order/ [L]') && zipHt.includes('RewriteRule ^order/amp/?$ /promo/order/amp/ [L]') && zipHt.includes('RewriteRule ^deep/?$ /a/b/deep/ [L]') && zipHt.includes('RewriteRule ^deep/amp/?$ /a/b/deep/amp/ [L]') && zipHt.includes('RewriteRule ^rootamp/?$ /promo/rootamp/ [L]'))
check('zip: htaccess no AMP rewrite for root-level AMP', !zipHt.includes('RewriteRule ^rootamp/amp/'))
const zipLastRedirect = Math.max(zipHt.indexOf('[R=302,L]'), zipHt.indexOf('[F,L]'))
const zipFirstRewrite = zipHt.indexOf('RewriteRule ^order/?$ /promo/order/ [L]')
check('zip: htaccess rewrite rules after redirects', zipLastRedirect !== -1 && zipFirstRewrite !== -1 && zipFirstRewrite > zipLastRedirect)

// editor wiring (grep)
const editor = readFileSync(`${root}app/pages/index.vue`, 'utf8')
check('editor: Folder input next to Slug', editor.includes('v-model="folder"'))
check('editor: Folder hint states htaccess-only semantics', editor.includes('Hanya memengaruhi .htaccess'))
check('editor: preview URL uses slug only', editor.includes('slug: slug.value'))
check('editor: robots card + copy action', editor.includes('robotsTxtContent') && editor.includes('copyRobotsTxt') && editor.includes('jangan timpa file itu'))
check('editor: draft saves folder', editor.includes('folder: page.folder') && editor.includes('entry.folder = normalizeFolder(folder.value)'))
check('editor: Generate tab shows same builder content', editor.includes('buildRobotsTxt(domainBase.value)'))
check('editor: sidebar shows slug only', editor.includes('/{{ page.slug }}/'))

const failed = Object.values(results).filter(r => !r.ok)
console.log(`\n${Object.keys(results).length - failed.length}/${Object.keys(results).length} checks passed.`)
if (failed.length) {
  process.exit(1)
}
