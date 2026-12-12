// The teleprompter's text size is kept on this device (owner, 11 Dec 2026: it
// went back to M every time). Speed is already saved with each script (setWpm).
export const TEXT_SIZES = ['S', 'M', 'L', 'XL'] as const
export const SPEED_LABEL: Record<'slow' | 'natural' | 'fast', string> = { slow: 'Slower', natural: 'Natural', fast: 'Faster' }
const KEY = 'twin.rec.textSize'

export function loadTextSize(fallback = 1): number {
  try {
    const v = Number(globalThis.localStorage?.getItem(KEY))
    return Number.isInteger(v) && v >= 0 && v < TEXT_SIZES.length && globalThis.localStorage?.getItem(KEY) !== null ? v : fallback
  } catch { return fallback }
}
export function saveTextSize(i: number): void {
  try { globalThis.localStorage?.setItem(KEY, String(i)) } catch { /* private mode: size just isn't kept */ }
}
