// "PRODUCT SHOWN AND FILMABLE" (owner, 10 Dec 2026): a live-38 score item,
// counted in CODE from the shipped blueprint, never by a model.
//
// A script passes when:
//   - FILMABLE: every spoken beat names one camera (front/back); no back-camera
//     beat asks for a move made to the lens ("chest height", "eye contact");
//     no beat asks for a screen recording, b-roll or stock footage (she films
//     everything on her phone, talking-head led);
//   - SHOWN (only when the request picked a product): at least one back-camera
//     beat shows it being used, or the product is talk-only on purpose
//     (blueprint.product_shots.kind === 'talk_only').
// Same move lists as packages/shared/src/script/productShots.ts.

const SELFIE_MOVE = /\b(?:chest height|beside (?:your|her) face|next to (?:your|her) (?:face|head)|eye contact|into the lens|to the lens|at the lens|lean(?:s|ing)? in|nods?|smiles? at|palms? up|open (?:both )?hands)\b/i
const BACK_MOVE = /\b(?:back camera|rear camera|close[- ]?up|over (?:your|her) shoulder|laptop|on (?:the|its|her|your) screen|tap(?:s|ping)? (?:through|on)|scroll(?:s|ing)?)\b/i
const SHOWS_IT = /\b(?:hold(?:s|ing)?|open(?:s|ing)?|pour(?:s|ing)?|unbox\w*|tip(?:s|ping)?|twist(?:s|ing)?|cut(?:s|ting)?|bite|spread(?:s|ing)?|press(?:es|ing)?|swatch\w*|rub(?:s|bing)?|plug(?:s|ging)?|switch(?:es|ing)? (?:it )?on|lift(?:s|ing)?|turn(?:s|ing)? (?:the|it)|show(?:s|ing)? (?:the|it|off)|scroll(?:s|ing)?|tap(?:s|ping)?|taste(?:s|ing)?|appl(?:y|ies|ying)|wear(?:s|ing)?|back camera|close[- ]?up)\b/i
const NOT_ON_PHONE = /\bscreen[\s-]?(?:recording|capture|record)\b|\brecord (?:your|the|my) screen\b|\bb[\s-]?roll\b|\bstock (?:footage|clip)\b|\bcutaway\b/i

const text = (v) => (typeof v === 'string' ? v : '')

/** One script: { product, shown, filmable, ok, why[] }. `hasProduct`: the request picked one. */
export function productShotCheck(bp, hasProduct) {
  const beats = (Array.isArray(bp?.script) ? bp.script : []).filter((b) => text(b?.line).trim())
  const why = []
  let filmable = beats.length > 0
  for (const b of beats) {
    const cam = text(b.camera).toLowerCase()
    const act = text(b.action_posing)
    if (cam !== 'front' && cam !== 'back') { filmable = false; why.push('beat without a camera') }
    if (cam === 'back' && SELFIE_MOVE.test(act) && !BACK_MOVE.test(act)) { filmable = false; why.push('back camera on a move made to the lens') }
    if (NOT_ON_PHONE.test(act)) { filmable = false; why.push('asks for a screen recording or b-roll') }
  }
  const talkOnly = bp?.product_shots?.kind === 'talk_only'
  const shownBeats = beats.filter((b) => text(b.camera).toLowerCase() === 'back' && SHOWS_IT.test(text(b.action_posing))).length
  const shown = !hasProduct ? null : talkOnly || shownBeats > 0
  if (hasProduct && !shown) why.push('product never shown')
  return { product: !!hasProduct, shown, filmable, ok: filmable && (shown ?? true), why: [...new Set(why)] }
}

/** Counts over scripts: { scripts, ok, filmable, product_scripts, product_shown }. */
export function productShotCounts(checks) {
  const out = { scripts: checks.length, ok: 0, filmable: 0, product_scripts: 0, product_shown: 0 }
  for (const c of checks) {
    if (c.ok) out.ok++
    if (c.filmable) out.filmable++
    if (c.product) { out.product_scripts++; if (c.shown) out.product_shown++ }
  }
  return out
}

// THE FULL SHOT (owner 16 Dec, shotCraft.ts): every spoken beat carries all six fields.
const FULL_SHOT = ['camera', 'device', 'action_posing', 'gesture', 'in_frame', 'set_up_first']

/** One script: { beats, full } counted in code from the shipped blueprint. */
export function fullShotCheck(bp) {
  const beats = (Array.isArray(bp?.script) ? bp.script : []).filter((b) => text(b?.line).trim())
  return { beats: beats.length, full: beats.filter((b) => FULL_SHOT.every((f) => text(b[f]).trim())).length }
}

/** Over scripts: { scripts, beats, full, share } (share 1 = every spoken beat carries the full shot). */
export function fullShotCounts(blueprints) {
  const out = { scripts: 0, beats: 0, full: 0, share: 0 }
  for (const bp of blueprints) { const c = fullShotCheck(bp); out.scripts++; out.beats += c.beats; out.full += c.full }
  out.share = out.beats ? Math.round((out.full / out.beats) * 1000) / 1000 : 0
  return out
}
