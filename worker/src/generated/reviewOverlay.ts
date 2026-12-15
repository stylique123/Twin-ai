// GENERATED FROM packages/shared/src/editor/reviewOverlay.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// The review overlay contract: one source for the web screen (review.ts) and the
// worker (generated copy, worker/src/generated/reviewOverlay.ts). No imports, so
// the worker can carry it.
export interface ReviewRemoveRange {
  startWordIndex: number
  endWordIndex: number
}
export interface ReviewRespelling {
  wordIndex: number
  text: string
}
export interface ReviewOverlayV1 {
  schemaVersion: 1
  removeWordRanges: ReviewRemoveRange[]
  keepSelections: number[]
  respellWords: ReviewRespelling[]
  dropZoomAnchors: number[]
}

export const EMPTY_REVIEW_OVERLAY: ReviewOverlayV1 = {
  schemaVersion: 1,
  removeWordRanges: [],
  keepSelections: [],
  respellWords: [],
  dropZoomAnchors: [],
}

/** Mirrors the server's caps so a UI can stop a creator BEFORE the refusal. */
export const MAX_REMOVE_RANGES = 200
export const MAX_KEEP_SELECTIONS = 200
export const MAX_RESPELLINGS = 200
export const MAX_DROPPED_ZOOMS = 64
export const MAX_RESPELL_CHARS = 120

