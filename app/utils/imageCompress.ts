// Image compression for the ZIP export. Runs in the browser at export
// time; every path fails safe to the original bytes and only ships a
// result when it is smaller than the input, so filenames and template
// references never change.
import { parseGIF, decompressFrames } from 'gifuct-js'
import { GifWriter } from 'omggif'

// Raster formats the canvas path can re-encode. GIF has its own path.
const RASTER_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp'
}

function fileExt(filename: string): string {
  return String(filename ?? '').split('.').pop()?.toLowerCase() ?? ''
}

export function isCompressibleImage(filename: string): boolean {
  const ext = fileExt(filename)
  return ext === 'gif' || ext in RASTER_TYPES
}

function byteAt(bytes: Uint8Array, i: number): number {
  return bytes[i] ?? 0
}

// Animated WebP: VP8X chunk with the animation flag (bit 0x02).
export function isAnimatedWebp(bytes: Uint8Array): boolean {
  if (bytes.length < 21) return false
  if (String.fromCharCode(...bytes.subarray(0, 4)) !== 'RIFF') return false
  if (String.fromCharCode(...bytes.subarray(8, 12)) !== 'WEBP') return false
  if (String.fromCharCode(...bytes.subarray(12, 16)) !== 'VP8X') return false
  return (byteAt(bytes, 20) & 0x02) !== 0
}

// APNG: an acTL chunk before the first IDAT chunk.
export function isApng(bytes: Uint8Array): boolean {
  const sig = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]
  if (bytes.length < 8 || sig.some((b, i) => bytes[i] !== b)) return false
  let pos = 8
  while (pos + 8 <= bytes.length) {
    const len = (byteAt(bytes, pos) << 24) | (byteAt(bytes, pos + 1) << 16) | (byteAt(bytes, pos + 2) << 8) | byteAt(bytes, pos + 3)
    const type = String.fromCharCode(byteAt(bytes, pos + 4), byteAt(bytes, pos + 5), byteAt(bytes, pos + 6), byteAt(bytes, pos + 7))
    if (type === 'acTL') return true
    if (type === 'IDAT' || len < 0) return false
    pos += 12 + len
  }
  return false
}

// Loop count from the NETSCAPE2.0 block. Null means the source has no
// loop block, so the output plays once, same as the source.
export function gifLoopCount(bytes: Uint8Array): number | null {
  const marker = [0x4E, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2E, 0x30]
  outer: for (let i = 0; i + marker.length + 4 <= bytes.length; i++) {
    for (let j = 0; j < marker.length; j++) {
      if (bytes[i + j] !== marker[j]) continue outer
    }
    const p = i + marker.length
    if (byteAt(bytes, p) === 3 && byteAt(bytes, p + 1) === 1) {
      return byteAt(bytes, p + 2) | (byteAt(bytes, p + 3) << 8)
    }
    return null
  }
  return null
}

// omggif wants palettes as 0xRRGGBB numbers with a power-of-two length.
function toOmggifPalette(rgbPalette: [number, number, number][]): number[] {
  const nums = rgbPalette.map(c => ((c[0] & 255) << 16) | ((c[1] & 255) << 8) | (c[2] & 255))
  let size = 2
  while (size < nums.length) size *= 2
  while (nums.length < size) nums.push(0)
  return nums
}

// Lossless GIF re-encode: decode the indexed pixels, keep every frame at
// its original offset with its original palette, delays, disposal, and
// transparency, and re-run LZW. Returns null when the GIF cannot be
// re-encoded safely. Pixel-perfect by construction: no color math runs.
export function encodeGifLossless(input: ArrayBuffer): ArrayBuffer | null {
  try {
    const bytes = new Uint8Array(input)
    const gif = parseGIF(input)
    const frames = decompressFrames(gif, false)
    if (frames.length === 0) return null
    const width = gif.lsd.width
    const height = gif.lsd.height
    if (!width || !height || width > 4096 || height > 4096) return null
    for (const frame of frames) {
      if (frame.disposalType === 3) return null
      if (frame.dims.left + frame.dims.width > width || frame.dims.top + frame.dims.height > height) return null
      if (!frame.pixels || frame.pixels.length < frame.dims.width * frame.dims.height) return null
      if (!frame.colorTable || frame.colorTable.length < 2) return null
    }
    const totalPx = frames.reduce((sum, frame) => sum + frame.dims.width * frame.dims.height, 0)
    const out = new Uint8Array(totalPx * 2 + 1048576)
    const loop = gifLoopCount(bytes)
    const writer = new GifWriter(out, width, height, loop === null ? {} : { loop })
    for (const frame of frames) {
      const opts: { palette: number[], delay: number, disposal: number, transparent?: number } = {
        palette: toOmggifPalette(frame.colorTable),
        delay: Math.round((frame.delay ?? 0) / 10),
        disposal: frame.disposalType ?? 0
      }
      if (frame.transparentIndex !== undefined && frame.transparentIndex !== null) {
        opts.transparent = frame.transparentIndex
      }
      writer.addFrame(frame.dims.left, frame.dims.top, frame.dims.width, frame.dims.height, frame.pixels, opts)
    }
    const len = writer.end()
    if (len > out.length) return null
    return out.slice(0, len).buffer as ArrayBuffer
  } catch {
    return null
  }
}

// Compress one GIF: re-encode losslessly and ship the result only when
// it is smaller and decodes with the same frame count and canvas.
// Anything else returns the original bytes untouched.
export function compressGif(input: ArrayBuffer): ArrayBuffer {
  try {
    const bytes = new Uint8Array(input)
    const gif = parseGIF(input)
    const frames = decompressFrames(gif, false)
    if (frames.length === 0) return input
    const encoded = encodeGifLossless(input)
    if (!encoded || encoded.byteLength >= bytes.length) return input
    const check = parseGIF(encoded)
    const checkFrames = decompressFrames(check, false)
    if (checkFrames.length !== frames.length) return input
    if (check.lsd.width !== gif.lsd.width || check.lsd.height !== gif.lsd.height) return input
    return encoded
  } catch {
    return input
  }
}

// JPEG, PNG, and WebP via canvas at quality 0.8, same format and size.
// Animated WebP and APNG are skipped: canvas only sees the first frame.
async function compressRaster(input: ArrayBuffer, filename: string): Promise<ArrayBuffer> {
  const mime = RASTER_TYPES[fileExt(filename)]
  if (!mime) return input
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return input
  try {
    const bytes = new Uint8Array(input)
    if (mime === 'image/webp' && isAnimatedWebp(bytes)) return input
    if (mime === 'image/png' && isApng(bytes)) return input
    const bitmap = await createImageBitmap(new Blob([input], { type: mime }), { imageOrientation: 'from-image' })
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')
    if (!ctx) return input
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    const outBlob: Blob | null = await new Promise(resolve => canvas.toBlob(resolve, mime, 0.8))
    if (!outBlob) return input
    const out = await outBlob.arrayBuffer()
    return out.byteLength < input.byteLength ? out : input
  } catch {
    return input
  }
}

// Compress one asset by filename. Returns the original bytes whenever
// the file is not an image, the format is animated, anything fails, or
// the compressed result is not smaller.
export async function compressImageAsset(input: ArrayBuffer, filename: string): Promise<ArrayBuffer> {
  if (!isCompressibleImage(filename)) return input
  if (fileExt(filename) === 'gif') return compressGif(input)
  return compressRaster(input, filename)
}
