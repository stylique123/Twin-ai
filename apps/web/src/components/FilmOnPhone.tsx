// LAPTOP: FILM THIS ON YOUR PHONE (owner approved 12 Dec; laptop frame D4).
// Twin is filmed on the phone, so a laptop never records: the record step shows
// a QR code that opens this same script in the phone's teleprompter. Upload
// stays open on a laptop (a video she already filmed).
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import qrcode from 'qrcode-generator'
import { ArrowLeft, Copy, Check, Upload } from 'lucide-react'

/** A laptop or desktop: a fine pointer with hover and no touch. iPads and phones keep recording. */
export function isLaptop(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  const touch = typeof navigator !== 'undefined' && (navigator.maxTouchPoints ?? 0) > 0
  return !touch && window.matchMedia('(hover: hover) and (pointer: fine)').matches
}

export function qrSvg(text: string): string {
  const q = qrcode(0, 'M')
  q.addData(text)
  q.make()
  return q.createSvgTag({ cellSize: 6, margin: 2, scalable: true })
}

export function FilmOnPhone({ genId, onBack }: { genId: string; onBack: () => void }) {
  const url = `${window.location.origin}/record/${encodeURIComponent(genId)}`
  const svg = useMemo(() => qrSvg(url), [url])
  const [copied, setCopied] = useState(false)
  const copy = () => { void navigator.clipboard?.writeText(url).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 2000) }).catch(() => {}) }
  return (
    <main data-testid="film-on-phone" className="mx-auto flex w-full max-w-[860px] flex-col px-6 pb-16 pt-6 text-cream">
      <button type="button" onClick={onBack} className="flex w-fit cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-[14px] font-semibold text-sand"><ArrowLeft size={18} />Back to your script</button>
      <div className="mt-10 grid items-center gap-12 md:grid-cols-[1fr_auto]">
        <div className="flex flex-col">
          <h1 className="m-0 text-[36px] font-extrabold leading-[1.1] tracking-[-0.03em] md:text-[44px]">Film this on your phone</h1>
          <p className="mt-3 text-[16px] leading-[1.5] text-sand">Point your phone’s camera at the code. Your script opens in the teleprompter, ready to record.</p>
          <ol className="mt-6 flex flex-col gap-3 p-0 text-[15px] text-sand-soft [list-style:none]">
            <li className="flex items-center gap-3"><span className="grid h-7 w-7 place-items-center rounded-full bg-white/[0.08] text-[13px] font-bold text-cream">1</span>Open the camera on your phone</li>
            <li className="flex items-center gap-3"><span className="grid h-7 w-7 place-items-center rounded-full bg-white/[0.08] text-[13px] font-bold text-cream">2</span>Scan the code and sign in if asked</li>
            <li className="flex items-center gap-3"><span className="grid h-7 w-7 place-items-center rounded-full bg-white/[0.08] text-[13px] font-bold text-cream">3</span>Film each scene. It shows up here when you’re done</li>
          </ol>
          <div className="mt-7 flex flex-wrap gap-3">
            <button type="button" onClick={copy} data-testid="copy-record-link"
              className="flex h-12 cursor-pointer items-center gap-2 rounded-[18px] border border-white/20 bg-transparent px-5 text-[15px] font-bold text-cream">
              {copied ? <Check size={17} className="text-teal" /> : <Copy size={17} />}{copied ? 'Link copied' : 'Copy link instead'}
            </button>
            <Link to={`/record/${encodeURIComponent(genId)}?mode=upload`} data-testid="upload-instead"
              className="flex h-12 items-center gap-2 rounded-[18px] border border-white/20 px-5 text-[15px] font-bold text-cream no-underline">
              <Upload size={17} />Already filmed it? Upload
            </Link>
          </div>
        </div>
        <div className="justify-self-center rounded-[24px] bg-cream p-4" aria-label="QR code that opens this script on your phone" role="img">
          <div className="h-[220px] w-[220px] [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
        </div>
      </div>
    </main>
  )
}
