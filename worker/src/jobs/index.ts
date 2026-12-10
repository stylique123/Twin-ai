import type { Job } from '../db.js'
import { handleTranscribe } from './transcribe.js'
import { handleBuildVoice } from './voice.js'
import { handleScrapeDna } from './scrapeDna.js'
import { handleValidateSource } from './validateSource.js'
import { handleValidateClip } from './validateClip.js'
import { handleEditorV2 } from './editorV2.js'
import { handlePurgeMedia } from './purgeMedia.js'
import { handleExtractProduct } from './extractProduct.js'
import { handleAssessReference } from './assessReference.js'
import { handleExtractionParity } from './extractionParity.js'
import { extractionReplication } from './extractionReplication.js'
import { handleSampleOwnAccount } from './sampleOwnAccount.js'
import { handleRemineKnowledge } from './remineKnowledge.js'
import { handleInventionRecheck } from './inventionRecheck.js'

export type JobHandler = (job: Job) => Promise<Record<string, unknown>>

// ⚠️ SWITCHED OFF, NOT YET REMOVED (clean-up map A3, 10 Dec). The two model
// trial jobs below last ran on 2 Sep (parity) and 21 Aug (replication), with 0
// runs in 30 days. Until EXTRACTION_TRIALS=on, a queued one finishes at once as
// skipped and spends nothing. If nothing misses them, a later PR deletes them.
export function extractionTrialsOn(v: string | undefined = process.env.EXTRACTION_TRIALS): boolean {
  return String(v ?? '').trim().toLowerCase() === 'on'
}
const offUnlessTrials = (h: JobHandler): JobHandler => async (job) =>
  extractionTrialsOn() ? h(job) : { skipped: 'switched off (EXTRACTION_TRIALS is not on)' }

// Registry of job type -> handler. Add `publish`, etc. here as phases land.
// (`transcribe` was retired — nothing enqueues it; ingest-reference enqueues `ingest`.
// `autoedit` was removed with the old AI editor and is blocked at the database.
// `validate_source` VALIDATES an uploaded recording — it is not an editor job.
// `validate_clip` MEASURES a screen capture (Phase 12 item 13). It is a
// deliberately separate handler, not a mode of validate_source: a clip carries
// no capture manifest and no script binding, and — the part worth being
// paranoid about — it must never write generations.source_asset_id.
// `editor_v2` is the rebuilt editor's orchestration loop — Phase 3 registers
// it with SIMULATED stage handlers; real stages land in later phases.)
export const handlers: Record<string, JobHandler> = {
  ingest: handleTranscribe,
  build_voice: handleBuildVoice,
  scrape_dna: handleScrapeDna,
  validate_source: handleValidateSource,
  validate_clip: handleValidateClip,
  editor_v2: handleEditorV2,
  // Reads a creator-supplied product page and stores what it says, each fact
  // GRADED by `productExtractionContract`. In the worker rather than the edge
  // because fetching an arbitrary URL is slow, sometimes blocked, and must not
  // die when a browser tab closes — the dependency YouTube DNA was just moved
  // off. See `extractProduct.ts`.
  extract_product: handleExtractProduct,
  assess_reference: handleAssessReference,
  // Looks at a SAMPLE of the creator's OWN videos and records how many are them
  // talking to camera. Its own job rather than part of `scrape_dna` because six
  // downloads plus six model calls is latency a creator would feel during
  // onboarding, and the entire output is an optional warning. See
  // `sampleOwnAccount.ts` for why it does not reuse build_voice's download.
  sample_own_account: handleSampleOwnAccount,
  // Re-reads the creator's OWN STORED transcripts with the current extractor,
  // for the voices whose knowledge was produced by an older one. Enqueued by
  // `enqueue_stale_knowledge_remine` (0214), never by a timer: a new prompt is
  // the only thing that makes already-read text worth re-reading. See
  // `remineKnowledge.ts`.
  remine_knowledge: handleRemineKnowledge,
  extraction_parity: offUnlessTrials(handleExtractionParity),
  extraction_replication: offUnlessTrials(extractionReplication),
  // Deletes the BYTES behind a removed media_asset. Enqueued by a database
  // trigger, not by application code, so every route to deletion is covered.
  purge_media: handlePurgeMedia,
  // Re-runs the zero-invention gate on a saved trial script whose edge gate
  // timed out or threw (owner rule 13 Oct: never ship an unchecked script
  // silently). Enqueued by generate-blueprint right after the save.
  invention_recheck: handleInventionRecheck,
}
