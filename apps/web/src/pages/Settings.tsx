import { useCallback, useEffect, useState } from 'react'
import CreatorTypePicker from '../components/CreatorTypePicker'
import { Link, useNavigate } from 'react-router-dom'
import { User, Sparkles, Check, Loader2, ArrowUpRight, ShieldCheck, Pencil, CreditCard, X, RefreshCw, Plus, Users, Copy, Link2, Info } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { PrivacyNotice } from '../components/PrivacyNotice'
import { privacyNoticeOn } from '../lib/privacyNotice'
import { REPLAY_TOUR_EVENT } from '../components/ProductTour'
import { saveDNA, startCheckout, listBrandVoices, startDna, pollDna, saveBrandKit, uploadBrandLogo, getWorkspace, createWorkspaceInvite, removeWorkspaceMember, listConnections, startConnect, disconnectPlatform, listPosts, getReferralCode, type WorkspaceState, type PlatformConnection, type Post } from '../lib/api'
import { PLANS, ADD_ONS, videosFromCredits, PAYMENTS_LIVE } from '../lib/brand'
import {
  loadProductEntities,
  setupAreas, setupSummary, panelAreas, type SetupArea, type SetupState, type SetupAction,
  readStoredBrief, savePreScriptBrief, suggestedCta, whatTwinLearned, heardCount, BASIS_LABEL, editTargetOf,
  SELLS_ANSWER_TO_TIES, sellsAnswerWithLibrary, paletteStanding, type LibraryProductView,
  scannedAudienceFacts, audienceFactConfirmed, saveVoiceProfile,
} from '@twinai/shared'
import { readProfileAnswers } from '../lib/profileAnswersRead'
import { MyTwinQuestions } from '../components/MyTwinQuestions'
import { RoleModelsCard } from '../components/RoleModelsCard'
import { VoiceCardPanel } from '../components/VoiceCardPanel'
import type { CreatorDNA, Platform, VoiceProfile, BrandKit } from '../lib/types'
import '../styles/onboarding.css'
import { Reveal } from '../components/motion'
import { cn } from '../lib/cn'

const PLATFORMS: Platform[] = ['tiktok', 'instagram', 'youtube']

// The Creator-DNA fields a user can refine after onboarding. Editing the niche
// here also re-targets the Gallery's default niche, the blueprint voice, etc.
const DNA_FIELDS: { key: keyof Omit<CreatorDNA, 'platforms'>; label: string; placeholder: string }[] = [
  { key: 'niche', label: 'Niche', placeholder: 'e.g. fitness for busy parents' },
  { key: 'audience', label: 'Audience', placeholder: 'who you make videos for' },
  { key: 'product', label: 'Product / offer', placeholder: 'what you sell or promote' },
  { key: 'goal', label: 'Goal', placeholder: 'what success looks like' },
  { key: 'voice', label: 'Voice', placeholder: 'how you sound — direct, warm, punchy' },
  { key: 'editing_style', label: 'Editing style', placeholder: 'fast jump cuts, burned-in captions' },
]

const EMPTY_DNA: CreatorDNA = { niche: '', audience: '', product: '', goal: '', voice: '', platforms: [], editing_style: '' }

export default function Settings() {
  const { profile, refreshProfile } = useAuth()
  const plan = PLANS.find((p) => p.id === profile?.plan) ?? PLANS[0]
  const left = videosFromCredits(profile?.credits ?? 0)


  const [dna, setDna] = useState<CreatorDNA>({ ...EMPTY_DNA, ...(profile?.dna ?? {}) })
  const [savingDna, setSavingDna] = useState(false)
  const [dnaSaved, setDnaSaved] = useState(false)
  // DNA is SHOWN read-only by default (it's already saved from the scan); "Edit"
  // reveals the form. Re-flagged feedback: don't dump editable fields by default.
  const [err, setErr] = useState<string | null>(null)
  const [coBusy, setCoBusy] = useState<string | null>(null)
  const [coMsg, setCoMsg] = useState<string | null>(null)
  const [upgradeOpen, setUpgradeOpen] = useState(false)
  const [cryptoPay, setCryptoPay] = useState<{ asset: string; address: string; amount: number; plan: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshMsg, setRefreshMsg] = useState<string | null>(null)
  const [addonBusy, setAddonBusy] = useState<string | null>(null)
  const [addonMsg, setAddonMsg] = useState<string | null>(null)

  // The REAL brand DNA for handle-scanned users lives in their default brand voice
  // (brand_voices.profile), not profile.dna — which is why this panel showed "Not
  // set" for everything ("I can't see my own brand DNA"). Load it and surface it.
  const [voiceProfile, setVoiceProfile] = useState<VoiceProfile | null>(null)
  const [defaultVoiceId, setDefaultVoiceId] = useState<string | null>(null)
  // The default brand voice actually loaded — so we can SHOW which brand is active
  // (@handle · platform), not just render its DNA anonymously.
  const [activeVoice, setActiveVoice] = useState<Awaited<ReturnType<typeof listBrandVoices>>[number] | null>(null)
  // Distinguish "still loading" and "load failed" from "genuinely no voice". The
  // old code swallowed errors (.catch(()=>{})) with no loading state, so a transient
  // fetch hiccup rendered the whole DNA as empty "+ Add" fields — looking broken.
  const [voiceLoading, setVoiceLoading] = useState(true)
  const [voiceErr, setVoiceErr] = useState(false)
  const [brandKit, setBrandKit] = useState<BrandKit>({})
  const [kitSaved, setKitSaved] = useState(false)
  const [kitErr, setKitErr] = useState(false)
  // ⚠️ A COUNT, NOT THE ROWS. Nothing on this card needs a product's contents —
  // only whether anything has been claimed — and loading the library to render a
  // status word would make an unrelated failure able to blank this card.
  const [entityCount, setEntityCount] = useState<number | null>(null)
  // ⚠️ null MEANS "NOT LOADED YET", '' MEANS "LOADED AND THEY HAVE NOT SET ONE".
  // Rendering the second as the first would show an empty box to somebody who
  // has a CTA, and a save from that box would erase it.
  const [defaultCta, setDefaultCta] = useState<string | null>(null)
  const [ctaSaved, setCtaSaved] = useState(false)
  const [learnedOpen, setLearnedOpen] = useState(false)
  // ⚠️ A REASON, NOT A BOOLEAN. "Could not save" was shown for a failed write and
  // for a save that never attempted one, and those need different sentences: one
  // is worth retrying and the other never will be.
  const [ctaErr, setCtaErr] = useState<string | null>(null)
  // ⚠️ `defaultCta === null` MEANT TWO OPPOSITE THINGS AND THE ROW PICKED THE
  // WRONG ONE. It is null while the voice list is in flight AND after that read
  // fails, because the catch below never touched it — so a failed load rendered
  // "Loading your usual ending…" forever, beside a button disabled forever.
  // Reported as "the CTA field doesn't accept input": the input was fine, the
  // door never unlocked. Unknown is not a default in either direction.
  const [ctaLoadFailed, setCtaLoadFailed] = useState(false)
  const loadVoice = useCallback(() => {
    setVoiceErr(false); setVoiceLoading(true); setCtaLoadFailed(false)
    listBrandVoices()
      .then((vs) => {
        const def = vs.find((v) => v.is_default && v.status === 'ready') ?? vs.find((v) => v.status === 'ready') ?? vs[0] ?? null
        setActiveVoice(def)
        if (def?.id) setDefaultVoiceId(def.id)
        if (def?.brand_kit) setBrandKit(def.brand_kit)
        setDefaultCta(String(readStoredBrief(def?.pre_script_brief).defaultCta ?? ''))
        if (def?.profile) {
          const vp = def.profile as VoiceProfile
          setVoiceProfile(vp)
          // Pre-fill the EDIT form from the scan so "Edit" starts from the creator's
          // existing DNA, not a blank slate ("why does it tell me to edit from start?").
          // Only fills EMPTY fields — never clobbers anything the user already saved.
          setDna((d) => ({
            ...d,
            niche: d.niche || [vp.niche, vp.sub_niche].filter(Boolean).join(' · '),
            voice: d.voice || [vp.tone, vp.pacing].filter(Boolean).join(', '),
            editing_style: d.editing_style || vp.hook_style || '',
            platforms: d.platforms.length ? d.platforms : (def.platform ? [def.platform] : []),
          }))
        }
      })
      // ⚖️ THE CTA IS MARKED UNREAD, NOT EMPTY. Defaulting it to '' here would
      // be worse than the dead button: the creator could then "save" over an
      // answer we never managed to read.
      .catch(() => { setVoiceErr(true); setCtaLoadFailed(true) }) // surface + offer retry — never a silent empty DNA
      .finally(() => setVoiceLoading(false))
  }, [])
  useEffect(() => { loadVoice() }, [loadVoice])
  // ⚖️ A FAILED LOAD LEAVES THE COUNT null AND THE CARD SAYS SO, rather than
  // reporting zero. "We could not check" and "you have none" are different facts,
  // and rendering the second for the first is how a creator gets told to claim a
  // product they already claimed.
  // The live library rows, so the sell/promote question can show her products as
  // its evidence. Null on a failed read — never read as "no products".
  const [library, setLibrary] = useState<LibraryProductView[] | null>(null)
  useEffect(() => {
    let alive = true
    loadProductEntities()
      .then((rows) => { if (alive) { setEntityCount(rows.length); setLibrary(rows) } })
      .catch(() => { if (alive) { setEntityCount(null); setLibrary(null) } })
    return () => { alive = false }
  }, [])
  // ⚖️ SAVED ON BLUR, NOT PER KEYSTROKE. Every intermediate value of a sentence
  // somebody is still typing would otherwise be written as their confirmed CTA,
  // and a half-typed one is exactly the kind of not-quite-an-answer the whole
  // three-state discipline exists to keep out of the column.
  const saveCta = async (next: string) => {
    // ⚠️ THIS RETURNED SILENTLY AND THE SCREEN SAID SHE HAD SAVED. With no voice
    // loaded there is nothing to write the CTA onto, so the write never
    // happened — but the dialog closed, the card showed her sentence (the Save
    // button sets it locally first), and nothing said otherwise. She learns it
    // was lost on the next reload, which is the intake defect exactly: an answer
    // accepted, discarded, and reported as stored.
    if (!defaultVoiceId) {
      setCtaErr('We could not save that yet — Twin is still reading your account. Reload the page and try again.')
      return
    }
    setCtaErr(null)
    try {
      await savePreScriptBrief(defaultVoiceId, { defaultCta: next.trim() })
      setCtaSaved(true); setTimeout(() => setCtaSaved(false), 1500)
    } catch { setCtaErr('Could not save that — try again.') }
  }

  const saveKit = async (next: BrandKit) => {
    setBrandKit(next)
    if (!defaultVoiceId) return
    // Surface a failed save (M7) instead of swallowing it — otherwise the creator
    // thinks a brand colour/kit change persisted when it didn't, then gets a surprise
    // at render time. The optimistic setBrandKit above keeps their edit on screen to retry.
    setKitErr(false)
    try { await saveBrandKit(defaultVoiceId, next); setKitSaved(true); setTimeout(() => setKitSaved(false), 1500) }
    catch { setKitErr(true) }
  }
  const [logoBusy, setLogoBusy] = useState(false)
  const onLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !defaultVoiceId) return
    setLogoBusy(true)
    try {
      const dataUrl: string = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(file) })
      const path = await uploadBrandLogo(dataUrl)
      await saveKit({ ...brandKit, logo_path: path })
    } catch { /* ignore */ } finally { setLogoBusy(false); e.target.value = '' }
  }
  // Fall back to the scanned voice when a quiz field is empty, so the view shows
  // the creator's actual niche/voice instead of blanks.
  const voiceFallback: Partial<Record<keyof CreatorDNA, string>> = voiceProfile
    ? {
        niche: [voiceProfile.niche, voiceProfile.sub_niche].filter(Boolean).join(' · '),
        voice: [voiceProfile.tone, voiceProfile.pacing].filter(Boolean).join(', '),
        editing_style: voiceProfile.hook_style ?? '',
      }
    : {}
  const shownDna = (k: keyof Omit<CreatorDNA, 'platforms'>): string => (dna[k] as string) || voiceFallback[k] || ''

  // Expansion add-ons: attempt checkout; until billing is connected, tell the user
  // plainly how to get it rather than throwing a raw error.
  const buyAddon = async (id: string) => {
    setAddonBusy(id); setAddonMsg(null)
    try {
      const r = await startCheckout(id)
      if (r.url) { window.location.href = r.url; return }
      setAddonMsg("Add-ons activate as soon as checkout is connected — contact support and we'll add it to your account today.")
    } catch {
      setAddonMsg("Add-ons activate as soon as checkout is connected — contact support and we'll add it to your account today.")
    } finally { setAddonBusy(null) }
  }

  // Re-scan the creator's handle so the Dashboard's stats (followers, posts, avg
  // views/likes) and the voice profile are rebuilt from their latest public posts.
  // This is the only re-scan path for solo accounts now that Workspaces is agency-
  // only — and it back-fills stats for voices created before we captured them.
  const refreshVoice = async () => {
    setRefreshing(true); setRefreshMsg(null)
    try {
      const voices = await listBrandVoices()
      const v = voices.find((x) => x.is_default) ?? voices[0]
      if (!v?.handle) { setRefreshMsg('No handle on file yet — add one in onboarding first.'); return }
      // refresh:true → re-scan the existing voice in place. Your current voice
      // stays live and usable the whole time; a hiccup never breaks it.
      const started = await startDna(v.handle, v.platform, true)
      const id = started.brand_voice_id ?? v.id
      // Poll until the scan finishes (or we give up after ~90s).
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 3000))
        const res = await pollDna(id)
        if (res.status === 'ready') { setRefreshMsg('Voice & stats refreshed — your dashboard is up to date.'); await refreshProfile(); return }
        // A failed re-scan keeps your current voice intact — say so, don't alarm.
        if (res.status === 'failed') { setRefreshMsg('Couldn\'t pull fresh data just now — your current voice is unchanged and still working. Try again in a bit.'); return }
      }
      setRefreshMsg('Still working in the background — your current voice keeps working; check your dashboard in a minute.')
    } catch (e) {
      setRefreshMsg(e instanceof Error ? e.message : 'Couldn\'t refresh your voice. Try again.')
    } finally {
      setRefreshing(false)
    }
  }

  // Real checkout: routes a card user to the processor, or shows crypto/manual
  // details. This is the upgrade path that was missing entirely before.
  const upgrade = async (planId: string) => {
    setCoBusy(planId); setCoMsg(null)
    try {
      const r = await startCheckout(planId)
      if (r.url) { window.location.href = r.url; return }
      if (r.kind === 'crypto' && r.address) { setUpgradeOpen(false); setCryptoPay({ asset: r.asset ?? 'USDT', address: r.address, amount: r.amount_usd ?? 0, plan: planId }); return }
      if (r.kind === 'manual') { setCoMsg(r.message ?? 'Contact us to activate this plan.'); return }
      if (r.kind === 'unconfigured') { setCoMsg('Checkout is not enabled yet — please contact support.'); return }
      setCoMsg('Could not start checkout. Please try again.')
    } catch (e) {
      setCoMsg(e instanceof Error ? e.message : 'Checkout failed.')
    } finally {
      setCoBusy(null)
    }
  }
  const higherPlans = PLANS.filter((p) => p.price > plan.price)

  // ── WHAT TWIN KNOWS, SPLIT BY WHAT IT CONTROLS ────────────────────────────
  //
  // ⚠️ THE ANSWERS COME FROM THE ONBOARDING DRAFT, WHICH IS LOCAL-STORAGE ONLY
  // AND NEVER PERSISTED SERVER-SIDE. On a second device there is nothing to read,
  // so this reports a lower number than the truth — which is the safe direction
  // (it under-claims what Twin knows rather than over-claiming), but it is a real
  // gap and the fix is to persist the answers, not to assume them here.
  // ⚖️ ONE READER, TWO SCREENS. This was an inline IIFE here until the build
  // screen needed the same answers to say them back (Wave 5.2); see
  // `readProfileAnswers` for why a copy would have been the wrong shape.
  const profileAnswers = readProfileAnswers(profile?.id, activeVoice?.pre_script_brief)
  // ⚖️ READ OFF THE BRIEF DIRECTLY, NOT THROUGH `readProfileAnswers`. That
  // helper carries the four fields the profile assembler needs and these are not
  // among them — routing through it would read `undefined` for every creator and
  // show a confirmed fact as unconfirmed forever, which is the same mistake
  // `AddYourProductCard` records making with `commercialTies`.
  const storedBrief = readStoredBrief(activeVoice?.pre_script_brief)
  // ⚠️ THE PAGE RAN FROM PROFILE INTELLIGENCE INTO CREDIT PACKS INTO BRANDING
  // INTO THE WHOLE DNA RECORD, in one column, so the next useful action was
  // something you had to find rather than something you were told. Tabs are the
  // smallest change that gives the page a shape: what Twin knows, how it looks,
  // what it costs, and who you are.
  const [tab, setTab] = useState<'twin' | 'brand' | 'plan' | 'account' | null>(null)
  const nav = useNavigate()
  // ⚖️ THE LINK UNDER EVERY SCRIPT POINTS AT `#my-twin`, AND A TABBED PAGE DOES
  // NOT HONOUR A HASH BY ITSELF. Without this the creator lands on Settings and
  // has to go looking for the thing the link named — which is exactly the
  // "complete feature, zero rows" failure the move is betting against.
  // ⚖️ TWO ANCHORS, ONE MECHANISM. `#my-twin` is the question; `#how-you-write`
  // is the paste box, which lives inside a COLLAPSED editor -- so honouring that
  // hash has to open it, or the link lands on a closed section and the promise
  // breaks exactly as it would with no anchor at all.
  useEffect(() => {
    const hash = window.location.hash
    if (hash !== '#my-twin' && hash !== '#how-you-write') return
    setTab('twin')
    if (hash === '#how-you-write') setDnaOpen(true)
    const t = setTimeout(() => {
      document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    }, 60)
    return () => clearTimeout(t)
  }, [])
  /** ⚖️ COLLAPSED BY DEFAULT, AND IT IS THE SAME RECORD EITHER WAY. Folding is
   *  not hiding: the summary answers "does this sound like me", which is the
   *  question people actually open this page with. */
  const [dnaOpen, setDnaOpen] = useState(false)
  // ⚖️ ONE COMPUTATION OF WHAT TWIN HOLDS, read by the teaser and the panel
  // alike, so the count on the collapsed line can never disagree with the rows
  // behind it.
  const learnedTotal = whatTwinLearned(voiceProfile).length
  // ⚖️ WHICH INPUT THE EDIT FORM OPENS ON. Set by a row in the learned panel;
  // cleared once focused so a later manual Edit does not jump somewhere she
  // did not ask for.
  const [focusField, setFocusField] = useState<string | null>(null)
  const [profileOpen, setProfileOpen] = useState(false)
  // ⚠️⚠️ LIFTED, BECAUSE `edit_cta` WAS A NO-OP AND THE FIX ALREADY EXISTED TWO
  // LINES BELOW IT FOR ITS SIBLING. `ctaOpen` lived inside `ProfileStatus`, so
  // the panel's own Add one / Edit button worked and EVERY OTHER ROUTE TO IT DID
  // NOTHING: `case 'edit_cta': return setTab('twin')`, dispatched from a card
  // that only ever renders ON the twin tab, and from the hero's Next step
  // button. Reported as "Add one does nothing" — and it was two different
  // defects wearing one sentence, of which this is the second.
  //
  // ⚖️ `view_dna` HAD THIS EXACT BUG AND ITS COMMENT STILL DESCRIBES IT: "THIS
  // USED TO BE `setTab('twin')` FROM A CARD ALREADY ON THE TWIN TAB. Not a
  // broken handler — a no-op, which reads to a creator as 'Twin has nothing to
  // show me'." It was fixed there by owning the state here. This is the same
  // fix, arriving late, and it is why the two sit together now.
  const [ctaOpen, setCtaOpen] = useState(false)
  const [savingProfile, setSavingProfile] = useState(false)

  // ⚠️ `contentProfile` IS NO LONGER CALLED HERE, AND THAT IS THE POINT OF THE
  // DELETION RATHER THAN A LOOSE END. The page called it only to render a
  // percentage and four gap rows that duplicated the cards above them.
  // `setupAreas` still calls it internally to decide the voice card's state, so
  // the measurement survives exactly where a creator can act on it — one fact,
  // one home. If this import comes back, so has the second telling.

  // ⚖️ THE STATUS IS READ, NOT DECIDED HERE. `setupAreas` is in shared with its
  // own tests; a status computed in this component is one no test can reach and
  // one the next screen would compute differently.
  // ⚠⚠ THE SAME COUNT THE CARDS BELOW RENDER, COMPUTED FROM THE SAME HELPERS.
  // A second rule here would let the badge and the section disagree about how
  // many are waiting -- which is how a creator taps "2 to confirm" and finds one.
  const pendingAudienceFacts = scannedAudienceFacts(voiceProfile).filter((fact) =>
    !audienceFactConfirmed(
      fact.field === 'audience_pain'
        ? storedBrief.confirmedAudiencePain
        : storedBrief.confirmedDreamOutcome,
      fact,
    )).length

  const areas = setupAreas({
    answers: profileAnswers,
    audienceFactsPending: pendingAudienceFacts,
    dnaReady: activeVoice?.status === 'ready',
    // ⚖️ CONFIRMED MEANS THE CREATOR HAS TOUCHED IT. `voice` is the field this page
    // lets them edit, so a non-empty one is the closest thing to an approval we
    // actually hold — and it is a reading of real state rather than a flag we set
    // ourselves when the scan finished.
    dnaConfirmed: activeVoice?.status === 'ready' && Boolean(dna?.voice?.trim()),
    cta: defaultCta,
    productCount: entityCount ?? 0,
    brandKit: {
      primaryHex: brandKit.palette?.primary ?? null,
      secondaryHex: brandKit.palette?.secondary ?? null,
      logoPath: brandKit.logo_path ?? null,
      paletteSource: brandKit.palette_source ?? null,
    },
  })
  const summary = setupSummary(areas)
  /** ⚖️ ONE PLACE THAT KNOWS WHERE EACH ACTION GOES. A card whose button has no
   *  destination is the defect this rebuild is for, so the mapping is total and
   *  the compiler enforces it. */
  const goTo = (a: SetupArea) => goToAction(a.action)
  /** ⚖️ AND THE SAME MAPPING SERVES THE COMPLETION GAPS. They used to render as
   *  plain list rows with no handler at all — four things a creator was told to
   *  add, with no way to add any. `gapAction` names each one's destination in
   *  shared, totally, so they arrive here as actions this switch already
   *  handles. Nothing new is invented; an action with no destination is the
   *  defect this mapping was written about. */
  const goToAction = (action: SetupAction) => {
    switch (action) {
      case 'add_product': return nav('/products?add=1')
      case 'manage_products': return nav('/products')
      case 'setup_brand_kit': return setTab('brand')
      // ⚠️ THIS USED TO BE `setTab('twin')` FROM A CARD ALREADY ON THE TWIN TAB.
      // Not a broken handler — a no-op, which reads to a creator as "Twin has
      // nothing to show me". It opens what Twin actually learned now.
      // ⚠️⚠️ THE CONDITIONAL MOVED HERE FROM THE DELETED VOICE TEASER, AND IT
      // HAD TO. That teaser's button was the ONLY route to the manual DNA form
      // for a creator with nothing learned yet — `setLearnedOpen(true)` would
      // open a panel with nothing in it. Deleting the teaser without this would
      // have traded a duplicate card for a dead end, which is a worse screen
      // than the one reported.
      //
      // ⚖️ AND IT BELONGS HERE RATHER THAN IN A CARD. "One place that knows
      // where each action goes" is this switch's stated rule; a destination that
      // depends on what Twin holds is still a destination.
      case 'view_dna': return learnedTotal > 0 ? setLearnedOpen(true) : setDnaOpen(true)
      // ⚠️ IT USED TO LEAVE SETTINGS ENTIRELY. Sending somebody to onboarding to
      // change one answer means re-walking a flow they finished weeks ago, and
      // the thing they wanted to change was two chips.
      case 'edit_profile': return setProfileOpen(true)
      // ⚖️ OPENS THE EDITOR, AND ALSO ENSURES THE TAB — the action can be
      // dispatched from anywhere, so the tab is set for the cases where it is
      // not already right, and the editor is opened for the cases where it is.
      case 'edit_cta': { setTab('twin'); return setCtaOpen(true) }
    }
  }

  /** ⚖️ THE SAME TWO ANSWERS THE PIPELINE ACTUALLY BRANCHES ON. What they know
   *  decides how much a script explains; the commercial tie decides what it may
   *  claim. Both are the creator's own assertion, so editing them here carries
   *  exactly the authority it carried at onboarding — `user_answer` either way. */
  const saveProfileAnswers = async (patch: Record<string, unknown>) => {
    if (!defaultVoiceId) return
    setSavingProfile(true)
    try {
      await savePreScriptBrief(defaultVoiceId, patch)
      await loadVoice()
    } catch { setErr('Could not save that answer. Try again.') }
    finally { setSavingProfile(false) }
  }

  const saveDna = async () => {
    setSavingDna(true); setErr(null)
    try {
      await saveDNA(dna)
      await refreshProfile()
      setDnaSaved(true); setTimeout(() => setDnaSaved(false), 1800)
    } catch { setErr('Could not save your creator DNA. Try again.') } finally { setSavingDna(false) }
  }

  const togglePlatform = (p: Platform) =>
    setDna((d) => ({ ...d, platforms: d.platforms.includes(p) ? d.platforms.filter((x) => x !== p) : [...d.platforms, p] }))

  return (
    <main className="page-glow relative min-h-[100dvh] overflow-clip leading-[normal] text-cream">
      <div className="ob-aur ob-drift1 left-[-120px] top-[-160px] hidden h-[560px] w-[560px] rounded-full bg-[radial-gradient(circle,rgba(255,91,123,0.15),rgba(255,91,123,0)_65%)] [animation-duration:16s] md:block" aria-hidden="true" />
      <div className="ob-aur ob-drift2 right-[-140px] top-[300px] hidden h-[620px] w-[620px] rounded-full bg-[radial-gradient(circle,rgba(101,229,216,0.09),rgba(101,229,216,0)_65%)] [animation-duration:20s] md:block" aria-hidden="true" />
      <div className="relative mx-auto w-full max-w-[872px] pb-[max(28px,env(safe-area-inset-bottom))] md:px-14 md:py-12">
        {/* The Settings / MSettings boards: How it works, connected accounts,
            plan, account. Notify-me toggles are left out until there is a
            stored setting to read and write (see the PR's "Backend needed"). */}
        <SettingsBoard
          plan={plan}
          left={left}
          voiceLabel={activeVoice?.label ?? null}
          onSeePlans={() => setUpgradeOpen(true)}
          onDeleteAccount={privacyNoticeOn() ? () => {
            setTab('account')
            setTimeout(() => document.getElementById('privacy-notice-title')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60)
          } : null}
        />

        {err && (
          <div className="mx-4 mt-6 rounded-card border border-coral/30 bg-coral/10 px-4 py-3 text-sm text-coral md:mx-0">{err}</div>
        )}

        {/* ── MORE SETTINGS: WHAT THE BOARD HAS NO HOME FOR ─────────────────
            The old tabs (Your Twin / Logo & colours / Plan / Account) held
            features the Settings board does not draw: the Twin setup cards,
            the brand kit, plan details and add-ons, team seats and the
            privacy notice. They stay here, folded, so nothing is lost; the
            `#my-twin` / `#how-you-write` links still open the Twin part. */}
        <section aria-label="More settings" className="mx-4 mt-[22px] overflow-hidden rounded-2xl border border-white/[0.07] bg-[#111115] md:mx-0 md:mt-5">
          <h2 className="m-0 px-[14px] pb-2.5 pt-4 text-[13px] font-bold tracking-[0.08em] text-stone md:px-[18px]">MORE SETTINGS</h2>
          {([
            ['twin', 'Your Twin setup'],
            ['brand', 'Logo & colours'],
            ['plan', 'Plan'],
            ['account', 'Team & privacy'],
          ] as const).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(tab === k ? null : k)}
              aria-expanded={tab === k}
              className="app-hover-row flex min-h-11 w-full touch-manipulation items-center justify-between border-0 border-t border-solid border-white/[0.06] bg-transparent px-[14px] py-[14px] text-left font-[inherit] text-[14.5px] text-cream md:px-[18px]"
            >{label}<span aria-hidden="true" className={`text-[#6E675C] transition-transform ${tab === k ? 'rotate-90' : ''}`}>›</span></button>
          ))}
        </section>
        <div className="px-4 md:px-0">

        {/* ── THE SETUP HERO: ONE COUNT, ONE NEXT STEP ────────────────────────
            ⚖️ AND IT GETS OUT OF THE WAY WHEN THE WORK IS DONE. A permanent
            "100%!" is a demand that has stopped meaning anything, so a finished
            setup collapses to a sentence rather than a bar. */}
        {tab === 'twin' && (
        <Reveal delay={0.03}>
          <section className="mt-6 rounded-[18px] border border-white/[0.08] bg-[#131318] p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-[13px] font-bold uppercase tracking-[.12em] text-stone">Your Twin setup</p>
              <p className="font-heading text-cream">{summary.headline}</p>
            </div>
            {/* ⚠️⚠️ THE STRENGTH CARD IS NOT RENDERED HERE, AND THAT IS A REVERSAL
                WITH A REASON. It was added beside this fraction so the number
                would have evidence behind it, which was a real gap. But the same
                count then appeared TWICE — here and on the Dashboard — and one
                fact with two homes is a fact a creator reads twice and can act on
                once.
                ⚖️ THE DASHBOARD KEEPS IT BECAUSE OF WHEN SHE IS THERE. The
                Dashboard is where she is BEFORE she starts, which is the moment
                "two or three more stories and it stops sounding generic" can
                change what she does next. By Settings she has already come
                looking, so the same sentence changes nothing.
                ⚠️ AND THE COST IS REAL, NOT WAVED AWAY: this fraction loses the
                evidence that was put beside it. What replaces it is the per-area
                state on the cards below — including "N to confirm", which names
                what is waiting rather than implying a ceiling. */}
            {summary.total > 0 && summary.ready < summary.total && (
              <div className="mt-3 flex gap-1.5" aria-hidden>
                {/* ⚖️ SEGMENTS, NOT A PERCENTAGE. "3 of 4" is inspectable; a bar
                    at 74% invites the question nobody can answer. */}
                {areas.filter((a) => a.counts && a.state !== 'not_needed').map((a) => (
                  <span
                    key={a.id}
                    className={`h-1.5 flex-1 rounded-full ${
                      a.state === 'ready' ? 'bg-teal' : 'bg-white/12'}`}
                  />
                ))}
              </div>
            )}
            {summary.next ? (
              <div className="mt-5 rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <p className="text-[13px] font-bold uppercase tracking-[.12em] text-stone">Next step</p>
                <p className="mt-1.5 font-heading text-cream">{summary.next.title}</p>
                <p className="mt-1 text-sm leading-relaxed text-sand">{summary.next.detail}</p>
                <button
                  type="button"
                  onClick={() => goTo(summary.next!)}
                  className="btn-gradient mt-4 rounded-lg px-3.5 py-2 text-sm"
                >{summary.next.actionLabel} →</button>
              </div>
            ) : (
              <p className="mt-3 text-sm leading-relaxed text-sand">
                Your voice, audience, goals and commercial context are all set.
              </p>
            )}

            {/* ⚠️ EVERY CARD IS GENUINELY INTERACTIVE. The old page had panels
                that looked tappable and went nowhere, which is worse than a plain
                list: it costs somebody an attempt to find out. */}
            {/* ⚠️⚠️ THE NEXT STEP AND THE CARD GRID BOTH DREW THE SAME AREA, so
                "Content profile · Edit profile →" appeared at the top and
                "Content profile · Needs setup · Edit profile" appeared again
                below it. Reported live: the same fact twice on one screen, and
                the second copy carried a status the first did not — so the two
                did not even agree. One home per fact.
                ⚖️ THE HERO KEEPS IT AND THE GRID DROPS IT, not the other way
                round: the whole point of a next step is that it is the one thing
                to do next, and a duplicate directly beneath it is what made it
                stop reading as singular. */}
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {/* ⚖️ THE TWO EXCLUSIONS LIVE IN `panelAreas`, IN SHARED, WITH
                  THEIR REASONS AND THEIR TESTS. They were two inline filters
                  here, asserted only by a regex over this file — and that regex
                  broke twice in one afternoon, each time without naming the
                  cause. A rule worth keeping is worth testing behaviourally. */}
              {panelAreas(areas, summary.next).map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => goTo(a)}
                  className="rounded-xl border border-white/10 bg-white/[0.02] p-4 text-left transition-colors hover:border-white/20 hover:bg-white/[0.04]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-heading text-sm text-cream">{a.title}</span>
                    <StateChip state={a.state} pending={a.pending} />
                  </div>
                  <span className="mt-1.5 block text-xs leading-relaxed text-stone">{a.detail}</span>
                  <span className="mt-2.5 block text-xs text-sand underline">{a.actionLabel}</span>
                </button>
              ))}
            </div>
          </section>
        </Reveal>
        )}

        {/* ── EDIT PROFILE, WITHOUT LEAVING THE PAGE ─────────────────────────
            ⚠️ THE CARD USED TO SEND SOMEBODY TO ONBOARDING. Changing one answer
            meant re-walking a flow they finished weeks ago, to alter what is
            really two chips — so most people never changed anything, and the
            profile silently aged.
            ⚖️ ONLY THE TWO THE PIPELINE BRANCHES ON. What they know decides how
            much a script explains; the commercial tie decides what it may claim.
            The rest of onboarding is either already visible on this page or does
            not change behaviour, and a settings drawer that reprints an entire
            questionnaire is the wall of forms this rebuild exists to remove. */}
        {profileOpen && (
          <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-5" role="dialog" aria-modal>
            <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-[20px] border border-white/[0.08] bg-[#131318] p-5">
              <p className="font-heading text-cream">What Twin writes from</p>
              <p className="mt-1 text-sm leading-relaxed text-sand">
                These two change your scripts more than anything else here.
              </p>

              <p className="mt-5 text-sm text-cream">How much does your audience already know?</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {([
                  ['beginners', 'They are new to this'],
                  ['basics', 'They know the basics'],
                  ['experienced', 'They know it well'],
                  ['mixed', 'A bit of everything'],
                ] as const).map(([v, label]) => {
                  const on = profileAnswers?.audienceKnowledge === v
                  return (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={on}
                      disabled={savingProfile}
                      onClick={() => void saveProfileAnswers({ audienceKnowledge: on ? null : v })}
                      className={`rounded-full border px-3.5 py-2 text-[13px] ${
                        on ? 'border-coral/50 bg-coral/[0.08] text-cream'
                          : 'border-white/10 bg-white/[0.02] text-sand hover:border-white/20'}`}
                    >{label}</button>
                  )
                })}
              </div>

              {/* ⚠️ THE SIX COMMERCIAL-TIE CHIPS ARE GONE, AND THIS IS A REMOVAL
                  THAT ALREADY HAPPENED EVERYWHERE ELSE. Onboarding collapsed
                  them to ONE yes/no on the recorded grounds that "the kind of
                  thing, the relationship and the offer facts belong to the
                  Product Library, which asks all of it properly and behind an
                  attestation". Settings kept its copy of the old question.

                  ⚠️ AND IT WAS WORSE THAN REDUNDANT, MEASURED ON A REAL ACCOUNT.
                  A creator with TWO products, both reading Ready in the library,
                  saw this question entirely UNSELECTED — her relationships live
                  on `product_entities.relationship`, which those chips could not
                  see and never wrote. The screen asked her to re-answer, in a
                  weaker vocabulary, a thing she had already answered properly,
                  then displayed her as having said nothing.

                  ⚖️ COLLAPSED, NOT DELETED, AND THAT DISTINCTION IS THE WHOLE
                  BUILD. `commercialTies` still carries "nothing commercial" —
                  the value that SUPPRESSES product suggestions — and this panel
                  is the only place it can be changed after onboarding. Deleting
                  it outright would leave a creator who said "not right now" and
                  later started selling with no way to say so except re-walking a
                  flow she finished weeks ago, which is the exact defect the
                  comment above `edit_profile` records this page being rescued
                  from. So the FACT stays editable and only its GRANULARITY moves
                  to the authority that owns it. */}
              {/* ── WHAT THE SCAN ALREADY KNOWS, PUT TO HER HERE TOO ─────────
                  ⚠️ THE RECOGNITION SHIPPED INTO ONBOARDING AND NEVER REACHED
                  SETTINGS — the same shape as the commercial question above it,
                  pointed the other way. Onboarding's own note records the
                  measurement: 45 of 47 voices carry these facts and "the only
                  reader was the writer's prompt... it was the creator never
                  being shown the inference." A creator who finished onboarding
                  before that shipped, or who skipped it, has never seen them and
                  had nowhere to go.

                  ⚠️ AND THEY ARE NOT BLANK, WHICH IS THE POINT. Measured
                  2026-09-12: 47 of 53 voices carry an `enemy`, 47 a `pov`, 49
                  `donts`. The reported account's own stored enemy reads "Blank
                  screen paralysis and burning 5 hours trying to create social
                  posts from scratch every week." Rich, specific, read by the
                  prompt — and shown on no screen she can reach.

                  ⚖️ CONFIRMED, NEVER ASSUMED, AND QUOTED VERBATIM. A paraphrase
                  would ask her to agree to something the writer never reads.
                  Declining records nothing, because silence and refusal are
                  different and only a confirmation is an answer.

                  ⚖️ THE SAME HELPERS AND THE SAME WRITER AS ONBOARDING, not a
                  second copy of the rule. One authority, two doors. */}
              {scannedAudienceFacts(voiceProfile).map((fact) => {
                const confirmed = fact.field === 'audience_pain'
                  ? storedBrief.confirmedAudiencePain
                  : storedBrief.confirmedDreamOutcome
                const already = audienceFactConfirmed(confirmed, fact)
                return (
                  <div key={fact.field} className="mt-5 rounded-xl border border-white/10 bg-white/[0.02] p-4">
                    <p className="text-xs font-medium uppercase tracking-wide text-stone">{fact.question}</p>
                    <p className="mt-2 text-sm leading-relaxed text-cream">{fact.text}</p>
                    {already ? (
                      /* ⚖️ CONFIRMED IS A STATE SHE CAN SEE AND UNDO, not a card
                         that vanishes. Onboarding hides a confirmed fact because
                         it is a queue moving forward; this screen is where she
                         comes to CHECK things, and a fact that disappears once
                         agreed cannot be corrected later. */
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <span className="rounded-full border border-coral/40 bg-coral/[0.06] px-3 py-1.5 text-[12px] text-cream">
                          You confirmed this
                        </span>
                        <button
                          type="button"
                          disabled={savingProfile}
                          onClick={() => void saveProfileAnswers(fact.field === 'audience_pain'
                            ? { confirmedAudiencePain: null }
                            : { confirmedDreamOutcome: null })}
                          className="rounded-full px-2 py-1 text-[12px] text-stone underline underline-offset-2 hover:text-cream"
                        >Not quite</button>
                      </div>
                    ) : (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={savingProfile}
                          onClick={() => void saveProfileAnswers(fact.field === 'audience_pain'
                            ? { confirmedAudiencePain: fact.text }
                            : { confirmedDreamOutcome: fact.text })}
                          className="rounded-full border border-white/10 bg-white/[0.02] px-3.5 py-2 text-[13px] text-sand hover:border-white/20"
                        >That is right</button>
                        <button
                          type="button"
                          disabled={savingProfile}
                          onClick={() => void saveProfileAnswers(fact.field === 'audience_pain'
                            ? { confirmedAudiencePain: null }
                            : { confirmedDreamOutcome: null })}
                          className="rounded-full border border-white/10 bg-white/[0.02] px-3.5 py-2 text-[13px] text-sand hover:border-white/20"
                        >Not quite</button>
                      </div>
                    )}
                    <p className="mt-2 text-[12px] text-stone/70">Read from your own posts.</p>
                  </div>
                )
              })}

              <p className="mt-5 text-sm text-cream">Do you sell or promote anything?</p>
              <p className="mt-0.5 text-xs text-stone">
                Just so Twin knows whether to offer it. What it is, and what scripts may say
                about it, lives in your Product Library.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {([
                  ['yes', 'Yes'],
                  ['not_right_now', 'Not right now'],
                ] as const).map(([v, label]) => {
                  // ⚖️ READ BACK THROUGH `sellsAnswerOf`, so an account still
                  // holding one of the thirteen old answers reads as "yes"
                  // rather than as unanswered. Stop writing, keep reading.
                  const shown = sellsAnswerWithLibrary(profileAnswers?.commercialTies ?? null, library)
                  const on = shown.answer === v
                  return (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={on}
                      disabled={savingProfile}
                      // ⚠️ TAPPING THE CHOSEN ANSWER AGAIN CLEARS IT. An empty
                      // list is UNANSWERED and is not "nothing to sell";
                      // turning silence into a commercial statement is the
                      // error this question exists to avoid.
                      // An inferred "yes" is saved as hers on tap, not cleared.
                      onClick={() => void saveProfileAnswers({
                        commercialTies: on && !shown.fromLibrary ? [] : [...SELLS_ANSWER_TO_TIES[v]],
                      })}
                      className={`rounded-full border px-3.5 py-2 text-[13px] ${
                        on ? 'border-coral/50 bg-coral/[0.08] text-cream'
                          : 'border-white/10 bg-white/[0.02] text-sand hover:border-white/20'}`}
                    >{label}</button>
                  )
                })}
              </div>
              {sellsAnswerWithLibrary(profileAnswers?.commercialTies ?? null, library).reason && (
                <p className="mt-1.5 text-[12px] text-stone">
                  {sellsAnswerWithLibrary(profileAnswers?.commercialTies ?? null, library).reason}
                </p>
              )}
              {/* ⚖️ AND THE DOOR TO THE AUTHORITY, because the sentence above
                  names it. A question that points at another screen without a
                  way to reach it is a dead end wearing a signpost. */}
              <button
                type="button"
                onClick={() => nav('/products')}
                className="mt-2 text-xs text-sand underline underline-offset-2 hover:text-cream"
              >Open your Product Library →</button>
              <div className="mt-6 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => nav('/onboarding')}
                  className="text-xs text-sand underline"
                >Go through all the questions again</button>
                <button
                  type="button"
                  onClick={() => setProfileOpen(false)}
                  className="btn-gradient rounded-lg px-3.5 py-2 text-sm"
                >{savingProfile ? 'Saving…' : 'Done'}</button>
              </div>
            </div>
          </div>
        )}

        {/* ── MY TWIN: THE QUESTION THAT USED TO SIT UNDER THE SCRIPT ────────
            ⚠️ IT MOVED HERE, IT WAS NOT DELETED. The script screen now carries a
            line and a link (`TwinKnowledgeLink`) instead of a textarea, so the
            surface that just delivered a script no longer asks for homework. The
            asking still has to happen somewhere, and this is the place a creator
            arrives at having chosen to teach it.
            ⚖️ THE ANCHOR IS PART OF THE FEATURE, not decoration: the link points
            at `#my-twin`, and a link that lands on a page without finding what it
            named is the same broken promise as no link at all. */}
        {tab === 'twin' && (
        <Reveal delay={0.03}>
          <section id="my-twin" className="mt-5 rounded-[18px] border border-white/[0.08] bg-[#131318] p-5 scroll-mt-24">
            <p className="text-[13px] font-bold uppercase tracking-[.12em] text-stone">My Twin</p>
            <p className="mt-1.5 mb-4 text-xs text-stone">
              Questions from your own posts. Only you can answer these, and every answer goes into your scripts.
            </p>
            <MyTwinQuestions voiceId={defaultVoiceId} />
            {/* W12.2 creator type, behind VITE_CREATOR_TYPE_RULES (default off). */}
            {activeVoice?.id && voiceProfile && (
              <div className="mt-4">
                <CreatorTypePicker
                  value={voiceProfile.creator_type}
                  onChange={(t) => {
                    const next = { ...voiceProfile, creator_type: t }
                    setVoiceProfile(next)
                    void saveVoiceProfile(activeVoice.id, next).catch(() => setVoiceProfile(voiceProfile))
                  }}
                />
              </div>
            )}
            {/* THIS IS HOW YOU SOUND (plan v5.1 item L): trial user only; null for every other account. */}
            <VoiceCardPanel userId={profile?.id} />
          </section>
          {/* IDOL (owner pick 3a, 11 Dec): "Learning from @x" with remove. Designs P8/P8b, D9. */}
          <section id="role-models" className="mt-5 rounded-[18px] border border-white/[0.08] bg-[#131318] p-5 scroll-mt-24">
            <p className="text-[13px] font-bold uppercase tracking-[.12em] text-stone">Creators you want to be like</p>
            <p className="mt-1.5 mb-4 text-xs text-stone">Twin learns their style (pacing, hooks, energy), never their words.</p>
            <RoleModelsCard voiceId={defaultVoiceId} />
          </section>
        </Reveal>
        )}

        {learnedOpen && (
          <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-5" role="dialog" aria-modal>
            <div className="max-h-[80vh] w-full max-w-lg overflow-y-auto rounded-[20px] border border-white/[0.08] bg-[#131318] p-5">
              <p className="font-heading text-cream">What Twin learned about you</p>
              {(() => {
                const facts = whatTwinLearned(voiceProfile)
                if (facts.length === 0) {
                  // ⚖️ THE HONEST EMPTY STATE. A scan that produced nothing must
                  // say so rather than render seven empty rows, which is the
                  // dead card rebuilt with more pixels.
                  return (
                    <p className="mt-2 text-sm leading-relaxed text-sand" data-testid="learned-empty">
                      Nothing yet. Scan your account and Twin will read your videos.
                    </p>
                  )
                }
                const heard = heardCount(facts)
                return (
                  <>
                    {/* ⚠️ THE EVIDENCE BEFORE THE CLAIMS. 0191's rule — anything
                        read out of a thin table states its n — applies to a
                        panel about somebody's own voice more than anywhere. */}
                    <p className="mt-1 text-xs text-stone" data-testid="learned-evidence">
                      {heard > 0
                        ? `${heard} of these ${heard === 1 ? 'was' : 'were'} heard in your own videos.`
                        : 'Read from your captions.'}
                    </p>
                    <dl className="mt-4 space-y-3.5">
                      {facts.map((f) => (
                        <div key={f.field} data-testid={`learned-${f.field}`}>
                          <dt className="flex items-baseline justify-between gap-3 text-xs uppercase tracking-wide text-stone">
                            <span>
                              {f.label}
                              {BASIS_LABEL[f.basis] !== '' && (
                                <span className="ml-2 normal-case tracking-normal text-sand/70">
                                  · {BASIS_LABEL[f.basis]}
                                </span>
                              )}
                            </span>
                            {/* ⚠️ EDIT LANDS ON THE FIELD SHE WAS LOOKING AT.
                                The read view is here; the form is one tap away
                                and opens focused on this exact input. A row
                                whose Edit dropped her at the top of a form to
                                hunt for the field is the second summary this
                                whole change removes. */}
                            {editTargetOf(f) !== null && (
                              <button
                                type="button"
                                data-testid={`learned-edit-${f.field}`}
                                onClick={() => {
                                  setLearnedOpen(false)
                                  setDnaOpen(true)
                                  setFocusField(editTargetOf(f))
                                }}
                                className="shrink-0 normal-case tracking-normal text-sand underline"
                              >Edit</button>
                            )}
                          </dt>
                          <dd className="mt-1 text-sm leading-relaxed text-cream">{f.values.join(' · ')}</dd>
                        </div>
                      ))}
                    </dl>
                  </>
                )
              })()}
              <button
                type="button"
                onClick={() => setLearnedOpen(false)}
                className="btn-ghost mt-5 w-full rounded-lg px-3.5 py-2 text-sm"
              >Close</button>
            </div>
          </div>
        )}

        {tab === 'twin' && (
        <Reveal delay={0.04}>
          <ProfileStatus
            ctaSuggestion={suggestedCta(
              (voiceProfile as { recurring_ctas?: unknown[] } | null)?.recurring_ctas)}
            ctaOpen={ctaOpen}
            setCtaOpen={setCtaOpen}
            cta={defaultCta}
            ctaLoadFailed={ctaLoadFailed}
            onCtaRetry={loadVoice}
            onCtaChange={setDefaultCta}
            onCtaCommit={(v) => void saveCta(v)}
            ctaSaved={ctaSaved}
            ctaErr={ctaErr}
          />
        </Reveal>
        )}

        {/* Account */}
        {tab === 'account' && (
        <Reveal delay={0.05}>
          <section className="mt-8 rounded-[18px] border border-white/[0.08] bg-[#131318] p-5">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/5"><User className="h-4 w-4 text-amber" /></span>
              <p className="text-[13px] font-bold uppercase tracking-[.12em] text-stone">Profile</p>
            </div>
            <div className="mt-5 space-y-4">
              <div>
                <label className="eyebrow mb-1.5 block">Brand voice handle</label>
                <input
                  className="field"
                  value={activeVoice?.handle ? `@${activeVoice.handle}${activeVoice.platform ? ` · ${activeVoice.platform}` : ''}` : 'Not set yet'}
                  disabled
                />
                <p className="mt-1.5 text-[12px] text-stone">The account your voice was built from. Change it by scanning a new handle in “Refresh voice &amp; stats” below.</p>
              </div>
            </div>
          </section>
        </Reveal>

        )}

        {/* Team seats */}
        {tab === 'account' && (
        <Reveal delay={0.07}>
          <TeamSeats />
        </Reveal>
        )}

        {/* Plan */}
        {tab === 'plan' && (
        <Reveal delay={0.1}>
          <section className="mt-5 rounded-[18px] border border-white/[0.08] bg-[#131318] p-5">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/5"><Sparkles className="h-4 w-4 text-teal" /></span>
              <p className="text-[13px] font-bold uppercase tracking-[.12em] text-stone">Plan</p>
            </div>
            <div className="mt-5">
              <div className="text-[20px] font-bold text-cream">{plan.name}</div>
              <div className="mt-1 text-sm text-stone">{plan.price ? `$${plan.price}/mo` : 'Free'} · {left} remix{left === 1 ? '' : 'es'} left</div>
            </div>
            <ul className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {plan.features.map((f) => (
                <li key={f} className="flex items-start gap-2 text-sm text-sand"><Check className="mt-0.5 h-4 w-4 shrink-0 text-teal" /> {f}</li>
              ))}
            </ul>
            <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-white/8 pt-4">
              {!PAYMENTS_LIVE ? (
                <>
                  <button onClick={() => setUpgradeOpen(true)} className="btn-ghost text-sm">
                    <ArrowUpRight className="h-4 w-4" /> See plans
                  </button>
                  <span className="rounded-full border border-amber/25 bg-amber/10 px-3 py-1 text-xs font-medium text-amber">Paid plans coming soon</span>
                </>
              ) : (
                <>
                  {higherPlans.length > 0 && (
                    <button onClick={() => setUpgradeOpen(true)} className="btn-gradient text-sm">
                      <ArrowUpRight className="h-4 w-4" /> {plan.id === 'free' ? 'Upgrade plan' : 'Change plan'}
                    </button>
                  )}
                  {plan.price > 0 && (
                    <button onClick={() => upgrade(plan.id)} disabled={coBusy !== null} className="btn-ghost text-sm disabled:opacity-60">
                      {coBusy === plan.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />} Manage payment
                    </button>
                  )}
                </>
              )}
            </div>
            {coMsg && <p className="mt-2 text-xs text-sand">{coMsg}</p>}
            <p className="mt-3 text-xs text-stone">Cancel any time — cancelling keeps any credits you've already been granted.</p>
          </section>
        </Reveal>

        )}

        {/* Add-ons — expansion revenue, surfaced so growing accounts can spend more
            without changing tier. */}
        {tab === 'plan' && (
        <Reveal delay={0.12}>
          <section className="mt-5 rounded-[18px] border border-white/[0.08] bg-[#131318] p-5">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/5"><Plus className="h-4 w-4 text-amber" /></span>
              <p className="text-[13px] font-bold uppercase tracking-[.12em] text-stone">Add-ons</p>
            </div>
            <p className="mt-2 text-sm text-stone">Top up your plan as you grow — no need to switch tiers.</p>
            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {ADD_ONS.map((a) => (
                <div key={a.id} className="flex flex-col rounded-card border border-white/8 bg-white/[0.02] p-4">
                  <div className="font-heading text-sm text-cream">{a.name}</div>
                  <div className="mt-0.5 text-lg font-bold text-cream">${a.price}<span className="text-xs font-normal text-stone"> {a.unit}</span></div>
                  <p className="mt-1 flex-1 text-xs text-stone">{a.desc}</p>
                  {!PAYMENTS_LIVE ? (
                    <div className="mt-3 rounded-lg border border-amber/20 bg-amber/10 py-1.5 text-center text-[12px] font-medium text-amber">Coming soon</div>
                  ) : (
                    <button onClick={() => buyAddon(a.id)} disabled={addonBusy !== null} className="btn-ghost mt-3 text-xs disabled:opacity-60">
                      {addonBusy === a.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />} Add
                    </button>
                  )}
                </div>
              ))}
            </div>
            {addonMsg && <p className="mt-2 text-xs text-sand">{addonMsg}</p>}
          </section>
        </Reveal>

        )}

        {/* Brand kit — the creator's real colors + logo. Palette steers blueprint
            suggestions today; the rebuilt editor will consume the kit for renders. */}
        {tab === 'brand' && (
        <Reveal delay={0.13}>
          <section className="mt-5 rounded-[18px] border border-white/[0.08] bg-[#131318] p-5">
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/5"><Sparkles className="h-4 w-4 text-coral" /></span>
                <p className="text-[13px] font-bold uppercase tracking-[.12em] text-stone">Brand kit</p>
              </div>
              {kitSaved && <span className="inline-flex items-center gap-1 text-xs text-teal"><Check className="h-3.5 w-3.5" /> Saved</span>}
              {kitErr && <span className="text-xs text-coral">Couldn’t save — change it again to retry.</span>}
            </div>
            {/* ⚖️ SAYS WHAT IT ACTUALLY CHANGES. Claiming "used across your
                blueprints and videos" oversells it: the palette steers packaging
                and thumbnail direction and the editor's supported styling, and it
                changes no word of a script. Overstating what a setting does is
                how a creator concludes the whole page is decorative. */}
            <p className="mt-2 text-sm text-stone">
              Your real colours and logo. They steer packaging, thumbnails and supported
              visual styling — they do not change what your scripts say.
            </p>
            {!defaultVoiceId ? (
              <p className="mt-4 text-sm text-stone/70">Scan a brand voice first to set a brand kit.</p>
            ) : (
              <div className="mt-4 space-y-4">
                <div>
                  <label className="eyebrow mb-2 block">Your brand colors <span className="font-normal normal-case text-stone">— your real palette, in hex</span></label>
                  {/* Honest fallback: the scan tried to read the palette from the
                      creator's posts but couldn't (e.g. Instagram blocks the images).
                      We say so plainly and invite them to set the colours here, rather
                      than showing a fabricated default. */}
                  {brandKit.palette_source === 'pending' && (
                    <div className="mb-3 flex items-start gap-2 rounded-xl border border-amber/25 bg-amber/[0.06] px-3 py-2.5 text-[12px] text-sand">
                      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber" />
                      <span>We couldn’t read your brand colours from your posts automatically — Instagram often blocks that. No problem: set them by hand below, or upload your logo, and they’ll be used everywhere.</span>
                    </div>
                  )}
                  {/* ⚠️ A READING IS NOT HERS UNTIL SHE SAYS SO. An `auto` palette, or
                      one with no source at all, used to render exactly like a
                      confirmed one. It now names where it came from and asks —
                      the same explicit step every hand-set palette already took. */}
                  {paletteStanding(brandKit).state === 'unconfirmed' && (
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber/25 bg-amber/[0.06] px-3 py-2.5 text-[12px] text-sand">
                      <span>
                        {paletteStanding(brandKit).source === 'auto'
                          ? 'Twin read these colours from your posts. They are not confirmed yet.'
                          : 'These colours were filled in without a source. They are not confirmed yet.'}
                      </span>
                      <button type="button" className="rounded-full border border-amber/40 px-3 py-1 text-[12px] text-cream hover:border-amber/70"
                        onClick={() => saveKit({ ...brandKit, palette_source: 'manual' })}>
                        Yes, these are my colours
                      </button>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-5">
                    {/* ⚠️ THREE SLOTS, BECAUSE THREE ARE READ. `highlight` is
                        consumed by `brandSnapshot` and by the blueprint's
                        `paletteHex`, and Settings offered no way to set it — a
                        field with two readers and no writer, which is the same
                        asked-and-discarded defect in reverse. */}
                    {([['primary', 'Primary'], ['secondary', 'Secondary'], ['highlight', 'Highlight']] as const).map(([key, label]) => {
                      // Only show a swatch for a colour the creator has ACTUALLY set
                      // (scanned or hand-picked). Never fabricate a default hex — an
                      // unset colour showed a fake teal that looked like "a colour I
                      // don't have". Unset renders an empty "＋ Set" chip instead.
                      const set = brandKit.palette?.[key]
                      return (
                        <div key={key} className="flex flex-col items-center gap-1.5 text-[12px] text-stone">
                          {set ? (
                            <label className="cursor-pointer">
                              <input
                                key={set}
                                type="color"
                                defaultValue={set}
                                onBlur={(e) => { if (e.target.value !== set) saveKit({ ...brandKit, palette: { ...brandKit.palette, [key]: e.target.value }, palette_source: 'manual' }) }}
                                className="h-10 w-10 cursor-pointer rounded-lg border border-white/15 bg-transparent p-0"
                              />
                            </label>
                          ) : (
                            <label className="grid h-10 w-10 cursor-pointer place-items-center rounded-lg border border-dashed border-white/20 text-stone transition-colors hover:border-white/40 hover:text-cream">
                              <Plus className="h-4 w-4" />
                              <input
                                type="color"
                                defaultValue="#65E5D8"
                                onChange={(e) => saveKit({ ...brandKit, palette: { ...brandKit.palette, [key]: e.target.value }, palette_source: 'manual' })}
                                className="sr-only"
                              />
                            </label>
                          )}
                          {label}
                          {set && paletteStanding(brandKit).state === 'unconfirmed' && (
                            <span className="text-[12px] text-amber">unconfirmed</span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                  <p className="mt-1.5 text-[12px] text-stone">Not set yet? Tap ＋ to add a colour, or hit “Refresh voice &amp; stats” to read them from your posts. Primary/secondary steer background &amp; wardrobe suggestions in your blueprints.</p>
                </div>
                <div>
                  <label className="eyebrow mb-2 block">Logo <span className="font-normal normal-case text-stone">— part of your brand kit</span></label>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="btn-ghost cursor-pointer text-sm">
                      {logoBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                      {brandKit.logo_path ? 'Replace logo' : 'Upload logo'}
                      <input type="file" accept="image/png,image/jpeg" className="hidden" onChange={onLogo} disabled={logoBusy} />
                    </label>
                    {brandKit.logo_path && (
                      <>
                        <span className="inline-flex items-center gap-1 text-xs text-teal"><Check className="h-3.5 w-3.5" /> Logo set</span>
                        <button onClick={() => saveKit({ ...brandKit, logo_path: undefined })} className="text-xs text-stone hover:text-coral">Remove</button>
                      </>
                    )}
                  </div>
                  <p className="mt-1 text-[12px] text-stone">PNG with transparency works best. Max 3MB.</p>
                </div>
                <p className="text-xs text-stone">Saved with your brand — the rebuilt AI editor will apply your kit to every video automatically.</p>
              </div>
            )}
          </section>
        </Reveal>

        )}

        {/* ── YOUR VOICE: A SUMMARY, WITH THE RECORD BEHIND IT ────────────────
            ⚠️ THE FULL DNA RECORD OCCUPIED HALF A KILOMETRE OF SETTINGS. Every
            visit meant scrolling past niche, audience, vocabulary, POV, hooks and
            pacing to reach anything else — which is most of why the page read as
            a document rather than a place where things happen.
            ⚖️ NOTHING IS REMOVED, ONLY FOLDED. It is the same canonical record,
            one tap away, and the summary above it is the part a creator actually
            checks: does this sound like me? */}
        {tab === 'twin' && (
        <Reveal delay={0.15}>
          <section className="mt-5 rounded-[18px] border border-white/[0.08] bg-[#131318] p-5">
            {/* ⚠️⚠️ THE "YOUR VOICE" TEASER IS DELETED. It carried the same
                label, the same count and the SAME DESTINATION as the "Your
                voice" setup card above it — "What Twin learned" on both, both
                opening the learned panel. Counted off the live screen, her voice
                appeared twice, her products twice, her CTA three times and brand
                three times: twelve cards for six facts.
                ⚖️ ITS COMMENT ALREADY RECORDED ONE ROUND OF THIS. "A teaser that
                restates what it links to IS the second summary" — it had been
                stripped back from printing the facts to printing a count, which
                was the right direction and one step short. A count of what
                another card already offers is still a second telling.
                ⚖️ NOTHING IS ORPHANED: its empty-state route — the only way to
                the manual form when Twin has learned nothing — moved into
                `view_dna` in the destination switch above, where it is one
                decision instead of two places agreeing by coincidence.
                ⚖️ THE SECTION STAYS because it hosts the DNA edit form below. */}
            {dnaOpen && (
            <>
            <button
              type="button"
              onClick={() => setDnaOpen(false)}
              className="mb-4 text-xs text-sand underline"
            >← Back to the summary</button>
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/5"><ShieldCheck className="h-4 w-4 text-coral" /></span>
                <div>
                  <p className="text-[13px] font-bold uppercase tracking-[.12em] text-stone">Creator DNA</p>
                  {activeVoice?.handle && (
                    <p className="mt-0.5 text-xs text-stone">Active brand: <span className="text-sand">@{activeVoice.handle}</span>{activeVoice.platform ? ` · ${activeVoice.platform}` : ''}</p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={refreshVoice} disabled={refreshing} className="btn-ghost text-sm disabled:opacity-60">
                  <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} /> {refreshing ? 'Scanning…' : 'Refresh voice & stats'}
                </button>
                <button onClick={() => setLearnedOpen(true)} className="btn-ghost text-sm">
                  <Pencil className="h-3.5 w-3.5" /> What Twin learned
                </button>
              </div>
            </div>
            <p className="mt-2 text-sm text-stone">This shapes every script's voice and your gallery's default niche.</p>
            {refreshMsg && <p className="mt-2 rounded-lg bg-white/[0.04] px-3 py-2 text-xs text-sand">{refreshMsg}</p>}

            {/* ── THE READ VIEW LIVES IN THE LEARNED PANEL, NOT HERE ──────
                ⚠️⚠️ WHAT STOOD HERE WAS THE SAME FACTS A SECOND TIME. A teal
                "What we learned from your posts" card with the summary and
                vocabulary chips, then read-only rows for niche and audience —
                all of it already in the learned panel, in different words, on
                this same tab. I introduced the duplicate: the panel was a
                correct fix to a card that opened nothing, added without
                removing what it now doubled.
                ⚖️ AND THE DUPLICATE BROKE THE PROVENANCE. "Heard in your
                videos" only means something if the fact appears once; two
                copies means one carries evidence and its twin does not, which
                makes the honest one look arbitrary. So: the panel reads, this
                block edits, and each row up there lands on its own input
                below. Nothing is removed from the creator's reach — every
                value here is visible in the field that edits it. */}
            {voiceLoading ? (
              <div className="mt-5 flex items-center gap-2 text-sm text-sand"><Loader2 className="h-4 w-4 animate-spin" /> Loading your brand DNA…</div>
            ) : voiceErr ? (
              <div className="mt-5 rounded-card border border-coral/20 bg-coral/[0.05] p-4">
                <p className="text-sm text-cream">Couldn't load your brand DNA.</p>
                <p className="mt-1 text-xs text-stone">This is usually a brief connection hiccup — your DNA is safe, nothing was lost.</p>
                <button onClick={loadVoice} className="btn-ghost mt-3 text-sm"><RefreshCw className="h-3.5 w-3.5" /> Try again</button>
              </div>
            ) : (
              /* Edit form. */
              <div className="mt-5 space-y-4">
                <p className="rounded-lg bg-white/[0.04] px-3 py-2 text-xs text-sand">Your scanned niche &amp; voice are filled in below — tweak them, and add audience, product and goal so every script gets sharper.</p>
                {DNA_FIELDS.map((f) => (
                  <div key={f.key}>
                    <label className="eyebrow mb-1.5 block">{f.label}</label>
                    <input
                      className="field"
                      data-testid={`dna-input-${f.key}`}
                      // ⚖️ THE OTHER HALF OF "ONE FACT, ONE PATH". The panel row
                      // named this field; the ref callback puts the cursor in it
                      // so she never scrolls a form looking for what she tapped.
                      ref={(el) => {
                        if (el && focusField === f.key) {
                          el.focus()
                          el.scrollIntoView({ block: 'center' })
                          setFocusField(null)
                        }
                      }}
                      value={shownDna(f.key)}
                      placeholder={f.placeholder}
                      onChange={(e) => setDna((d) => ({ ...d, [f.key]: e.target.value }))}
                    />
                  </div>
                ))}
                {/* ⚠⚠ THE STRONGEST SIGNAL IN THE PROMPT, AND NOBODY HAS EVER
                    FILLED IT. `generate-blueprint` reads `voice_samples` verbatim
                    and calls it "the single strongest voice signal"; measured
                    2026-09-13, it is empty on 0 of 56 profiles and 0 of 55
                    voices. The path works end to end and the box is buried
                    inside a collapsed editor on a tab — complete feature, zero
                    rows, the same shape as the Product Library.
                    ⚖️ THE ANCHOR IS PART OF THE FIX, not decoration: a creator
                    whose videos cannot be read is told so on the Dashboard, and
                    that sentence can now point AT this box rather than at the
                    page containing it. */}
                <div id="how-you-write" className="scroll-mt-24">
                  <label className="eyebrow mb-1.5 block">How you write <span className="font-normal normal-case text-stone">— paste a few posts (optional)</span></label>
                  <textarea className="field min-h-[96px] resize-y" value={dna.voice_samples ?? ''} placeholder="Paste 2–3 of your real posts (LinkedIn, captions, a blog excerpt). We match your exact cadence." onChange={(e) => setDna((d) => ({ ...d, voice_samples: e.target.value }))} />
                </div>
                <div>
                  <label className="eyebrow mb-2 block">Platforms</label>
                  <div className="flex flex-wrap gap-2">
                    {PLATFORMS.map((p) => (
                      <button key={p} onClick={() => togglePlatform(p)} className={`chip capitalize ${dna.platforms.includes(p) ? 'border-coral/60 bg-coral/10 text-cream' : 'hover:border-white/20 hover:text-cream'}`}>
                        {dna.platforms.includes(p) && <Check className="h-3.5 w-3.5 text-coral" />} {p}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex gap-2">
                  <button onClick={async () => { await saveDna(); setDnaOpen(false) }} disabled={savingDna} className="btn-gradient text-sm">
                    {savingDna ? <Loader2 className="h-4 w-4 animate-spin" /> : dnaSaved ? <Check className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
                    {dnaSaved ? 'Saved' : 'Save'}
                  </button>
                  <button onClick={() => { setDna({ ...EMPTY_DNA, ...(profile?.dna ?? {}) }); setDnaOpen(false) }} className="btn-ghost text-sm">Cancel</button>
                </div>
              </div>
            )}
            </>
            )}
          </section>
        </Reveal>

        )}

        {/* Privacy notice, consent and deletion request: renders nothing unless VITE_PRIVACY_NOTICE=1. */}
        {tab === 'account' && <PrivacyNotice ownerId={profile?.id} />}

        </div>
      </div>

      {/* Plan-comparison upgrade modal (SaaS-style): explains each plan, then
          routes the chosen one to checkout. */}
      {upgradeOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-ink/85 p-4 backdrop-blur-sm" onClick={() => setUpgradeOpen(false)}>
          <div className="relative max-h-[88vh] w-full max-w-6xl overflow-y-auto rounded-[20px] border border-white/[0.08] bg-[#131318] p-6 sm:p-8" onClick={(e) => e.stopPropagation()}>
            <button aria-label="Close" onClick={() => setUpgradeOpen(false)} className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-lg text-stone hover:bg-white/5 hover:text-cream"><X className="h-4 w-4" /></button>
            <h2 className="font-display text-2xl tracking-tight sm:text-3xl">Choose your plan</h2>
            <p className="mt-1 text-sm text-stone">Upgrade, downgrade, or switch any time. You keep credits you've already been granted.</p>
            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {PLANS.filter((p) => !p.hidden).map((p) => {
                const current = p.id === plan.id
                const isUp = p.price > plan.price
                return (
                  <div key={p.id} className={cn('flex flex-col rounded-card border p-5', current ? 'border-teal/50 bg-teal/[0.05]' : p.id === 'professional' ? 'border-amber/40 bg-amber/[0.04]' : 'border-white/10 bg-white/[0.02]')}>
                    {p.id === 'professional' && !current && <span className="mb-2 inline-block w-fit rounded-full bg-amber/15 px-2 py-0.5 text-[12px] font-bold uppercase tracking-wider text-amber">Most popular</span>}
                    <div className="font-display text-xl text-cream">{p.name}</div>
                    <div className="mt-1 text-3xl font-bold text-cream">{p.price ? `$${p.price}` : 'Free'}<span className="text-sm font-normal text-stone">{p.price ? '/mo' : ''}</span></div>
                    <p className="mt-1 text-xs text-stone">{p.blurb}</p>
                    <ul className="mt-3 flex-1 space-y-1.5">
                      {p.features.map((f) => (
                        <li key={f} className="flex items-start gap-1.5 text-xs text-sand"><Check className="mt-0.5 h-3 w-3 shrink-0 text-teal" /> {f}</li>
                      ))}
                    </ul>
                    <div className="mt-4">
                      {current ? (
                        <div className="rounded-lg bg-white/5 py-2 text-center text-xs font-semibold text-stone">Current plan</div>
                      ) : p.price === 0 ? (
                        <div className="py-2 text-center text-xs text-stone">—</div>
                      ) : !PAYMENTS_LIVE ? (
                        <div className="rounded-lg border border-amber/20 bg-amber/10 py-2 text-center text-xs font-medium text-amber">Coming soon</div>
                      ) : (
                        <button onClick={() => upgrade(p.id)} disabled={coBusy !== null} className={cn('w-full text-sm', isUp ? 'btn-gradient' : 'btn-ghost')}>
                          {coBusy === p.id ? <Loader2 className="h-4 w-4 animate-spin" /> : isUp ? <ArrowUpRight className="h-4 w-4" /> : null}
                          {isUp ? `Upgrade to ${p.name}` : `Switch to ${p.name}`}
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
            {coMsg && <p className="mt-4 text-center text-xs text-sand">{coMsg}</p>}
          </div>
        </div>
      )}

      {/* Crypto payment panel — copyable address + amount; the plan activates once
          the on-chain payment is confirmed (admin/webhook). No bank or LLC needed. */}
      {cryptoPay && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-ink/85 p-4 backdrop-blur-sm" onClick={() => setCryptoPay(null)}>
          <div className="relative w-full max-w-md rounded-[20px] border border-white/[0.08] bg-[#131318] p-6 sm:p-7" onClick={(e) => e.stopPropagation()}>
            <button aria-label="Close" onClick={() => setCryptoPay(null)} className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-lg text-stone hover:bg-white/5 hover:text-cream"><X className="h-4 w-4" /></button>
            <h2 className="font-display text-2xl tracking-tight">Pay with crypto</h2>
            <p className="mt-1 text-sm text-stone">Send the exact amount to the address below. Your plan activates once the payment is confirmed (usually within the hour).</p>
            <div className="mt-5 space-y-3">
              <div className="flex items-center justify-between rounded-card border border-white/8 bg-white/[0.02] px-4 py-3">
                <span className="text-xs uppercase tracking-wider text-stone">Amount</span>
                <span className="font-display text-xl text-cream">${cryptoPay.amount} <span className="text-sm text-sand">{cryptoPay.asset}</span></span>
              </div>
              <div className="rounded-card border border-white/8 bg-white/[0.02] px-4 py-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs uppercase tracking-wider text-stone">{cryptoPay.asset} address</span>
                  <button
                    onClick={() => { navigator.clipboard?.writeText(cryptoPay.address).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) }, () => {}) }}
                    className="inline-flex items-center gap-1 text-xs text-amber hover:text-cream"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-teal" /> : <CreditCard className="h-3.5 w-3.5" />} {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <p className="mt-1.5 break-all font-mono text-sm text-cream">{cryptoPay.address}</p>
              </div>
              <p className="text-xs text-stone">Network: send {cryptoPay.asset} on a supported chain (e.g. TRC-20 / ERC-20). After sending, keep this window — we confirm and unlock your plan automatically.</p>
            </div>
            <button onClick={() => setCryptoPay(null)} className="btn-gradient mt-5 w-full">I've sent the payment</button>
          </div>
        </div>
      )}
    </main>
  )
}

// Team seats: invite ONE teammate (free for now) into your workspace — they see
// and work on your client voices + scripts on your remixes. More seats are paid
// (later). If you're a teammate yourself, this shows your workspace status.
const SEAT_LIMIT = 1
// Teammates are a top-tier feature only. Solo plans (free / aspiring /
// professional) manage a single voice themselves and never see invite controls.
const TEAM_PLANS = new Set(['studio', 'agency'])

function TeamSeats() {
  const { profile } = useAuth()
  const [ws, setWs] = useState<WorkspaceState | null>(null)
  const [link, setLink] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  const load = () => { getWorkspace().then(setWs).catch(() => {}) }
  useEffect(load, [])

  const invite = async () => {
    setBusy(true)
    const url = await createWorkspaceInvite()
    setBusy(false)
    if (!url) return
    setLink(url)
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1600) } catch { /* shown to copy */ }
  }
  const remove = async (memberId: string) => {
    setWs((w) => (w ? { ...w, members: w.members.filter((m) => m.member_id !== memberId) } : w))
    await removeWorkspaceMember(memberId).catch(() => {})
  }
  // A teammate can remove her own membership (0300 "wm_member_leave"); reload shows whether it stuck.
  const leave = async () => {
    if (!profile?.id || !window.confirm("Leave this shared workspace? You'll lose access to its voices and scripts.")) return
    await removeWorkspaceMember(profile.id).catch(() => {})
    load()
  }

  // A teammate in someone else's workspace — show status, no invite controls.
  // (Shown regardless of the teammate's own plan; it's just informational.)
  if (ws?.memberOf) {
    return (
      <section className="mt-5 rounded-[18px] border border-white/[0.08] bg-[#131318] p-5">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/5"><Users className="h-4 w-4 text-amber" /></span>
          <p className="text-[13px] font-bold uppercase tracking-[.12em] text-stone">Team</p>
        </div>
        <p className="mt-4 text-sm text-sand">You're a teammate in a shared workspace. You can create and edit in the workspace's brand voices — billing stays with the workspace owner.</p>
        <button onClick={leave} className="btn-ghost mt-4">Leave workspace</button>
      </section>
    )
  }

  // Owner-side invite controls are Studio/Agency only — hide the whole section
  // on solo plans (the "why is invite a teammate here on Free?" fix).
  if (!TEAM_PLANS.has(profile?.plan ?? 'free')) return null

  const used = ws?.members.length ?? 0
  const atCap = used >= SEAT_LIMIT

  return (
    <section className="mt-5 rounded-[18px] border border-white/[0.08] bg-[#131318] p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/5"><Users className="h-4 w-4 text-amber" /></span>
          <p className="text-[13px] font-bold uppercase tracking-[.12em] text-stone">Team</p>
        </div>
        <span className="text-xs text-stone">{used} / {SEAT_LIMIT} seat{SEAT_LIMIT === 1 ? '' : 's'} used</span>
      </div>
      <p className="mt-3 text-sm text-stone">
        Invite a teammate into your workspace — they work on your client voices and scripts, on your remixes. You keep billing and can remove them anytime.
      </p>

      {(ws?.members ?? []).length > 0 && (
        <div className="mt-4 space-y-2">
          {ws!.members.map((m) => (
            <div key={m.member_id} className="flex items-center justify-between rounded-xl border border-white/8 bg-white/[0.02] px-3 py-2.5">
              <span className="inline-flex items-center gap-2 text-sm text-sand"><span className="grid h-6 w-6 place-items-center rounded-full bg-teal/15 text-[12px] font-bold text-teal">{m.member_id.slice(0, 2).toUpperCase()}</span> Teammate</span>
              <button onClick={() => remove(m.member_id)} className="text-xs text-stone transition-colors hover:text-coral">Remove</button>
            </div>
          ))}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {atCap ? (
          <span className="text-xs text-stone">Seat full. <span className="text-amber">More seats are coming soon.</span></span>
        ) : (
          <button onClick={invite} disabled={busy} className="btn-ghost text-sm disabled:opacity-50">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />} {link ? 'Copy invite link' : 'Create invite link'}
          </button>
        )}
        {copied && <span className="inline-flex items-center gap-1 text-xs text-teal"><Check className="h-3.5 w-3.5" /> Copied</span>}
      </div>
      {link && (
        <div className="mt-2 flex items-center gap-2 rounded-lg border border-white/8 bg-ink/40 px-3 py-2">
          <span className="min-w-0 flex-1 truncate text-xs text-stone">{link}</span>
          <button aria-label="Copy invite link" title="Copy invite link" onClick={() => { navigator.clipboard.writeText(link).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600) }, () => {}) }} className="shrink-0 rounded text-stone hover:text-cream focus-visible:outline focus-visible:outline-2 focus-visible:outline-coral"><Copy className="h-3.5 w-3.5" /></button>
        </div>
      )}
    </section>
  )
}

/** WHAT TWIN KNOWS, SPLIT BY WHAT IT CONTROLS.
 *
 *  ⚠️ ONE PERCENTAGE AND THREE STATES, AND THE SHAPE IS THE ARGUMENT. Only the
 *  first of these changes a script; the other three change what the editor may
 *  render, what a script may claim about an offer, and what the Director Plan may
 *  ask a person to physically do. Folding them into one number is what let the
 *  old banner tell a fully-answered creator they were 70% known.
 *
 *  ⚖️ AND NOTHING HERE IS WORDED AS A DEFICIENCY. "Not set up" is a true and
 *  unembarrassing state; a percentage attached to it would imply a shortfall that
 *  costs the creator nothing.
 */
function ProfileStatus({
  cta, ctaLoadFailed, onCtaRetry, onCtaChange, onCtaCommit, ctaSaved, ctaErr,
  ctaSuggestion, ctaOpen, setCtaOpen,
}: {
  /** ⚖️ OWNED BY THE PAGE, NOT BY THIS COMPONENT. Every route to the CTA editor
   *  except this panel's own button was a no-op while the state lived here. */
  ctaOpen: boolean
  setCtaOpen: (open: boolean) => void
  /** Her own ending, read from her posts. Null for 18 of 47 accounts, whose
   *  extracted lines ask for nothing — see `suggestedCta`. */
  ctaSuggestion: ReturnType<typeof suggestedCta>
  cta: string | null
  ctaLoadFailed: boolean
  onCtaRetry: () => void
  onCtaChange: (v: string) => void
  onCtaCommit: (v: string) => void
  ctaSaved: boolean
  ctaErr: string | null
}) {
  // ⚠️ `null` IS NOT `''`, AND COLLAPSING THEM TELLS A CREATOR SOMETHING FALSE.
  // Null means the voice has not loaded yet; empty means they said they have no
  // usual ending. `(cta ?? '').trim()` made the page announce "No usual ending"
  // to somebody who has one, and offer them "Add one" — and a save from that
  // state would have overwritten the answer they already gave.
  const ctaLoaded = cta !== null
  const ctaText = (cta ?? '').trim()
  // ⚠️ THE DRAFT IS SEEDED, THE STORED VALUE IS NOT. She still has to press Save,
  // so `hasConfirmedCta` stays false until a person acts — the rule the palette
  // meter broke and this field must not.
  const [ctaDraft, setCtaDraft] = useState(ctaText || (ctaSuggestion?.text ?? ''))
  // ⚠️⚠️ SEEDED WHEN THE BOX OPENS, IN ONE PLACE, FOR EVERY ROUTE INTO IT.
  // `useState` above runs at MOUNT, and `ctaSuggestion` is null then —
  // `voiceProfile` is fetched by `loadVoice`, so her own ending arrives after
  // this component exists. The panel's own button used to paper over that by
  // re-seeding on click, which left every OTHER route (the setup card, the
  // hero's Next step) opening an empty box. Now the transition seeds it and the
  // button does not have to know.
  //
  // ⚖️ ON THE OPENING EDGE ONLY, so it never overwrites what somebody is typing.
  // Same "adjust state when a prop changes" pattern the onboarding confirm step
  // uses for the voice profile, and for the same reason: an effect would paint
  // the empty box first and correct it on a second pass.
  // ⚠️⚠️ NOTHING EVER STORED A CTA, AND THAT IS WHY THE WRITER NEVER USED ONE.
  // Measured on the audited account: `pre_script_brief.defaultCta` is null — the
  // KEY IS NOT EVEN PRESENT — across ten consecutive Product Mode runs, while
  // two CTAs sit extracted on her profile. `generate-blueprint` builds its
  // `THE CREATOR'S OWN CALL TO ACTION` line from `brief.defaultCta`, so with that
  // empty the line NEVER FIRED ONCE in ten runs.
  //
  // ⚖️ SO THIS IS NOT A COSMETIC SHORTCUT. It is the only thing on any screen
  // that turns an extracted ending into a stored one, and the writer's wording
  // rule is downstream of it. Measured across all voices: 0 of 51 have a stored
  // ending and 47 have one extracted.
  //
  // ⚖️ GATED ON THE STORE HAVING BEEN READ. Offering a suggestion before we know
  // whether something is saved is how a reading overwrites an answer; `ctaLoaded`
  // is that distinction, and a failed read keeps its retry instead.
  //
  // ⚖️ AND IT IS STILL NOT STORED WITHOUT A TAP. "That's mine" is the tap. The
  // row stays "needs setup" until she takes it, because a reading is not a
  // decision — the rule `palette_source: 'manual'` states for colours.
  const canOfferHerEnding = ctaLoaded && !ctaLoadFailed && ctaText === '' && !!ctaSuggestion
  const [wasCtaOpen, setWasCtaOpen] = useState(ctaOpen)
  if (ctaOpen !== wasCtaOpen) {
    setWasCtaOpen(ctaOpen)
    if (ctaOpen) setCtaDraft(ctaText || ctaSuggestion?.text || '')
  }
  return (
    <section className="mt-8 rounded-[18px] border border-white/[0.08] bg-[#131318] p-5">
      {/* ⚠️⚠️ THE 50% METER AND ITS FOUR ROWS ARE DELETED, NOT REWIRED. An hour
          before this commit I gave those rows working destinations, and the
          owner's ruling is better: the panel listed four things that were
          ALREADY on the cards above it, under a percentage nobody set. "What
          Twin knows about you" and "Your Twin setup" were trying to be
          different things and were not — a status list and a meter over the
          same items. Twelve cards for six facts, counted off the live screen.
          ⚖️ SO THE DESTINATIONS WENT WITH IT. `gapAction` had exactly one
          consumer and this was it; keeping a mapping whose caller has been
          deleted is the defect this repo keeps closing, so it is reverted in
          the same commit rather than left as a tidy-looking orphan.
          ⚖️ AND THE MEASUREMENT IS NOT LOST. `contentProfile`'s gaps still
          decide the voice card's state in `setupAreas`, which is where a
          creator can act on them. What is gone is the second telling. */}

      {/* ⚠️ A PERMANENTLY EDITABLE NAKED INPUT ON A SETTINGS PAGE IS NOT A
          SETTING, it is a form field somebody has to notice, decide about, and
          then wonder whether it saved. What a creator wants here is to SEE their
          answer and change it deliberately.
          ⚖️ ASKED ONCE, AND ONLY THEIR OWN WORDING IS STORED. Twin writes a CTA
          when there is none; a generated sentence never becomes their preference. */}
      <div className="mt-5 rounded-xl border border-white/10 bg-white/[0.02] p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm text-cream">What viewers should do after your videos</p>
            <p className="mt-1 truncate text-sm text-sand">
              {ctaLoadFailed
                // ⚠️ NEVER "LOADING" AFTER A FAILED READ. That sentence is a
                // claim about the future, and it was false — nothing was still
                // coming. Plain English, and it names what to do next.
                ? 'We could not load your usual ending.'
                : !ctaLoaded
                ? 'Loading your usual ending…'
                : ctaText
                ? `“${ctaText}”`
                // ⚠️ NOT AN ERROR STATE. Plenty of creators do not want every
                // video to end with an ask, and saying so plainly is the
                // difference between a choice and an omission.
                : canOfferHerEnding
                // ⚠️ MARKED AS A GUESS, IN HER OWN WORDS. Saying where it came
                // from is what makes it safe to show; unattributed it reads as
                // something she already agreed to.
                ? `“${ctaSuggestion!.text}” — from your own posts`
                : 'No usual ending — Twin writes one to fit each video.'}
            </p>
          </div>
          {/* ⚖️ RETRY, NOT A DEAD BUTTON. Editing stays closed while the stored
              answer is unread — saving from here would overwrite something we
              never saw — but a creator is given the one action that can fix it
              instead of a greyed rectangle with no explanation. */}
          {/* ⚖️ ONE TAP TO ACCEPT WHAT SHE ALREADY SAYS, AND IT COMES FIRST
              because it is the answer in nine cases out of ten. It commits the
              SUGGESTION'S own text, never `ctaDraft` — the draft is the editor's
              state and reading it here would save whatever was last typed and
              abandoned. */}
          {canOfferHerEnding && !ctaLoadFailed && (
            <button
              type="button"
              data-testid="cta-accept-suggestion"
              onClick={() => {
                onCtaChange(ctaSuggestion!.text)
                onCtaCommit(ctaSuggestion!.text)
              }}
              className="btn-gradient shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold"
            >That&rsquo;s mine</button>
          )}
          {ctaLoadFailed ? (
            <button
              type="button"
              onClick={onCtaRetry}
              className="shrink-0 rounded-lg border border-white/15 px-3 py-1.5 text-xs text-cream"
            >Try again</button>
          ) : (
          <button
            type="button"
            disabled={cta === null}
            // ⚠️⚠️ THIS LINE THREW AWAY THE PREFILL THAT #787 BUILT. `ctaDraft`
            // is initialised to `ctaText || ctaSuggestion?.text` — correctly —
            // and then this handler overwrote it with `ctaText`, which is ''
            // for every creator who has never saved an ending. 0 of 51 voices
            // had a stored ending and 47 had one extracted, so OPENING THE BOX
            // EMPTIED IT, every time, for everybody. Her real ending survived
            // only as grey placeholder text, which is not an answer and cannot
            // be saved.
            //
            // ⚖️ THE SUGGESTION IS STILL NOT A CONFIRMATION. It is offered
            // pre-typed so that Save is one tap, and Save is the creator's
            // decision — which is why the status stays "needs setup" until they
            // take it. A reading must never be stored as though they had agreed
            // to it; the same rule `palette_source: 'manual'` states for
            // colours.
            onClick={() => setCtaOpen(true)}
            className="shrink-0 rounded-lg border border-white/15 px-3 py-1.5 text-xs text-cream disabled:opacity-40"
          >{canOfferHerEnding ? 'Change it' : ctaText ? 'Edit' : 'Add one'}</button>
          )}
        </div>
        {ctaSaved && <p className="mt-2 text-xs text-teal">Saved</p>}
        {ctaErr !== null && <p className="mt-2 text-xs text-coral">{ctaErr}</p>}
      </div>

      {ctaOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-5" role="dialog" aria-modal>
          <div className="w-full max-w-md rounded-[20px] border border-white/[0.08] bg-[#131318] p-5">
            <p className="font-heading text-cream">Your usual ending</p>
            <p className="mt-1 text-sm leading-relaxed text-sand">
              What should Twin usually ask viewers to do? You can change it for any
              single video.
            </p>
            {/* ⚠️ HER SENTENCE, MARKED AS A GUESS. 0 of 51 voices had a stored
                ending and 47 had one extracted, so this box has been empty for
                every creator Twin has ever had while her real ending sat one
                field away. Saying where it came from is what makes it safe to
                show — the same rule as "we guessed this from your posts". */}
            {ctaSuggestion && ctaText === '' && (
              <p className="mt-3 text-xs leading-relaxed text-sand/80" data-testid="cta-suggestion-note">
                We took this from your own posts. Change it if it&rsquo;s wrong.
              </p>
            )}
            <input
              autoFocus
              type="text"
              value={ctaDraft}
              onChange={(e) => setCtaDraft(e.target.value)}
              placeholder={ctaSuggestion?.text ?? 'What do you usually ask viewers to do?'}
              className="mt-3 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-cream outline-none placeholder:text-stone/60 focus:border-signature"
            />
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => { onCtaChange(ctaDraft); onCtaCommit(ctaDraft); setCtaOpen(false) }}
                className="btn-gradient rounded-lg px-3.5 py-2 text-sm"
              >Save</button>
              {/* ⚖️ AN EXPLICIT "NO" IS AN ANSWER AND MUST BE STORABLE. Clearing
                  the box and leaving is ambiguous — this is not. */}
              <button
                type="button"
                onClick={() => { onCtaChange(''); onCtaCommit(''); setCtaOpen(false) }}
                className="btn-ghost rounded-lg px-3.5 py-2 text-sm"
              >I don't have a usual ending</button>
              <button
                type="button"
                onClick={() => setCtaOpen(false)}
                className="rounded-lg px-3.5 py-2 text-sm text-stone"
              >Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* ⚠️⚠️ TWO READ-ONLY STATUS LINES DELETED, BOTH PURE DUPLICATES. "Products
          you sell" restated the "What you sell" setup card — same fact, and the
          card is the one with a Manage action. "Brand Kit" was the THIRD place
          brand appeared on this page, after the setup card (removed earlier on
          this branch) and the nav tab of the same name.
          ⚖️ A STATUS LINE THAT RESTATES A CARD IS STRICTLY WORSE THAN THE CARD:
          it carries the same words with no way to act on them, so a creator
          reads the state twice and can only do something about it once.
          ⚖️ AND THE STATE IS STILL COMPUTED — JUST NOT TWICE. An earlier draft of
          this comment claimed the page's `productDnaStatus` and `brandKitStatus`
          calls "still feed setupAreas", and that was false: `setupAreas` derives
          both ITSELF from the raw answers, product count and kit it is already
          given, so the page's copies existed only for these two lines and go with
          them. The measurement survives where a creator can act on it; what is
          gone is the second telling. */}
    </section>
  )
}

/** ⚖️ FIVE STATES, FIVE WORDS A CREATOR ALREADY KNOWS. `optional` and
 *  `not_needed` read differently on purpose — one is something they could do,
 *  the other is something that does not apply to them, and collapsing either
 *  into "missing" is how a page starts nagging for work that cannot help. */
function StateChip({ state, pending }: { state: SetupState; pending?: number }) {
  // ⚠⚠ A COUNT BEATS A MOOD. "Worth a look" is true and gives her nothing to
  // decide on; "2 to confirm" says what is waiting and how much of it. This is
  // the difference between a card a creator opens and one she never does -- and
  // if she never opens it, the two sentences Twin wrote from her posts stay
  // unconfirmed forever and the writer keeps treating them as guesses.
  //
  // ⚖️ ONLY WHERE A COUNT EXISTS. `creator_dna` uses the same state with nothing
  // pending and keeps its own words, because there is no number to give her.
  if (state === 'needs_review' && typeof pending === 'number' && pending > 0) {
    return (
      <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[12px] font-medium text-amber-400">
        {pending} to confirm
      </span>
    )
  }
  const map: Record<SetupState, { label: string; cls: string }> = {
    ready: { label: 'Ready', cls: 'bg-teal/15 text-teal' },
    needs_setup: { label: 'Needs setup', cls: 'bg-amber-500/15 text-amber-400' },
    needs_review: { label: 'Worth a look', cls: 'bg-amber-500/10 text-amber-300' },
    optional: { label: 'Optional', cls: 'bg-white/8 text-stone' },
    not_needed: { label: 'Not needed', cls: 'bg-white/8 text-stone' },
  }
  const { label, cls } = map[state]
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-[12px] font-medium ${cls}`}>{label}</span>
}

/** ⚠️ `StatusLine` IS DELETED WITH ITS LAST TWO USES. It rendered "Products you
 *  sell" and "Brand Kit" as read-only state beside cards that already carried
 *  the same fact WITH an action — so a creator read the state twice and could
 *  act on it once. A component whose whole job was the second telling goes when
 *  the second telling does; leaving it would be an unused export for the symbol
 *  scan to flag.
 *  ⚖️ Its five-state vocabulary is not lost: `SetupState` in shared carries the
 *  same distinctions (`optional` vs `not_needed` — something you could do versus
 *  something that does not apply to you) and the cards render them. */


// ── THE SETTINGS BOARD (Settings.dc.html, MSettings.dc.html) ─────────────────
// Everything here is read from the real account: connections from
// `platform_connections`, waiting posts from `posts`, the plan and videos left
// from the profile, the invite code from the referral row, the time zone from
// this device (no stored one exists). Nothing shown is a placeholder.

const BOARD_ACCOUNTS: { platform: string; name: string; d: string }[] = [
  { platform: 'tiktok', name: 'TikTok', d: 'M15 3v10.5a3.5 3.5 0 1 1-3.5-3.5M15 3c.5 2.5 2.3 4 5 4' },
  { platform: 'instagram', name: 'Instagram', d: 'M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z' },
  { platform: 'youtube', name: 'YouTube', d: 'M3 8a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM10 9l5 3-5 3z' },
]

const live = (c: PlatformConnection) => c.status !== 'revoked' && c.status !== 'error'

/** The device's time zone in plain words ("Central Time"), or its IANA id. */
function deviceTimeZone(): string {
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZoneName: 'longGeneric' })
      .formatToParts(new Date()).find((p) => p.type === 'timeZoneName')?.value
    if (part && !/^GMT/.test(part)) return part
    return (Intl.DateTimeFormat().resolvedOptions().timeZone || part || '').replace(/_/g, ' ')
  } catch { return '' }
}

function SettingsBoard({ plan, left, voiceLabel, onSeePlans, onDeleteAccount }: {
  plan: (typeof PLANS)[number]
  left: number
  voiceLabel: string | null
  onSeePlans: () => void
  onDeleteAccount: (() => void) | null
}) {
  const { profile, signOut } = useAuth()
  const [conns, setConns] = useState<PlatformConnection[] | null>(null)
  const [posts, setPosts] = useState<Post[]>([])
  const [code, setCode] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [detailsOpen, setDetailsOpen] = useState(false)

  useEffect(() => {
    let alive = true
    listConnections().then((c) => { if (alive) setConns(c) }).catch(() => { if (alive) setConns([]) })
    listPosts().then((p) => { if (alive) setPosts(p) }).catch(() => {})
    getReferralCode().then((c) => { if (alive) setCode(c) }).catch(() => {})
    return () => { alive = false }
  }, [])

  const accounts = BOARD_ACCOUNTS.map((a) => {
    const c = conns?.find((x) => x.platform === a.platform && live(x)) ?? null
    const handle = c?.username ? `@${c.username.replace(/^@/, '')}` : c?.account_label ?? ''
    const waiting = posts.filter((p) => p.platform === a.platform && p.status === 'scheduled').length
    return { ...a, connected: Boolean(c), handle, waiting }
  })
  const subOf = (a: (typeof accounts)[number], full: boolean) => a.connected
    ? ['Connected', a.handle, full ? 'Twin learns from it and posts to it' : ''].filter(Boolean).join(' · ')
    : a.waiting > 0 ? `${a.waiting} ${a.waiting === 1 ? 'post' : 'posts'} waiting for this account` : 'Not connected'
  const subColor = (a: (typeof accounts)[number]) => a.connected ? 'text-teal-soft' : a.waiting > 0 ? 'text-amber-soft' : 'text-label'

  const connect = async (p: string, name: string) => {
    setBusy(p); setMsg(null)
    try {
      const r = await startConnect(p)
      if (r.url) { window.location.href = r.url; return }
      setMsg(r.unconfigured ? `One-click posting for ${name} is coming soon.` : 'Could not start the connection. Try again.')
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not connect.') }
    finally { setBusy(null) }
  }
  const disconnect = async (p: string) => {
    setBusy(p); setMsg(null)
    try { await disconnectPlatform(p); setConns((cs) => (cs ?? []).filter((c) => c.platform !== p)) }
    catch { setMsg('Could not disconnect. Try again.') }
    finally { setBusy(null) }
  }
  const toggle = (a: (typeof accounts)[number]) => (a.connected ? disconnect(a.platform) : connect(a.platform, a.name))

  const link = code ? `${window.location.origin}/auth?mode=signup&ref=${code}` : ''
  const copy = async () => {
    if (!link) return
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1600) } catch { /* clipboard blocked */ }
  }

  const videos = `${left} ${left === 1 ? 'video' : 'videos'} left`
  const fill = plan.videos > 0 ? Math.max(0, Math.min(1, left / plan.videos)) : 0
  const name = [profile?.display_name?.trim(), voiceLabel?.trim()].filter(Boolean).join(' · ')
  const tz = deviceTimeZone()
  const tour = () => window.dispatchEvent(new Event(REPLAY_TOUR_EVENT))
  const tourBox = 'flex items-center gap-[14px] rounded-2xl border border-solid border-white/[0.08] bg-[linear-gradient(110deg,rgba(255,179,71,0.08),rgba(255,91,123,0.06)_55%,rgba(101,229,216,0.06))] px-[18px] py-4 text-left font-[inherit] text-cream touch-manipulation'
  const tourIcon = (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-white/[0.06]">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM10 8l6 4-6 4z" /></svg>
    </span>
  )
  const tourText = (
    <span className="flex flex-grow flex-col gap-0.5"><b className="text-[15px]">How it works</b><span className="text-[13px] text-sand-muted">Replay the 1-minute tour of the app</span></span>
  )
  const btnClass = (connected: boolean) => cn(
    'app-hit app-chip shrink-0 cursor-pointer rounded-[9px] border border-solid font-[inherit] font-bold disabled:opacity-60',
    connected ? 'border-white/[0.12] bg-transparent text-sand-muted' : 'border-transparent bg-cream text-ink')
  const accountRows: [string, string][] = [
    ['Name', name || 'Not set yet'],
    ['Email', profile?.email ?? ''],
    ['Time zone', tz ? `${tz} · posts go out in your time` : 'Posts go out in your time'],
  ]

  return (
    <>
      {/* ── <768: MSettings ── */}
      <div className="flex flex-col md:hidden">
        <div className="pin d1 px-[14px] pt-2">
          <Link to="/brain" aria-label="Back" className="flex h-11 w-11 items-center justify-center text-cream">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
          </Link>
        </div>
        <h1 className="pin d1 mx-5 mb-0 mt-1 text-[28px] font-bold tracking-[-0.03em]">Settings</h1>
        <button type="button" onClick={tour} className={cn(tourBox, 'mx-4 mt-[18px]')}>
          {tourIcon}{tourText}<span className="text-[13.5px] text-sand-soft">→</span>
        </button>

        <span className="mx-5 mb-2 mt-[22px] text-[12px] font-bold tracking-[0.08em] text-label">CONNECTED</span>
        <section aria-label="Connected" className="pin d2 mx-4 overflow-hidden rounded-2xl border border-white/[0.07] bg-card">
          {accounts.map((a) => (
            <div key={a.platform} className="flex items-center gap-3 border-b border-white/[0.06] px-[14px] py-[13px]">
              <div className="flex flex-grow flex-col gap-0.5"><span className="text-[15px] font-semibold">{a.name}</span><span className={cn('text-[12.5px]', subColor(a))}>{conns === null ? '' : subOf(a, false)}</span></div>
              <button type="button" onClick={() => void toggle(a)} disabled={conns === null || busy !== null} className={cn(btnClass(a.connected), 'px-3 py-[7px] text-[12.5px]')}>
                {busy === a.platform ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : a.connected ? 'Disconnect' : 'Connect'}
              </button>
            </div>
          ))}
        </section>
        {msg && <p role="status" className="mx-5 mt-2 text-[13px] text-sand-soft">{msg}</p>}

        <span className="mx-5 mb-2 mt-[22px] text-[12px] font-bold tracking-[0.08em] text-label">PLAN</span>
        <button type="button" onClick={onSeePlans} className="pin d3 mx-4 flex items-center justify-between rounded-2xl border border-solid border-white/[0.07] bg-card p-[14px] text-left font-[inherit] text-cream touch-manipulation">
          <span className="flex flex-col gap-0.5"><span className="text-[15px] font-semibold">{plan.name} · {videos}</span><span className="text-[12.5px] text-label">Invite a creator, you both get 2</span></span>
          <span className="text-[13.5px] font-bold text-coral-soft">Upgrade ›</span>
        </button>

        <section aria-label="Account" className="mx-4 mt-[22px] overflow-hidden rounded-2xl border border-white/[0.07] bg-card">
          <button type="button" onClick={() => setDetailsOpen((v) => !v)} aria-expanded={detailsOpen} className="flex w-full justify-between border-0 border-b border-solid border-white/[0.06] bg-transparent p-[14px] text-left font-[inherit] text-[14.5px] text-cream touch-manipulation">
            Account details<span aria-hidden="true" className={cn('text-stone-dim transition-transform', detailsOpen && 'rotate-90')}>›</span>
          </button>
          {detailsOpen && accountRows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 border-b border-white/[0.06] p-[14px] text-[14.5px]"><span className="shrink-0 text-sand-muted">{k}</span><span className="min-w-0 break-words text-right">{v}</span></div>
          ))}
          {detailsOpen && onDeleteAccount && (
            <button type="button" onClick={onDeleteAccount} className="block w-full border-0 border-b border-solid border-white/[0.06] bg-transparent p-[14px] text-left font-[inherit] text-[14.5px] text-coral-soft touch-manipulation">Delete account</button>
          )}
          <button type="button" onClick={() => void signOut()} className="block w-full border-0 bg-transparent p-[14px] text-left font-[inherit] text-[14.5px] text-coral-soft touch-manipulation">Sign out</button>
        </section>
      </div>

      {/* ── ≥768: Settings ── */}
      <div className="hidden flex-col gap-5 md:flex">
        <div className="pin d1 flex flex-col gap-2">
          <h1 className="m-0 text-[34px] font-bold tracking-[-0.03em]">Settings</h1>
          <p className="m-0 text-[15px] text-sand-muted">Your account, connected apps and plan. How you sound lives in <Link to="/brain" className="text-coral-soft no-underline">My Twin</Link>.</p>
        </div>

        <button type="button" onClick={tour} className={cn(tourBox, 'pin d2 ob-lift w-full cursor-pointer')}>
          {tourIcon}{tourText}<span className="shrink-0 text-[13.5px] text-sand-soft">Start tour →</span>
        </button>

        <section className="pin d2 overflow-hidden rounded-2xl border border-white/[0.07] bg-card">
          <h2 className="m-0 px-[18px] pb-2.5 pt-4 text-[13px] font-bold tracking-[0.08em] text-label">CONNECTED ACCOUNTS</h2>
          {accounts.map((a) => (
            <div key={a.platform} className="flex items-center gap-[14px] border-t border-white/[0.06] px-[18px] py-[14px]">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-white/[0.06]">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={a.d} /></svg>
              </span>
              <div className="flex min-w-0 flex-grow flex-col gap-0.5"><span className="text-[15px] font-semibold">{a.name}</span><span className={cn('text-[13px]', subColor(a))}>{conns === null ? '' : subOf(a, true)}</span></div>
              <button type="button" onClick={() => void toggle(a)} disabled={conns === null || busy !== null} className={cn(btnClass(a.connected), 'px-[14px] py-2 text-[13px]')}>
                {busy === a.platform ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : a.connected ? 'Disconnect' : 'Connect'}
              </button>
            </div>
          ))}
          {msg && <p role="status" className="m-0 border-t border-white/[0.06] px-[18px] py-3 text-[13px] text-sand-soft">{msg}</p>}
        </section>

        <section className="pin d3 flex flex-col gap-3 rounded-2xl border border-white/[0.07] bg-card p-[18px]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col gap-[3px]"><span className="text-[13px] font-bold tracking-[0.08em] text-label">PLAN</span><span className="text-[18px] font-bold">{plan.name} plan · {videos}</span></div>
            <button type="button" onClick={onSeePlans} className="ob-cta ob-gbtn shrink-0 cursor-pointer rounded-[11px] border-0 px-[18px] py-2.5 font-[inherit] text-[14px] font-bold text-ink touch-manipulation">See plans</button>
          </div>
          <div className="h-1.5 rounded-[9px] bg-white/[0.07]" role="progressbar" aria-label="Videos left" aria-valuemin={0} aria-valuemax={plan.videos} aria-valuenow={Math.min(left, plan.videos)}>
            <div className="ob-gbtn app-grow h-full rounded-[9px]" style={{ width: `${fill * 100}%` }} />
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl bg-ink px-[14px] py-3">
            <span className="text-[13.5px] text-sand-soft">Invite a creator and you both get 2 free videos</span>
            <span className="flex shrink-0 items-center gap-2">
              <span className="text-[13.5px] tracking-[0.08em] text-amber-soft">{code ?? ''}</span>
              <button type="button" onClick={() => void copy()} disabled={!code} className="app-hit cursor-pointer rounded-lg border-0 bg-cream px-[11px] py-1.5 font-[inherit] text-[12.5px] font-bold text-ink disabled:opacity-50">{copied ? 'Copied' : 'Copy'}</button>
            </span>
          </div>
        </section>

        <section className="pin d5 overflow-hidden rounded-2xl border border-white/[0.07] bg-card">
          <h2 className="m-0 px-[18px] pb-2.5 pt-4 text-[13px] font-bold tracking-[0.08em] text-label">ACCOUNT</h2>
          {accountRows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 border-t border-white/[0.06] px-[18px] py-[14px] text-[14.5px]"><span className="shrink-0 text-sand-muted">{k}</span><span className="min-w-0 break-words text-right">{v}</span></div>
          ))}
          <div className="flex justify-between border-t border-white/[0.06] px-[18px] py-[14px] text-[14.5px]">
            <button type="button" onClick={() => void signOut()} className="app-hit cursor-pointer border-0 bg-transparent p-0 font-[inherit] text-[14.5px] text-sand-soft">Sign out</button>
            {onDeleteAccount && <button type="button" onClick={onDeleteAccount} className="app-hit cursor-pointer border-0 bg-transparent p-0 font-[inherit] text-[14.5px] text-coral-soft">Delete account</button>}
          </div>
        </section>
      </div>
    </>
  )
}
