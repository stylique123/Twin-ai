import { useCallback, useEffect, useState } from 'react'
import { X } from 'lucide-react'
import {
  joinRoleModels, loadPreScriptBrief, loadRoleModelReads, saveRoleModels, cleanRoleModels,
  roleModelLabel, roleModelLine, ROLE_MODEL_FAR_NOTE, ROLE_MODEL_HINT, ROLE_MODEL_MAX, type RoleModelRead,
} from '@twinai/shared'
import { RoleModelField } from './RoleModelField'
import { cn } from '../lib/cn'

const TONE: Record<RoleModelRead['status'], string> = {
  ready: 'bg-teal', queued: 'bg-amber animate-pulse', not_enough: 'bg-stone',
  not_found: 'bg-coral', unsupported: 'bg-coral', failed: 'bg-coral',
}

/**
 * Settings > My Twin: "Creators you want to be like" (Idol, owner pick 3a).
 * Design: phone canvas P8/P8b, laptop canvas D9. Spec: idol/settings-screen.md.
 * The brief (pre_script_brief.roleModels) is the truth; creator_role_models only
 * says how far the read got and fails open (no table yet = "Reading…").
 */
export function RoleModelsCard({ voiceId }: { voiceId: string | null }) {
  const [list, setList] = useState<string[] | null>(null)
  const [reads, setReads] = useState<RoleModelRead[]>([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!voiceId) { setList([]); return }
    let alive = true
    void Promise.all([
      loadPreScriptBrief(voiceId).catch(() => ({ roleModels: [] as string[] })),
      loadRoleModelReads(voiceId),
    ]).then(([b, r]) => {
      if (!alive) return
      setList(cleanRoleModels(b.roleModels ?? []))
      setReads(r)
    })
    return () => { alive = false }
  }, [voiceId])

  const save = useCallback(async (next: string[]) => {
    if (!voiceId) return
    setBusy(true); setErr(null)
    try {
      setList(await saveRoleModels(voiceId, next))
      setDraft('')
    } catch {
      setErr('Could not save. Try again.')
    } finally {
      setBusy(false)
    }
  }, [voiceId])

  if (list === null) return <p className="text-sm text-stone" aria-live="polite">Loading…</p>
  const rows = joinRoleModels(list, reads)
  const canAdd = list.length < ROLE_MODEL_MAX
  const add = () => { const v = draft.trim(); if (v && !busy) void save([...list, v]) }

  return (
    <div data-testid="role-models" className="flex flex-col gap-3">
      {rows.map((r) => (
        <div key={r.raw} className="flex items-start gap-3 rounded-[14px] border border-white/[0.08] bg-white/[0.04] px-4 py-3">
          <span aria-hidden className={cn('mt-[7px] h-2 w-2 shrink-0 rounded-full', TONE[r.status] ?? TONE.queued)} />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate text-[15px] font-semibold text-cream">
              {r.status === 'ready' ? `Learning from ${roleModelLabel(r.raw, r.handle)}` : roleModelLabel(r.raw, r.handle)}
            </span>
            <span className="text-[13px] leading-[1.45] text-sand-muted">{roleModelLine(r)}</span>
            {r.status === 'ready' && r.match === 'far' && (
              <span className="text-[12px] leading-[1.4] text-label">{ROLE_MODEL_FAR_NOTE}</span>
            )}
          </div>
          <button
            type="button"
            disabled={busy}
            aria-label={`Remove ${roleModelLabel(r.raw, r.handle)}`}
            onClick={() => void save(list.filter((x) => x !== r.raw))}
            className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-white/[0.06] text-sand-soft transition hover:bg-white/[0.12] disabled:opacity-50"
          ><X size={15} /></button>
        </div>
      ))}
      {canAdd && (
        <div className="flex flex-col gap-2 rounded-[14px] border border-dashed border-white/[0.14] p-3">
          <span className="text-[13px] font-semibold text-cream">{list.length ? 'Add another creator' : 'Add a creator'}</span>
          <div className="flex gap-2">
            <RoleModelField value={draft} onChange={setDraft} n={list.length + 1} onEnter={add} className="flex-1" />
            <button
              type="button"
              disabled={busy || !draft.trim()}
              onClick={add}
              className="shrink-0 cursor-pointer rounded-[11px] border-0 bg-cream px-4 text-sm font-semibold text-[#07070A] transition disabled:cursor-default disabled:opacity-40"
            >{busy ? 'Saving…' : 'Add'}</button>
          </div>
          <span className="text-[12px] leading-[1.45] text-label">{ROLE_MODEL_HINT}</span>
        </div>
      )}
      <span className="text-[12px] text-stone">Up to 2 creators. Remove one any time.</span>
      {err && <span role="alert" className="text-[13px] text-coral-soft">{err}</span>}
    </div>
  )
}
