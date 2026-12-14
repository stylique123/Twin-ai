import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Wand2, Loader2, Play, Video, Plus, FileText, Trash2 } from 'lucide-react'
import { listGenerations, signEditUrls, listPosts, resolveFinishedOutputsResult, generationLifecycle, deleteGeneration } from '../lib/api'
import type { FinishedOutput } from '../lib/types'
import type { Generation } from '../lib/types'
import '../styles/onboarding.css'
import { draftTitle } from '@twinai/shared'
import { Reveal, Stagger, RevealItem } from '../components/motion'
import { cn } from '../lib/cn'

// "Your videos" (round 3, frames G3 / D8): one row per video, grouped by its
// next step. HONEST stages from real data: posted (a posted post row references
// it), ready to post (a finished render exists), ready to edit (a take exists),
// ready to record (script only).
type Stage = 'edit' | 'record' | 'post' | 'posted'
type Status = 'draft' | 'ready' | 'published' | 'unknown'

const STAGE: Record<Stage, { title: string; line: string; verb: string; tone: string }> = {
  edit: { title: 'Ready to edit', line: 'Recorded · let Twin edit it', verb: 'Edit', tone: 'text-teal' },
  record: { title: 'Ready to record', line: 'Script ready', verb: 'Record', tone: 'text-sand' },
  post: { title: 'Ready to post', line: 'Edited by Twin · ready to post', verb: 'Post', tone: 'text-coral' },
  posted: { title: 'Posted', line: 'Posted', verb: 'View', tone: 'text-sand' },
}
// Phone: one column in this order. Laptop: three columns, as drawn (D8).
const COLUMNS: Stage[][] = [['edit'], ['record'], ['post', 'posted']]

// Stale-while-revalidate caches across remounts: re-opening the library paints
// instantly from the last load while a fresh fetch revalidates in the background.
let GENERATIONS_CACHE: Generation[] | null = null
let URLS_CACHE: Record<string, string> = {}
let PUBLISHED_CACHE: Set<string> | null = null
// OUTPUT-1: which generations have a finished video, by EITHER authority.
let FINISHED_CACHE: Map<string, FinishedOutput> = new Map()
// Whether the last resolve actually looked. A failed lookup leaves every key
// absent, which is indistinguishable from "none of these are finished" unless
// this is carried alongside it.
let FINISHED_COMPLETE = true


export default function History() {
  const [items, setItems] = useState<Generation[]>(GENERATIONS_CACHE ?? [])
  const [loading, setLoading] = useState(GENERATIONS_CACHE === null)
  const [error, setError] = useState(false)
  const [urls, setUrls] = useState<Record<string, string>>(URLS_CACHE)
  const [published, setPublished] = useState<Set<string>>(PUBLISHED_CACHE ?? new Set())
  const [finished, setFinished] = useState<Map<string, FinishedOutput>>(FINISHED_CACHE)
  const [finishedComplete, setFinishedComplete] = useState(FINISHED_COMPLETE)
  // The row awaiting confirmation, and the row being deleted. Two states, not
  // one: a `window.confirm` would be quicker to write and would put the most
  // irreversible action in the product behind a dialog the browser styles and
  // the creator has been trained to dismiss.
  const [confirmingDelete, setConfirmingDelete] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  // Carries WHICH row failed. See the render below: a bare string would be
  // shown under every row, because this list renders one error slot per item.
  const [deleteError, setDeleteError] = useState<{ id: string; message: string } | null>(null)

  // Pulled out so the error state can offer a real retry. A failed fetch must NOT
  // fall through to the empty state — a network blip would otherwise look exactly
  // like "you have no work yet" and scare a returning creator.
  const load = () => {
    if (GENERATIONS_CACHE === null) setLoading(true)
    setError(false)
    listGenerations()
      .then(async (gens) => {
        GENERATIONS_CACHE = gens
        setItems(gens)
        // OUTPUT-1: readiness is asked of BOTH authorities, once, for the
        // whole page. Before this, an editor-v2 render filtered as `draft`.
        // A THROWN resolve is the same fact as an errored one — we do not know —
        // so it lands in the same place rather than in a `catch` that quietly
        // substitutes an empty map for an answer.
        const res = await resolveFinishedOutputsResult(gens)
          .catch(() => ({ outputs: new Map(), complete: false }))
        FINISHED_CACHE = res.outputs
        FINISHED_COMPLETE = res.complete
        setFinished(FINISHED_CACHE)
        setFinishedComplete(res.complete)
        // COVERS ONLY, and `edit_path` is deliberately not among them.
        //
        // It used to be. Nothing on this page ever read the resulting URL — the
        // only consumer of `urls` is the cover below — so every page load asked
        // storage to sign one video per legacy generation and threw all of them
        // away. That is a bill and a latency cost for nothing, but the reason to
        // remove it rather than leave it is that it MISLEADS: a batch that signs
        // `edit_path` reads as "History plays the finished video", which invites
        // the next person to reach for `urls[g.edit_path]` and get a legacy-only
        // player that shows nothing for an editor-v2 render — the exact OUTPUT-1
        // defect, reintroduced through a line that looked already-solved.
        //
        // Playback belongs to `Result.tsx`, which asks `getOutputBundle` and is
        // authority-aware. Covers are generation-level and the same either way.
        const paths = gens.flatMap((g) => [g.thumb_path, g.ai_thumb_path].filter(Boolean) as string[])
        if (paths.length) {
          const signed = await signEditUrls(paths).catch(() => ({}))
          URLS_CACHE = { ...URLS_CACHE, ...signed }
          setUrls(URLS_CACHE)
        }
      })
      .catch(() => { if (GENERATIONS_CACHE === null) setError(true) })
      .finally(() => setLoading(false))
    // Published = a posted post row references the generation (best-effort).
    listPosts()
      .then((posts) => {
        PUBLISHED_CACHE = new Set(posts.filter((p) => p.status === 'posted' && p.generation_id).map((p) => p.generation_id as string))
        setPublished(PUBLISHED_CACHE)
      })
      .catch(() => {})
  }

  useEffect(() => { load() }, [])

  /**
   * Delete a video, its edit projects, and its recordings.
   *
   * The row leaves the list only once the server says it is gone. An optimistic
   * removal would be the wrong trade here: the failure mode is a creator
   * believing their footage was deleted when it was not, and there is no later
   * moment at which they find out.
   */
  const onDelete = async (id: string) => {
    setDeleting(id)
    setDeleteError(null)
    const res = await deleteGeneration(id)
    setDeleting(null)
    setConfirmingDelete(null)
    if (!res.ok) {
      setDeleteError({ id, message: res.reason === 'unavailable'
        // Named exactly, because "something went wrong" would invite a retry
        // that cannot succeed.
        ? 'Deleting is not available on this deployment yet. Nothing was removed.'
        : res.reason === 'not_found'
          ? 'That video is already gone.'
          : 'Could not delete that. Nothing was removed — please try again.' })
      // `not_found` still leaves the list stale, so refresh either way.
      if (res.reason === 'not_found') load()
      return
    }
    GENERATIONS_CACHE = (GENERATIONS_CACHE ?? []).filter((g) => g.id !== id)
    setItems((prev) => prev.filter((g) => g.id !== id))
  }

  const statusOf = (g: Generation): Status =>
    generationLifecycle(g.id, finished, published, finishedComplete)

  // ONE VIDEO, ONE ROW (round 3 "Your videos"). Each video sits in the one
  // group its next step belongs to, with one verb. "Recorded" comes from the
  // generation's own take/edit path, the same fact Result.tsx calls `filmed`.
  const stageOf = (g: Generation): Stage => {
    const s = statusOf(g)
    if (s === 'published') return 'posted'
    if (s === 'ready') return 'post'
    return g.take_path || g.edit_path ? 'edit' : 'record'
  }
  const grouped = useMemo(() => {
    const out: Record<Stage, Generation[]> = { edit: [], record: [], post: [], posted: [] }
    for (const g of items) out[stageOf(g)].push(g)
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, published, finished, finishedComplete])

  return (
    <main className="page-glow relative min-h-screen overflow-clip leading-[normal] text-cream">
      <div className="relative mx-auto max-w-[1180px] px-5 py-8 md:px-10 md:py-12">
        <Reveal>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="m-0 text-[30px] font-extrabold tracking-[-0.03em] md:text-[34px]">Your videos</h1>
              <p className="mt-2 text-[15px] text-sand-muted">One row per video, from script to posted.</p>
            </div>
            <Link to="/app" className="ob-lift hidden min-h-11 items-center gap-2 rounded-[10px] bg-cream px-[18px] py-[11px] text-[14px] font-semibold text-ink no-underline md:inline-flex lg:hidden">
              <Plus className="h-4 w-4" /> New video
            </Link>
          </div>
        </Reveal>

        {loading ? (
          <div className="mt-12 grid place-items-center text-sand">
            <span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</span>
          </div>
        ) : error ? (
          <Reveal delay={0.1}>
            <div className="mt-10 grid place-items-center rounded-[20px] border border-white/[0.08] bg-[#131318] p-12 text-center">
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-coral/15">
                <Video className="h-6 w-6 text-coral" />
              </span>
              <p className="mt-4 font-heading text-lg">Couldn't load your videos.</p>
              <p className="mt-1 text-sm text-stone">This is usually a brief connection hiccup — your work is safe.</p>
              <button onClick={load} className="btn-gradient mt-6">Try again</button>
            </div>
          </Reveal>
        ) : items.length === 0 ? (
          <Reveal delay={0.1}>
            <div className="mt-10 grid place-items-center rounded-[20px] border border-white/[0.08] bg-[#131318] p-12 text-center">
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-signature-soft">
                <Wand2 className="h-6 w-6 text-cream" />
              </span>
              <p className="mt-4 font-heading text-lg">No remixes yet.</p>
              <p className="mt-1 text-sm text-stone">Paste a reference link and get your first one in ~30 seconds.</p>
              <Link to="/app" className="btn-gradient mt-6">Make your first one</Link>
            </div>
          </Reveal>
        ) : (
          <div className="mt-6 grid gap-x-4 lg:grid-cols-3 lg:items-start">
            {COLUMNS.map((col, ci) => (
              <div key={ci}>
                {col.map((stage) => grouped[stage].length > 0 && (
                  <section key={stage} aria-label={STAGE[stage].title} className="mt-5">
                    <h2 className={cn('m-0 flex items-center gap-2 text-[16px] font-bold', stage === 'edit' ? 'text-teal' : 'text-cream')}>
                      {STAGE[stage].title}<span className="text-[13.5px] font-medium text-stone">{grouped[stage].length}</span>
                    </h2>
                    <Stagger immediate className="mt-2 flex flex-col overflow-hidden rounded-[18px] border border-white/[0.12] bg-[#13131A]" gap={0.03}>
                      {grouped[stage].map((g, i) => {
                        const status = statusOf(g)
                        const cover = (g.thumb_path && urls[g.thumb_path]) || (g.ai_thumb_path && urls[g.ai_thumb_path]) || undefined
                        const title = g.selected_hook || g.blueprint?.hook_options?.[0] || draftTitle(g.blueprint) || 'Untitled video'
                        // `unknown` is us admitting we could not check, worded as our problem.
                        const line = status === 'unknown' ? 'Couldn’t check if it’s edited' : STAGE[stage].line
                        const href = stage === 'record' ? `/record/${g.id}` : `/result/${g.id}`
                        return (
                          <RevealItem key={g.id}>
                            <div className={cn('flex min-h-[82px] items-center gap-3 py-2.5 pl-3.5 pr-2', i > 0 && 'border-t border-white/[0.12]')}>
                              <Link to={`/result/${g.id}`} aria-hidden="true" tabIndex={-1}
                                className={cn('relative grid h-[62px] w-[46px] shrink-0 place-items-center overflow-hidden rounded-[12px] bg-white/[0.08]', (stage === 'post' || stage === 'posted') && 'ring-1 ring-coral/60')}>
                                {cover ? <img src={cover} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
                                  : stage === 'record' ? <FileText className="h-4 w-4 text-sand" /> : <Play className="h-3.5 w-3.5 translate-x-px fill-cream text-cream" />}
                              </Link>
                              <Link to={`/result/${g.id}`} className="min-w-0 flex-1 no-underline">
                                <h3 className="m-0 line-clamp-2 text-[15.5px] font-semibold leading-[1.3] text-cream">{title}</h3>
                                <p className={cn('m-0 mt-1 text-[13px] font-medium', STAGE[stage].tone)}>{line}</p>
                              </Link>
                              <Link to={href} className="inline-flex h-9 min-w-[72px] shrink-0 items-center justify-center rounded-full border border-white/[0.22] px-3 text-[14px] font-bold text-cream no-underline">
                                {STAGE[stage].verb}
                              </Link>
                              {confirmingDelete !== g.id && (
                                <button onClick={() => { setConfirmingDelete(g.id); setDeleteError(null) }} aria-label={`Delete ${title}`}
                                  className="-ml-1 -mr-1.5 grid h-11 w-7 shrink-0 place-items-center border-0 bg-transparent text-label">
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                            {/* Delete stays behind an in-place confirm that says what
                                goes: the recording is the part they cannot get back. */}
                            {confirmingDelete === g.id && (
                              <div className="flex flex-wrap items-center gap-3 border-t border-coral/30 bg-coral/5 px-3.5 py-1 text-[13.5px]">
                                <span className="text-sand">Delete this video and its recording?</span>
                                <button onClick={() => onDelete(g.id)} disabled={deleting === g.id} className="min-h-11 border-0 bg-transparent font-semibold text-coral disabled:opacity-60">
                                  {deleting === g.id ? 'Deleting…' : 'Delete'}
                                </button>
                                <button onClick={() => setConfirmingDelete(null)} className="min-h-11 border-0 bg-transparent text-stone">Cancel</button>
                              </div>
                            )}
                            {/* Scoped to the row it is about, never under every row. */}
                            {deleteError?.id === g.id && <p className="m-0 px-3.5 pb-2.5 text-[13px] text-coral">{deleteError.message}</p>}
                          </RevealItem>
                        )
                      })}
                    </Stagger>
                  </section>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
