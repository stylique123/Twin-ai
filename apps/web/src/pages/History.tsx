import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Wand2, Clapperboard, Loader2, Play, Video, Plus, Eye, CalendarDays, Trash2 } from 'lucide-react'
import { listGenerations, signEditUrls, listPosts, resolveFinishedOutputsResult, generationLifecycle, deleteGeneration } from '../lib/api'
import type { FinishedOutput } from '../lib/types'
import type { Generation } from '../lib/types'
import '../styles/onboarding.css'
import { draftTitle } from '@twinai/shared'
import { Reveal, Stagger, RevealItem } from '../components/motion'
import { cn } from '../lib/cn'

// "My videos" (mock parity): one card per creation, grouped by day, with an
// HONEST status derived from real data — Draft (script only), Ready (finished
// render exists), Published (a posted post row references it). There is no
// "Processing" filter because job state isn't stored on the generation row;
// an in-flight edit shows live progress on its own screen instead.
type Filter = 'all' | 'draft' | 'ready' | 'published'
type Status = 'draft' | 'ready' | 'published' | 'unknown'

const STATUS_SKIN: Record<Status, { label: string; cls: string }> = {
  draft: { label: 'Draft', cls: 'border-white/15 bg-white/[0.06] text-sand' },
  ready: { label: 'Ready', cls: 'border-coral/40 bg-coral/10 text-coral' },
  published: { label: 'Published', cls: 'border-teal/40 bg-teal/10 text-teal' },
  // NOT a fourth status a creator is meant to reason about — it is us admitting
  // we could not check. Neutral, and worded as our problem rather than as a
  // judgement about their video, because the alternative ("Draft") is a
  // confident lie that invites them to re-record work they already have.
  unknown: { label: 'Couldn\u2019t check', cls: 'border-white/15 bg-white/[0.06] text-stone' },
}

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

function dayLabel(iso: string): string {
  const d = new Date(iso)
  const today = new Date()
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1)
  const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()
  if (sameDay(d, today)) return 'Today'
  if (sameDay(d, yesterday)) return 'Yesterday'
  return d.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' })
}

export default function History() {
  const [items, setItems] = useState<Generation[]>(GENERATIONS_CACHE ?? [])
  const [loading, setLoading] = useState(GENERATIONS_CACHE === null)
  const [error, setError] = useState(false)
  const [urls, setUrls] = useState<Record<string, string>>(URLS_CACHE)
  const [published, setPublished] = useState<Set<string>>(PUBLISHED_CACHE ?? new Set())
  const [finished, setFinished] = useState<Map<string, FinishedOutput>>(FINISHED_CACHE)
  const [finishedComplete, setFinishedComplete] = useState(FINISHED_COMPLETE)
  const [filter, setFilter] = useState<Filter>('all')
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

  const counts = useMemo(() => {
    const c = { all: items.length, draft: 0, ready: 0, published: 0, unknown: 0 }
    for (const g of items) c[statusOf(g)]++
    return c
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, published, finished, finishedComplete])

  const displayed = items.filter((g) => filter === 'all' || statusOf(g) === filter)

  // Group by day, newest first (listGenerations is already newest-first).
  const groups = useMemo(() => {
    const out: { label: string; items: Generation[] }[] = []
    for (const g of displayed) {
      const label = dayLabel(g.created_at)
      const last = out[out.length - 1]
      if (last && last.label === label) last.items.push(g)
      else out.push({ label, items: [g] })
    }
    return out
  }, [displayed])

  const CHIPS: [Filter, string][] = [
    ['all', 'All'],
    ['draft', `Drafts${counts.draft ? ` (${counts.draft})` : ''}`],
    ['ready', `Ready${counts.ready ? ` (${counts.ready})` : ''}`],
    ['published', `Published${counts.published ? ` (${counts.published})` : ''}`],
  ]

  return (
    <main className="page-glow relative min-h-screen overflow-clip leading-[normal] text-cream">
      <div className="relative mx-auto max-w-[1080px] px-5 py-8 md:px-10 md:py-12">
        <Reveal>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="m-0 text-[30px] font-bold tracking-[-0.03em] md:text-[36px]">Scripts</h1>
              <p className="mt-2 text-[15px] text-sand-muted">Every script you've made — drafts, ready to post, and posted — in one place.</p>
            </div>
            <Link to="/app" className="ob-lift inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-cream px-[18px] py-[11px] text-[14px] font-semibold text-ink no-underline">
              <Plus className="h-4 w-4" /> New script
            </Link>
          </div>
        </Reveal>

        {/* Status filter chips (mock parity). */}
        <Reveal delay={0.06}>
          <div className="mt-6 flex flex-wrap gap-2">
            {CHIPS.map(([key, label]) => (
              <button
                key={key}
                onClick={() => setFilter(key)}
                className={cn(
                  'min-h-11 rounded-full border px-4 py-2 text-[14px] font-medium transition-colors md:min-h-0',
                  filter === key ? 'border-[rgba(255,91,123,0.6)] bg-[rgba(255,91,123,0.12)] text-cream' : 'border-white/10 bg-transparent text-sand-muted',
                )}
              >
                {label}
              </button>
            ))}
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
        ) : displayed.length === 0 ? (
          <div className="mt-10 grid place-items-center rounded-[20px] border border-white/[0.08] bg-[#131318] p-12 text-center text-sand">
            Nothing here yet — switch to “All” to see everything.
          </div>
        ) : (
          <div className="mt-8 space-y-8">
            {groups.map((group) => (
              <section key={group.label}>
                <h2 className="m-0 text-[13px] font-bold tracking-[.12em] text-label">{group.label.toUpperCase()}</h2>
                <Stagger immediate className="mt-3 space-y-3" gap={0.04}>
                  {group.items.map((g) => {
                    const status = statusOf(g)
                    const skin = STATUS_SKIN[status]
                    const cover = (g.thumb_path && urls[g.thumb_path]) || (g.ai_thumb_path && urls[g.ai_thumb_path]) || undefined
                    const title = g.selected_hook || g.blueprint?.hook_options?.[0] || draftTitle(g.blueprint) || 'Untitled video'
                    const when = new Date(g.created_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
                    return (
                      <RevealItem key={g.id}>
                        <div className="ob-lift flex gap-4 rounded-[14px] border border-white/[0.07] bg-[#111115] p-3.5 sm:p-4">
                          {/* Thumbnail */}
                          <Link to={`/result/${g.id}`} className="relative block h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-coral/20 via-ink2 to-ink sm:h-28 sm:w-44">
                            {cover ? (
                              <img src={cover} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
                            ) : (
                              <div className="absolute inset-0 grid place-items-center"><Clapperboard className="h-6 w-6 text-amber/70" /></div>
                            )}
                            {/* The play affordance is a CLAIM that there is
                                something to play. `unknown` is excluded with
                                `draft` for that reason: offering play on a video
                                we could not confirm exists produces a dead tap. */}
                            {(status === 'ready' || status === 'published') && (
                              <span className="absolute inset-0 grid place-items-center">
                                <span className="grid h-9 w-9 place-items-center rounded-full bg-ink/60 ring-1 ring-white/25 backdrop-blur-sm"><Play className="h-4 w-4 translate-x-0.5 fill-cream text-cream" /></span>
                              </span>
                            )}
                          </Link>

                          {/* Body */}
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <Link to={`/result/${g.id}`} className="min-w-0">
                                <h3 className="m-0 line-clamp-2 text-[15.5px] font-semibold leading-[1.35] text-cream sm:text-[17px]">{title}</h3>
                              </Link>
                              <span className={cn('shrink-0 rounded-full border px-2 py-0.5 text-[12px] font-bold', skin.cls)}>{skin.label}</span>
                            </div>
                            <p className="mt-1 flex items-center gap-1.5 text-[13px] text-label">
                              <CalendarDays className="h-3 w-3" /> {when}
                            </p>
                            {/* ONE action per row — everything opens the same Result
                                page anyway, so View/Export/Script were three names for
                                one link. Drafts jump straight to the recorder (the
                                title/thumbnail already open the script). */}
                            <div className="mt-3 flex flex-wrap gap-2">
                              {status === 'draft' ? (
                                <Link to={`/record/${g.id}`} className="inline-flex min-h-11 items-center gap-[6px] rounded-[10px] px-2 text-[13.5px] font-semibold text-coral-soft no-underline md:min-h-0">
                                  <span className="h-[7px] w-[7px] rounded-full bg-coral" /> Record
                                </Link>
                              ) : (
                                <Link to={`/result/${g.id}`} className="inline-flex min-h-11 items-center gap-[6px] rounded-[10px] px-2 text-[13.5px] font-semibold text-cream no-underline md:min-h-0">
                                  <Eye className="h-4 w-4" /> View
                                </Link>
                              )}
                              {/* DELETE, behind an in-place confirm rather than a
                                  browser dialog — and the confirm says what
                                  actually goes, because "Delete?" invites a yes
                                  to a question the creator has not been asked.
                                  The recording is the part they cannot get back. */}
                              {confirmingDelete === g.id ? (
                                <span className="inline-flex items-center gap-2 rounded-[10px] border border-coral/40 bg-coral/5 px-3 py-2 text-[13.5px]">
                                  <span className="text-sand">Delete this video and its recording?</span>
                                  <button
                                    onClick={() => onDelete(g.id)}
                                    disabled={deleting === g.id}
                                    className="font-semibold text-coral hover:underline disabled:opacity-60"
                                  >
                                    {deleting === g.id ? 'Deleting…' : 'Delete'}
                                  </button>
                                  <button onClick={() => setConfirmingDelete(null)} className="text-stone hover:text-cream">
                                    Cancel
                                  </button>
                                </span>
                              ) : (
                                <button
                                  onClick={() => { setConfirmingDelete(g.id); setDeleteError(null) }}
                                  aria-label={`Delete ${title}`}
                                  className="inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border-0 bg-transparent px-2 text-[13.5px] text-label md:min-h-0"
                                >
                                  <Trash2 className="h-3 w-3" /> Delete
                                </button>
                              )}
                            </div>
                            {/* SCOPED TO THE ROW IT IS ABOUT. Rendered inside
                                the per-row map, an unscoped `deleteError` put
                                "could not delete that" under EVERY video in the
                                library — the one that failed and every one that
                                was never touched. */}
                            {deleteError?.id === g.id && (
                              <p className="mt-2 text-[13px] text-coral">{deleteError.message}</p>
                            )}
                          </div>
                        </div>
                      </RevealItem>
                    )
                  })}
                </Stagger>
              </section>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
