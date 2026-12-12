// IS THIS A VIDEO OF SOMEONE TALKING TO THE CAMERA?
//
// TwinAI is talking-head only. It learns how a creator TALKS, so a video where
// nobody talks to the camera gives it nothing to learn from, and the script it
// writes will be generic — the founding defect, arriving by a new road.
//
// ⚠️ THIS DECIDES FROM AN EARLY LOOK, NOT FROM A FINISHED ANALYSIS. The whole
// point is that the creator is told in seconds, before the transcript and before
// the full visual pass. A gate that runs at the end is an apology, not a gate.
// The input type here is deliberately TINY — three questions, not eighteen —
// because anything richer could only come from the full pass this runs before.
//
// ⚠️ FOR A PASTED REFERENCE IT NOW BLOCKS (owner, 12 Dec: "only talking-head
// videos should pass"). The worker's ingest refuses a `does_not_fit` video with
// the `not_talking_head` screen (script/referenceGate.ts); the old "use it
// anyway" warning is gone.
//
// ⚖️ AND `unsure` LETS THEM STRAIGHT THROUGH, SILENTLY. Warning on Twin's own
// uncertainty would spend the creator's patience on Twin's ignorance. A warning
// nobody trusts is worse than no warning, because the next real one is ignored
// too. We only speak when we actually saw something.

// The early-look verdict (EarlyLook, judgeFit) moved to script/referenceGate.ts
// on 12 Dec: the worker's reference gate is now its only reader.

/** Below this many usable videos, Twin says so.
 *
 *  ⚖️ FIVE IS A JUDGEMENT, NOT A MEASUREMENT, and it is written here as one
 *  number so it can be moved when there is evidence. Nothing has yet measured
 *  how many videos it takes before a script stops sounding generic. Saying "we
 *  found 3" is honest at any threshold; the threshold only decides when we stop
 *  mentioning it. */
export const ENOUGH_TO_SOUND_LIKE_YOU = 5

/** How many of the creator's own videos a scan actually looks at.
 *
 *  ⚠️ THIS IS A SAMPLE, AND THE SAMPLE COSTS MONEY. `build_voice` transcribes
 *  from AUDIO, so it never has frames; deciding whether a video is the creator
 *  talking to camera means an ADDITIONAL 360p download and one model call per
 *  video checked. That is why a scan does not look at all of them, and why
 *  `messageForOwnAccount` names the number it looked at instead of implying it
 *  looked at everything.
 *
 *  ⚖️ AND THE FLOOR IS NOT ARBITRARY: A SAMPLE BELOW THE THRESHOLD CAN NEVER
 *  BE SILENT. `messageForOwnAccount` returns `fine` -- says nothing at all --
 *  only once `usable` reaches ENOUGH_TO_SOUND_LIKE_YOU. If a scan checks four
 *  videos and the bar is five, then every creator on earth, including one whose
 *  every video is a perfect talking head, is told their account is thin. The
 *  warning would stop being a measurement and become a fixture of the product.
 *  So the sample must be able to clear the bar, with room for one that fails to
 *  download. `sampleCanBeSilent` below is that rule, and it is tested. */
export const OWN_VIDEOS_TO_CHECK = 6

/** True when a sample of this size can still produce silence -- i.e. when a
 *  creator with a good account can be told nothing at all.
 *
 *  ⚠️ THE NULL CHECK PRECEDES THE COERCION, because Number(null) is 0 and
 *  isFinite(0) is true, so a missing size would otherwise read as a real zero. */
export function sampleCanBeSilent(size: number | null | undefined): boolean {
  if (size === null || size === undefined) return false
  if (!Number.isFinite(size)) return false
  return size >= ENOUGH_TO_SOUND_LIKE_YOU
}

export interface AccountMessage {
  /** 'none' — we found nothing usable. 'thin' — enough to begin, worth saying.
   *  'fine' — nothing to say, and nothing is shown. */
  kind: 'none' | 'thin' | 'fine'
  headline: string
  detail: string
}

/** What `messageForOwnAccount` is being asked about.
 *
 *  ⚠️ `complete` EXISTS BECAUSE THE CHECK IS ABOUT TO BECOME ASYNCHRONOUS, and
 *  the guard is written BEFORE the switch is thrown rather than after the first
 *  creator sees the bug. Today every caller hands over a finished sample: the
 *  scan checks its videos and then asks. When the per-video pass moves off the
 *  onboarding critical path — so a creator is not kept waiting through six
 *  downloads and six model calls — counts become readable WHILE they are still
 *  climbing, and that is a state no existing caller can produce.
 *
 *  ⚖️ AND A PARTIAL SAMPLE IS NOT A SMALL ONE, which is the distinction that
 *  matters and the one I first got wrong. A creator who has posted a single
 *  video yields `checked: 1` legitimately, and "None of the 1 video we looked
 *  at" is a TRUE and useful sentence for them. Refusing to speak below some size
 *  would silence a finished measurement. What must be refused is a verdict drawn
 *  from a sample still being collected — one usable video out of one checked SO
 *  FAR is not "none of them", it is "we have barely started".
 *
 *  ⚠️ ABSENT MEANS COMPLETE, AND THAT IS AN OBSERVATION RATHER THAN A DEFAULT.
 *  Every call site that exists today asks only after its sample is finished, so
 *  `undefined` describes them correctly. The asynchronous caller is the one that
 *  must SAY it is partial, because it is the only one that ever is. */
/** ⚠️ A COUNT THAT IS NOT A POSITIVE NUMBER IS "NOT TOLD", NEVER ZERO. This
 *  arrives from a caller that counted rows; a NaN or a -1 must not turn into a
 *  sentence about what Twin learned. */
function positiveCount(n: number | null | undefined): number | null {
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : null
}

export interface AccountCounts {
  usable: number
  checked: number
  /** False only while the sample is still being collected. */
  complete?: boolean
  /** ⚠⚠ HOW MANY THINGS TWIN DID LEARN FROM, when the caller knows. Absent
   *  means "not told", and an untold count says NOTHING rather than "none" — the
   *  card must never imply an empty twin it cannot see.
   *
   *  ⚖️ IT EXISTS BECAUSE "WE CANNOT READ YOUR VIDEOS" ALONE READS AS "WE GOT
   *  NOTHING". Her captions are what Twin actually learned from, and a creator
   *  told only what failed has no way to know the scan worked at all. */
  learnedFrom?: number | null
  /** Where the videos came from, lowercased, when the caller knows.
   *
   *  ⚠️ IT EXISTS FOR ONE REASON: a platform we cannot read AT ALL produces the
   *  same zero as a platform we read badly, and the two deserve opposite
   *  sentences. Absent means "not told", and an untold platform is treated as
   *  readable — silence must never manufacture an excuse for us. */
  platform?: string | null
}

/** Platforms whose videos Twin currently cannot read at all.
 *
 *  ⚠️ MEASURED ON PRODUCTION 2026-09-12: 60 Instagram profile fetches, 0 ok,
 *  60 errored, 0 transcripts, every one carrying the IDENTICAL message
 *  `no audio url found`. Instagram references have NEVER reached a transcript,
 *  and that part stands.
 *
 *  ⚠⚠ BUT THE DIAGNOSIS BESIDE IT WAS WRONG, AND IT IS CORRECTED HERE RATHER
 *  THAN QUIETLY DROPPED. This comment read "a 100% rate behind a single string
 *  is a contract that moved" — i.e. the actor stopped returning a field we read.
 *  RE-MEASURED 2026-09-13 over the same 60 rows: 57 are
 *  `instagram.com/explore/tags/...` HASHTAG BROWSE PAGES and 3 are `/p/` posts.
 *  ZERO are reels. A hashtag page has no video, so `no audio url found` is the
 *  actor answering CORRECTLY, and our code reads that message out of exactly the
 *  field it expects. Nothing about the integration is broken.
 *
 *  ⚖️ INSTAGRAM STAYS ON THE LIST ANYWAY, AND THE REASON IS NOW THE HONEST ONE.
 *  The outcome is unchanged — no Instagram reference has ever produced a
 *  transcript — but the cause is that we have never once ASKED for a reel. That
 *  is not evidence Instagram is unreadable; it is the absence of evidence either
 *  way, and absent is not zero. The entry earns its place because a creator must
 *  not be told her videos were unclear when we never read one, not because a
 *  contract moved. WHAT WOULD CHANGE THIS: one real `/reel/` url assessed.
 *
 *  ⚖️ THIS LIST IS A CONFESSION, NOT A POLICY, AND IT IS MEANT TO SHRINK. It
 *  exists so the screen stops implying the creator's videos were unclear when
 *  the truth is we never read one. The moment the actor works, delete the entry
 *  and the honest sentence disappears with it — nothing else needs touching.
 *
 *  ⚠️ AND TIKTOK IS DELIBERATELY NOT HERE. TikTok fails OFTEN (IP blocks, 119 of
 *  154 invisible failures) but not ALWAYS, and 807 assess jobs finished clean
 *  overall. "Often" is a different sentence from "never", and putting it here
 *  would excuse Twin from a limit it does not actually have. */
// ⚠️⚠️ EMPTIED 2026-09-22, WHICH IS WHAT THIS LIST'S OWN COMMENT ASKED FOR:
// "a confession, not a policy... the moment the actor works, delete the entry
// and the honest sentence disappears with it."
//
// ⚖️ THE CONDITION IT SET HAS BEEN MET MANY TIMES OVER. It said "WHAT WOULD
// CHANGE THIS: one real /p/ or /reel/ url assessed." Production now holds 22
// clean Instagram transcripts from 51 real `/p/` posts, still arriving today.
// The 109 failures that justified the entry are ALL `explore/tags/` browse
// pages — no video on them, so the Actor's "no audio url found" was correct
// every time, and we read a correct answer about hashtag pages as a verdict on
// the platform.
//
// ⚠️ SO THE SENTENCE IT PRODUCED WAS FALSE, AND IT WAS THE ONLY THING A
// CREATOR SAW. "Twin cannot read Instagram videos yet" halted the build BEFORE
// ANY ATTEMPT — `V2Building` checked this list and returned. Instagram was not
// failing; it was never being tried.
//
// ⚖️ THE MECHANISM STAYS, EMPTY. A platform that genuinely dies tomorrow gets
// its honest sentence back by adding one string, and a list that is meant to
// shrink should be allowed to reach zero rather than be deleted for it.
export const UNREADABLE_PLATFORMS: readonly string[] = Object.freeze([])

/** Whether Twin can read this platform's videos at all. */
export function platformIsUnreadable(platform: string | null | undefined): boolean {
  const p = typeof platform === 'string' ? platform.trim().toLowerCase() : ''
  return p !== '' && UNREADABLE_PLATFORMS.includes(p)
}

/** What Twin says about the creator's OWN account after a scan.
 *
 *  ⚠️ THIS IS THE SAME CHECK, SAID DIFFERENTLY, AND THAT IS THE WHOLE POINT.
 *  Telling someone "Twin isn't for you" at the front door is a verdict on the
 *  person, it is irreversible in their head, and they do not come back next
 *  month to see if it changed. So the normal case is a FACT ABOUT THEIR VIDEOS —
 *  how many we found — which is true at every count and reads as progress
 *  rather than rejection.
 *
 *  ⚖️ THE ZERO CASE STILL SAYS NO, because pretending otherwise would produce a
 *  bad script and blame them for it. But even then it names the one thing that
 *  changes the answer, so it is a door rather than a wall.
 *
 *  ⚠️ `usable` OF `checked`, AND NEITHER IS ASSUMED. A scan that checked nothing
 *  is not a scan that found nothing — it is `fine`, i.e. silent, because we have
 *  no standing to tell somebody about videos we never looked at. */
export function messageForOwnAccount(counts: AccountCounts): AccountMessage {
  const usable = counts.usable
  const checked = counts.checked
  if (!Number.isFinite(usable) || !Number.isFinite(checked) || checked < 1) {
    return { kind: 'fine', headline: '', detail: '' }
  }
  // ⚠️ A SAMPLE STILL BEING COLLECTED GETS NO VERDICT. Speaking from it would
  // produce "None of the 1 video we looked at" a second after the scan starts
  // checking, and then quietly replace it once the other five arrive — a
  // warning manufactured out of incompleteness, shown to a creator whose
  // account may be perfect. Silence costs nothing here: the finished sample is
  // seconds away and will say the true thing.
  //
  // ⚖️ EXPLICITLY `=== false`, NOT FALSY. `undefined` is every existing caller,
  // all of which are complete; only a caller that KNOWS it is partial says so.
  if (counts.complete === false) {
    return { kind: 'fine', headline: '', detail: '' }
  }
  // ⚠️ THE COUNT WE LOOKED AT IS NAMED, NOT IMPLIED. Twin does not watch every
  // video on an account — frames cost a download each, so a scan samples. Saying
  // "we found 3 videos of you talking to the camera" to someone with forty
  // videos states a fact about their WHOLE account that nobody measured. Naming
  // the sample keeps the sentence true at any size and costs the creator
  // nothing: they can see for themselves that three out of six is not three out
  // of forty.
  //
  // ⚖️ AND IT IS STILL A FACT ABOUT THEIR VIDEOS, which is the whole of option
  // 3. "None of the six we looked at" is a measurement; "Twin isn't for you" is
  // a verdict on the person, and the difference is whether they come back.
  const looked = `${checked} ${checked === 1 ? 'video' : 'videos'}`
  // ⚠️ THE SENTENCE REPORTS TWIN'S READING, NOT THE CREATOR'S POSTING. The
  // previous wording — "Post one video where you talk straight to the camera,
  // then come back and scan again" — told the creator to fix a problem Twin
  // has. It was WRONG ON 10 OF 10 MEASURED ACCOUNTS, Hormozi among them at 1
  // usable of 6, on an account that is nothing but talking to camera. The
  // detector, not the account, is what fails: ~13.7% of ~51 videos read as
  // usable. An instruction built on a false negative is worse than a refusal,
  // because a refusal gets retried and this reads as a permanent statement
  // about her account.
  //
  // ⚖️ SO IT SAYS WHAT HAPPENED AND PROMISES NOTHING. "We could only read N"
  // locates the limit in Twin's reading, which is where it actually is, and
  // stays true after the detector is fixed — it just reports a better number.
  // No instruction, because Twin has no instruction to give that would help.
  if (usable < 1) {
    // ⚠️ "WE COULD NOT READ ANY OF THE 6 VIDEOS" READS AS HER FAULT WHEN THE
    // PLATFORM IS ONE WE HAVE NEVER READ. It implies we looked at six videos and
    // they were not clear enough — six specific videos of hers, judged. The
    // truth on Instagram is that we never read ONE: 60 of 60 attempts failed
    // with one identical error, because the actor's contract moved. Reporting
    // our outage as her sample is the sharpest version of a defect this file
    // already fixed once, when the wording told creators to post differently to
    // fix a detector that was failing on 10 of 10 accounts.
    //
    // ⚖️ SO IT NAMES THE LIMIT AND WHOSE IT IS, AND PROMISES NOTHING ELSE. No
    // instruction, because there is nothing she can do; no claim about what Twin
    // learned instead, because this function cannot see that and a comforting
    // guess would be a second false statement on the same card.
    if (platformIsUnreadable(counts.platform)) {
      // ⚖️ AND IT SAYS WHAT TWIN DID USE, WHEN THE CALLER KNOWS. "We cannot read
      // your videos" on its own reads as "we got nothing", which leaves a
      // creator unable to tell whether the scan worked at all. Her captions are
      // what it learned from, and that is a fact we hold rather than a comfort
      // we invented — so it is said ONLY when a real count arrives, never as a
      // reassuring default.
      const learned = positiveCount(counts.learnedFrom)
      return {
        kind: 'none',
        headline: 'Twin cannot read Instagram videos yet',
        detail: learned === null
          ? 'That is a limit on our side, not something about your account.'
          : 'That is a limit on our side, not something about your account. '
            + 'Your captions are what it learned from.',
      }
    }
    return {
      kind: 'none',
      headline: `We could not read any of the ${looked} we looked at clearly enough to learn from`,
      detail: 'Twin will keep learning as you post.',
    }
  }
  if (usable < ENOUGH_TO_SOUND_LIKE_YOU) {
    return {
      kind: 'thin',
      headline: `We could only read ${usable} of the ${looked} we looked at clearly enough to learn from`,
      detail: 'Twin will keep learning as you post.',
    }
  }
  return { kind: 'fine', headline: '', detail: '' }
}
