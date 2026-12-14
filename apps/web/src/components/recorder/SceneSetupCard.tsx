// SET UP THIS SCENE (owner, 10-11 Dec 2026; frames K1-K4). Scene 1 shows the
// whole set-up. Later scenes show only what changes, or "Same set-up", with
// "See full set-up" to open the rest. The words come from scene.setup, built by
// code from filming rules and her niche's top videos (#1490), never invented here.
import { useState } from 'react'
import type { SceneSetup } from '@twinai/shared'

export function setupRows(s: SceneSetup): Array<[string, string]> {
  const rows: Array<[string, string | null]> = [
    ['Where', s.place],
    ['Behind you', s.behind_you],
    ['Light', s.light],
    ['Phone', s.phone],
    ['In frame', s.in_frame],
    ['Wear', s.wear],
    ['Camera', s.camera === 'back' ? 'Back camera' : 'Front camera'],
  ]
  return rows.filter((r): r is [string, string] => !!r[1] && r[1].trim() !== '')
}

export function FullSetup({ setup }: { setup: SceneSetup }) {
  return (
    <span className="flex flex-col gap-1.5 text-[13.5px] leading-[1.45]" data-testid="setup-full">
      {setupRows(setup).map(([k, v]) => (
        <span key={k}><b className="font-semibold text-amber-soft">{k} · </b><span className="text-sand-soft">{v}</span></span>
      ))}
      {setup.why && <span className="text-[12.5px] text-label">{setup.why}</span>}
    </span>
  )
}

/** Before a later scene: only the change, or "Same set-up"; the rest one tap away. */
export function SetupChanges({ setup }: { setup: SceneSetup }) {
  const [open, setOpen] = useState(false)
  const same = setup.same_as_last || setup.changes.length === 0
  return (
    <span className="flex flex-col gap-1.5" data-testid="setup-changes">
      <b className="text-[13px] font-semibold text-amber-soft">Set up this scene</b>
      {same
        ? <span className="text-[13.5px] text-sand-soft">Same set-up</span>
        : setup.changes.map((c) => <span key={c} className="text-[13.5px] leading-[1.45] text-sand-soft">{c}</span>)}
      {open
        ? <FullSetup setup={setup} />
        : <button type="button" onClick={() => setOpen(true)} data-testid="setup-see-full"
            className="rec-btn -my-2 min-h-[44px] self-start px-0 text-[13px] text-sand-muted underline">See full set-up</button>}
    </span>
  )
}
