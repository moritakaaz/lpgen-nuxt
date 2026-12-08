// Pure import/export helpers for LPGen (no Vue imports).
// CSV columns map onto manifest field keys where they exist; unmapped
// columns are ignored by the caller.

export function slugify(text: string): string {
  const slug = text
    .toLowerCase()
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
  return slug || 'halaman'
}

// Folder for one page, e.g. "promo" or "promo/2026". Trimmed, leading and
// trailing slashes stripped, empty segments and "." and ".." segments
// dropped, the rest rejoined with "/". Empty means root placement.
export function normalizeFolder(value: unknown): string {
  if (typeof value !== 'string') {
    return ''
  }
  return value
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .split('/')
    .map(segment => segment.trim())
    .filter(segment => segment !== '' && segment !== '.' && segment !== '..')
    .join('/')
}

// Full path of a page inside outputs/ and in its URL, e.g. "promo/order".
// The folder is empty for a root page, so the path is just the slug.
export function pagePath(slug: string, folder?: string): string {
  const cleanSlug = String(slug ?? '').replace(/^\/+|\/+$/g, '')
  const cleanFolder = normalizeFolder(folder ?? '')
  return cleanFolder ? `${cleanFolder}/${cleanSlug}` : cleanSlug
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  const pushField = () => {
    row.push(field)
    field = ''
  }
  const pushRow = () => {
    pushField()
    rows.push(row)
    row = []
  }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
    } else if (ch === '"' && field === '') {
      inQuotes = true
    } else if (ch === ',') {
      pushField()
    } else if (ch === '\n') {
      pushRow()
    } else if (ch === '\r') {
      // Carriage return of a CRLF pair; the \n ends the row.
    } else {
      field += ch
    }
  }
  if (field !== '' || row.length > 0) {
    pushRow()
  }
  return rows
}

// Header names are lowercased and trimmed so column mapping is case-insensitive.
export function parseCsv(text: string): Array<Record<string, string>> {
  const rows = parseCsvRows(text)
  if (rows.length === 0) {
    return []
  }
  const headers = (rows[0] ?? []).map(header => header.trim().toLowerCase())
  const out: Array<Record<string, string>> = []
  for (const row of rows.slice(1)) {
    if (row.every(cell => cell.trim() === '')) {
      continue
    }
    const record: Record<string, string> = {}
    headers.forEach((header, i) => {
      if (header) {
        record[header] = (row[i] ?? '').trim()
      }
    })
    if (Object.keys(record).length > 0) {
      out.push(record)
    }
  }
  return out
}

function csvField(value: unknown): string {
  const text = value === undefined || value === null ? '' : String(value)
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

const DESCRIPTION_KEYS = ['description', 'deskripsi', 'excerpt']

export function pagesToCsv(pages: Array<{ slug: string, brand: string, state: Record<string, unknown> }>): string {
  const lines = ['slug,brand,judul,meta,deskripsi,tombol,url']
  for (const page of pages) {
    const state = page.state
    const description = DESCRIPTION_KEYS
      .map(key => state[key])
      .find(value => typeof value === 'string' && value !== '') ?? ''
    lines.push([
      csvField(page.slug),
      csvField(page.brand),
      csvField(state.title),
      csvField(state.meta_description),
      csvField(description),
      csvField(state.button1_text),
      csvField(state.button1_url)
    ].join(','))
  }
  return lines.join('\n')
}

export function extractLocs(text: string): string[] {
  const locs: string[] = []
  const seen = new Set<string>()
  for (const match of text.matchAll(/<loc>([\s\S]*?)<\/loc>/gi)) {
    const url = (match[1] ?? '').replace(/<!\[CDATA\[|\]\]>/g, '').trim()
    if (url && !seen.has(url)) {
      seen.add(url)
      locs.push(url)
    }
  }
  return locs
}

export function slugFromUrl(url: string): string {
  let path = url.trim()
  try {
    path = new URL(path).pathname
  } catch {
    path = path.split(/[?#]/)[0] ?? ''
  }
  try {
    path = decodeURIComponent(path)
  } catch {
    // Keep the raw path when it is not valid percent-encoding.
  }
  const segments = path.split('/').map(segment => segment.trim()).filter(Boolean)
  return slugify(segments[segments.length - 1] ?? '')
}

export function parseArrayText(text: string): string[] {
  const phrases: string[] = []
  const seen = new Set<string>()
  for (const line of text.split(/\r?\n/)) {
    const phrase = line.trim()
    if (phrase && !seen.has(phrase)) {
      seen.add(phrase)
      phrases.push(phrase)
    }
  }
  return phrases
}
