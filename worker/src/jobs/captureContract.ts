// The capture contract is GENERATED from packages/shared/src/editor/capture.ts
// (one source; deep audit N1). The shared module hashes with WebCrypto (async);
// the worker pins synchronous Node hashes, so only those two live here.
import { canonicalJson, sha256Hex } from './editorManifest.js'
import { canonicalManifestBytes, type SourceCaptureIntentV1, type SourceCaptureManifestV1 } from '../generated/capture.js'

export * from '../generated/capture.js'

export function captureIntentSha256(intent: SourceCaptureIntentV1): string {
  return sha256Hex(canonicalJson(intent))
}
export function manifestSha256(manifest: Omit<SourceCaptureManifestV1, 'manifestSha256'>): string {
  return sha256Hex(canonicalManifestBytes(manifest))
}
