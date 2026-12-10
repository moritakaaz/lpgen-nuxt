/**
 * Verify the corrected Folder semantics (Feature 4, fixed) and robots.txt
 * (Feature 5). The slug alone denotes the page: the URL, the ZIP placement,
 * canonical, sitemap, and related links all use the slug only. The Folder
 * is a deployment path on the server: the page and its assets live in the
 * folder, the .htaccess rewrite rules map the clean slug URL (and its
 * subpaths) to the deployed file location and come after the redirect
 * rules, and the built assetBase points into the folder so the deployed
 * page finds its CSS, JS, and images. Imports the REAL utils
 * (app/utils/importExport.ts, app/utils/zipExport.ts, app/utils/geoCloak.ts,
 * app/utils/buildTheme.ts) via Node type-stripping.
 *
 * Usage: node scripts/verify-folder-robots.mjs
 */
import { readFileSync } from 'node:fs'
import { normalizeFolder } from '../app/utils/importExport.ts'
import { buildRobotsTxt, buildOutputsZip, collectAssetRefs, globalSitemapXml, pageSitemapXml } from '../app/utils/zipExport.ts'
import { buildHtaccess } from '../app/utils/geoCloak.ts'
import { assetBaseFor, canonicalUrlFor, ampPlacementFor } from '../app/utils/buildTheme.ts'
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

// assetBaseFor: climbs out of the clean URL, then into the folder assets
check('assetBaseFor: no folder depth 1', assetBaseFor(1, '') === '../assets/')
check('assetBaseFor: folder depth 1', assetBaseFor(1, 'wp-content/directions') === '../wp-content/directions/assets/')
check('assetBaseFor: no folder depth 2', assetBaseFor(2, '') === '../../assets/')
check('assetBaseFor: folder depth 2', assetBaseFor(2, 'wp-content/directions') === '../../wp-content/directions/assets/')
check('assetBaseFor: nested folder depth 1', assetBaseFor(1, 'a/b') === '../a/b/assets/')

// collectAssetRefs: folder-aware srcs resolve to the asset file name
check('collectAssetRefs: folder-aware src', JSON.stringify(collectAssetRefs('<img src="../wp-content/directions/assets/a.png">', '')) === '["a.png"]')
check('collectAssetRefs: root src', JSON.stringify(collectAssetRefs('<img src="../assets/a.png">', '')) === '["a.png"]')
check('collectAssetRefs: ignores remote URL with assets/', collectAssetRefs('<img src="https://cdn.example.com/assets/a.png">', '').length === 0)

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
const ht = buildHtaccess({ geoMode: 'block', geoCountries: ['ID'], cloakOn: true, cloakUrl: 'https://tujuan.example/', mobileAmpOn: true, pages: [{ slug: 'order', folder: 'promo', ampPath: 'amp' }, { slug: 'toto-4d', ampPath: 'amp' }] })
check('htaccess: geo group slug only', ht.includes('(order|toto-4d)') && ht.includes('RewriteRule ^(order|toto-4d)(/.*)?$ - [F,L]'))
const mobileCond = ht.split('\n').find(l => l.startsWith('RewriteCond %{HTTP_USER_AGENT} (android'))
const mobilePattern = mobileCond ? mobileCond.slice(mobileCond.indexOf('(') + 1, mobileCond.indexOf(')')) : ''
check('htaccess: mobile pattern has no literal space', mobilePattern !== '' && !mobilePattern.includes(' '))
check('htaccess: mobile pattern uses opera.mini', ht.includes('opera.mini') && !ht.includes('opera mini'))
check('htaccess: mobile rule slug only', ht.includes('RewriteRule ^order/?$ /order/amp/ [R=302,L]'))
check('htaccess: cloak rule slug only', ht.includes('RewriteRule ^order/?$ https://tujuan.example/ [R=302,L]'))
check('htaccess: human rewrite is a prefix rule', ht.includes('RewriteRule ^order(/.*)?$ /promo/order$1 [L]'))
check('htaccess: no separate AMP rewrite rule', !ht.includes('RewriteRule ^order/amp/'))
// The prefix rule must cover subpaths but never match another slug that
// shares the prefix, e.g. /order123. Test the generated rule's own pattern.
const orderRule = ht.split('\n').find(l => l.startsWith('RewriteRule ^order('))
const orderPattern = orderRule ? orderRule.split(/\s+/)[1] ?? '' : ''
const orderRe = orderPattern ? new RegExp(orderPattern) : null
check('htaccess: prefix rule covers the page itself', orderRe !== null && orderRe.test('order') && orderRe.test('order/'))
check('htaccess: prefix rule covers sitemap subpath', orderRe !== null && orderRe.test('order/sitemap.xml'))
check('htaccess: prefix rule covers AMP subpath', orderRe !== null && orderRe.test('order/amp/') && orderRe.test('order/amp/index.html'))
check('htaccess: prefix rule rejects a slug sharing the prefix', orderRe !== null && !orderRe.test('order123') && !orderRe.test('order-2'))
const totoRewrite = ht.split('\n').some(l => /^RewriteRule \^toto-4d\(\/\.\*\)\?\$ \/[^ ]+ \[L\]$/.test(l))
check('htaccess: no rewrite for folder-less page', !totoRewrite)
const lastRedirect = Math.max(ht.indexOf('[R=302,L]'), ht.indexOf('[F,L]'))
const firstRewrite = ht.indexOf('RewriteRule ^order(/.*)?$ /promo/order$1 [L]')
check('htaccess: rewrite rules come after redirects', lastRedirect !== -1 && firstRewrite !== -1 && firstRewrite > lastRedirect)
const htRoot = buildHtaccess({ geoMode: 'block', geoCountries: ['ID'], cloakOn: true, cloakUrl: 'https://tujuan.example/', mobileAmpOn: true, pages: [{ slug: 'rootamp', folder: 'promo', ampPath: 'amp', ampTarget: '/memek/', ampDir: 'memek' }] })
check('htaccess: root-level AMP page keeps human prefix rewrite', htRoot.includes('RewriteRule ^rootamp(/.*)?$ /promo/rootamp$1 [L]'))
check('htaccess: root-level AMP page has AMP rewrite into folder', htRoot.includes('RewriteRule ^memek(/.*)?$ /promo/memek$1 [L]'))
// The mobile redirect for rootamp points at /memek/, and the folder rewrite
// for memek must serve it from the folder. Test the generated rule's own
// pattern against the redirect target.
const memekRule = htRoot.split('\n').find(l => l.startsWith('RewriteRule ^memek('))
const memekPattern = memekRule ? memekRule.split(/\s+/)[1] ?? '' : ''
const memekRe = memekPattern ? new RegExp(memekPattern) : null
check('htaccess: mobile redirect target resolves through AMP rewrite', htRoot.includes('RewriteRule ^rootamp/?$ /memek/ [R=302,L]') && memekRe !== null && memekRe.test('memek') && memekRe.test('memek/') && !memekRe.test('memek123'))
const htNoFolder = buildHtaccess({ geoMode: 'off', geoCountries: [], cloakOn: false, cloakUrl: '', mobileAmpOn: false, pages: [{ slug: 'toto-4d', ampPath: 'amp' }] })
check('htaccess: no folder means no rewrite rules', htNoFolder.includes('# No custom deployment folders') && !htNoFolder.includes('RewriteRule'))
// Trailing slash redirect: a slash-less clean URL that maps to a
// deployed directory must 301 to its slashed version before any
// rewrite runs, or Apache DirectorySlash exposes the folder path.
// The `ht` setup above has order (foldered, under-slug AMP) and
// toto-4d (folder-less), so only order gets the redirects.
check('htaccess: trailing slash redirect for foldered slug', ht.includes('RewriteRule ^order$ /order/ [R=301,L]'))
check('htaccess: trailing slash redirect for under-slug AMP', ht.includes('RewriteRule ^order/amp$ /order/amp/ [R=301,L]'))
check('htaccess: no trailing slash redirect for folder-less page', !ht.includes('RewriteRule ^toto-4d$ /toto-4d/'))
check('htaccess: trailing slash redirects come before rewrites', ht.indexOf('RewriteRule ^order$ /order/ [R=301,L]') !== -1 && ht.indexOf('RewriteRule ^order$ /order/ [R=301,L]') < ht.indexOf('RewriteRule ^order(/.*)?$ /promo/order$1 [L]'))
// The root-level AMP setup: rootamp and its custom AMP dir memek get
// redirects, but no under-slug AMP redirect for rootamp.
check('htaccess: trailing slash redirect for custom AMP dir', htRoot.includes('RewriteRule ^memek$ /memek/ [R=301,L]'))
check('htaccess: trailing slash redirect for root AMP page slug', htRoot.includes('RewriteRule ^rootamp$ /rootamp/ [R=301,L]'))
check('htaccess: no under-slug AMP redirect for custom AMP page', !htRoot.includes('RewriteRule ^rootamp/amp$'))
check('htaccess: no folder means no trailing slash redirects', !htNoFolder.includes('[R=301,L]'))
// External AMP: the AMP lives on another domain, so no directory for
// it exists here and it gets no redirect; the page slug still does.
const htExt = buildHtaccess({ geoMode: 'off', geoCountries: [], cloakOn: false, cloakUrl: '', mobileAmpOn: false, pages: [{ slug: 'order', folder: 'promo', ampPath: 'amp', ampTarget: 'https://amp.contoh.id/x/', ampDir: 'order/amp' }] })
check('htaccess: external AMP gets no trailing slash redirect', htExt.includes('RewriteRule ^order$ /order/ [R=301,L]') && !htExt.includes('RewriteRule ^order/amp$'))
// Duplicate dirs are emitted once: a custom AMP dir that equals
// another page's slug shares one redirect with that page.
const htDup = buildHtaccess({ geoMode: 'off', geoCountries: [], cloakOn: false, cloakUrl: '', mobileAmpOn: false, pages: [{ slug: 'faq', folder: 'promo', ampPath: 'amp', ampTarget: '/slot/', ampDir: 'slot' }, { slug: 'slot', folder: 'promo', ampPath: 'amp' }] })
check('htaccess: duplicate trailing slash redirect emitted once', htDup.split('\n').filter(l => l === 'RewriteRule ^slot$ /slot/ [R=301,L]').length === 1 && htDup.includes('RewriteRule ^faq$ /faq/ [R=301,L]'))
// DIAN's live setup: 3 foldered pages with custom AMP dirs. The
// generator must emit exactly these 6 redirects, before the rewrites.
const htDian = buildHtaccess({ geoMode: 'off', geoCountries: [], cloakOn: false, cloakUrl: '', mobileAmpOn: true, pages: [{ slug: 'contact-us', folder: 'wp-content/directions', ampPath: 'amp', ampTarget: '/public/', ampDir: 'public' }, { slug: 'layanan', folder: 'wp-content/directions', ampPath: 'amp', ampTarget: '/slot/', ampDir: 'slot' }, { slug: 'about-us', folder: 'wp-content/directions', ampPath: 'amp', ampTarget: '/mistral/', ampDir: 'mistral' }] })
const dianRules = ['RewriteRule ^contact-us$ /contact-us/ [R=301,L]', 'RewriteRule ^public$ /public/ [R=301,L]', 'RewriteRule ^layanan$ /layanan/ [R=301,L]', 'RewriteRule ^slot$ /slot/ [R=301,L]', 'RewriteRule ^about-us$ /about-us/ [R=301,L]', 'RewriteRule ^mistral$ /mistral/ [R=301,L]']
check('htaccess: DIAN setup has all 6 trailing slash redirects', dianRules.every(r => htDian.includes(r)), htDian.split('\n').filter(l => l.includes('[R=301,L]')).join(', '))
check('htaccess: DIAN redirects come before deployment rewrites', dianRules.every(r => htDian.indexOf(r) !== -1 && htDian.indexOf(r) < htDian.indexOf('RewriteRule ^contact-us(/.*)?$ /wp-content/directions/contact-us$1 [L]')))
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
check('zip: foldered page assetBase into folder', html1.includes('../promo/assets/placeholder-phone.jpg') && !html1.includes('../assets/placeholder-phone.jpg'), 'assets live in the folder with the page')
check('zip: foldered page canonical slug only', html1.includes('https://brandkamu.id/order/') && !html1.includes('https://brandkamu.id/promo/order/'))
const html2 = await zip.file('outputs/deep/index.html').async('string')
check('zip: nested-folder page assetBase into folder', html2.includes('../a/b/assets/placeholder-phone.jpg') && !html2.includes('../assets/placeholder-phone.jpg'))
const amp1 = await zip.file('outputs/order/amp/index.html').async('string')
check('zip: foldered AMP assetBase into folder', amp1.includes('../../promo/assets/placeholder-phone.jpg'))
const ampRoot = await zip.file('outputs/memek/index.html').async('string')
check('zip: root AMP for foldered page uses folder assets', ampRoot.includes('../promo/assets/placeholder-phone.jpg') && !ampRoot.includes('../assets/placeholder-phone.jpg'))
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
check('zip: htaccess rewrite rules are prefix rules to folders', zipHt.includes('RewriteRule ^order(/.*)?$ /promo/order$1 [L]') && zipHt.includes('RewriteRule ^deep(/.*)?$ /a/b/deep$1 [L]') && zipHt.includes('RewriteRule ^rootamp(/.*)?$ /promo/rootamp$1 [L]'))
check('zip: htaccess has no separate AMP rewrite rules', !zipHt.includes('RewriteRule ^order/amp/') && !zipHt.includes('RewriteRule ^deep/amp/'))
check('zip: htaccess has AMP rewrite for root-level AMP', zipHt.includes('RewriteRule ^memek(/.*)?$ /promo/memek$1 [L]'))
// Every page with a Folder set gets exactly one rewrite rule; the
// folder-less page gets none. That is the whole of problem 2: a page
// with no Folder set has no rule until its Folder is set and the file
// is regenerated. The root-level AMP adds one more rule (memek), which
// belongs to the rootamp page, so the count is foldered pages plus the
// custom AMP paths.
const folderedSlugs = zipPages.filter(p => p.folder).map(p => p.slug)
const rewriteLines = zipHt.split('\n').filter(l => l.startsWith('RewriteRule ^') && l.endsWith(' [L]'))
const rewriteSlugs = rewriteLines.map(l => l.match(/\^([\w-]+)\(/)?.[1]).filter(Boolean)
check('zip: every foldered page has a rewrite rule', folderedSlugs.every(s => rewriteSlugs.includes(s)) && !rewriteSlugs.includes('toto-4d'), rewriteSlugs.join(', '))
const zipLastRedirect = Math.max(zipHt.indexOf('[R=302,L]'), zipHt.indexOf('[F,L]'))
const zipFirstRewrite = zipHt.indexOf('RewriteRule ^order(/.*)?$ /promo/order$1 [L]')
check('zip: htaccess rewrite rules after redirects', zipLastRedirect !== -1 && zipFirstRewrite !== -1 && zipFirstRewrite > zipLastRedirect)

// editor wiring (grep)
const editor = readFileSync(`${root}app/pages/index.vue`, 'utf8')
check('editor: Folder input next to Slug', editor.includes('v-model="folder"'))
check('editor: folder field label is Folder Deploy', editor.includes('>Folder Deploy</label>') && !editor.includes('>Folder</label>'))
check('editor: Folder hint states deploy folder with assets', editor.includes('Halaman dan folder aset ditaruh di folder ini'))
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
