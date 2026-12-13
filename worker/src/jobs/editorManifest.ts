// Phase 6 — canonical JSON, component digests, the pinned boot-artifact
// manifest and the recording-script snapshot.
//
// Governing rules:
//  * canonicalJson is the ONE serialization used for every digest in the
//    Phase-6 identity scheme: recursively sorted object keys, no insignificant
//    whitespace, arrays in order, JSON number formatting. It never mutates
//    values — string normalization (NFC, whitespace collapse) happens when a
//    snapshot is BUILT, not when it is serialized.
//  * componentDigest = sha256(canonicalJson({version, effectiveConfig,
//    modelHashes, boundsSha256})). The digest is the component's CACHE
//    IDENTITY (together with source_asset_id + component); the manifest sha is
//    provenance only and is never part of the key.
//  * The frozen rules document (worker/analysis_rules_v1.json) is the single
//    numeric authority; boundsSha256 hashes its canonical form (the
//    `_comment` key excluded) so any rule change changes every digest.
//  * The RecordingScriptSnapshot NEVER drops scenes: a canonical snapshot
//    larger than SCRIPT_SNAPSHOT_MAX_BYTES fails closed with the stable code
//    `script_snapshot_too_large`.
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { PermanentJobError } from '../errors.js'
import {
  buildRecordingScriptSnapshot, buildNoCapturedScriptSnapshot as sharedNoCapturedScriptSnapshot,
  reCanonicalizeBoundSnapshot as sharedReCanonicalizeBoundSnapshot, type SnapshotSceneInput,
} from '../generated/scriptSnapshot.js'
import { ALIGNMENT_EVIDENCE_VERSION, ALIGNMENT_TIMINGS_MAX_BYTES, ALIGNMENT_RESULT_MAX_BYTES } from './editorAlignment.js'

// Analyzer bundle versions — frozen constants, never env-driven. Bumping one
// is a code change that also changes the component digest via `version`.
// Boot Manifest v2 (Phase 7 exit): epoch 1 -> 2. The v2 manifest additionally
// pins the bounded brand snapshot SHA, the source's capture-manifest SHA, and
// the frozen feature flags — so no stage rereads live brand/feature settings.
export const PIPELINE_EPOCH = 2
export const VISUAL_ANALYSIS_VERSION = 'visual-3' // v3: sharper field questions (six confusions the pilot's reviewer hit) + camera.shotType
export const AUDIO_ANALYSIS_VERSION = 'audio-1'
export const HOOK_EVIDENCE_VERSION = 'hook-1'
export const VISUAL_ANALYSIS_SCHEMA_VERSION = 1
export const AUDIO_ANALYSIS_SCHEMA_VERSION = 1
export const HOOK_EVIDENCE_SCHEMA_VERSION = 1

// Hard per-component payload caps (bytes of the JSON document). The DB
// enforces the same numbers inside editor_record_analysis.
export const VISUAL_COMPONENT_MAX_BYTES = 262144
export const AUDIO_COMPONENT_MAX_BYTES = 65536
export const HOOK_COMPONENT_MAX_BYTES = 16384
// Re-exported rather than restated: the number lives with the code that
// enforces the budget producing it (editorAlignment.ts), so the cap and the
// truncation bound cannot drift into disagreeing — which is exactly how the
// MAX_CUES defect happened.
export const ALIGNMENT_COMPONENT_MAX_BYTES = ALIGNMENT_RESULT_MAX_BYTES
export { SCRIPT_SNAPSHOT_MAX_BYTES } from '../generated/contracts.js'

// The worker root (dist/jobs/editorManifest.js -> ../../ == /app), both in the
// Docker image and when CI runs the built worker in-tree.
const WORKER_ROOT = join(import.meta.dirname, '..', '..')

// ---- canonical JSON + hashing (pure, unit-tested) ---------------------------
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === 'number' || typeof value === 'boolean') {
    return JSON.stringify(value)
  }
  if (typeof value === 'string') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (typeof value === 'object') {
    const keys = Object.keys(value as Record<string, unknown>).sort()
    const parts = keys
      .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${canonicalJson((value as Record<string, unknown>)[k])}`)
    return `{${parts.join(',')}}`
  }
  throw new Error(`canonicalJson: unsupported value type ${typeof value}`)
}

export function sha256Hex(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex')
}

// ---- frozen rules -----------------------------------------------------------
export interface AnalysisRules {
  rulesVersion: string
  visual: {
    coarseIntervalMinMs: number
    coarseIntervalRoundMs: number
    coarseMaxSamples: number
    fineMaxSamples: number
    fineSubdivide: number
    shotCandidateCap: number
    sceneCutThreshold: number
    sceneMergeWindowMs: number
    motionDownscaleWidth: number
    motionDownscaleHeight: number
    faceMaxSamples: number
    // visual-2 near-black/frozen blank-interval detection.
    nearBlackLuma: number
    frozenMotionMax: number
    minBlankDurationMs: number
    blankCandidateCap: number
    face: { inputSize: number; scoreThreshold: number; nmsThreshold: number; topK: number }
  }
  audio: {
    pcmFormat: string
    sampleRateHz: number
    channels: number
    windowSamples: number
    clippingThreshold: number
    noiseFloorPercentile: number
    silenceDbFloor: number
    roomToneMinMs: number
    roomToneMaxAboveFloorDb: number
    roomToneCap: number
    earlyWindowMs: number
    earlyEnergyRatioMax: number
  }
  hook: { windowMs: number }
  /** False-start detection thresholds. Chosen numbers, so they live in
   *  analysis_rules_v1.json and enter alignmentEffectiveConfig — and therefore
   *  the component digest, because they change the evidence produced. */
  falseStarts: { minSimilarityMilli: number; minTokens: number; maxReported: number }
}

let cachedRules: { rules: AnalysisRules; boundsSha256: string } | null = null

export function loadAnalysisRules(path = join(WORKER_ROOT, 'analysis_rules_v1.json')): {
  rules: AnalysisRules
  boundsSha256: string
} {
  if (cachedRules) return cachedRules
  const raw = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>
  delete raw._comment
  const rules = raw as unknown as AnalysisRules
  cachedRules = { rules, boundsSha256: sha256Hex(canonicalJson(raw)) }
  return cachedRules
}

// Test seam: reset the rules cache (never used in production paths).
export function resetRulesCacheForTests(): void {
  cachedRules = null
}

// ---- component digests ------------------------------------------------------
export function componentDigest(
  version: string,
  effectiveConfig: Record<string, unknown>,
  modelHashes: Record<string, string>,
  boundsSha256: string,
): string {
  return sha256Hex(canonicalJson({ version, effectiveConfig, modelHashes, boundsSha256 }))
}

// The exact effective configurations that form each component's identity.
// These are the FROZEN rule subsets — resolved values, not references.
export function visualEffectiveConfig(rules: AnalysisRules): Record<string, unknown> {
  return { ...rules.visual }
}
export function audioEffectiveConfig(rules: AnalysisRules): Record<string, unknown> {
  return { ...rules.audio }
}
export function hookEffectiveConfig(rules: AnalysisRules): Record<string, unknown> {
  return { ...rules.hook }
}
// Alignment's tunables are the FALSE-START thresholds. They belong in the
// digest for the same reason the byte budget does, stated below: they change
// the evidence produced, so a retuned threshold must not silently reuse a
// record computed under the old one.
//
// The byte budget IS config too, and it belongs in the digest: it decides
// where the stored record gets truncated, so two runs with different budgets
// produce genuinely different evidence. Omitting it would let a retuned budget
// silently reuse a record truncated under the old one — a cache hit that
// returns the wrong answer, which is worse than a recompute.
export function alignmentEffectiveConfig(rules: AnalysisRules): Record<string, unknown> {
  return { timingsMaxBytes: ALIGNMENT_TIMINGS_MAX_BYTES, ...rules.falseStarts }
}

// ---- model manifests --------------------------------------------------------
interface PinManifest {
  repository: string
  revision?: string
  ref?: string
  files: Record<string, string>
}

function readManifest(path: string): { manifest: PinManifest; manifestSha256: string } {
  const raw = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>
  delete raw._comment
  return { manifest: raw as unknown as PinManifest, manifestSha256: sha256Hex(canonicalJson(raw)) }
}

export function speechModelIdentity(
  path = join(WORKER_ROOT, 'models', 'faster-whisper-small.manifest.json'),
): { repository: string; revision: string; artifactSha256: string; manifestSha256: string } {
  const { manifest, manifestSha256 } = readManifest(path)
  return {
    repository: manifest.repository,
    revision: manifest.revision ?? '',
    artifactSha256: manifest.files['model.bin'] ?? '',
    manifestSha256,
  }
}

export function faceDetectorIdentity(
  path = join(WORKER_ROOT, 'models', 'vision.manifest.json'),
): { repository: string; ref: string; artifactSha256: string; manifestSha256: string } {
  const { manifest, manifestSha256 } = readManifest(path)
  const artifact = Object.values(manifest.files)[0] ?? ''
  return {
    repository: manifest.repository,
    ref: manifest.ref ?? '',
    artifactSha256: artifact,
    manifestSha256,
  }
}

// ---- build inputs (reproducible; no local image digest) ---------------------
export function buildInputs(root = WORKER_ROOT): {
  workerCommit: string | null
  dockerfileSha256: string | null
  dependencyLockSha256: string | null
} {
  const workerCommit = (process.env.WORKER_GIT_SHA ?? process.env.GIT_SHA ?? '').trim() || null
  const fileSha = (p: string): string | null =>
    existsSync(p) ? sha256Hex(readFileSync(p)) : null
  const dockerfileSha256 = fileSha(join(root, 'Dockerfile'))
  // The dependency lock covers the full pinned closure: npm lockfile + the two
  // Python requirement files (base + hash-pinned OpenCV).
  const parts = [
    fileSha(join(root, 'package-lock.json')),
    fileSha(join(root, 'requirements.txt')),
    fileSha(join(root, 'requirements-opencv.txt')),
  ]
  const dependencyLockSha256 = parts.every((p) => p != null)
    ? sha256Hex(parts.join('\n') + '\n')
    : null
  return { workerCommit, dockerfileSha256, dependencyLockSha256 }
}

let cachedFfmpegBannerSha: string | null | undefined
export function ffmpegBannerSha256(): Promise<string | null> {
  if (cachedFfmpegBannerSha !== undefined) return Promise.resolve(cachedFfmpegBannerSha)
  return new Promise((resolve) => {
    execFile('ffmpeg', ['-version'], { timeout: 10000 }, (err, stdout) => {
      const first = err ? null : (stdout.split('\n')[0]?.trim() || null)
      cachedFfmpegBannerSha = first ? sha256Hex(first) : null
      resolve(cachedFfmpegBannerSha)
    })
  })
}

// ---- the boot-artifact manifest --------------------------------------------
export interface BuiltManifest {
  manifest: Record<string, unknown>
  manifestSha: string
  componentDigests: { visual: string; audio: string; hook: string; alignment: string }
}

export async function buildBootManifest(opts: {
  inspectorVersion: string
  speechVersion: string
  brandSnapshot: Record<string, unknown>
  brandSnapshotSha: string
  captureManifestSha: string | null
  // The owner's permanent glossary (§6), frozen here for the same reason the
  // brand snapshot is: a hard word added mid-project must not retro-alter the
  // running edit, and one deleted must not fail it. Optional so the identity-
  // only manifest built to verify a stored pin needs no glossary read.
  glossary?: readonly string[]
  glossarySha?: string
}): Promise<BuiltManifest> {
  const { rules, boundsSha256 } = loadAnalysisRules()
  const speech = speechModelIdentity()
  const face = faceDetectorIdentity()
  // Real, non-null build provenance is REQUIRED to pin a manifest: an exact
  // 40-hex deployed commit (WORKER_GIT_SHA injected at build) plus the
  // Dockerfile and dependency-lock digests. Missing any of these means the
  // image cannot prove what it is — fail closed rather than pin a hollow
  // manifest. (editor_pin_manifest re-enforces this at the database.)
  const build = buildInputs()
  if (!build.workerCommit || !/^[0-9a-f]{40}$/.test(build.workerCommit)
      || !build.dockerfileSha256 || !build.dependencyLockSha256) {
    throw new PermanentJobError(
      'boot manifest build provenance missing: need a 40-hex WORKER_GIT_SHA plus Dockerfile + dependency-lock digests',
      'build_provenance_missing')
  }
  const digests = {
    visual: componentDigest(VISUAL_ANALYSIS_VERSION, visualEffectiveConfig(rules),
      { faceDetector: face.artifactSha256 }, boundsSha256),
    audio: componentDigest(AUDIO_ANALYSIS_VERSION, audioEffectiveConfig(rules), {}, boundsSha256),
    hook: componentDigest(HOOK_EVIDENCE_VERSION, hookEffectiveConfig(rules), {}, boundsSha256),
    alignment: componentDigest(ALIGNMENT_EVIDENCE_VERSION, alignmentEffectiveConfig(rules), {}, boundsSha256),
  }
  const manifest: Record<string, unknown> = {
    schemaVersion: 1,
    manifestEpoch: PIPELINE_EPOCH,
    componentVersions: {
      inspection: opts.inspectorVersion,
      speech: opts.speechVersion,
      visual: VISUAL_ANALYSIS_VERSION,
      audio: AUDIO_ANALYSIS_VERSION,
      hook: HOOK_EVIDENCE_VERSION,
      alignment: ALIGNMENT_EVIDENCE_VERSION,
    },
    componentDigests: digests,
    modelArtifacts: { speech, faceDetector: face },
    build,
    ffmpeg: { versionBannerSha256: await ffmpegBannerSha256() },
    rules: { rulesVersion: rules.rulesVersion, boundsSha256 },
    // Boot Manifest v2 pins: the bounded brand snapshot CONTENT (frozen once — the
    // directing stage reads THIS, never live brand, so a mid-project Brand Settings
    // change can't retro-alter or fail the running edit) plus its SHA, the source
    // capture-manifest SHA (null only for a true legacy source), and frozen features.
    brandSnapshot: opts.brandSnapshot,
    brandSnapshotSha: opts.brandSnapshotSha,
    // An EMPTY LIST, not an absent field: "this creator has no hard words" and
    // "nobody read a glossary" are different facts, and only one of them means
    // the captions could have been better.
    glossary: opts.glossary ?? [],
    glossarySha: opts.glossarySha ?? sha256Hex(canonicalJson([])),
    captureManifestSha: opts.captureManifestSha,
    features: { autoFillerRemoval: false },
  }
  return { manifest, manifestSha: sha256Hex(canonicalJson(manifest)), componentDigests: digests }
}

// ---- recording-script snapshot ----------------------------------------------
// The snapshot rules are GENERATED from packages/shared/src/editor/scriptSnapshot.ts
// (one source; deep audit N1). The worker adds only what is Node-side: the sync
// sha256 it pins, and PermanentJobError so a bad snapshot fails the job closed.
export {
  normalizeSnapshotString, SNAPSHOT_MAX_SCENES, SNAPSHOT_MAX_SCENE_NUMBER,
  SNAPSHOT_MAX_HOOK_CHARS, SNAPSHOT_MAX_DIALOGUE_CHARS, SNAPSHOT_MAX_SCENETYPE_CHARS,
} from '../generated/scriptSnapshot.js'

interface SceneTimelineShape {
  hook?: unknown
  scenes?: SnapshotSceneInput[]
}

interface GenerationScriptRow {
  id: string
  selected_hook: string | null
  scene_timeline: unknown
}

export interface BuiltSnapshot {
  snapshot: Record<string, unknown>
  snapshotSha: string
  canonicalBytes: number
}

/** Shared rules throw a plain Error carrying `code`; the job needs a PermanentJobError. */
function permanent<T>(run: () => T): T {
  try {
    return run()
  } catch (e) {
    const code = (e as { code?: unknown }).code
    if (typeof code === 'string') throw new PermanentJobError((e as Error).message, code)
    throw e
  }
}

function built(canonical: string): BuiltSnapshot {
  return {
    snapshot: JSON.parse(canonical) as Record<string, unknown>,
    snapshotSha: sha256Hex(canonical),
    canonicalBytes: Buffer.byteLength(canonical, 'utf8'),
  }
}

export function buildScriptSnapshot(gen: GenerationScriptRow): BuiltSnapshot {
  const tl = (gen.scene_timeline && typeof gen.scene_timeline === 'object'
    ? gen.scene_timeline as SceneTimelineShape
    : null)
  const b = permanent(() => buildRecordingScriptSnapshot({
    generationId: gen.id,
    hook: tl?.hook,
    selectedHook: gen.selected_hook,
    scenes: tl?.scenes ?? [],
  }))
  return built(b.canonical)
}

export function buildNoCapturedScriptSnapshot(generationId: string): BuiltSnapshot {
  return built(sharedNoCapturedScriptSnapshot(generationId).canonical)
}

export function reCanonicalizeBoundSnapshot(raw: unknown, expectedGenerationId: string): BuiltSnapshot {
  return built(permanent(() => sharedReCanonicalizeBoundSnapshot(raw, expectedGenerationId)).canonical)
}
