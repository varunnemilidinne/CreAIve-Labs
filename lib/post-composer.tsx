"use client"

import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Sparkles, Loader2, X, CheckCircle2, Search, Music2, Camera, ImageIcon, Clock, CheckCheck, AlertCircle, RotateCcw } from "lucide-react"

//  Camera Modal 
function CameraModal({ accent, onCapture, onClose }: { accent: string; onCapture: (f: File) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [permError, setPermError] = useState("")
  const [facing, setFacing] = useState<"environment" | "user">("environment")
  const [capturing, setCapturing] = useState(false)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    startCamera()
    return () => { streamRef.current?.getTracks().forEach(t => t.stop()) }
  }, [facing])

  async function startCamera() {
    streamRef.current?.getTracks().forEach(t => t.stop())
    setReady(false); setPermError("")
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      })
      streamRef.current = s
      if (videoRef.current) { videoRef.current.srcObject = s; await videoRef.current.play() }
      setReady(true)
    } catch (e: any) {
      setPermError(e.name === "NotAllowedError"
        ? "Camera access was denied. Tap \"Try Again\" to re-ask, or go to your browser Settings → Camera and allow access."
        : `Camera unavailable: ${e.message}`)
    }
  }

  function capture() {
    if (!videoRef.current || !ready) return
    setCapturing(true)
    const v = videoRef.current
    const canvas = document.createElement("canvas")
    canvas.width = v.videoWidth; canvas.height = v.videoHeight
    canvas.getContext("2d")?.drawImage(v, 0, 0)
    canvas.toBlob(blob => {
      if (blob) {
        streamRef.current?.getTracks().forEach(t => t.stop())
        onCapture(new File([blob], `photo-${Date.now()}.jpg`, { type: "image/jpeg" }))
      }
      setCapturing(false)
    }, "image/jpeg", 0.92)
  }

  return (
    <div style={{ position: "fixed", inset: 0, background: "#000", zIndex: 500, display: "flex", flexDirection: "column" }}>
      {permError ? (
        <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 28, gap: 14, textAlign: "center" }}>
          <Camera size={48} color="#444" />
          <div style={{ fontSize: 15, fontWeight: 700, color: "#fff" }}>Camera Permission Required</div>
          <div style={{ fontSize: 13, color: "#888", lineHeight: 1.6 }}>{permError}</div>
          <button onClick={startCamera} style={{ marginTop: 4, background: "#fff", border: "none", borderRadius: 12, padding: "13px 32px", color: "#000", fontSize: 14, fontWeight: 800, cursor: "pointer" }}>Try Again</button>
          <button onClick={onClose} style={{ background: "#222", border: "1px solid #333", borderRadius: 12, padding: "12px 28px", color: "#aaa", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>Close</button>
        </div>
      ) : (
        <>
          <div style={{ position: "relative", flex: 1, overflow: "hidden" }}>
            <video ref={videoRef} autoPlay playsInline muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            {!ready && <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", color: "#888", fontSize: 14 }}>Initializing camera...</div>}
          </div>
          <div style={{ padding: "24px 32px 44px", display: "flex", alignItems: "center", justifyContent: "space-between", background: "rgba(0,0,0,0.85)" }}>
            <button onClick={onClose} style={{ width: 52, height: 52, borderRadius: "50%", background: "#222", border: "1px solid #444", color: "#fff", fontSize: 20, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>×</button>
            <button onClick={capture} disabled={!ready || capturing} style={{ width: 76, height: 76, borderRadius: "50%", background: capturing ? "#888" : "#fff", border: "5px solid #aaa", cursor: ready ? "pointer" : "not-allowed", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <div style={{ width: 60, height: 60, borderRadius: "50%", background: capturing ? "#aaa" : "#fff", border: "2px solid #ddd" }} />
            </button>
            <button onClick={() => setFacing(f => f === "environment" ? "user" : "environment")} style={{ width: 52, height: 52, borderRadius: "50%", background: "#222", border: "1px solid #444", color: "#fff", fontSize: 22, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>↺</button>
          </div>
        </>
      )}
    </div>
  )
}

interface Props {
  accent: string
  businessType: string
}

type Aspect = "1:1" | "4:5" | "9:16" | "16:9"

const PLATFORM_FITS: { label: string; aspect: Aspect; hint: string }[] = [
  { label: "Instagram Feed", aspect: "4:5",  hint: "Best for feed reach" },
  { label: "Story / Reels",  aspect: "9:16", hint: "Instagram & TikTok" },
  { label: "TikTok",         aspect: "9:16", hint: "Full screen vertical" },
  { label: "Facebook",       aspect: "1:1",  hint: "Square feed post" },
]

const ASPECT_RATIO: Record<Aspect, [number, number]> = {
  "1:1":  [1,  1],
  "4:5":  [4,  5],
  "9:16": [9,  16],
  "16:9": [16, 9],
}

type Platform = "instagram" | "facebook" | "tiktok"
const PLATFORMS: { id: Platform; label: string; color: string }[] = [
  { id: "instagram", label: "Instagram", color: "#e05599" },
  { id: "facebook",  label: "Facebook",  color: "#4a9edd" },
  { id: "tiktok",    label: "TikTok",    color: "#8060e0" },
]

interface PhotoItem {
  id: string
  file: File
  preview: string
  naturalW: number
  naturalH: number
  aspect: Aspect
  offsetX: number
  offsetY: number
  // filled by CropPreview, used in cropToBlob
  containerW: number
  containerH: number
  enhancedPreview?: string
  enhancedFile?: File
  enhancing?: boolean
  useEnhanced?: boolean
  fitMode?: boolean
}

interface SongResult {
  id: number
  title: string
  artist: string
  artwork: string
  preview: string
}

function uid() { return Math.random().toString(36).slice(2) }

//  Crop Preview 

function CropPreview({
  item, accent, onAspect, onOffset, onContainerSize, onToggleEnhanced, onToggleFit,
}: {
  item: PhotoItem
  accent: string
  onAspect: (a: Aspect) => void
  onOffset: (x: number, y: number) => void
  onContainerSize: (w: number, h: number) => void
  onToggleEnhanced?: (v: boolean) => void
  onToggleFit?: (v: boolean) => void
}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null)

  const [W, H] = ASPECT_RATIO[item.aspect]
  const ar = W / H

  // Measure container width after layout so height is accurate
  useLayoutEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const cw = el.clientWidth
    const ch = Math.round(cw / ar)
    onContainerSize(cw, ch)
  })

  // Image dimensions to cover the container
  const cw = item.containerW || 300
  const ch = item.containerH || Math.round(cw / ar)
  const imgAR = item.naturalW && item.naturalH ? item.naturalW / item.naturalH : ar
  let imgW: number, imgH: number
  if (imgAR > ar) { imgH = ch; imgW = Math.round(ch * imgAR) }
  else             { imgW = cw; imgH = Math.round(cw / imgAR) }

  const maxX = Math.max(0, (imgW - cw) / 2)
  const maxY = Math.max(0, (imgH - ch) / 2)
  const ox = Math.max(-maxX, Math.min(maxX, item.offsetX))
  const oy = Math.max(-maxY, Math.min(maxY, item.offsetY))

  const showEnhanced = item.useEnhanced && !!item.enhancedPreview

  function onPointerDown(e: React.PointerEvent) {
    if (showEnhanced) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { sx: e.clientX, sy: e.clientY, ox, oy }
  }
  function onPointerMove(e: React.PointerEvent) {
    if (!drag.current) return
    onOffset(
      Math.max(-maxX, Math.min(maxX, drag.current.ox + (e.clientX - drag.current.sx))),
      Math.max(-maxY, Math.min(maxY, drag.current.oy + (e.clientY - drag.current.sy))),
    )
  }
  function onPointerUp() { drag.current = null }

  return (
    <div ref={wrapRef}>
      {/* Crop frame */}
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        style={{
          width: "100%", height: ch,
          overflow: "hidden", borderRadius: 12,
          border: `1px solid ${showEnhanced ? accent + "55" : "#2a2a2a"}`,
          cursor: showEnhanced ? "default" : "grab",
          position: "relative", background: "#111",
          userSelect: "none", touchAction: "none",
        }}>
        {showEnhanced ? (
          <img src={item.enhancedPreview} alt="" draggable={false}
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", pointerEvents: "none" }} />
        ) : item.fitMode ? (
          <>
            {/* Blurred background fill */}
            <img src={item.preview} alt="" draggable={false}
              style={{ position: "absolute", inset: -8, width: "calc(100% + 16px)", height: "calc(100% + 16px)", objectFit: "cover", filter: "blur(18px) brightness(0.55) saturate(1.3)", pointerEvents: "none" }} />
            {/* Sharp full image centered — no crop */}
            <img src={item.preview} alt="" draggable={false}
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain", pointerEvents: "none" }} />
          </>
        ) : (
          <img src={item.preview} alt="" draggable={false}
            style={{
              position: "absolute", width: imgW, height: imgH, maxWidth: "none",
              left: "50%", top: "50%",
              transform: `translate(calc(-50% + ${ox}px), calc(-50% + ${oy}px))`,
              pointerEvents: "none",
            }} />
        )}

        {item.enhancing && (
          <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.72)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10, borderRadius: 12 }}>
            <Loader2 size={28} className="animate-spin" color={accent} />
            <div style={{ fontSize: 13, color: "#aaa", fontWeight: 600 }}>Enhancing with AI…</div>
          </div>
        )}

        {!showEnhanced && !item.enhancing && !item.fitMode && (
          <div style={{ position: "absolute", bottom: 8, right: 8, background: "rgba(0,0,0,0.7)", borderRadius: 6, padding: "2px 8px", fontSize: 11, color: "#aaa" }}>
            drag to reposition
          </div>
        )}
        <div style={{ position: "absolute", top: 8, left: 8, background: "rgba(0,0,0,0.7)", borderRadius: 6, padding: "2px 8px", fontSize: 11, color: "#aaa" }}>
          {item.aspect}
        </div>
        {showEnhanced && (
          <div style={{ position: "absolute", top: 8, right: 8, background: accent + "dd", borderRadius: 6, padding: "2px 8px", fontSize: 11, color: "#fff", fontWeight: 700 }}>
             Enhanced
          </div>
        )}
      </div>

      {/* Original / Enhanced toggle + Save to phone */}
      {item.enhancedPreview && !item.enhancing && onToggleEnhanced && (
        <>
          <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
            <button
              onClick={() => onToggleEnhanced(false)}
              style={{ flex: 1, padding: "8px", borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: "pointer", background: !item.useEnhanced ? "#fff" : "#111", border: `1px solid ${!item.useEnhanced ? "#fff" : "#333"}`, color: !item.useEnhanced ? "#000" : "#555" }}>
              Original
            </button>
            <button
              onClick={() => onToggleEnhanced(true)}
              style={{ flex: 1, padding: "8px", borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: "pointer", background: item.useEnhanced ? accent : "#111", border: `1px solid ${item.useEnhanced ? accent : "#333"}`, color: item.useEnhanced ? "#fff" : "#555" }}>
               Enhanced
            </button>
          </div>
          {item.useEnhanced && item.enhancedFile && (
            <button
              onClick={async () => {
                const file = item.enhancedFile!
                if (typeof navigator !== "undefined" && navigator.share) {
                  try { await navigator.share({ files: [file], title: "Enhanced Photo" }) } catch {}
                } else {
                  const a = document.createElement("a")
                  a.href = item.enhancedPreview!
                  a.download = "enhanced-photo.jpg"
                  a.click()
                }
              }}
              style={{ width: "100%", marginTop: 6, padding: "8px", borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: "pointer", background: "#111", border: "1px solid #333", color: "#aaa", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
              ↓ Save to Phone
            </button>
          )}
        </>
      )}

      {/* Crop / Fit toggle */}
      {onToggleFit && (
        <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
          <button onClick={() => onToggleFit(false)}
            style={{ flex: 1, padding: "7px", borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: "pointer", background: !item.fitMode ? accent : "#111", border: `1px solid ${!item.fitMode ? accent : "#333"}`, color: !item.fitMode ? "#fff" : "#555" }}>
            Crop
          </button>
          <button onClick={() => onToggleFit(true)}
            style={{ flex: 1, padding: "7px", borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: "pointer", background: item.fitMode ? accent : "#111", border: `1px solid ${item.fitMode ? accent : "#333"}`, color: item.fitMode ? "#fff" : "#555" }}>
            Fit (no crop)
          </button>
        </div>
      )}

      {/* Platform fit */}
      <div style={{ marginTop: 12 }}>
        <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 8 }}>
          Fit for platform
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
          {PLATFORM_FITS.map(pf => {
            const active = item.aspect === pf.aspect && pf.label !== "TikTok"
              || (item.aspect === "9:16" && (pf.label === "Story / Reels" || pf.label === "TikTok"))
            return (
              <button key={pf.label} onClick={() => onAspect(pf.aspect)}
                style={{
                  padding: "9px 10px", borderRadius: 10, cursor: "pointer", textAlign: "left",
                  background: item.aspect === pf.aspect ? accent + "18" : "#111",
                  border: `1px solid ${item.aspect === pf.aspect ? accent + "55" : "#222"}`,
                }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: item.aspect === pf.aspect ? accent : "#666" }}>
                  {pf.label}
                </div>
                <div style={{ fontSize: 10, color: "#444", marginTop: 1 }}>
                  {pf.aspect} · {pf.hint}
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

//  Crop to Blob 

async function cropToBlob(item: PhotoItem): Promise<Blob | null> {
  return new Promise(resolve => {
    const img = new Image()
    const url = URL.createObjectURL(item.file)
    img.onload = () => {
      const ar = ASPECT_RATIO[item.aspect][0] / ASPECT_RATIO[item.aspect][1]
      const cw = item.containerW || 300
      const ch = item.containerH || Math.round(cw / ar)

      const canvas = document.createElement("canvas")
      canvas.width = cw; canvas.height = ch
      const ctx = canvas.getContext("2d")!

      if (item.fitMode) {
        // Fit mode: full image visible, blurred fill for empty space
        const coverScale = Math.max(cw / img.width, ch / img.height)
        const bgW = img.width * coverScale; const bgY2 = (ch - img.height * coverScale) / 2
        ctx.filter = "blur(22px) brightness(0.55) saturate(1.2)"
        ctx.drawImage(img, (cw - bgW) / 2, bgY2, bgW, img.height * coverScale)
        ctx.filter = "none"
        const fitScale = Math.min(cw / img.width, ch / img.height)
        const fgW = img.width * fitScale; const fgH = img.height * fitScale
        ctx.drawImage(img, (cw - fgW) / 2, (ch - fgH) / 2, fgW, fgH)
      } else {
        // Crop mode: original behaviour
        const imgAR = img.width / img.height
        let rendW: number, rendH: number
        if (imgAR > ar) { rendH = ch; rendW = Math.round(ch * imgAR) }
        else             { rendW = cw; rendH = Math.round(cw / imgAR) }
        const scale = img.width / rendW
        const srcW  = Math.round(cw * scale)
        const srcH  = Math.round(ch * scale)
        const srcX  = Math.max(0, Math.min(img.width - srcW,  (img.width  - srcW)  / 2 - item.offsetX * scale))
        const srcY  = Math.max(0, Math.min(img.height - srcH, (img.height - srcH) / 2 - item.offsetY * scale))
        canvas.width = srcW; canvas.height = srcH
        ctx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, srcW, srcH)
      }

      URL.revokeObjectURL(url)
      canvas.toBlob(b => resolve(b), "image/jpeg", 0.92)
    }
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null) }
    img.src = url
  })
}

//  Music Picker 

function MusicPicker({ accent, selected, onSelect }: {
  accent: string
  selected: SongResult | null
  onSelect: (s: SongResult | null) => void
}) {
  const [query, setQuery]   = useState("")
  const [results, setResults] = useState<SongResult[]>([])
  const [loading, setLoading] = useState(false)
  const [open, setOpen]     = useState(false)
  const [playing, setPlaying] = useState<number | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const timer    = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!query.trim()) { setResults([]); return }
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(async () => {
      setLoading(true)
      const res  = await fetch(`/api/music/search?q=${encodeURIComponent(query)}`)
      const data = await res.json()
      setResults(data.results ?? [])
      setLoading(false)
    }, 400)
  }, [query])

  function playPreview(song: SongResult) {
    if (audioRef.current) { audioRef.current.pause(); audioRef.current = null }
    if (playing === song.id) { setPlaying(null); return }
    const audio = new Audio(song.preview)
    audio.play()
    audio.onended = () => setPlaying(null)
    audioRef.current = audio
    setPlaying(song.id)
  }

  function pick(song: SongResult) {
    if (audioRef.current) { audioRef.current.pause(); audioRef.current = null }
    setPlaying(null); onSelect(song); setOpen(false); setQuery(""); setResults([])
  }

  return (
    <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 14, padding: 16, marginBottom: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5 }}>5. Music</div>
        <div style={{ fontSize: 11, color: "#333" }}>song name added to caption</div>
      </div>

      {selected ? (
        <div style={{ display: "flex", alignItems: "center", gap: 10, background: "#111", borderRadius: 10, padding: "10px 12px" }}>
          <img src={selected.artwork} alt="" style={{ width: 40, height: 40, borderRadius: 6 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{selected.title}</div>
            <div style={{ fontSize: 12, color: "#555" }}>{selected.artist}</div>
          </div>
          <button onClick={() => onSelect(null)} style={{ background: "none", border: "none", color: "#555", cursor: "pointer", padding: 4 }}>
            <X size={16} />
          </button>
        </div>
      ) : (
        <button onClick={() => setOpen(o => !o)}
          style={{ width: "100%", padding: "12px", borderRadius: 10, cursor: "pointer", background: "#111", border: "1px dashed #222", color: "#555", fontSize: 13, fontWeight: 600, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
          <Music2 size={16} /> Add a song
        </button>
      )}

      {open && (
        <div style={{ marginTop: 12 }}>
          <div style={{ position: "relative", marginBottom: 10 }}>
            <Search size={14} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#444" }} />
            <input autoFocus value={query} onChange={e => setQuery(e.target.value)}
              placeholder="Search songs or artists..."
              style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px 10px 34px", color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box" }} />
            {loading && <Loader2 size={14} className="animate-spin" style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", color: "#555" }} />}
          </div>

          {results.length > 0 && (
            <div style={{ maxHeight: 260, overflowY: "auto", borderRadius: 10, border: "1px solid #1a1a1a" }}>
              {results.map((song, i) => (
                <div key={song.id} onClick={() => pick(song)}
                  style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", cursor: "pointer", borderBottom: i < results.length - 1 ? "1px solid #111" : "none", background: "#0d0d0d" }}>
                  <img src={song.artwork} alt="" style={{ width: 36, height: 36, borderRadius: 4 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: "#eee", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{song.title}</div>
                    <div style={{ fontSize: 11, color: "#555" }}>{song.artist}</div>
                  </div>
                  {song.preview && (
                    <button onClick={e => { e.stopPropagation(); playPreview(song) }}
                      style={{ background: playing === song.id ? accent + "22" : "#111", border: `1px solid ${playing === song.id ? accent + "55" : "#222"}`, borderRadius: 6, padding: "5px 10px", color: playing === song.id ? accent : "#555", fontSize: 13, cursor: "pointer" }}>
                      {playing === song.id ? "⏸" : ""}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          {query.length > 1 && !loading && results.length === 0 && (
            <div style={{ textAlign: "center", padding: "16px", color: "#444", fontSize: 13 }}>No results</div>
          )}
          <div style={{ marginTop: 8, fontSize: 11, color: "#333", lineHeight: 1.5 }}>
            Song title and artist will be appended to your caption. Add the audio track inside Instagram or TikTok before publishing.
          </div>
        </div>
      )}
    </div>
  )
}

//  Main Composer 

export default function PostComposer({ accent, businessType }: Props) {
  const [tenantId, setTenantId] = useState<string | null>(null)
  const [authToken, setAuthToken] = useState<string>("")
  const [photos, setPhotos]     = useState<PhotoItem[]>([])
  const [activeIdx, setActiveIdx] = useState(0)
  const [caption, setCaption]   = useState("")
  const [song, setSong]         = useState<SongResult | null>(null)
  const [platforms, setPlatforms] = useState<Set<Platform>>(new Set(["instagram", "facebook", "tiktok"]))
  const [connectedPlatforms, setConnectedPlatforms] = useState<{ instagram: boolean; facebook: boolean; tiktok: boolean }>({ instagram: false, facebook: false, tiktok: false })
  const [syncing, setSyncing] = useState(false)
  const [boostOpen, setBoostOpen] = useState(false)
  const [boostBudget, setBoostBudget] = useState("50")
  const [boostDuration, setBoostDuration] = useState("7days")
  const [boosting, setBoosting] = useState(false)
  const [metaPageId, setMetaPageId] = useState("")
  const [mode, setMode]         = useState<"now" | "schedule">("now")
  const [schedDate, setSchedDate] = useState("")
  const [schedTime, setSchedTime] = useState("09:00")
  const [generating, setGenerating] = useState(false)
  const [posting, setPosting]   = useState(false)
  const [result, setResult]     = useState<{ ok: boolean; msg: string } | null>(null)
  const [history, setHistory]   = useState<any[]>([])
  const [enhance, setEnhance] = useState(false)
  const [postStatus, setPostStatus] = useState("")
  const [showCamera, setShowCamera] = useState(false)
  const mobileCamRef = useRef<HTMLInputElement>(null)
  const [genOpen, setGenOpen] = useState(false)
  const [genDish, setGenDish] = useState("")
  const [genStyle, setGenStyle] = useState<"portrait" | "overhead" | "closeup" | "lifestyle">("portrait")
  const [genLoading, setGenLoading] = useState(false)
  const [genStatus, setGenStatus] = useState("")
  const [panelFile, setPanelFile] = useState<File | null>(null)
  const [panelPreview, setPanelPreview] = useState<string | null>(null)

  const isMobile = typeof window !== "undefined" && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)

  function openCamera() {
    if (isMobile) {
      mobileCamRef.current?.click()
    } else {
      setShowCamera(true)
    }
  }

  async function syncMeta() {
    setSyncing(true)
    try {
      const res = await fetch("/api/social/sync-meta", { method: "POST", headers: { Authorization: `Bearer ${authToken}` } })
      const data = await res.json()
      if (data.error) {
        setResult({ ok: false, msg: data.error })
      } else {
        setConnectedPlatforms(p => ({ ...p, facebook: data.facebook, instagram: data.instagram }))
        setResult({ ok: true, msg: `Synced! ${data.facebookPageName ? `Facebook page: ${data.facebookPageName}` : ""} ${data.instagram ? "+ Instagram" : ""}`.trim() })
      }
    } catch (e: any) { setResult({ ok: false, msg: e.message }) }
    setSyncing(false)
  }

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      const token = session?.access_token
      if (!token) return
      setAuthToken(token)
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: p } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
      const tid = p?.tenant_id
      if (!tid) return
      setTenantId(tid)
      const res = await fetch(`/api/social/schedule?tenantId=${tid}`, {
        headers: { "Authorization": `Bearer ${token}` },
      })
      setHistory((await res.json()).posts ?? [])

      async function fetchPlatforms() {
        const pfRes = await fetch("/api/restaurant/platforms", { headers: { Authorization: `Bearer ${token}` } })
        const pfData = await pfRes.json()
        setConnectedPlatforms(pfData)
      }
      async function fetchMetaPages() {
        const res = await fetch("/api/meta/pages", { headers: { Authorization: `Bearer ${token}` } })
        const data = await res.json()
        if (data.pages?.[0]) setMetaPageId(data.pages[0].id)
      }
      fetchPlatforms()
      fetchMetaPages()
    })
    const d = new Date(); d.setDate(d.getDate() + 1)
    setSchedDate(d.toISOString().split("T")[0])

    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search)
      if (params.get("connected") === "1") {
        setResult({ ok: true, msg: "Facebook & Instagram connected successfully!" })
        const url = new URL(window.location.href)
        url.searchParams.delete("connected")
        window.history.replaceState({}, "", url.toString())
        // Re-fetch so the connected state updates immediately
        supabase.auth.getSession().then(async ({ data: { session } }) => {
          if (!session?.access_token) return
          const pfRes = await fetch("/api/restaurant/platforms", { headers: { Authorization: `Bearer ${session.access_token}` } })
          setConnectedPlatforms(await pfRes.json())
        })
      } else if (params.get("tiktok_connected") === "1") {
        setResult({ ok: true, msg: "TikTok connected successfully!" })
        setConnectedPlatforms(prev => ({ ...prev, tiktok: true }))
        const url = new URL(window.location.href)
        url.searchParams.delete("tiktok_connected")
        window.history.replaceState({}, "", url.toString())
      } else if (params.get("error") === "tiktok_not_configured") {
        setResult({ ok: false, msg: "TikTok is not configured yet. Contact support." })
        const url = new URL(window.location.href)
        url.searchParams.delete("error")
        window.history.replaceState({}, "", url.toString())
      } else if (params.get("error") === "meta_denied") {
        setResult({ ok: false, msg: "Facebook login was cancelled. Please try again." })
        const url = new URL(window.location.href)
        url.searchParams.delete("error")
        window.history.replaceState({}, "", url.toString())
      } else if (params.get("error") === "token_failed") {
        setResult({ ok: false, msg: "Facebook connection failed — please try again." })
        const url = new URL(window.location.href)
        url.searchParams.delete("error")
        window.history.replaceState({}, "", url.toString())
      } else if (params.get("error") === "invalid_state") {
        setResult({ ok: false, msg: "Connection expired. Please try connecting again." })
        const url = new URL(window.location.href)
        url.searchParams.delete("error")
        window.history.replaceState({}, "", url.toString())
      }
    }
  }, [])

  function addFile(file: File) {
    if (photos.length >= 10) return
    const preview = URL.createObjectURL(file)
    const id = uid()
    // Add immediately so photo appears right away
    const item: PhotoItem = { id, file, preview, naturalW: 0, naturalH: 0, aspect: "4:5", offsetX: 0, offsetY: 0, containerW: 300, containerH: 375 }
    setPhotos(prev => [...prev, item])
    setActiveIdx(photos.length) // switch to the new photo
    // Load natural dimensions in background
    const img = new Image()
    img.onload = () => setPhotos(prev => prev.map(p => p.id === id ? { ...p, naturalW: img.naturalWidth, naturalH: img.naturalHeight } : p))
    img.src = preview
  }

  function removePhoto(i: number) {
    const p = photos[i]
    URL.revokeObjectURL(p.preview)
    if (p.enhancedPreview) URL.revokeObjectURL(p.enhancedPreview)
    setPhotos(prev => prev.filter((_, j) => j !== i))
    setActiveIdx(prev => Math.max(0, i < prev ? prev - 1 : Math.min(prev, photos.length - 2)))
  }

  function updatePhoto(id: string, patch: Partial<PhotoItem>) {
    setPhotos(prev => prev.map(p => p.id === id ? { ...p, ...patch } : p))
  }

  async function generatePhoto() {
    const sourceFile = panelFile ?? (active ? active.file : null)
    const isTransform = !!sourceFile
    if (!isTransform && !genDish.trim()) return
    setGenLoading(true)
    setGenStatus("")
    setResult(null)
    try {
      let inputImageUrl: string | undefined

      if (isTransform && tenantId) {
        setGenStatus("Reading your photo…")
        let blob: Blob | null
        if (panelFile) {
          blob = panelFile
        } else {
          blob = await cropToBlob(active!)
        }
        if (blob) {
          const form = new FormData()
          form.append("file", new File([blob], "photo.jpg", { type: "image/jpeg" }))
          form.append("tenantId", tenantId)
          const upRes = await fetch("/api/social/upload", {
            method: "POST", body: form,
            headers: authToken ? { "Authorization": `Bearer ${authToken}` } : undefined,
          })
          const upData = await upRes.json()
          if (upData.url) inputImageUrl = upData.url
        }
      }

      setGenStatus("Generating…")
      const res = await fetch("/api/restaurant/generate-photo", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dish: genDish, style: genStyle, imageUrl: inputImageUrl }),
      })
      const data = await res.json()
      if (!data.url) throw new Error(data.error ?? "Generation failed")
      const imgRes = await fetch(data.url)
      const imgBlob = await imgRes.blob()
      const file = new File([imgBlob], `generated-${Date.now()}.jpg`, { type: "image/jpeg" })
      addFile(file)
      setGenOpen(false)
      setGenDish("")
      if (panelPreview) URL.revokeObjectURL(panelPreview)
      setPanelFile(null)
      setPanelPreview(null)
    } catch (e: any) {
      setResult({ ok: false, msg: e.message ?? "Photo generation failed" })
    } finally { setGenLoading(false); setGenStatus("") }
  }

  async function enhanceActivePhoto(item: PhotoItem) {
    if (!tenantId) return
    updatePhoto(item.id, { enhancing: true, enhancedPreview: undefined, enhancedFile: undefined, useEnhanced: false })
    try {
      const blob = await cropToBlob(item)
      if (!blob) throw new Error("Crop failed")
      const form = new FormData()
      form.append("file", new File([blob], "photo.jpg", { type: "image/jpeg" }))
      form.append("tenantId", tenantId)
      const upRes = await fetch("/api/social/upload", {
        method: "POST", body: form,
        headers: authToken ? { "Authorization": `Bearer ${authToken}` } : undefined,
      })
      const upData = await upRes.json()
      if (!upData.url) throw new Error(upData.error ?? "Upload failed")
      const enhRes = await fetch("/api/restaurant/enhance-photo", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageUrl: upData.url }),
      })
      if (!enhRes.ok) {
        const errData = await enhRes.json().catch(() => ({}))
        throw new Error(errData.error ?? "Enhance failed")
      }
      const enhBlob = await enhRes.blob()
      const enhFile = new File([enhBlob], "enhanced.jpg", { type: "image/jpeg" })
      const enhPreview = URL.createObjectURL(enhBlob)
      updatePhoto(item.id, { enhancing: false, enhancedPreview: enhPreview, enhancedFile: enhFile, useEnhanced: true })
    } catch (e: any) {
      updatePhoto(item.id, { enhancing: false })
      setEnhance(false)
      setResult({ ok: false, msg: `Enhance failed: ${e.message}` })
    }
  }

  async function generateCaption() {
    if (!photos.length) return
    setGenerating(true)
    setResult(null)
    try {
      async function resizeToBase64(file: File): Promise<string> {
        return new Promise((resolve, reject) => {
          const img = new Image()
          const url = URL.createObjectURL(file)
          img.onload = () => {
            const MAX = 1024
            const scale = Math.min(1, MAX / Math.max(img.width, img.height))
            const canvas = document.createElement("canvas")
            canvas.width = Math.round(img.width * scale)
            canvas.height = Math.round(img.height * scale)
            canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height)
            URL.revokeObjectURL(url)
            resolve(canvas.toDataURL("image/jpeg", 0.85).split(",")[1])
          }
          img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Image load failed")) }
          img.src = url
        })
      }

      // Send up to 4 photos so AI sees the full post context
      const subset = photos.slice(0, 4)
      const images = await Promise.all(subset.map(p => resizeToBase64(p.file)))

      const res = await fetch(`/api/${businessType}/generate-caption`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ images, mediaType: "image/jpeg" }),
      })
      const data = await res.json()
      if (data.caption) {
        setCaption(data.caption)
      } else {
        setResult({ ok: false, msg: data.error ?? "Caption generation failed — please try again." })
      }
    } catch (e: any) {
      setResult({ ok: false, msg: e.message ?? "Caption generation failed." })
    } finally { setGenerating(false) }
  }

  async function handlePost() {
    if (!tenantId || !photos.length || !caption.trim() || !platforms.size) return
    setPosting(true); setResult(null)

    const urls: string[] = []
    for (const item of photos) {
      try {
        setPostStatus("Uploading photo…")
        const uploadFile = item.useEnhanced && item.enhancedFile
          ? item.enhancedFile
          : await cropToBlob(item).then(b => b ? new File([b], "photo.jpg", { type: "image/jpeg" }) : null)
        if (!uploadFile) continue
        const form = new FormData()
        form.append("file", uploadFile)
        form.append("tenantId", tenantId)
        const res = await fetch("/api/social/upload", { method: "POST", body: form, headers: authToken ? { "Authorization": `Bearer ${authToken}` } : undefined })
        const data = await res.json()
        if (!data.url) { setResult({ ok: false, msg: data.error ?? "Upload failed" }); continue }
        urls.push(data.url)
      } catch { continue }
    }

    if (!urls.length) {
      setResult({ ok: false, msg: "Photo upload failed — check your internet connection and try again." })
      setPosting(false); setPostStatus(""); return
    }
    setPostStatus("Posting…")

    const finalCaption = caption.trim() + (song ? `\n\n${song.title} — ${song.artist}` : "")

    if (mode === "schedule") {
      const res = await fetch("/api/social/schedule", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId, photoUrls: urls, caption: finalCaption, platforms: Array.from(platforms), scheduledAt: new Date(`${schedDate}T${schedTime}:00`).toISOString() }),
      })
      const data = await res.json()
      if (data.error) { setResult({ ok: false, msg: data.error }) }
      else { setResult({ ok: true, msg: "Scheduled! Push notification when it goes live." }); setHistory(p => [data.post, ...p]); reset() }
    } else {
      const posted: string[] = []
      const errors: string[] = []
      await Promise.all(Array.from(platforms).map(async platform => {
        try {
          const res = await fetch("/api/social/post", {
            method: "POST",
            headers: { "Content-Type": "application/json", ...(authToken ? { "Authorization": `Bearer ${authToken}` } : {}) },
            body: JSON.stringify({ platform, imageUrl: urls[0], caption: finalCaption }),
          })
          const data = await res.json()
          if (!data.error) posted.push(platform)
          else errors.push(`${platform[0].toUpperCase() + platform.slice(1)}: ${data.error}`)
        } catch (e: any) { errors.push(`${platform}: ${e.message}`) }
      }))
      const names = posted.map(p => p[0].toUpperCase() + p.slice(1)).join(" & ")
      const postMsg = posted.length > 0
        ? `Live on ${names} `
        : errors[0] ?? "Post failed — check your social media credentials in Vercel env vars."

      if (boostOpen && posted.length > 0 && urls.length > 0) {
        setPostStatus("Launching campaign…")
        setBoosting(true)
        try {
          const daysMap: Record<string, number> = { "7days": 7, "14days": 14, "month": 30 }
          const days = daysMap[boostDuration] ?? 7
          const now2 = new Date()
          const campBody: any = {
            name: `${finalCaption.slice(0, 50)} — Boosted Post`,
            objective: "OUTCOME_AWARENESS",
            dailyBudget: parseFloat(boostBudget) / days,
            startTime: now2.toISOString(),
            stopTime: new Date(now2.getTime() + days * 86400000).toISOString(),
            status: "ACTIVE",
            platform: "both",
          }
          if (metaPageId) campBody.adCreative = { pageId: metaPageId, message: finalCaption, imageUrl: urls[0] }
          const campRes = await fetch("/api/meta/campaigns", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
            body: JSON.stringify(campBody),
          })
          const campData = await campRes.json()
          setResult({ ok: true, msg: campData.error ? `${postMsg} · Campaign error: ${campData.error}` : `${postMsg} + Campaign launched!` })
        } catch (e: any) {
          setResult({ ok: true, msg: `${postMsg} · Campaign error: ${e.message}` })
        }
        setBoosting(false)
      } else {
        setResult({ ok: posted.length > 0, msg: postMsg })
      }
      if (posted.length > 0) reset()
    }
    setPosting(false); setPostStatus("")
  }

  function reset() {
    photos.forEach(p => {
      URL.revokeObjectURL(p.preview)
      if (p.enhancedPreview) URL.revokeObjectURL(p.enhancedPreview)
    })
    setPhotos([]); setCaption(""); setActiveIdx(0); setSong(null); setEnhance(false)
  }

  const active  = photos[activeIdx]
  const canPost = !!tenantId && photos.length > 0 && caption.trim().length > 0 && platforms.size > 0

  return (
    <div style={{ padding: "16px 0" }}>

      <div style={{ marginBottom: 24 }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div>
            <h1 style={{ fontSize: 22, fontWeight: 900, margin: "0 0 4px", color: "#fff" }}>Content Studio</h1>
            <p style={{ color: "#555", fontSize: 13, margin: 0 }}>Create, crop, caption, and publish to all platforms in one workflow.</p>
          </div>
        </div>
        {/* Platform Connections */}
        <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 14, padding: 16, marginTop: 20, marginBottom: 12 }}>
          <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 14 }}>Platform Connections</div>

          {/* Instagram + Facebook — one OAuth login connects both */}
          {(connectedPlatforms.instagram || connectedPlatforms.facebook) ? (<>
            {/* Instagram connected row */}
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, background: "#0d0d0d", borderRadius: 10, padding: "12px 14px", border: `1px solid ${connectedPlatforms.instagram ? "#50c8a022" : "#1a1a1a"}` }}>
              <div style={{ width: 8, height: 8, borderRadius: "50%", background: connectedPlatforms.instagram ? "#50c8a0" : "#f59e0b", flexShrink: 0 }} />
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: connectedPlatforms.instagram ? "#e05599" : "#666" }}>Instagram</div>
                <div style={{ fontSize: 11, color: connectedPlatforms.instagram ? "#50c8a0" : "#888", marginTop: 1 }}>{connectedPlatforms.instagram ? "Connected — ready to post" : "Link Instagram Business to your Facebook Page, then reconnect"}</div>
              </div>
              {connectedPlatforms.instagram ? (
                <button onClick={async () => {
                  await fetch("/api/social/disconnect", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` }, body: JSON.stringify({ platform: "instagram" }) })
                  setConnectedPlatforms(p => ({ ...p, instagram: false }))
                }} style={{ padding: "5px 12px", borderRadius: 7, background: "transparent", border: "1px solid #333", color: "#555", fontSize: 11, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>
                  Disconnect
                </button>
              ) : (
                <a href="https://business.facebook.com/settings/instagram-accounts" target="_blank" rel="noreferrer"
                  style={{ padding: "5px 12px", borderRadius: 7, background: "transparent", border: "1px solid #e0559944", color: "#e05599", fontSize: 11, fontWeight: 700, textDecoration: "none", whiteSpace: "nowrap" }}>
                  Link Instagram
                </a>
              )}
            </div>
            {/* Facebook connected row */}
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12, background: "#0d0d0d", borderRadius: 10, padding: "12px 14px", border: `1px solid ${connectedPlatforms.facebook ? "#50c8a022" : "#1a1a1a"}` }}>
              <div style={{ width: 8, height: 8, borderRadius: "50%", background: connectedPlatforms.facebook ? "#50c8a0" : "#f59e0b", flexShrink: 0 }} />
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: connectedPlatforms.facebook ? "#4a9edd" : "#666" }}>Facebook</div>
                <div style={{ fontSize: 11, color: connectedPlatforms.facebook ? "#50c8a0" : "#888", marginTop: 1 }}>{connectedPlatforms.facebook ? "Connected — ready to post" : "Page not found on this account"}</div>
              </div>
              {connectedPlatforms.facebook && (
                <button onClick={async () => {
                  await fetch("/api/social/disconnect", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` }, body: JSON.stringify({ platform: "facebook" }) })
                  setConnectedPlatforms(p => ({ ...p, facebook: false }))
                }} style={{ padding: "5px 12px", borderRadius: 7, background: "transparent", border: "1px solid #333", color: "#555", fontSize: 11, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>
                  Disconnect
                </button>
              )}
            </div>
          </>) : (
            /* Not connected — 3-step setup guide */
            <div style={{ marginBottom: 12, background: "#0d0d0d", borderRadius: 12, padding: "16px", border: "1px solid #1a1a1a" }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: "#fff", marginBottom: 4 }}>Connect Instagram & Facebook</div>
              <div style={{ fontSize: 11, color: "#555", marginBottom: 16 }}>3 quick steps — takes about 5 minutes the first time</div>

              {/* Step 1 */}
              <div style={{ display: "flex", gap: 12, marginBottom: 14, alignItems: "flex-start" }}>
                <div style={{ width: 24, height: 24, borderRadius: "50%", background: "#1a1a1a", border: "1px solid #333", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 800, color: "#e05599", flexShrink: 0 }}>1</div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#ddd" }}>Switch Instagram to a Business account</div>
                  <div style={{ fontSize: 11, color: "#555", marginTop: 2, lineHeight: 1.5 }}>Open Instagram → Profile → Settings → Account type → Switch to Professional Account → Business</div>
                  <a href="https://www.instagram.com/accounts/convert_to_professional_account/" target="_blank" rel="noreferrer"
                    style={{ display: "inline-block", marginTop: 6, fontSize: 11, color: "#e05599", fontWeight: 700, textDecoration: "none" }}>
                    Open Instagram Settings →
                  </a>
                </div>
              </div>

              {/* Step 2 */}
              <div style={{ display: "flex", gap: 12, marginBottom: 14, alignItems: "flex-start" }}>
                <div style={{ width: 24, height: 24, borderRadius: "50%", background: "#1a1a1a", border: "1px solid #333", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 800, color: "#4a9edd", flexShrink: 0 }}>2</div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#ddd" }}>Create a Facebook Page for your business</div>
                  <div style={{ fontSize: 11, color: "#555", marginTop: 2, lineHeight: 1.5 }}>Free and takes 2 minutes. Use your restaurant name as the Page name.</div>
                  <a href="https://www.facebook.com/pages/create" target="_blank" rel="noreferrer"
                    style={{ display: "inline-block", marginTop: 6, fontSize: 11, color: "#4a9edd", fontWeight: 700, textDecoration: "none" }}>
                    Create Facebook Page →
                  </a>
                </div>
              </div>

              {/* Step 3 */}
              <div style={{ display: "flex", gap: 12, marginBottom: 16, alignItems: "flex-start" }}>
                <div style={{ width: 24, height: 24, borderRadius: "50%", background: "#1877f2", border: "none", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 800, color: "#fff", flexShrink: 0 }}>3</div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#ddd" }}>Connect with Facebook</div>
                  <div style={{ fontSize: 11, color: "#555", marginTop: 2, lineHeight: 1.5 }}>Log in once — connects both Instagram and Facebook automatically.</div>
                </div>
              </div>

              {tenantId && (
                <a href={`/api/meta/connect?tenantId=${tenantId}`}
                  style={{ display: "block", textAlign: "center", padding: "12px", borderRadius: 10, background: "#1877f2", color: "#fff", fontSize: 13, fontWeight: 800, textDecoration: "none" }}>
                  Connect with Facebook →
                </a>
              )}
              <div style={{ textAlign: "center", marginTop: 8, fontSize: 10, color: "#333" }}>Already set up? Just tap Connect above</div>
            </div>
          )}

          {/* TikTok */}
          {(() => {
            const connected = connectedPlatforms.tiktok
            return (
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4, background: "#0d0d0d", borderRadius: 10, padding: "12px 14px", border: `1px solid ${connected ? "#50c8a022" : "#1a1a1a"}` }}>
                <div style={{ width: 8, height: 8, borderRadius: "50%", background: connected ? "#50c8a0" : "#f59e0b", flexShrink: 0 }} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: connected ? "#8060e0" : "#666" }}>TikTok</div>
                  <div style={{ fontSize: 11, color: connected ? "#50c8a0" : "#555", marginTop: 1 }}>{connected ? "Connected — ready to post" : "Login with TikTok account"}</div>
                </div>
                {connected ? (
                  <button onClick={async () => {
                    await fetch("/api/social/disconnect", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` }, body: JSON.stringify({ platform: "tiktok" }) })
                    setConnectedPlatforms(p => ({ ...p, tiktok: false }))
                  }} style={{ padding: "5px 12px", borderRadius: 7, background: "transparent", border: "1px solid #333", color: "#555", fontSize: 11, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>
                    Disconnect
                  </button>
                ) : tenantId ? (
                  <button onClick={async () => {
                    const res = await fetch("/api/tiktok/connect", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` } })
                    const data = await res.json()
                    if (data.url) window.location.href = data.url
                  }}
                    style={{ padding: "7px 14px", borderRadius: 8, background: "#8060e018", border: "1px solid #8060e055", color: "#8060e0", fontSize: 12, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>
                    Connect
                  </button>
                ) : null}
              </div>
            )
          })()}

        </div>

        {/* Step tracker */}
        <div style={{ display: "flex", gap: 0, marginTop: 0, background: "#0a0a0a", border: "1px solid #111", borderRadius: 12, overflow: "hidden" }}>
          {["Media", "Caption", "Platforms", "Schedule", "Music"].map((step, i) => (
            <div key={step} style={{ flex: 1, padding: "10px 4px", textAlign: "center", borderRight: i < 4 ? "1px solid #111" : "none" }}>
              <div style={{ fontSize: 10, color: "#333", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4 }}>{i + 1}</div>
              <div style={{ fontSize: 11, color: "#555", fontWeight: 600, marginTop: 2 }}>{step}</div>
            </div>
          ))}
        </div>
      </div>

      {/*  Step 1: Photos  */}
      <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 14, padding: 16, marginBottom: 12 }}>
        <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12 }}>
          1. Photos {photos.length > 0 ? `(${photos.length}/10)` : ""}
        </div>

        {active ? (
          <>
            {/* Crop preview — front and centre */}
            <CropPreview
              item={active}
              accent={accent}
              onAspect={a => updatePhoto(active.id, { aspect: a, offsetX: 0, offsetY: 0 })}
              onOffset={(x, y) => updatePhoto(active.id, { offsetX: x, offsetY: y })}
              onContainerSize={(w, h) => {
                if (w !== active.containerW || h !== active.containerH)
                  updatePhoto(active.id, { containerW: w, containerH: h })
              }}
              onToggleEnhanced={v => updatePhoto(active.id, { useEnhanced: v })}
              onToggleFit={v => updatePhoto(active.id, { fitMode: v })}
            />

            {/* AI Enhance toggle */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 12, background: "#111", borderRadius: 10, padding: "10px 12px", border: `1px solid ${enhance ? accent + "44" : "#1a1a1a"}` }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: enhance ? accent : "#555" }}>AI Enhance</div>
                <div style={{ fontSize: 11, color: "#444", marginTop: 1 }}>DSLR portrait style — warm tones, bokeh, sharp subject</div>
              </div>
              <button
                disabled={active?.enhancing}
                onClick={() => {
                  const next = !enhance
                  setEnhance(next)
                  if (next && active) {
                    enhanceActivePhoto(active)
                  } else if (!next && active) {
                    updatePhoto(active.id, { useEnhanced: false })
                  }
                }}
                style={{ width: 44, height: 26, borderRadius: 13, background: enhance ? accent : "#222", border: "none", cursor: active?.enhancing ? "not-allowed" : "pointer", position: "relative", flexShrink: 0, transition: "background 0.2s", opacity: active?.enhancing ? 0.5 : 1 }}>
                <div style={{ width: 20, height: 20, borderRadius: "50%", background: "#fff", position: "absolute", top: 3, left: enhance ? 21 : 3, transition: "left 0.2s" }} />
              </button>
            </div>

            {/* Thumbnail strip + add-more row */}
            <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap", alignItems: "center" }}>
              {photos.map((item, i) => (
                <div key={item.id} style={{ position: "relative" }}>
                  <img src={item.preview} onClick={() => setActiveIdx(i)}
                    style={{ width: 52, height: 52, objectFit: "cover", borderRadius: 8, cursor: "pointer", border: `2px solid ${i === activeIdx ? accent : "#2a2a2a"}` }} />
                  <button onClick={() => removePhoto(i)}
                    style={{ position: "absolute", top: -5, right: -5, width: 18, height: 18, borderRadius: "50%", background: "#cc3333", border: "none", color: "#fff", fontSize: 11, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    ×
                  </button>
                </div>
              ))}
              {photos.length < 10 && (
                <div style={{ display: "flex", gap: 6 }}>
                  <button onClick={openCamera}
                    style={{ width: 52, height: 52, borderRadius: 8, border: `1px solid ${accent}44`, background: accent + "10", color: accent, fontSize: 13, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    Cam
                  </button>
                  <label style={{ width: 52, height: 52, borderRadius: 8, border: "1px dashed #333", background: "#111", color: "#555", fontSize: 20, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    +
                    <input type="file" accept="image/*" style={{ display: "none" }}
                      onChange={e => { const f = e.target.files?.[0]; if (f) addFile(f); e.target.value = "" }} />
                  </label>
                  <button onClick={() => setGenOpen(o => !o)}
                    style={{ width: 52, height: 52, borderRadius: 8, border: `1px solid ${genOpen ? accent + "66" : "#333"}`, background: genOpen ? accent + "18" : "#111", color: genOpen ? accent : "#555", fontSize: 18, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
                    title="Generate with AI">
                    
                  </button>
                </div>
              )}
            </div>

            {/* AI Transform/Generate panel */}
            {genOpen && (
              <div style={{ marginTop: 10, background: "#0f0f0f", border: `1px solid ${accent}33`, borderRadius: 12, padding: 14 }}>
                {/* Header: shows current photo thumbnail in transform mode */}
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
                  {active && (
                    <img src={active.preview} alt="" style={{ width: 44, height: 44, objectFit: "cover", borderRadius: 8, flexShrink: 0, border: `1px solid ${accent}44` }} />
                  )}
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 800, color: accent }}> Transform this photo</div>
                    <div style={{ fontSize: 11, color: "#555", marginTop: 1 }}>AI will remake it as a professional food shot</div>
                  </div>
                </div>
                <input
                  value={genDish}
                  onChange={e => setGenDish(e.target.value)}
                  onKeyDown={e => { if (e.key === "Enter" && !genLoading) generatePhoto() }}
                  placeholder="Optional: describe the dish for better results"
                  style={{ width: "100%", background: "#111", border: "1px solid #333", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box", marginBottom: 10 }}
                />
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
                  {(["portrait", "overhead", "closeup", "lifestyle"] as const).map(s => (
                    <button key={s} onClick={() => setGenStyle(s)}
                      style={{ padding: "6px 12px", borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: "pointer", background: genStyle === s ? accent + "22" : "#111", border: `1px solid ${genStyle === s ? accent + "66" : "#222"}`, color: genStyle === s ? accent : "#555" }}>
                      {s === "portrait" ? "Portrait" : s === "overhead" ? "Overhead" : s === "closeup" ? "Close-up" : "Lifestyle"}
                    </button>
                  ))}
                </div>
                <button onClick={generatePhoto} disabled={genLoading}
                  style={{ width: "100%", padding: "11px", borderRadius: 10, fontSize: 13, fontWeight: 800, cursor: !genLoading ? "pointer" : "not-allowed", background: accent, border: "none", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, opacity: genLoading ? 0.7 : 1 }}>
                  {genLoading ? <><Loader2 size={14} className="animate-spin" /> {genStatus || "Generating…"}</> : " Transform Photo"}
                </button>
              </div>
            )}
          </>
        ) : (
          /* No photos yet — big upload targets */
          <>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <button onClick={openCamera}
              style={{ padding: "28px 10px", borderRadius: 12, border: `1px solid ${accent}40`, background: accent + "08", cursor: "pointer", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
              <Camera size={26} color={accent} strokeWidth={1.5} />
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: accent }}>Camera</div>
                <div style={{ fontSize: 11, color: "#555", marginTop: 2 }}>Take a photo</div>
              </div>
            </button>
            <label style={{ padding: "28px 10px", borderRadius: 12, border: "1px dashed #222", background: "#0d0d0d", cursor: "pointer", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
              <ImageIcon size={26} color="#555" strokeWidth={1.5} />
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: "#666" }}>Upload</div>
                <div style={{ fontSize: 11, color: "#444", marginTop: 2 }}>From library</div>
              </div>
              <input type="file" accept="image/*" style={{ display: "none" }}
                onChange={e => { const f = e.target.files?.[0]; if (f) addFile(f); e.target.value = "" }} />
            </label>
            <button onClick={() => setGenOpen(o => !o)}
              style={{ gridColumn: "1/-1", padding: "18px 10px", borderRadius: 12, border: `1px solid ${genOpen ? accent + "88" : accent + "55"}`, background: genOpen ? accent + "20" : accent + "12", cursor: "pointer", textAlign: "center", display: "flex", alignItems: "center", justifyContent: "center", gap: 10 }}>
              <Sparkles size={20} color={accent} strokeWidth={1.5} />
              <div style={{ textAlign: "left" }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: accent }}>Generate with AI</div>
                <div style={{ fontSize: 11, color: accent + "99", marginTop: 1 }}>Create a brand-new professional food photo</div>
              </div>
            </button>
          </div>

          {/* AI Generate panel — empty state */}
          {genOpen && (
            <div style={{ marginTop: 10, background: "#0f0f0f", border: `1px solid ${accent}33`, borderRadius: 12, padding: 14 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: accent, marginBottom: 12 }}> Generate a professional food photo</div>

              {/* Upload photo to transform */}
              {panelFile ? (
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12, background: "#111", borderRadius: 10, padding: "10px 12px", border: `1px solid ${accent}33` }}>
                  <img src={panelPreview!} alt="" style={{ width: 52, height: 52, objectFit: "cover", borderRadius: 8, flexShrink: 0 }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: "#fff" }}>Photo uploaded</div>
                    <div style={{ fontSize: 11, color: "#555", marginTop: 1 }}>AI will identify the dish and transform it</div>
                  </div>
                  <button onClick={() => { if (panelPreview) URL.revokeObjectURL(panelPreview); setPanelFile(null); setPanelPreview(null) }}
                    style={{ background: "none", border: "none", color: "#555", cursor: "pointer", fontSize: 18, lineHeight: 1 }}>×</button>
                </div>
              ) : (
                <label style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, marginBottom: 12, padding: "18px 12px", borderRadius: 10, border: "1px dashed #333", background: "#111", cursor: "pointer", textAlign: "center" }}>
                  <ImageIcon size={22} color="#555" strokeWidth={1.5} />
                  <div style={{ fontSize: 12, fontWeight: 700, color: "#666" }}>Upload your dish photo</div>
                  <div style={{ fontSize: 11, color: "#444" }}>AI reads the dish and generates a professional shot</div>
                  <input type="file" accept="image/*" style={{ display: "none" }}
                    onChange={e => {
                      const f = e.target.files?.[0]
                      if (f) { setPanelFile(f); setPanelPreview(URL.createObjectURL(f)) }
                      e.target.value = ""
                    }} />
                </label>
              )}

              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
                <div style={{ flex: 1, height: 1, background: "#1a1a1a" }} />
                <div style={{ fontSize: 10, color: "#333", fontWeight: 700 }}>OR DESCRIBE</div>
                <div style={{ flex: 1, height: 1, background: "#1a1a1a" }} />
              </div>

              <input
                value={genDish}
                onChange={e => setGenDish(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter" && !genLoading && (panelFile || genDish.trim())) generatePhoto() }}
                placeholder={panelFile ? "Optional: add context (e.g. 'with extra chutney')" : "e.g. butter chicken with naan"}
                style={{ width: "100%", background: "#111", border: "1px solid #333", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box", marginBottom: 10 }}
              />

              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
                {(["portrait", "overhead", "closeup", "lifestyle"] as const).map(s => (
                  <button key={s} onClick={() => setGenStyle(s)}
                    style={{ padding: "6px 12px", borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: "pointer", background: genStyle === s ? accent + "22" : "#111", border: `1px solid ${genStyle === s ? accent + "66" : "#222"}`, color: genStyle === s ? accent : "#555" }}>
                    {s === "portrait" ? "Portrait" : s === "overhead" ? "Overhead" : s === "closeup" ? "Close-up" : "Lifestyle"}
                  </button>
                ))}
              </div>
              <button onClick={generatePhoto} disabled={genLoading || (!panelFile && !genDish.trim())}
                style={{ width: "100%", padding: "11px", borderRadius: 10, fontSize: 13, fontWeight: 800, cursor: (panelFile || genDish.trim()) && !genLoading ? "pointer" : "not-allowed", background: (panelFile || genDish.trim()) ? accent : "#111", border: "none", color: (panelFile || genDish.trim()) ? "#fff" : "#333", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, opacity: genLoading ? 0.7 : 1 }}>
                {genLoading ? <><Loader2 size={14} className="animate-spin" /> {genStatus || "Generating…"}</> : panelFile ? " Transform Photo" : " Generate Photo"}
              </button>
            </div>
          )}
          </>
        )}
      </div>

      {/*  Step 2: Caption  */}
      <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 14, padding: 16, marginBottom: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5 }}>2. Caption</div>
          <button onClick={generateCaption} disabled={generating || !photos.length}
            style={{ display: "flex", alignItems: "center", gap: 6, background: accent + "18", border: `1px solid ${accent}44`, borderRadius: 8, padding: "6px 12px", color: accent, fontSize: 12, fontWeight: 700, cursor: "pointer", opacity: generating || !photos.length ? 0.4 : 1 }}>
            {generating ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
            AI Generate
          </button>
        </div>
        <textarea value={caption} onChange={e => setCaption(e.target.value)}
          placeholder="Write your caption or tap AI Generate..."
          rows={4}
          style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 10, padding: "12px 14px", color: "#fff", fontSize: 14, lineHeight: 1.6, resize: "vertical", outline: "none", fontFamily: "inherit", boxSizing: "border-box" }} />
        <div style={{ textAlign: "right", fontSize: 11, color: "#333", marginTop: 4 }}>{caption.length} chars</div>
      </div>

      {/*  Step 3: Platforms  */}
      <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 14, padding: 16, marginBottom: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5 }}>3. Post to</div>
          <button
            onClick={() => setPlatforms(platforms.size === PLATFORMS.length ? new Set() : new Set(PLATFORMS.map(p => p.id)))}
            style={{ fontSize: 12, fontWeight: 700, color: platforms.size === PLATFORMS.length ? accent : "#555", background: "none", border: "none", cursor: "pointer", padding: 0 }}>
            {platforms.size === PLATFORMS.length ? " All selected" : "Select all"}
          </button>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {PLATFORMS.map(p => {
            const on = platforms.has(p.id)
            return (
              <button key={p.id}
                onClick={() => setPlatforms(prev => { const n = new Set(prev); on ? n.delete(p.id) : n.add(p.id); return n })}
                style={{ flex: 1, padding: "10px 8px", borderRadius: 10, cursor: "pointer", background: on ? p.color + "18" : "#111", border: `1px solid ${on ? p.color + "55" : "#222"}`, color: on ? p.color : "#444", fontSize: 12, fontWeight: 700, textAlign: "center" }}>
                {p.label}
                {on && <div style={{ fontSize: 10, marginTop: 2 }}></div>}
              </button>
            )
          })}
        </div>
      </div>

      {/*  Step 4: When  */}
      <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 14, padding: 16, marginBottom: 12 }}>
        <div style={{ fontSize: 11, color: "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12 }}>4. When</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: mode === "schedule" ? 12 : 0 }}>
          {(["now", "schedule"] as const).map(m => (
            <button key={m} onClick={() => setMode(m)}
              style={{ padding: "12px", borderRadius: 10, cursor: "pointer", fontWeight: 700, fontSize: 13, background: mode === m ? accent + "18" : "#111", border: `1px solid ${mode === m ? accent + "55" : "#222"}`, color: mode === m ? accent : "#555" }}>
              {m === "now" ? "Post Now" : "Schedule"}
            </button>
          ))}
        </div>
        {mode === "schedule" && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div>
              <div style={{ fontSize: 11, color: "#555", marginBottom: 6 }}>Date</div>
              <input type="date" value={schedDate} onChange={e => setSchedDate(e.target.value)}
                style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box" }} />
            </div>
            <div>
              <div style={{ fontSize: 11, color: "#555", marginBottom: 6 }}>Time</div>
              <input type="time" value={schedTime} onChange={e => setSchedTime(e.target.value)}
                style={{ width: "100%", background: "#111", border: "1px solid #222", borderRadius: 8, padding: "10px 12px", color: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box" }} />
            </div>
            <div style={{ gridColumn: "1/-1", background: "#111", borderRadius: 8, padding: "10px 12px", fontSize: 12, color: "#555" }}>
              Push notification sent when this goes live.
            </div>
          </div>
        )}
      </div>

      {/*  Step 5: Music  */}
      <MusicPicker accent={accent} selected={song} onSelect={setSong} />

      {/*  Step 6: Boost as Meta Campaign  */}
      <div style={{ background: "#0a0a0a", border: `1px solid ${boostOpen ? "#1877f244" : "#1a1a1a"}`, borderRadius: 14, padding: 16, marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <div style={{ fontSize: 11, color: boostOpen ? "#5b9ef8" : "#444", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 2 }}>6. Boost as Meta Campaign</div>
            <div style={{ fontSize: 11, color: "#333" }}>Run this post as a paid ad — same image &amp; caption</div>
          </div>
          <button onClick={() => setBoostOpen(o => !o)}
            style={{ width: 44, height: 26, borderRadius: 13, background: boostOpen ? "#1877f2" : "#222", border: "none", cursor: "pointer", position: "relative", flexShrink: 0, transition: "background 0.2s" }}>
            <div style={{ width: 20, height: 20, borderRadius: "50%", background: "#fff", position: "absolute", top: 3, left: boostOpen ? 21 : 3, transition: "left 0.2s" }} />
          </button>
        </div>
        {boostOpen && (
          <div style={{ marginTop: 16 }}>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: "#555", marginBottom: 8 }}>Total Budget</div>
              <div style={{ display: "flex", gap: 8 }}>
                {["25", "50", "100", "200"].map(v => (
                  <button key={v} onClick={() => setBoostBudget(v)}
                    style={{ flex: 1, padding: "9px 0", borderRadius: 8, background: boostBudget === v ? "#1877f2" : "#111", border: `1px solid ${boostBudget === v ? "#1877f2" : "#222"}`, color: boostBudget === v ? "#fff" : "#555", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
                    ${v}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: "#555", marginBottom: 8 }}>Run for</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                {([["7days", "1 week"], ["14days", "2 weeks"], ["month", "1 month"]] as [string, string][]).map(([v, l]) => (
                  <button key={v} onClick={() => setBoostDuration(v)}
                    style={{ padding: "9px 0", borderRadius: 8, background: boostDuration === v ? "#1877f218" : "#111", border: `1.5px solid ${boostDuration === v ? "#1877f2" : "#222"}`, color: boostDuration === v ? "#5b9ef8" : "#555", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ marginTop: 12, background: "#111", borderRadius: 8, padding: "10px 12px", fontSize: 11, color: "#555" }}>
              {(() => {
                const daysMap: Record<string, number> = { "7days": 7, "14days": 14, "month": 30 }
                const days = daysMap[boostDuration] ?? 7
                const daily = (parseFloat(boostBudget) / days).toFixed(2)
                return `$${daily}/day × ${days} days = $${boostBudget} total · Facebook & Instagram`
              })()}
            </div>
          </div>
        )}
      </div>

      {/* Result */}
      {result && (
        <div style={{ background: result.ok ? "#50c8a020" : "#e0555520", border: `1px solid ${result.ok ? "#50c8a055" : "#e0555555"}`, borderRadius: 12, padding: "14px 16px", marginBottom: 14, display: "flex", alignItems: "center", gap: 10 }}>
          {result.ok ? <CheckCircle2 size={18} color="#50c8a0" /> : <X size={18} color="#e05555" />}
          <span style={{ fontSize: 14, fontWeight: 600, color: result.ok ? "#50c8a0" : "#e05555" }}>{result.msg}</span>
        </div>
      )}

      {/* Post button */}
      <button onClick={handlePost} disabled={posting || boosting || !canPost}
        style={{ width: "100%", padding: "15px", borderRadius: 12, fontSize: 15, fontWeight: 800, cursor: canPost ? "pointer" : "not-allowed", marginBottom: 32, background: canPost ? (boostOpen ? "#1877f2" : accent) : "#111", border: `1px solid ${canPost ? (boostOpen ? "#1877f2" : accent) : "#1a1a1a"}`, color: canPost ? "#fff" : "#333", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, opacity: (posting || boosting) ? 0.7 : 1 }}>
        {(posting || boosting) ? <><Loader2 size={16} className="animate-spin" /> {postStatus || "Posting…"}</> : mode === "now" ? (boostOpen ? "Post & Boost Campaign →" : "Post Now →") : (boostOpen ? "Schedule & Boost Campaign →" : "Schedule →")}
      </button>


      {/* Hidden mobile camera input — opens native OS camera, no getUserMedia needed */}
      <input
        ref={mobileCamRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: "none" }}
        onChange={e => { const f = e.target.files?.[0]; if (f) addFile(f); e.target.value = "" }}
      />

      {/* Desktop camera modal */}
      {showCamera && (
        <CameraModal
          accent={accent}
          onCapture={f => { setShowCamera(false); addFile(f) }}
          onClose={() => setShowCamera(false)}
        />
      )}

      {history.length > 0 && (
        <div style={{ background: "#0a0a0a", border: "1px solid #1a1a1a", borderRadius: 14, overflow: "hidden", marginBottom: 32 }}>
          <div style={{ padding: "12px 16px", borderBottom: "1px solid #111", fontSize: 12, fontWeight: 700, color: "#444", textTransform: "uppercase", letterSpacing: 0.5 }}>
            Scheduled & Recent Posts
          </div>
          {history.map((post, i) => (
            <div key={post.id ?? i} style={{ padding: "12px 16px", borderBottom: i < history.length - 1 ? "1px solid #0f0f0f" : "none", display: "flex", gap: 12, alignItems: "center" }}>
              {post.photo_urls?.[0] && (
                <img src={post.photo_urls[0]} alt="" style={{ width: 44, height: 44, borderRadius: 8, objectFit: "cover", flexShrink: 0 }} />
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, color: "#888", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{post.caption}</div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "#444", marginTop: 3 }}>
                  {post.status === "pending"
                    ? <><Clock size={10} color="#e07030" /> <span style={{ color: "#e07030" }}>{new Date(post.scheduled_at).toLocaleDateString()}</span></>
                    : post.status === "posted"
                    ? <><CheckCheck size={10} color="#50c8a0" /> <span style={{ color: "#50c8a0" }}>Published</span></>
                    : <><AlertCircle size={10} color="#e05555" /> <span style={{ color: "#e05555" }}>Failed</span></>}
                  <span>·</span> {(post.platforms ?? []).join(", ")}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
