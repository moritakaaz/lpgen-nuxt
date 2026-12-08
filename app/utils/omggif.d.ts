// Minimal typings for omggif (no bundled types). Only the writer API
// used by imageCompress.ts is declared.
declare module 'omggif' {
  export interface GifWriterFrameOptions {
    palette?: number[]
    delay?: number
    disposal?: number
    transparent?: number
  }
  export class GifWriter {
    constructor(buf: Uint8Array, width: number, height: number, gopts?: { loop?: number, palette?: number[], background?: number })
    addFrame(x: number, y: number, w: number, h: number, indexedPixels: ArrayLike<number>, opts?: GifWriterFrameOptions): number
    end(): number
    getOutputBuffer(): Uint8Array
    getOutputBufferPosition(): number
  }
}
