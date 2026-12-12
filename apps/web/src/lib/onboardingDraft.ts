import {
  Q4_ANSWERS, readLegacyPromotes,
  AUDIENCE_SEGMENTS, AUDIENCE_KNOWLEDGE, DESIRED_FORMATS, FORMAT_EXPLORATION,
  COMMERCIAL_TIES, OWN_PRODUCT_KINDS, OWN_SERVICE_KINDS, CAPABILITY_ANSWERS,
  BRIEF_GOALS,
  type BriefWorkKind, type Q4Answer, type BriefGoal,
  type AudienceSegment, type AudienceKnowledge, type DesiredFormat,
  type FormatExploration, type CommercialTie, type OwnProductKind,
  type OwnServiceKind, type CapabilityAnswer,
} from './api'
import type { Platform, VoiceProfile } from './types'
import { AUDIENCE_FACES, type AudienceFace } from '@twinai/shared'
import type { CreatorProfileAnswers } from '@twinai/shared'

export const ONBOARDING_DRAFT_VERSION = 2
const KEY_PREFIX = 'twinai_onboarding_draft_v2:'
const LEGACY_VOICE_KEY = 'twinai_onboarding_voice_id'
const LEGACY_DRAFT_KEY = 'twinai_onboarding_draft_v1'
const PLATFORMS = new Set<Platform>(['tiktok', 'instagram', 'youtube', 'linkedin', 'other'])

export interface OnboardingDraft {
  version: typeof ONBOARDING_DRAFT_VERSION
  userId: string
  voiceId: string
  platform: Platform
  /** ⚠️ KEPT SO A FAILED SCAN CAN BE RETRIED SOMEWHERE ELSE WITHOUT RETYPING.
   *  When our own fetch fails, the useful next step is the same creator on
   *  another platform -- and until now the only route there was Back, re-pick a
   *  platform, and type the handle again from memory. A creator who has just
   *  been told "this is on our side" should not also be charged the typing.
   *
   *  ⚖️ THEIR PUBLIC HANDLE, NOTHING MORE. It is the same value already carried
   *  by `voiceId`'s row and shown on screen while the scan runs; it is not a
   *  credential, and it is capped so a hand-edited draft cannot grow unbounded. */
  handle: string
  /** True when she chose "describe your voice myself" (no scan). Plan v6.6 §32: lets the
   *  confirm step store her typed answers for the manual voice card. Optional: older drafts lack it. */
  manual?: boolean
  profile: VoiceProfile | null
  audience: string
  product: string
  goal: string
  // §8a.1's brief. `workKind` decides whether the claims question is asked at
  // all, and `forbiddenClaims` is the one answer no model can infer — see
  // packages/shared/src/preScriptBrief.ts.
  workKind: BriefWorkKind | null
  // ── THE SIX QUESTIONS ASKED WHILE THE SCAN RUNS ─────────────────────────
  //
  // ⚖️ THE CHOOSER THAT REPLACED A TEXT BOX. `audience` above is the free-text
  // field this supersedes; it stays because a draft written before this carries
  // a sentence somebody typed, and discarding an answer to make a migration
  // tidy is the one thing a migration may not do. New drafts fill `audienceSeg`
  // and the writer prefers it — see `compileCreatorProfile`.
  audienceSeg: AudienceSegment | null
  audienceKnowledge: AudienceKnowledge | null
  /** ⚠️ THE SCAN'S OWN SENTENCE, ONCE A HUMAN HAS AGREED TO IT. Stored as the
   *  TEXT rather than a boolean: a flag would survive a re-scan that changed
   *  the sentence underneath it, leaving "confirmed" attached to words nobody
   *  read. `null` means unasked or declined — both mean nobody has agreed.
   *
   *  ⚖️ AND DECLINING RECORDS NOTHING. There is no "they said no" value here,
   *  because a rejected guess is not an answer about their audience. */
  confirmedAudiencePain: string | null
  confirmedDreamOutcome: string | null
  /** Plan v3.10: 2 to 3 content pillars and her background, in her words (trial only). */
  contentPillars: string[]
  background: string
  /** Owner, 11 Dec (Persona §4): who her videos are mostly for, one line describing them is `audience`, and what stops them (if she sells). */
  audienceFace: AudienceFace | null
  audienceBlocker: string
  /** Owner, 12 Dec: one moment from her work she still tells people about (asked while the scan runs; saved as her story). */
  storyMoment: string
  /** Owner, 11 Dec (Idol): up to 2 creators she wants to be like (@handle or profile link). Optional. */
  roleModels: string[]
  /** Up to two, and `[]` is a real answer meaning "asked, chose nothing". */
  contentGoals: BriefGoal[]
  /**
   * Did the creator answer the goal confirmation, either way?
   *
   * ⚠️ AN EMPTY `contentGoals` MEANS TWO DIFFERENT THINGS AND THE SCREEN COULD
   * NOT TELL THEM APART: nobody has answered yet, or somebody tapped "Not
   * quite". Without this, declining looked exactly like not having been asked,
   * so the step gave no sign it had registered the answer. Same rule the rest
   * of this file states: silence is not "no", and `unset` is not `false`.
   */
  contentGoalsTouched: boolean
  desiredFormats: DesiredFormat[]
  formatExploration: FormatExploration | null
  commercialTies: CommercialTie[]
  ownProductKind: OwnProductKind | null
  ownServiceKind: OwnServiceKind | null
  // ⚠️ THREE-STATE, WHERE `canRecordScreen` AND `canFilmObjects` BELOW ARE
  // BOOLEANS. "Sometimes" is what most people mean and neither boolean could
  // hold it. The booleans are kept and DERIVED from these, because every
  // existing reader — the director's shot gate, the capability rows, the
  // brief — is written against them, and a rename that touches all of those in
  // one change is how a capability quietly flips for somebody who never
  // answered. yes → true, no → false, sometimes → null: no dependency, still
  // suggestible, which is exactly what null already meant.
  screenCapability: CapabilityAnswer | null
  productCapability: CapabilityAnswer | null
  // The sentence a creator types when no chip describes them. The contract has
  // required it for `other` since the brief was written and the UI never had a
  // box for it, so `other` reached the script as a word that describes nobody.
  // Free text, and the highest-signal answer in the set BECAUSE they typed it.
  workKindOther: string | null
  forbiddenClaims: string | null
  // Q4, REWRITTEN — what appears in these videos that the creator does NOT own.
  // Ownership itself is Q3's answer now (it mints the entity), so this no longer
  // re-asks it. A CHOOSER: §2.3's container routes branch on it, and null is a
  // real state meaning unanswered.
  q4: Q4Answer | null
  // DID THE CREATOR KEEP THE ENTITY Q3 MINTED FOR THEM?
  //
  // Three states, and the third is why this is not a boolean. `null` means Q3
  // minted nothing (a `creator`, a `brand`, an `other`) — which is a different
  // fact from a founder who looked at their minted product and said "that's not
  // right", and both are different from one who kept it.
  //
  // IT IS ALSO WHERE THE OLD `nothing_to_sell` LANDS. That answer drove a live
  // behaviour — "do not write a purchase or signup CTA at all" — and its
  // ownership half is superseded by Q3. Mapping it to `ownsEntity: false` keeps
  // the behaviour without inventing a second flag: no owned entity is minted,
  // so nothing downstream has anything to sell, which is precisely what they
  // asked for. A creator who says "actually, I do own one" is the only thing
  // that resumes it, which is the right hand to put that in.
  ownsEntity: boolean | null
  // §8a.3 Q6 — can the creator put a product or object in front of the camera?
  // THREE-STATE, and the third state is load-bearing: `can_film_objects = false`
  // permanently withholds footage suggestions, so "they never said" must never
  // become "they said no".
  canFilmObjects: boolean | null
  // WHETHER THE CREATOR TYPED THE OFFER, or left the scan's guess standing.
  //
  // §8a calls `offer` the highest-value field on the form BECAUSE it is
  // currently inferred: voice.ts's prompt forbids a blank, so the model must
  // produce something, and a guessed offer is a wrong call to action on every
  // video shipped. The value alone cannot tell those apart — this can, and
  // `dnaProvenance` needs it to decide whether the field may DECIDE anything.
  offerFromCreator: boolean
  // §2.2's `can_record_screen`, asked for the first time. THREE STATES, and the
  // draft has to carry all three: `true`, `false`, and `null` = not answered.
  //
  // A boolean here would make "skipped the question" indistinguishable from
  // "said no", and `can_record_screen = false` is what permanently hides a
  // capture surface from a creator who never said anything. See
  // packages/shared/src/editor/capabilities.ts — unset is not false.
  canRecordScreen: boolean | null
}

export function onboardingDraftKey(userId: string): string {
  return `${KEY_PREFIX}${userId}`
}

/**
 * The six answers, before anybody has answered them.
 *
 * ⚖️ ONE SOURCE, BECAUSE THREE LITERALS CONSTRUCT A DRAFT. A new field added to
 * the interface is a compile error in all three, and the temptation at that
 * point is to paste the defaults — after which the three copies drift, and the
 * one that drifts is a fresh draft claiming somebody answered something.
 *
 * Every default is the UNANSWERED value, never a plausible one: an empty list
 * here means "not asked yet", and the readers are written to tell that apart
 * from an explicit empty answer.
 */
export function emptyProfileAnswers(): Pick<OnboardingDraft,
  'audienceSeg' | 'audienceKnowledge' | 'contentGoals' | 'contentGoalsTouched' | 'desiredFormats' |
  'formatExploration' | 'commercialTies' | 'ownProductKind' | 'ownServiceKind' |
  'screenCapability' | 'productCapability' |
  'confirmedAudiencePain' | 'confirmedDreamOutcome' | 'contentPillars' | 'background' |
  'audienceFace' | 'audienceBlocker' | 'roleModels' | 'storyMoment'> {
  return {
    contentPillars: [],
    background: '',
    audienceFace: null,
    audienceBlocker: '',
    storyMoment: '',
    roleModels: [],
    audienceSeg: null,
    confirmedAudiencePain: null,
    confirmedDreamOutcome: null,
    audienceKnowledge: null,
    contentGoals: [],
    contentGoalsTouched: false,
    desiredFormats: [],
    formatExploration: null,
    commercialTies: [],
    ownProductKind: null,
    ownServiceKind: null,
    screenCapability: null,
    productCapability: null,
  }
}

/** ⚖️ ONE HELPER PAIR RATHER THAN TEN INLINE `includes` CHECKS. The validation
 *  rule is identical for every chooser, and ten copies is ten chances for one of
 *  them to be written as a cast. */
function oneOf<T extends string>(raw: unknown, allowed: readonly T[]): T | null {
  return typeof raw === 'string' && (allowed as readonly string[]).includes(raw) ? (raw as T) : null
}

/** ⚠️ FILTERS, NEVER REFUSES. One unrecognised entry must not discard the rest
 *  of somebody's answer, and a non-array is simply nothing chosen. */
function manyOf<T extends string>(raw: unknown, allowed: readonly T[]): T[] {
  if (!Array.isArray(raw)) return []
  return raw.filter((v): v is T => typeof v === 'string' && (allowed as readonly string[]).includes(v))
}

function parseDraft(raw: string | null, userId: string): OnboardingDraft | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<OnboardingDraft>
    if (
      value.version !== ONBOARDING_DRAFT_VERSION ||
      value.userId !== userId ||
      !value.voiceId ||
      !value.platform ||
      !PLATFORMS.has(value.platform)
    ) return null
    return {
      version: ONBOARDING_DRAFT_VERSION,
      userId,
      voiceId: value.voiceId,
      platform: value.platform,
      // VALIDATED AND CAPPED, like every other free-text field read back out of
      // localStorage. A draft is not a trusted source.
      handle: typeof value.handle === 'string' ? value.handle.slice(0, 120) : '',
      ...(value.manual === true ? { manual: true } : {}),
      profile: value.profile ?? null,
      audience: value.audience ?? value.profile?.audience ?? '',
      product: value.product ?? value.profile?.offer ?? '',
      goal: value.goal ?? '',
      workKind: value.workKind ?? null,
      // ⚠️ VALIDATED, NOT CAST — the same rule `q4` follows below, and for the
      // same reason: a draft is localStorage, so a hand-edited or stale value
      // would render as a selected chip and then travel into the brief as an
      // answer the creator never gave. A list filters to the members it
      // recognises rather than being refused whole, because one bad entry must
      // not discard five good ones.
      audienceSeg: oneOf(value.audienceSeg, AUDIENCE_SEGMENTS),
      // ⚠️ A RESTORED DRAFT IS UNTRUSTED INPUT, and these are free text. Capped
      // so a hand-edited draft cannot grow unbounded, same as `handle`.
      confirmedAudiencePain: typeof value.confirmedAudiencePain === 'string'
        ? value.confirmedAudiencePain.slice(0, 400) : null,
      confirmedDreamOutcome: typeof value.confirmedDreamOutcome === 'string'
        ? value.confirmedDreamOutcome.slice(0, 400) : null,
      contentPillars: Array.isArray(value.contentPillars)
        ? value.contentPillars.filter((x): x is string => typeof x === 'string').slice(0, 3).map((x) => x.slice(0, 80)) : [],
      background: typeof value.background === 'string' ? value.background.slice(0, 400) : '',
      audienceFace: oneOf(value.audienceFace, AUDIENCE_FACES),
      audienceBlocker: typeof value.audienceBlocker === 'string' ? value.audienceBlocker.slice(0, 300) : '',
      storyMoment: typeof value.storyMoment === 'string' ? value.storyMoment.slice(0, 600) : '',
      roleModels: Array.isArray(value.roleModels) ? value.roleModels.filter((x): x is string => typeof x === 'string').slice(0, 2).map((x) => x.slice(0, 80)) : [],
      audienceKnowledge: oneOf(value.audienceKnowledge, AUDIENCE_KNOWLEDGE),
      contentGoals: manyOf(value.contentGoals, BRIEF_GOALS),
      contentGoalsTouched: value.contentGoalsTouched === true,
      desiredFormats: manyOf(value.desiredFormats, DESIRED_FORMATS),
      formatExploration: oneOf(value.formatExploration, FORMAT_EXPLORATION),
      commercialTies: manyOf(value.commercialTies, COMMERCIAL_TIES),
      ownProductKind: oneOf(value.ownProductKind, OWN_PRODUCT_KINDS),
      ownServiceKind: oneOf(value.ownServiceKind, OWN_SERVICE_KINDS),
      screenCapability: oneOf(value.screenCapability, CAPABILITY_ANSWERS),
      productCapability: oneOf(value.productCapability, CAPABILITY_ANSWERS),
      workKindOther: typeof value.workKindOther === 'string' ? value.workKindOther : null,
      forbiddenClaims: value.forbiddenClaims ?? null,
      // VALIDATED, not cast. A draft is localStorage — a value outside the
      // vocabulary reaches the confirm screen as a selected chip and then the
      // brief, so an old or hand-edited draft could pick a container route the
      // creator never chose. `readStoredBrief` refuses it on the way back out
      // too; this refuses it before it can render as an answer.
      q4: (Q4_ANSWERS as readonly string[]).includes(value.q4 as string)
        ? (value.q4 as Q4Answer)
        // A DRAFT WRITTEN BEFORE THE SPLIT still carries the old three-value
        // `promotes`. Its third-party half maps across unchanged; its ownership
        // half is dropped because Q3 answers that better. Not re-asked.
        : (readLegacyPromotes((value as { promotes?: string }).promotes)?.q4 ?? null),
      ownsEntity: typeof value.ownsEntity === 'boolean'
        ? value.ownsEntity
        // `nothing_to_sell` becomes "owns nothing", which is the CTA suppression
        // it actually bought. Every other legacy value leaves this unanswered so
        // Q3's mint stands.
        : readLegacyPromotes((value as { promotes?: string }).promotes)?.ctaSuppressed ? false : null,
      // A REAL boolean or nothing — the same rule `canRecordScreen` follows one
      // line down. A draft written before the question existed has no opinion,
      // and `?? false` would manufacture one.
      canFilmObjects: typeof value.canFilmObjects === 'boolean' ? value.canFilmObjects : null,
      // Absent in a v2 draft written before the brief existed. FALSE is the
      // honest default: a draft that never recorded the distinction cannot
      // claim the creator typed it.
      offerFromCreator: value.offerFromCreator === true,
      // A REAL boolean or nothing. A draft written before the question existed
      // has no answer, and neither does one carrying `"yes"` from a hand-edited
      // sessionStorage entry — both are unanswered, never `false`.
      canRecordScreen: value.canRecordScreen === true ? true : value.canRecordScreen === false ? false : null,
    }
  } catch {
    return null
  }
}

// Reads only this user's state. A one-time legacy migration preserves an
// in-progress signup from the pre-v2 browser-wide keys, then removes those keys
// so a different account can never inherit the voice or Brand DNA.
export function readOnboardingDraft(storage: Storage, userId: string): OnboardingDraft | null {
  const current = parseDraft(storage.getItem(onboardingDraftKey(userId)), userId)
  if (current) return current

  const legacyVoiceId = storage.getItem(LEGACY_VOICE_KEY)
  if (!legacyVoiceId) return null
  let legacy: { platform?: Platform } = {}
  try { legacy = JSON.parse(storage.getItem(LEGACY_DRAFT_KEY) ?? '{}') } catch { /* invalid legacy draft */ }
  const platform = legacy.platform && PLATFORMS.has(legacy.platform) ? legacy.platform : 'instagram'
  // The v1 key carried no user id. Keep only the opaque voice id so the
  // owner-scoped server poll can rehydrate it under RLS; never copy locally
  // cached Brand DNA from an unattributable browser-wide draft.
  const migrated: OnboardingDraft = {
    version: ONBOARDING_DRAFT_VERSION,
    userId,
    voiceId: legacyVoiceId,
    platform,
    // ⚖️ EMPTY, BECAUSE v1 NEVER STORED IT. Inventing one from the legacy blob
    // would put a handle the creator cannot see behind a one-tap retry; the
    // screen falls back to the sentence when there is nothing to carry.
    handle: '',
    profile: null,
    audience: '',
    product: '',
    workKind: null,
    workKindOther: null,
    forbiddenClaims: null,
    ...emptyProfileAnswers(),
    q4: null,
    ownsEntity: null,
    canFilmObjects: null,
    offerFromCreator: false,
    canRecordScreen: null,
    goal: '',
  }
  writeOnboardingDraft(storage, migrated)
  storage.removeItem(LEGACY_VOICE_KEY)
  storage.removeItem(LEGACY_DRAFT_KEY)
  return migrated
}

export function writeOnboardingDraft(storage: Storage, draft: OnboardingDraft): void {
  storage.setItem(onboardingDraftKey(draft.userId), JSON.stringify(draft))
}

export function clearOnboardingDraft(storage: Storage, userId: string): void {
  storage.removeItem(onboardingDraftKey(userId))
  // Safe cleanup for users completing a legacy in-progress flow.
  storage.removeItem(LEGACY_VOICE_KEY)
  storage.removeItem(LEGACY_DRAFT_KEY)
}

/** The six onboarding answers, in the shape the shared readers expect.
 *
 *  ⚠️ LIFTED OUT OF `Onboarding.tsx` RATHER THAN RETYPED. Settings needs the same
 *  projection to report what Twin knows, and a second hand-written copy would
 *  drift the moment a question is added — the profile meter would then quietly
 *  measure a different set of answers from the one onboarding collects. */
export function profileAnswersOf(draft: OnboardingDraft): CreatorProfileAnswers {
  return {
    workKind: draft.workKind,
    audience: draft.audienceSeg,
    audienceKnowledge: draft.audienceKnowledge,
    contentGoals: draft.contentGoals,
    desiredFormats: draft.desiredFormats,
    formatExploration: draft.formatExploration,
    commercialTies: draft.commercialTies,
    ownProductKind: draft.ownProductKind,
    ownServiceKind: draft.ownServiceKind,
    canRecordScreen: draft.screenCapability,
    canShowProduct: draft.productCapability,
    // ⚠️ THE SCAN'S SIGN-OFFS, CARRIED SO THE SELECTOR CAN SEE THEM. Without
    // this, `profileQuestionsFor` cannot tell whether the goal question has
    // anything to ask, and it counted a question its renderer then declined to
    // draw — a blank step with a Done button, seen on a real account.
    recurringCtas: draft.profile?.recurring_ctas ?? null,
  }
}
