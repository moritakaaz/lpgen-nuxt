/**
 * Verify the Vesper, Aurum, and Garnet per-theme copy pools: each theme keeps its
 * own title, meta description, and description pools under
 * /pools/<theme>/, 200 lines each, one topical set per line number, 2-4
 * spintax groups per line, title lines that spin to at least 13 words
 * at minimum, and every line containing the phrase "slot gacor" in
 * every possible spin. Checks file shape, spin behaviour, and that a page built
 * from the spun pool values renders the same copy in the human LP and the
 * shared AMP fallback.
 *
 * Usage: node scripts/verify-theme-pools.mjs
 */
import { readFileSync, existsSync } from 'node:fs'
import { parsePoolText, spinPoolSet, spinText, themePoolFile } from '../app/utils/copyPool.ts'
import { buildTheme, buildSharedAmp, canonicalUrlFor } from '../app/utils/buildTheme.ts'

const root = new URL('..', import.meta.url).pathname

const results = {}
const check = (name, ok, detail = '') => {
  results[name] = { ok: Boolean(ok), detail }
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

const groupCount = line => (line.match(/\{[^{}]*\|[^{}]*\}/g) ?? []).length
// Title rule: minimum spun word count. Each {a|b} group contributes its
// fewest-word option, {brand} counts as 1 word, a token that is pure
// punctuation (':' after {brand}, '-', the trophy emoji) counts as 0.
const wordCount = text => text.split(/\s+/).filter(t => /[A-Za-z0-9]/.test(t)).length
const minSpunWords = line => wordCount(line.replace(/\{([^{}]*)\}/g, (_m, g) =>
  g.split('|').reduce((a, b) => (wordCount(a) <= wordCount(b) ? a : b))))
// Keyword rule: every pool line contains the exact phrase "slot gacor"
// in every possible spin. The phrase is guaranteed when it sits in fixed
// text, in every option of a group, or across a boundary in every
// combination. {brand} and {{canonical}} placeholders are not words.
const slotGacorPhrase = /\bslot\s+gacor\b/i
const poolParts = (line) => {
  const parts = []
  let i = 0
  let buf = ''
  const flush = () => {
    if (buf) {
      parts.push(['fixed', buf])
      buf = ''
    }
  }
  while (i < line.length) {
    if (line.startsWith('{{', i)) {
      const j = line.indexOf('}}', i)
      flush()
      parts.push(['ph', line.slice(i, j + 2)])
      i = j + 2
    } else if (line[i] === '{') {
      let depth = 0
      let j = i
      while (j < line.length) {
        if (line[j] === '{') depth++
        else if (line[j] === '}' && --depth === 0) break
        j++
      }
      const inner = line.slice(i + 1, j)
      flush()
      if (inner.includes('|')) {
        const opts = []
        let d = 0
        let cur = ''
        for (const ch of inner) {
          if (ch === '{') d++
          else if (ch === '}') d--
          if (ch === '|' && d === 0) {
            opts.push(cur)
            cur = ''
          } else cur += ch
        }
        opts.push(cur)
        parts.push(['group', opts])
      } else {
        parts.push(['ph', line.slice(i, j + 1)])
      }
      i = j + 1
    } else {
      buf += line[i]
      i++
    }
  }
  flush()
  return parts
}
const guaranteesSlotGacor = (line) => {
  const parts = poolParts(line)
  const endsSlot = ([kind, val]) => kind === 'fixed'
    ? /\bslot\s*$/i.test(val)
    : kind === 'group' && val.every(o => /\bslot\s*$/i.test(o.trim()))
  const startsGacor = ([kind, val]) => kind === 'fixed'
    ? /^\s*gacor\b/i.test(val)
    : kind === 'group' && val.every(o => /^\s*gacor\b/i.test(o))
  return parts.some(([kind, val], idx) =>
    (kind === 'fixed' && slotGacorPhrase.test(val))
    || (kind === 'group' && val.every(o => slotGacorPhrase.test(o)))
    || (idx + 1 < parts.length && endsSlot([kind, val]) && startsGacor(parts[idx + 1])))
}
// A spun line is clean when the only braces left are the {brand}
// placeholder and {{...}} template tokens. hasUnresolvedSpintax flags
// any single-brace group, so strip those two forms first.
const cleanSpin = text => !/\{[^{}]*\}/.test(
  text.split('{brand}').join('').replace(/\{\{[^{}]*\}\}/g, ''))
const balanced = (line) => {
  let depth = 0
  for (const ch of line) {
    if (ch === '{') depth++
    if (ch === '}') depth--
    if (depth < 0) return false
  }
  return depth === 0
}
const variant1 = line => line.replace(/\{([^{}]*\|[^{}]*)\}/g, (_m, g) => g.split('|')[0])

const THEMES = {
  vesper: {
    signature: {
      title: 'Univer Situs Toto Slot Gacor',
      meta: 'adalah situs toto slot yang menyediakan link slot gacor hari ini',
      description: 'hadir dengan situs toto slot yang mengangkat pembahasan slot gacor'
    },
    descLink: '<strong><a style="color: #ff69b4;" href="{{canonical_url}}">{brand}</a></strong>',
    descHasHtml: true,
    descInHuman: true
  },
  aurum: {
    signature: {
      title: 'Apa Itu Slot777',
      meta: 'Apa itu Slot777? Yuk bersama',
      description: 'Apa itu Slot777? Yuk bersama'
    },
    descLink: '',
    descHasHtml: false,
    descInHuman: false
  },
  garnet: {
    signature: {
      title: 'Link Situs Slot Gacor Togel Online Terpercaya',
      meta: 'menyediakan link situs slot gacor',
      description: 'hadir sebagai link situs slot gacor'
    },
    descLink: '<strong><a style="color: #ff0000;" href="{{canonical_url}}">{brand}</a></strong>',
    descHasHtml: true,
    descInHuman: false
  }
}

const brandLines = parsePoolText(readFileSync(`${root}public/pools/210-brand.txt`, 'utf8'))
const settings = {
  domainDasar: 'https://brandkamu.id',
  domainTujuan: 'https://tujuan.example',
  slug: 'toto-4d',
  assetBase: 'assets/'
}
const canonical = canonicalUrlFor(settings)
const sharedAmp = readFileSync(`${root}themes/shared/amp.html`, 'utf8')

for (const [theme, spec] of Object.entries(THEMES)) {
  check(`${theme}: pool files live where themePoolFile points`,
    themePoolFile(theme, 'title') === `/pools/${theme}/${theme}-title.txt`
    && themePoolFile(theme, 'meta') === `/pools/${theme}/${theme}-meta-description.txt`
    && themePoolFile(theme, 'description') === `/pools/${theme}/${theme}-deskripsi.txt`)
  const files = {
    title: `${root}public/pools/${theme}/${theme}-title.txt`,
    meta: `${root}public/pools/${theme}/${theme}-meta-description.txt`,
    description: `${root}public/pools/${theme}/${theme}-deskripsi.txt`
  }
  const raw = {}
  const lines = {}
  for (const [key, path] of Object.entries(files)) {
    check(`${theme}: ${key} pool file exists`, existsSync(path))
    if (!existsSync(path)) continue
    raw[key] = readFileSync(path, 'utf8')
    lines[key] = parsePoolText(raw[key])
    check(`${theme}: ${key} pool has exactly 200 lines`, lines[key].length === 200, `${lines[key].length} lines`)
    check(`${theme}: ${key} pool has 0 empty lines`,
      raw[key].split(/\r?\n/).filter(l => l.trim() !== '').length === 200)
    check(`${theme}: ${key} pool has 0 duplicate lines`,
      new Set(lines[key]).size === lines[key].length, `${lines[key].length - new Set(lines[key]).size} dupes`)
    check(`${theme}: ${key} pool lines have balanced braces`,
      lines[key].every(balanced))
    const groups = lines[key].map(groupCount)
    check(`${theme}: ${key} pool lines carry 2-4 spintax groups`,
      groups.every(n => n >= 2 && n <= 4), `min ${Math.min(...groups)}, max ${Math.max(...groups)}`)
    check(`${theme}: ${key} pool lines contain "slot gacor" in every spin`,
      lines[key].every(guaranteesSlotGacor),
      `${lines[key].filter(guaranteesSlotGacor).length}/${lines[key].length} lines`)
    if (key === 'title') {
      check(`${theme}: title pool lines spin to at least 13 words`,
        lines.title.every(line => minSpunWords(line) >= 13),
        `min ${Math.min(...lines.title.map(minSpunWords))} words`)
    }
    check(`${theme}: ${key} pool lines all carry {brand}`,
      lines[key].every(line => line.includes('{brand}')))
    check(`${theme}: ${key} pool line 1 is the theme original`,
      variant1(lines[key][0]).toLowerCase().includes(spec.signature[key].toLowerCase()), variant1(lines[key][0]).slice(0, 80))
  }
  if (!lines.title || !lines.meta || !lines.description) continue
  if (spec.descHasHtml) {
    check(`${theme}: deskripsi lines open with the theme link markup`,
      lines.description.every(line => line.startsWith(spec.descLink)))
  } else {
    check(`${theme}: deskripsi lines are plain text (no HTML)`,
      lines.description.every(line => !line.includes('<')))
  }
  const pools = { title: lines.title, meta: lines.meta, description: lines.description, brand: brandLines }
  const spunFive = [0, 1, 2, 3, 4].map(i => spinPoolSet(pools, i, i))
  const distinct = key => new Set(spunFive.map(spun => spun[key])).size
  check(`${theme}: 5 pages get 5 distinct titles`, distinct('title') === 5)
  check(`${theme}: 5 pages get 5 distinct metas`, distinct('meta') === 5)
  check(`${theme}: 5 pages get 5 distinct descriptions`, distinct('description') === 5)
  check(`${theme}: index past the pool wraps instead of failing`,
    spinPoolSet(pools, 211, 211).title !== '' && spinPoolSet(pools, 211, 211).brand !== '')
  // {brand} survives the pool spin by design (the caller resolves it),
  // so strip it before checking for leftover groups or placeholders.
  check(`${theme}: spun values carry no spintax or placeholders`,
    spunFive.every(spun => ['title', 'meta', 'description'].every(key => cleanSpin(spun[key]) && !spun[key].includes('{keyword}'))))
  check(`${theme}: every line spins cleanly`,
    [...lines.title, ...lines.meta, ...lines.description].every((line) => {
      const spun = spinText(line, 'toto 4d')
      return cleanSpin(spun) && !spun.includes('{keyword}')
    }))

  // A page built from the spun pool values renders the same copy in the
  // human LP and the shared AMP fallback.
  const manifest = JSON.parse(readFileSync(`${root}themes/${theme}/manifest.json`, 'utf8'))
  const template = readFileSync(`${root}themes/${theme}/template.html`, 'utf8')
  const spun0 = spinPoolSet(pools, 0, 0)
  for (const key of ['title', 'meta', 'description']) {
    spun0[key] = spun0[key].split('{brand}').join(spun0.brand)
      .split('{{canonical_url}}').join(canonical).split('{{canonical}}').join(canonical)
  }
  const pageState = {}
  for (const field of manifest.fields) {
    if (field.default !== undefined) {
      pageState[field.key] = JSON.parse(JSON.stringify(field.default))
    }
  }
  pageState.brand = spun0.brand
  pageState.title = spun0.title
  pageState.meta_description = spun0.meta
  pageState.description = spun0.description
  const html = buildTheme(template, manifest, pageState, settings)
  const ampHtml = buildSharedAmp(sharedAmp, manifest, pageState, settings)
  check(`${theme}: spun title is identical in LP and AMP`,
    html.includes(spun0.title) && ampHtml.includes(spun0.title))
  check(`${theme}: spun meta is identical in LP and AMP`,
    html.includes(spun0.meta) && ampHtml.includes(spun0.meta))
  // The resolved description keeps its inline link markup, so compare
  // against the raw HTML, not a tag-stripped form: the tags sit between
  // the brand and the following words, so the stripped text is never a
  // contiguous substring of the built page.
  // Aurum has no {{description}} slot in the human template; its
  // description renders only in the shared AMP fallback.
  check(`${theme}: spun description renders in LP and AMP`,
    ampHtml.includes(spun0.description) && (spec.descInHuman ? html.includes(spun0.description) : true))
}

const failed = Object.values(results).filter(r => !r.ok)
console.log(`\n${Object.keys(results).length - failed.length}/${Object.keys(results).length} checks passed.`)
if (failed.length) {
  process.exit(1)
}
