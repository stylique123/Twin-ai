/**
 * GENERAL-VERSION BANNER (plan v5.4 item O). Shown when the script is a
 * fallback: `blueprint.degraded` (writer-timeout record, source 'plan_b' or
 * 'general'). Points her back to the questions.
 * Every account sees it (one flow).
 */
export function isGeneralVersion(bp: { degraded?: unknown } | null | undefined): boolean {
  const d = bp?.degraded as { source?: unknown } | null | undefined
  return !!d && typeof d === 'object' && (d.source === 'general' || d.source === 'plan_b')
}

export function GeneralVersionBanner({ blueprint, onBackToQuestions }: {
  blueprint: { degraded?: unknown } | null | undefined
  onBackToQuestions: () => void
}) {
  if (!isGeneralVersion(blueprint)) return null
  return (
    <section role="status" data-testid="general-banner" className="rounded-xl border border-amber/40 bg-amber/[0.06] p-4 text-sm text-cream">
      <p>This is a general version — add a story or answer a question to make it yours.</p>
      <button type="button" onClick={onBackToQuestions} className="btn-ghost mt-3 inline-flex">Back to the questions</button>
    </section>
  )
}
