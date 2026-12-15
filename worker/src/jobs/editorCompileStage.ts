// Editor v2 — Phase 8 Batch 8.5: the REAL compiling stage.
//
// Reads the pinned evidence and the persisted decision, assembles a
// `CompileInput` (`editorCompileInput.ts`), compiles it (`editorCompile.ts`),
// and records the plan through the fenced RPC (`editorComplete.ts`). Gated by
// `EDITOR_RENDER_ENABLED`; production with the flag unset keeps compiling
// SIMULATED, exactly as directing did before Phase 7 landed.
//
// WHY THE EVIDENCE IS RE-READ RATHER THAN PASSED IN
//
// The analyze stage returns component DIGESTS, not payloads
// (`editorAnalyze.ts`), so there is no in-memory evidence to hand over even if
// that were desirable. It is not: the compiler must consume the IMMUTABLE
// evidence identified by the boot manifest, because a crash-resume re-enters
// this stage with no in-process state and must produce the identical plan. A
// compiler fed from memory would be deterministic only within one process,
// which is not what "deterministic" is protecting.
//
// A missing pinned component is an INTEGRITY FAILURE, not a reason to compile
// with less. Same rule the director already applies.
import { PermanentJobError } from '../errors.js'
import { db, type Job } from '../db.js'
import { loadEligibleSource } from './editorInspect.js'
import { loadComponentStrict } from './editorSpeech.js'
import { lookupCached } from './editorAnalyze.js'
import { compileEditPlan, type CompileCutStats, type CompileClip } from './editorCompile.js'
import { buildCompileInput, assertNoCentisecondLeak, composeReviewedDecision } from './editorCompileInput.js'
import { recordEditPlan, type Fence } from './editorComplete.js'
import { EditPlanError, editPlanSha256, type EditPlanV1 } from './editPlanContract.js'
import type { DirectorDecision } from '../generated/director.js'
import { watchCancellation } from './editorCancel.js'
import { env } from '../env.js'
import { loadRenderCatalog } from './editorRender.js'

/** Postgres `undefined_table`. Named rather than inlined so the one place that
 *  treats a database error as a normal state says which error, out loud. */
export const UNDEFINED_TABLE = '42P01'

export interface CompileOutcome {
  planId: string
  planSha256: string
  reused: boolean
  segments: number
  outputDurationMs: number
  warnings: number
  /**
   * The REALISED cut density of this render.
   *
   * Carried out of the stage rather than left on the compile result because a
   * measurement nothing persists is not a measurement. edit_policy_v1.json
   * states plainly that the three pacing profiles are chosen by reasoning
   * rather than measured, and this is the instrument that corrects them: it
   * rides the stage outcome into the stored job result, so the real
   * distribution across real videos is queryable instead of theoretical.
   *
   * The alternative — putting it in the plan — was rejected: the plan is a
   * hashed contract, and an observation must not change the hash of a render
   * or become a term the renderer has to honour.
   */
  cutStats: CompileCutStats
}

export class CompileCancelledError extends Error {
  constructor(point: string) {
    super(`compiling cancelled at ${point}`)
    this.name = 'CompileCancelledError'
  }
}

/** The pinned manifest/snapshot PAIR the stage loop already holds. Typed
 *  structurally so this module does not import the director's private shape.
 *
 *  THE SNAPSHOT IS A SEPARATE OBJECT FROM THE MANIFEST, and the first version of
 *  this interface did not say so — it declared an optional `scriptSnapshotSha`
 *  on the manifest, where no such field exists. Optional plus `?? ''` meant the
 *  absence read as an empty string, and staging refused it four stages later:
 *
 *    edit_plan_invalid: identity.scriptSnapshotSha: expected a sha256 hex digest
 *
 *  Declared REQUIRED here, so the next caller that has only a manifest fails to
 *  compile instead of quietly compiling a plan whose identity cites nothing. */
export interface PinnedLike {
  manifest: {
    manifest: unknown
    componentDigests: { visual: string; audio: string; hook: string; alignment?: string }
    manifestSha: string
  }
  snapshot: { snapshotSha: string }
}

/**
 * The decision document AND its digest.
 *
 * `decision_sha256` is a COLUMN on `edit_director_decisions`, not a field
 * inside the `decision` JSON. The first version of this file selected only the
 * document and then went looking for the digest inside it — and I had written a
 * comment two lines below saying the row carries it alongside. Staging found it
 * the first time compiling was ever reached:
 *
 *   edit_plan_identity_mismatch: the decision carries no sha256 to pin
 *
 * It failed CLOSED, which is the one good thing about it: the plan identity is
 * what makes "this plan came from that decision" checkable, so refusing beat
 * inventing a digest. But it refused every real run.
 */
async function loadDecision(projectId: string): Promise<{ decision: DirectorDecision; decisionSha256: string }> {
  const { data, error } = await db.from('edit_director_decisions')
    .select('decision, decision_sha256').eq('edit_project_id', projectId).maybeSingle()
  if (error) throw new Error(`compiling: reading the decision failed: ${error.message}`)
  if (!data?.decision) {
    // Reaching `compiling` without a decision means directing did not really
    // run — under the simulated path, or after a resume that skipped it. There
    // is nothing to compile FROM, and inventing a default decision would be the
    // editor deciding the edit.
    throw new PermanentJobError(
      'compiling: no director decision for this project — nothing to compile from',
      'edit_plan_invalid',
    )
  }
  const sha = (data as { decision_sha256?: string }).decision_sha256
  if (typeof sha !== 'string' || !/^[0-9a-f]{64}$/.test(sha)) {
    // 0088 declares the column NOT NULL with a sha256 CHECK, so this is
    // unreachable through the fenced RPC. It stays because "unreachable" is a
    // claim about today's writers, and the plan identity is not worth taking on
    // trust.
    throw new PermanentJobError(
      'compiling: the decision row carries no valid sha256 to pin into the plan identity',
      'edit_plan_identity_mismatch',
    )
  }
  return { decision: data.decision as DirectorDecision, decisionSha256: sha }
}

export async function runCompilingStage(
  job: Job, projectId: string, pinned: PinnedLike,
): Promise<CompileOutcome> {
  const { proj, asset } = await loadEligibleSource(projectId, 'compiler')
  const watch = watchCancellation(projectId)
  try {
    if (proj.cancel_requested_at) throw new CompileCancelledError('before_compiling')

    const versions = (pinned.manifest.manifest as { componentVersions: Record<string, string> }).componentVersions
    const speech = await loadComponentStrict(asset.id, asset.content_sha256, 'speech', versions.speech)
    const digests = pinned.manifest.componentDigests
    // ALIGNMENT IS OPTIONAL HERE AND MUST STAY OPTIONAL. Every project pinned
    // before #242 has no `alignment` digest in its boot manifest, and those
    // renders must keep compiling untouched — requiring it would break every
    // in-flight project permanently, for a caption spelling improvement. So a
    // missing digest, and a missing row at that digest, both mean "no script
    // spelling", never a failure. visual/audio stay REQUIRED below because
    // decisions depend on them; nothing depends on this one.
    const [visual, audio, alignment] = await Promise.all([
      lookupCached(asset.id, asset.content_sha256, 'visual', digests.visual),
      lookupCached(asset.id, asset.content_sha256, 'audio', digests.audio),
      digests.alignment
        ? lookupCached(asset.id, asset.content_sha256, 'alignment', digests.alignment)
        : Promise.resolve(null),
    ])
    for (const [name, comp] of [['visual', visual], ['audio', audio]] as const) {
      if (!comp) {
        throw new PermanentJobError(
          `compiling: pinned ${name} component missing at its digest`,
          'edit_plan_invalid',
        )
      }
    }
    if (watch.cancelled()) throw new CompileCancelledError('after_evidence')

    const { decision, decisionSha256 } = await loadDecision(projectId)

    // THE CREATOR'S REVIEW, IF THEY MADE ONE. Absent is the ordinary case and
    // must compile byte-identically to a project from before the gate existed —
    // the same rule alignment lives under, and for the same reason: every
    // project in flight has no overlay.
    //
    // Read HERE rather than passed in, like every other pinned input, because a
    // crash-resume re-enters this stage with no in-process state and must
    // produce the identical plan. `edit_review_overlays` is written once and
    // frozen (0102), so "the same overlay" is guaranteed by the table rather
    // than hoped for.
    const reviewed = composeReviewedDecision({
      decision, speech, overlay: await loadReviewOverlay(projectId),
    })

    // The generation is read from the PROJECT, not from the asset.
    // `media_assets.generation_id` is nullable and incidental; the authority is
    // `edit_projects.generation_id`, which 0078 makes NOT NULL and immutable —
    // it is the generation this edit belongs to by definition. Using the
    // asset's would compile a plan whose identity cites a generation the
    // project does not claim, and would need a null fallback that could only be
    // wrong.
    const generationId = await loadProjectGeneration(projectId)

    // The source's allowed domain, read from the CAPTURE MANIFEST — which is a
    // different object from the boot manifest. The boot manifest carries only
    // `captureManifestSha`, a digest REFERENCE; the accepted windows themselves
    // live in `source_capture_manifests`. An earlier version of this file read
    // them off `pinned.manifest.manifest` and would have found nothing there.
    const durationMs = Number(asset.duration_ms ?? 0)
    if (!Number.isInteger(durationMs) || durationMs <= 0) {
      throw new PermanentJobError('compiling: the source has no usable duration', 'edit_plan_invalid')
    }
    const capture = await loadCaptureManifest(asset.id)
    const origin = capture?.origin ?? 'upload'
    const acceptedWindows = sourceAcceptedWindows(origin, capture)

    const captionOutlines = Object.fromEntries(
      Object.entries(loadRenderCatalog().captionPresets).map(([id, p]) => [id, p.outlineColourAss]))
    const input = buildCompileInput({
      captionOutlines,
      identity: {
        projectId,
        generationId,
        sourceAssetId: asset.id,
        sourceChecksum: asset.content_sha256,
        bootManifestSha: pinned.manifest.manifestSha,
        scriptSnapshotSha: requireSha(pinned.snapshot.snapshotSha, 'the pinned script snapshot'),
        // The RAW decision's digest, unchanged by the review. The decision is
        // immutable evidence of what the MODEL chose; composing an overlay onto
        // it produces the plan, never a new decision. Two digests, two authors,
        // and "why is this cut here" names one of them.
        decisionSha256,
        reviewOverlaySha256: reviewed.overlaySha256,
      },
      source: { origin, durationMs, acceptedWindows },
      speech,
      visual,
      audio,
      // Read at the digest the boot manifest pinned, like every other
      // component — so a caption's spelling comes from the SAME alignment the
      // project was pinned to, never a recomputed one. Null whenever the
      // manifest carries no alignment digest (pre-#242 projects), which yields
      // captions identical to those rendered before this consumer.
      alignment,
      // THE COMPOSED DECISION, not the stored one. A restored selection is
      // expressed as a selection that is no longer in the list, so the two
      // differ in LENGTH — and `assertNoCentisecondLeak` pairs the evidence
      // span at index i with the decision record at index i. Handing it the raw
      // decision below would compare span i against record i+1 and raise a
      // units failure that is not there.
      decision: reviewed.decision,
      review: reviewed.review,
      // The SAME pinned brandSnapshot the Director's envelope was built from
      // (editorDirector.ts) — read off the boot manifest here rather than
      // re-resolved, so a caption color can never disagree with the brand the
      // Director actually saw for this project.
      brand: (pinned.manifest.manifest as { brandSnapshot?: Record<string, unknown> }).brandSnapshot ?? null,
      // The glossary the project was PINNED with, never the live one — a hard
      // word added mid-project must not retro-alter a running edit, and one
      // deleted must not fail it. Absent for every project pinned before the
      // glossary existed, which compiles exactly as it did then.
      glossaryTerms: readPinnedGlossary(pinned.manifest.manifest),
      // The clips the creator captured for this generation's declared slots.
      // Read HERE, like every other input, so a crash-resume re-enters the stage
      // with no in-process state and reaches the same plan. Empty for every
      // project that captured nothing, which is most of them.
      clips: await loadReadyClips(generationId),
    })

    // The units tripwire, run on the REAL assembled input rather than only in
    // tests. It costs nothing and it is the one defect class here that produces
    // a plausible video instead of an error.
    assertNoCentisecondLeak(input, reviewed.decision)

    if (watch.cancelled()) throw new CompileCancelledError('before_compile')
    const result = compileEditPlan(input)
    if (watch.cancelled()) throw new CompileCancelledError('after_compile')

    const fence: Fence = { projectId, jobId: job.id, worker: env.workerId, attempt: job.attempts }
    const planId = await recordEditPlan(fence, result.plan)

    return {
      planId,
      planSha256: result.planSha256,
      // `editor_record_edit_plan` is idempotent on an identical recompile and
      // raises `edit_plan_divergent` otherwise, so reaching here with a plan
      // already stored means the compiler reproduced itself exactly.
      reused: false,
      segments: result.plan.timeline.segments.length,
      outputDurationMs: result.plan.output.durationMs,
      warnings: result.warnings.length,
      cutStats: result.cutStats,
    }
  } finally {
    watch.stop()
  }
}

/**
 * A digest the plan identity is about to cite, or a refusal.
 *
 * `?? ''` is the same defect as `?? 0`: it turns "there is no value" into a
 * value, and every check downstream then judges the substitute instead of the
 * absence. Here it produced an empty `scriptSnapshotSha` that travelled through
 * `buildCompileInput` and the whole compiler before the plan contract caught it,
 * four stages from where it was introduced.
 *
 * A source with no teleprompter script is NOT the case this guards. Every
 * project pins a script snapshot — a null `scene_timeline` yields the documented
 * empty-scenes snapshot, and `reuseStoredPin` raises `manifest_corrupt` if the
 * stored sha is missing — so an absent digest here means the pin is broken, not
 * that the recording had no script.
 */
/**
 * The pinned glossary's terms, or nothing.
 *
 * STRICT ABOUT WHAT IT ACCEPTS, because these strings become caption text. A
 * term with whitespace in it would let one spoken word render as several — the
 * bound the review overlay and the shared validator both enforce, re-enforced
 * here because this reads a manifest that could have been written by an older
 * worker with a looser rule.
 */
export function readPinnedGlossary(manifest: unknown): string[] {
  const raw = (manifest as { glossary?: unknown } | null)?.glossary
  if (!Array.isArray(raw)) return []
  return raw.filter((t): t is string => typeof t === 'string' && t !== '' && !/\s/.test(t))
}

export function requireSha(value: unknown, what: string): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{64}$/.test(value)) {
    throw new PermanentJobError(
      `compiling: ${what} has no sha256 to pin into the plan identity`,
      'edit_plan_identity_mismatch',
    )
  }
  return value
}

/**
 * The creator's review overlay, or null when they did not make one.
 *
 * NULL IS A NORMAL STATE AND MUST STAY ONE. No project compiled before 0102 has
 * a row here, no project compiled with the review gate off has one, and every
 * one of them must produce the plan it always did. So a missing row is silence,
 * never a failure — the opposite rule from the pinned components, which are
 * required precisely because decisions depend on them.
 *
 * A READ ERROR IS NOT A MISSING ROW. `maybeSingle` returns `{data: null}` for
 * both "no row" and "the query failed", and treating a failed read as "nobody
 * reviewed" would render the video WITHOUT the creator's edits and report
 * success — the exact silent-degradation shape this pipeline keeps producing.
 *
 * ── THE ONE ERROR THAT IS NOT A DEGRADATION: THE TABLE ITSELF IS ABSENT ───
 *
 * A push to `main` touching `worker/` DEPLOYS THE WORKER; migrations are
 * applied separately and by hand. So there is a real window in which this code
 * is running against a database that has never seen 0102, and without the
 * branch below every compile in that window would fail on
 * `relation "edit_review_overlays" does not exist`, retry, and burn the project
 * — for a feature that is switched off.
 *
 * `42P01` (undefined_table) is treated as "nobody reviewed" NOT because it is a
 * convenient default, but because it is ENTAILED: no table means no row, no row
 * means no overlay was ever submitted, and there is therefore no creator edit
 * that could be silently dropped. That is a proof, not a hope, and it is the
 * only error code with that property. Every other failure — a permission
 * error, a timeout, a broken connection — is a database that MIGHT be holding
 * an overlay it will not give us, and those still fail loudly.
 */
export function readOverlayResult(
  result: { data: unknown; error: { code?: string; message?: string } | null },
): unknown | null {
  const { data, error } = result
  if (error) {
    if ((error as { code?: string }).code === UNDEFINED_TABLE) return null
    throw new Error(`compiling: reading the review overlay failed: ${error.message}`)
  }
  const overlay = (data as { overlay?: unknown } | null)?.overlay
  if (overlay === undefined || overlay === null) return null
  return overlay
}

/** The read itself. Split from `readOverlayResult` only so the decision that
 *  branch encodes is testable without a database — it is the one place a
 *  database error is allowed to mean "carry on". */
async function loadReviewOverlay(projectId: string): Promise<unknown | null> {
  return readOverlayResult(await db.from('edit_review_overlays')
    .select('overlay').eq('edit_project_id', projectId).maybeSingle())
}

async function loadProjectGeneration(projectId: string): Promise<string> {
  const { data, error } = await db.from('edit_projects')
    .select('generation_id').eq('id', projectId).maybeSingle()
  if (error) throw new Error(`compiling: reading the project generation failed: ${error.message}`)
  const g = (data as { generation_id?: string } | null)?.generation_id
  if (typeof g !== 'string' || g === '') {
    throw new PermanentJobError('compiling: the project has no generation to pin', 'edit_plan_identity_mismatch')
  }
  return g
}

/**
 * THE CLIPS THIS GENERATION CAPTURED, ready and measured.
 *
 * `ready` ONLY, and that is the whole filter. A clip in `uploading` or
 * `validating` has no probed duration and no checksum, and the plan hash has to
 * cover the bytes it composed — so composing one would either fail the contract
 * or, worse, cite a duration nothing measured. A clip that arrives late simply
 * is not in this compile, which is honest: the creator can recompile.
 *
 * A CLIP WITH NO SCENE IS SKIPPED HERE rather than passed on to be dropped
 * later. Both produce the same video, but the compiler's warning names an
 * unplaceable clip that it saw, and a clip with no scene number was never
 * placeable at all — 0108 stores it that way for a capture recorded without a
 * declared slot.
 *
 * ── THE COLUMN MAY NOT EXIST YET ──────────────────────────────────────────
 *
 * A push to `main` touching `worker/` DEPLOYS THE WORKER; migrations are applied
 * separately and by hand. So there is a window in which this runs against a
 * database that has never seen 0108, and the read must degrade to "no clips"
 * rather than failing every compile in that window. The same treatment
 * `loadReviewOverlay` gives a missing `edit_review_overlays`, for the same
 * reason — and safe for the same reason too: before 0108 there were no clips
 * with a scene to place.
 */
async function loadReadyClips(generationId: string): Promise<CompileClip[]> {
  const { data, error } = await db.from('media_assets')
    .select('id, content_sha256, duration_ms, clip_label, clip_scene_number')
    .eq('generation_id', generationId)
    .eq('kind', 'clip')
    .eq('status', 'ready')
    .order('created_at', { ascending: true })
  if (error) {
    if (/clip_scene_number|column .* does not exist/i.test(error.message)) return []
    throw new Error(`compiling: reading the generation's clips failed: ${error.message}`)
  }
  const rows = (data ?? []) as Array<{
    id: string
    content_sha256: string | null
    duration_ms: number | null
    clip_label: string | null
    clip_scene_number: number | null
  }>
  const clips: CompileClip[] = []
  for (const r of rows) {
    // Every field is required by the plan contract, and a row missing one is a
    // clip that reached `ready` without being measured — which `editor_complete_clip`
    // makes impossible. Skipping rather than throwing keeps one malformed row
    // from costing the creator the whole video.
    if (typeof r.content_sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(r.content_sha256)) continue
    if (!Number.isInteger(r.duration_ms) || (r.duration_ms as number) <= 0) continue
    if (typeof r.clip_label !== 'string' || r.clip_label === '') continue
    if (!Number.isInteger(r.clip_scene_number) || (r.clip_scene_number as number) <= 0) continue
    clips.push({
      assetId: r.id,
      checksum: r.content_sha256,
      durationMs: r.duration_ms as number,
      label: r.clip_label,
      sceneNumber: r.clip_scene_number as number,
    })
  }
  return clips
}

export interface CaptureManifestRow {
  origin: 'teleprompter' | 'upload'
  manifest: Record<string, unknown>
  manifest_sha256: string
}

async function loadCaptureManifest(sourceAssetId: string): Promise<CaptureManifestRow | null> {
  const { data, error } = await db.from('source_capture_manifests')
    .select('origin, manifest, manifest_sha256').eq('source_asset_id', sourceAssetId).maybeSingle()
  if (error) throw new Error(`compiling: reading the capture manifest failed: ${error.message}`)
  return (data as CaptureManifestRow | null) ?? null
}

/**
 * What the compiler is told about the source's accepted material.
 *
 * AN UPLOAD CARRIES NO WINDOWS AT ALL — not one window spanning the file.
 * `resolveAllowedDomain` derives the full-source domain itself and treats a
 * non-empty list on an upload as `edit_plan_divergent`, because a window list
 * means a creator accepted takes and an upload has no takes to accept. A
 * whole-file window supplied from here would be the STAGE asserting something
 * the capture never recorded.
 *
 * The first version of this stage synthesised exactly that window, and staging
 * found it the first time compiling got past the decision digest:
 *
 *   upload source carries accepted capture windows
 *
 * It is a separate function so the decision is testable without a database —
 * the defect was in a one-line choice that no unit test could reach.
 */
export function sourceAcceptedWindows(
  origin: 'teleprompter' | 'upload', capture: CaptureManifestRow | null,
): Array<{ startMs: number; endMs: number; sceneNumber?: number }> {
  return origin === 'teleprompter' ? readAcceptedWindows(capture) : []
}

/**
 * The capture manifest's accepted windows, in ms.
 *
 * The field names are `sourceStartMs`/`sourceEndMs` (ManifestAcceptedSegment),
 * NOT `startMs`/`endMs`. Getting that wrong yields `undefined`, which fails the
 * integer check below rather than silently producing a zero-length window —
 * which is why the check is on the values rather than on their presence.
 */
function readAcceptedWindows(capture: CaptureManifestRow | null): Array<{ startMs: number; endMs: number; sceneNumber?: number }> {
  const raw = capture?.manifest?.acceptedSegments
  if (!Array.isArray(raw) || raw.length === 0) {
    // A teleprompter source with no accepted windows has no usable material.
    // Falling back to "the whole file" would hand the editor exactly the takes
    // the creator rejected.
    throw new PermanentJobError(
      'compiling: the pinned capture manifest has no accepted windows',
      'edit_plan_no_kept_media',
    )
  }
  return (raw as Array<Record<string, unknown>>).map((s, i) => {
    const startMs = s.sourceStartMs
    const endMs = s.sourceEndMs
    if (typeof startMs !== 'number' || typeof endMs !== 'number'
      || !Number.isInteger(startMs) || !Number.isInteger(endMs) || endMs <= startMs) {
      throw new PermanentJobError(`compiling: accepted window ${i} is not a valid ms span`, 'edit_plan_invalid')
    }
    // THE SCENE NUMBER, carried rather than dropped. It is what lets a declared
    // clip find the window it plays over — see `sceneOutputWindow`. Kept only
    // when it is a real integer: a manifest without it is older than declared
    // clips, and a clip on such a script simply cannot be placed, which is the
    // honest outcome rather than a guessed window.
    const sceneNumber = s.sceneNumber
    return typeof sceneNumber === 'number' && Number.isInteger(sceneNumber)
      ? { startMs, endMs, sceneNumber }
      : { startMs, endMs }
  })
}

export function isCompileCancelled(err: unknown): err is CompileCancelledError {
  return err instanceof CompileCancelledError
}

export function compileFailureCode(err: unknown): string {
  if (err instanceof EditPlanError) return err.code
  if (err instanceof PermanentJobError) return err.code
  return 'edit_plan_invalid'
}

export type { EditPlanV1 }
export { editPlanSha256 }
