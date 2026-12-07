import { Link } from 'react-router-dom'
import { readFinalNote } from '../lib/qeV2'

/**
 * QE v2 (docs/notes/qe-v2-contract.md §3): a short script ships with what was
 * missing (`blueprint.final_note`), so she can add it and run again. Renders
 * nothing when there is no note.
 */
export function FinalNoteCard({ blueprint }: { blueprint: unknown }) {
  const note = readFinalNote(blueprint)
  if (!note) return null
  return (
    <div className="rounded-2xl border border-amber/30 bg-amber/[0.06] p-4 text-sm" data-testid="final-note">
      <p className="font-semibold text-cream">What was missing</p>
      <p className="mt-1 text-xs leading-relaxed text-stone">
        {note.offTopic
          ? 'Little of what you have told Twin is about this request, so this script is short.'
          : 'This script uses only what is true and yours, so it is short.'}
      </p>
      {note.missing.length > 0 && (
        <ul className="mt-2 space-y-1 text-sand">
          {note.missing.map((m) => <li key={m}>· {m}</li>)}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap gap-3 text-xs">
        <Link to="/brain" className="underline">Add it in My Twin</Link>
        <Link to="/v2" className="underline">Run it again</Link>
      </div>
    </div>
  )
}
