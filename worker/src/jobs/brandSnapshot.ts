// The brand snapshot rules are GENERATED from packages/shared/src/editor/brandSnapshot.ts
// (one source; deep audit N1/N7). Only the synchronous Node hash the worker pins lives here.
import { canonicalJson, sha256Hex } from './editorManifest.js'
import type { EditorBrandSnapshotV1 } from '../generated/brandSnapshot.js'

export * from '../generated/brandSnapshot.js'
export { CAPTION_PRESET_IDS } from '../generated/catalogs.js'

export function brandSnapshotSha256(snapshot: EditorBrandSnapshotV1): string {
  return sha256Hex(canonicalJson(snapshot))
}
