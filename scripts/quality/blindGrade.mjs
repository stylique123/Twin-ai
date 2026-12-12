#!/usr/bin/env node
// THE ONE BLIND GRADER (quality thread, 10 Dec; method and calibration in
// /mnt/project-files/live38/grading-method.md). Reads a blind pack's blind.md
// (no answer key), grades every script with ONE fixed rubric on ONE model
// (gemini-2.5-pro, temperature 0), each script 3 times and averaged (one
// grading of the same script swings by up to ±1), and writes grades.json plus a
// markdown summary: average /10, postable count, the five rubric parts, and the
// average per goal. The grader never sees which writer, branch or batch made a
// script, and it is not the writer's model or prompt.
//
// Usage: node scripts/quality/blindGrade.mjs <blind.md> --out=<dir> [--samples=3] [--model=gemini-2.5-pro]
// Needs GEMINI_API_KEY. Prints the summary to stdout.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

export const RUBRIC = `You are a blind judge of short-form TALKING-HEAD video scripts (TikTok/Reels/Shorts, filmed on a phone, one person talking to camera). You do not know who wrote it.
Score how good this script is as a video worth filming and posting, from 1 to 10, the way an experienced short-form editor would.
Use these five parts, 0 to 2 points each (total 0 to 10, then report max(1,total)):
1. HOOK (first line): stops the scroll in 2 seconds with a specific, concrete promise, tension, surprise or stakes. 0 = setup or background line, or a line that describes the video; 2 = sharp and specific.
2. ONE THREAD: every line serves one topic / one story that fits the request; nothing unrelated dumped in. 0 = several unrelated facts or stories glued together.
3. PROOF / STORY: a specific, vivid real moment or result that makes it believable, told in order (setup, what happened, turn). 0 = none or only generic statements.
4. PAYOFF AND ENDING FIT THE GOAL: the middle pays off the hook (the lesson, the method, the answer) and the ending fits the goal (sell: what it is + price/offer + one clear call to action; leads: one clear next step; educate: the rule or steps and a takeaway; story/personal brand: the lesson or what changed; conversations: one question to viewers). 0 = it just stops, or ends on a bare spec line.
5. FLOW AND LENGTH: sounds like one person talking, lines connect, no fragments or garbled lines, nothing said twice; long enough to carry the idea (roughly 70-150 spoken words for 30-60 s). 0 = choppy list of disconnected sentences or under 40 words.
Also answer POSTABLE: would a creator film and post this as is (yes/no)?
Reply ONLY with JSON: {"hook":n,"thread":n,"proof":n,"payoff":n,"flow":n,"score":n,"postable":true|false,"worst":"one short sentence on the biggest problem"}`

const PARTS = ['hook', 'thread', 'proof', 'payoff', 'flow']

/** The scripts of a blind.md: id, goal, request, numbered lines, hooks. Unwritten entries are skipped. */
export function parseBlind(md) {
  const out = []
  for (const block of String(md).split(/^## /m).slice(1)) {
    const lines = block.split('\n')
    const id = lines[0].trim()
    if (!id || id.startsWith('(not written)')) continue
    const head = lines[1] ?? ''
    const goal = /\*\*Goal:\*\*\s*([^·]*)/.exec(head)?.[1]?.trim() ?? ''
    const req = /\*\*Request:\*\*\s*(.*)$/.exec(head)?.[1]?.trim() ?? ''
    const secs = /\*\*Length:\*\*\s*([^·]*)/.exec(head)?.[1]?.trim().replace(/s$/, '') || null
    const body = []
    let hooks = []
    for (const l of lines.slice(2)) {
      if (/^Hooks:/.test(l)) { hooks = l.replace(/^Hooks:\s*/, '').split(' · ').filter(Boolean); break }
      if (l.trim()) body.push(l.trim())
    }
    if (!body.length) continue
    const script = body.map((l, i) => (/^\d+\.\s/.test(l) ? l : `${i + 1}. ${l}`)).join('\n')
    out.push({ id, goal, req, secs, script, hooks })
  }
  return out
}

async function gradeOnce(s, model, key) {
  const body = `GOAL: ${s.goal}\nREQUEST: ${s.req}\nTARGET LENGTH: ${s.secs === 'same' ? 'same as the reference video' : `${s.secs ?? '?'} seconds`}\n\nSCRIPT (numbered spoken lines):\n${s.script}\n\nHOOK OPTIONS OFFERED: ${(s.hooks ?? []).join(' | ')}`
  for (let a = 0; a < 4; a++) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST', signal: AbortSignal.timeout(150000), headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: RUBRIC }] }, contents: [{ role: 'user', parts: [{ text: body }] }], generationConfig: { temperature: 0, responseMimeType: 'application/json' } }),
      })
      const j = await res.json()
      const t = j?.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text).join('') ?? ''
      const g = JSON.parse(t)
      for (const p of PARTS) g[p] = Math.max(0, Math.min(2, Number(g[p]) | 0))
      g.score = Math.max(1, PARTS.reduce((n, p) => n + g[p], 0))
      return g
    } catch { await new Promise((r) => setTimeout(r, 3000 * (a + 1))) }
  }
  return null
}

/** Average of several gradings of one script. */
export function averageGrades(gs) {
  const o = { samples: gs.map((g) => g.score), worst: gs[0]?.worst ?? '' }
  for (const p of [...PARTS, 'score']) o[p] = gs.reduce((n, g) => n + g[p], 0) / gs.length
  o.postable = gs.filter((g) => g.postable).length * 2 > gs.length
  return o
}

export function summarize(grades) {
  const avg = (xs, k) => (xs.length ? xs.reduce((n, x) => n + x[k], 0) / xs.length : 0)
  const byGoal = {}
  for (const g of grades) (byGoal[g.goal || '?'] ??= []).push(g)
  const lines = [
    `Blind grade (one rubric, ${grades[0]?.model ?? ''}, ${grades[0]?.samples?.length ?? 0} gradings per script): **${avg(grades, 'score').toFixed(2)} / 10** over ${grades.length} scripts, postable ${grades.filter((g) => g.postable).length}.`,
    '',
    `Parts (0-2 each): ${PARTS.map((p) => `${p} ${avg(grades, p).toFixed(2)}`).join(', ')}.`,
    '',
    '| goal | scripts | score | postable |',
    '|---|---|---|---|',
    ...Object.entries(byGoal).sort().map(([g, xs]) => `| ${g} | ${xs.length} | ${avg(xs, 'score').toFixed(2)} | ${xs.filter((x) => x.postable).length} |`),
  ]
  return lines.join('\n')
}

async function main() {
  const args = process.argv.slice(2)
  const file = args.find((a) => !a.startsWith('--'))
  const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=') ?? d
  const out = opt('out', null)
  const samples = Math.max(1, Number(opt('samples', '3')) | 0)
  const model = opt('model', 'gemini-2.5-pro')
  const key = process.env.GEMINI_API_KEY
  if (!file || !out) { console.error('usage: blindGrade.mjs <blind.md> --out=<dir> [--samples=3] [--model=…]'); process.exit(2) }
  if (!key) { console.error('GEMINI_API_KEY is not set'); process.exit(2) }
  const scripts = parseBlind(readFileSync(file, 'utf8'))
  const grades = []
  let i = 0
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (i < scripts.length) {
      const s = scripts[i++]
      const gs = (await Promise.all(Array.from({ length: samples }, () => gradeOnce(s, model, key)))).filter(Boolean)
      if (gs.length) grades.push({ id: s.id, goal: s.goal, model, ...averageGrades(gs) })
    }
  }))
  grades.sort((a, b) => a.id.localeCompare(b.id))
  mkdirSync(out, { recursive: true })
  writeFileSync(join(out, 'grades.json'), JSON.stringify(grades, null, 1))
  const md = summarize(grades)
  writeFileSync(join(out, 'grades.md'), md + '\n')
  console.log(md)
  if (grades.length < scripts.length) console.error(`::warning::${scripts.length - grades.length} of ${scripts.length} scripts could not be graded`)
}

if (import.meta.url === `file://${process.argv[1]}`) await main()
