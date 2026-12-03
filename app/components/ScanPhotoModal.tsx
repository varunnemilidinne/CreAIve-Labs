"use client"

import { useRef, useState } from "react"

// ── Types ──────────────────────────────────────────────────────────────────

export interface ScannedServiceItem {
  name: string
  price: number | null
  duration_mins: number | null
  description: string
}

export interface ScannedMenuItem {
  name: string
  category: string
  price: number | null
  description: string
}

export type ScannedItem = ScannedServiceItem | ScannedMenuItem

interface ScanPhotoModalProps {
  businessType: string          // "grooming" | "spa" | "restaurant" | "foodtruck" | "landscaping" | ...
  accent: string                // hex color for buttons/highlights
  onConfirm: (items: ScannedItem[]) => void
  onClose: () => void
}

const MENU_TYPES = ["restaurant", "foodtruck"]
const CATEGORIES = ["Appetizer", "Main", "Side", "Drink", "Dessert", "Specials", "Other"]

const inp: React.CSSProperties = {
  background: "#111", border: "1px solid #222", borderRadius: 6,
  padding: "7px 10px", color: "#fff", fontSize: 13, outline: "none",
  width: "100%", boxSizing: "border-box",
}

// ── Component ──────────────────────────────────────────────────────────────

export default function ScanPhotoModal({ businessType, accent, onConfirm, onClose }: ScanPhotoModalProps) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [step, setStep] = useState<"upload" | "scanning" | "review">("upload")
  const [preview, setPreview] = useState<string | null>(null)
  const [error, setError] = useState("")
  const [items, setItems] = useState<ScannedItem[]>([])
  const [saving, setSaving] = useState(false)

  const isMenu = MENU_TYPES.includes(businessType)

  // ── Image selection ──────────────────────────────────────────────────────
  function handleFile(file: File) {
    if (!file.type.startsWith("image/")) { setError("Please upload an image file."); return }
    if (file.size > 10 * 1024 * 1024) { setError("Image must be under 10 MB."); return }
    setError("")
    const reader = new FileReader()
    reader.onload = e => {
      setPreview(e.target?.result as string)
    }
    reader.readAsDataURL(file)
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault()
    const file = e.dataTransfer.files[0]
    if (file) handleFile(file)
  }

  // ── Scan ─────────────────────────────────────────────────────────────────
  async function scan() {
    if (!preview) return
    setStep("scanning")
    setError("")
    try {
      // Extract base64 + mimeType from data URL
      const [header, base64] = preview.split(",")
      const mimeType = header.match(/data:([^;]+)/)?.[1] ?? "image/jpeg"

      const res = await fetch("/api/ai/scan-menu", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64: base64, mimeType, businessType }),
      })
      const json = await res.json()
      if (!res.ok) { setError(json.error || "Scan failed"); setStep("upload"); return }

      // Normalize items — ensure all fields exist with sensible defaults
      const normalized: ScannedItem[] = (json.items ?? []).map((item: any) => {
        if (isMenu) {
          return {
            name: item.name ?? "",
            category: item.category ?? "Other",
            price: item.price ?? null,
            description: item.description ?? "",
          } as ScannedMenuItem
        }
        return {
          name: item.name ?? "",
          price: item.price ?? null,
          duration_mins: item.duration_mins ?? null,
          description: item.description ?? "",
        } as ScannedServiceItem
      })

      setItems(normalized)
      setStep("review")
    } catch (e: any) {
      setError(e.message)
      setStep("upload")
    }
  }

  // ── Review editing ───────────────────────────────────────────────────────
  function updateItem(index: number, field: string, value: string) {
    setItems(prev => prev.map((item, i) => {
      if (i !== index) return item
      const numFields = ["price", "duration_mins"]
      return {
        ...item,
        [field]: numFields.includes(field)
          ? (value === "" ? null : parseFloat(value) || null)
          : value,
      }
    }))
  }

  function removeItem(index: number) {
    setItems(prev => prev.filter((_, i) => i !== index))
  }

  function addBlankItem() {
    if (isMenu) {
      setItems(prev => [...prev, { name: "", category: "Other", price: null, description: "" } as ScannedMenuItem])
    } else {
      setItems(prev => [...prev, { name: "", price: null, duration_mins: null, description: "" } as ScannedServiceItem])
    }
  }

  // ── Confirm ──────────────────────────────────────────────────────────────
  function handleConfirm() {
    const valid = items.filter(item => item.name.trim() !== "")
    if (!valid.length) { setError("No items to save — add at least one name."); return }
    setSaving(true)
    onConfirm(valid)
  }

  // ── Render ───────────────────────────────────────────────────────────────
  return (
    <div style={{ position: "fixed", inset: 0, background: "#000000cc", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div style={{ background: "#0d0d0d", border: "1px solid #222", borderRadius: 20, width: "100%", maxWidth: step === "review" ? 860 : 520, maxHeight: "90vh", overflow: "hidden", display: "flex", flexDirection: "column" }}>

        {/* Header */}
        <div style={{ padding: "20px 24px 16px", borderBottom: "1px solid #111", display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, color: "#e8e8e8" }}>
              {step === "upload" && "Scan Photo"}
              {step === "scanning" && "Analyzing photo…"}
              {step === "review" && `Review & Edit — ${items.length} item${items.length !== 1 ? "s" : ""} found`}
            </div>
            <div style={{ fontSize: 12, color: "#444", marginTop: 3 }}>
              {step === "upload" && "Upload a photo of your menu or price list"}
              {step === "scanning" && "Claude is reading every item in your photo"}
              {step === "review" && "Check each item, edit anything wrong, then confirm"}
            </div>
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#444", fontSize: 22, cursor: "pointer", lineHeight: 1, padding: "0 4px" }}>×</button>
        </div>

        {/* Body */}
        <div style={{ overflowY: "auto", flex: 1, padding: 24 }}>

          {/* ── UPLOAD STEP ── */}
          {step === "upload" && (
            <div>
              {/* Drop zone */}
              <div
                onDrop={onDrop}
                onDragOver={e => e.preventDefault()}
                onClick={() => fileRef.current?.click()}
                style={{
                  border: `2px dashed ${preview ? accent + "66" : "#222"}`,
                  borderRadius: 14, padding: preview ? 0 : "40px 20px",
                  cursor: "pointer", textAlign: "center", overflow: "hidden",
                  transition: "border-color 0.2s",
                  background: preview ? "#000" : "#080808",
                }}
              >
                {preview ? (
                  <img src={preview} alt="Preview" style={{ width: "100%", maxHeight: 320, objectFit: "contain", display: "block" }} />
                ) : (
                  <div>
                    <div style={{ fontSize: 36, marginBottom: 12 }}>📷</div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: "#666" }}>Click to upload or drag & drop</div>
                    <div style={{ fontSize: 12, color: "#333", marginTop: 6 }}>JPG, PNG, WEBP — max 10 MB</div>
                  </div>
                )}
              </div>
              <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }}
                onChange={e => { const f = e.target.files?.[0]; if (f) handleFile(f) }} />

              {preview && (
                <div style={{ marginTop: 12, display: "flex", gap: 8 }}>
                  <button onClick={() => { setPreview(null); if (fileRef.current) fileRef.current.value = "" }}
                    style={{ background: "#111", border: "1px solid #222", borderRadius: 8, padding: "8px 16px", color: "#666", fontSize: 13, cursor: "pointer", flex: 1 }}>
                    Remove
                  </button>
                  <button onClick={scan}
                    style={{ background: accent + "20", border: `1px solid ${accent}55`, borderRadius: 8, padding: "8px 20px", color: accent, fontSize: 13, fontWeight: 700, cursor: "pointer", flex: 2 }}>
                    Scan & Extract Items →
                  </button>
                </div>
              )}

              {error && <div style={{ color: "#e05555", fontSize: 13, marginTop: 12 }}>{error}</div>}
            </div>
          )}

          {/* ── SCANNING STEP ── */}
          {step === "scanning" && (
            <div style={{ textAlign: "center", padding: "40px 0" }}>
              <div style={{ fontSize: 40, marginBottom: 16, animation: "spin 1.5s linear infinite" }}>🔍</div>
              <div style={{ fontSize: 14, color: "#666" }}>Reading your photo…</div>
              <div style={{ fontSize: 12, color: "#333", marginTop: 8 }}>This takes about 5–10 seconds</div>
              <style>{`@keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }`}</style>
            </div>
          )}

          {/* ── REVIEW STEP ── */}
          {step === "review" && (
            <div>
              {/* Column headers */}
              <div style={{
                display: "grid",
                gridTemplateColumns: isMenu
                  ? "1fr 120px 90px 1fr 32px"
                  : "1fr 90px 90px 1fr 32px",
                gap: 8, padding: "0 0 8px", borderBottom: "1px solid #111", marginBottom: 6,
              }}>
                {(isMenu
                  ? ["Name", "Category", "Price ($)", "Description", ""]
                  : ["Name", "Price ($)", "Duration (min)", "Description", ""]
                ).map(h => (
                  <div key={h} style={{ fontSize: 10, fontWeight: 700, color: "#444", textTransform: "uppercase", letterSpacing: 0.8 }}>{h}</div>
                ))}
              </div>

              {/* Editable rows */}
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {items.map((item, i) => (
                  <div key={i} style={{
                    display: "grid",
                    gridTemplateColumns: isMenu
                      ? "1fr 120px 90px 1fr 32px"
                      : "1fr 90px 90px 1fr 32px",
                    gap: 8, alignItems: "center",
                    background: "#080808", border: "1px solid #131313", borderRadius: 8, padding: "8px 10px",
                  }}>
                    <input
                      value={item.name}
                      onChange={e => updateItem(i, "name", e.target.value)}
                      placeholder="Service / item name"
                      style={{ ...inp, fontWeight: 600 }}
                    />
                    {isMenu ? (
                      <select
                        value={(item as ScannedMenuItem).category}
                        onChange={e => updateItem(i, "category", e.target.value)}
                        style={{ ...inp }}
                      >
                        {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                    ) : (
                      <input
                        type="number" min="0" step="0.01"
                        value={(item as ScannedServiceItem).duration_mins ?? ""}
                        onChange={e => updateItem(i, "duration_mins", e.target.value)}
                        placeholder="—"
                        style={inp}
                      />
                    )}
                    <input
                      type="number" min="0" step="0.01"
                      value={item.price ?? ""}
                      onChange={e => updateItem(i, "price", e.target.value)}
                      placeholder="—"
                      style={inp}
                    />
                    <input
                      value={(item as any).description ?? ""}
                      onChange={e => updateItem(i, "description", e.target.value)}
                      placeholder="Short description (optional)"
                      style={inp}
                    />
                    <button onClick={() => removeItem(i)}
                      style={{ background: "none", border: "none", color: "#333", fontSize: 18, cursor: "pointer", padding: 0, lineHeight: 1 }}>×</button>
                  </div>
                ))}
              </div>

              {/* Add row */}
              <button onClick={addBlankItem}
                style={{ marginTop: 10, background: "none", border: "1px dashed #222", borderRadius: 8, padding: "8px 14px", color: "#444", fontSize: 12, cursor: "pointer", width: "100%" }}>
                + Add row manually
              </button>

              {error && <div style={{ color: "#e05555", fontSize: 13, marginTop: 10 }}>{error}</div>}
            </div>
          )}
        </div>

        {/* Footer — only on review step */}
        {step === "review" && (
          <div style={{ padding: "16px 24px", borderTop: "1px solid #111", display: "flex", gap: 10, flexShrink: 0, background: "#080808" }}>
            <button onClick={() => { setStep("upload"); setError("") }}
              style={{ background: "#111", border: "1px solid #1e1e1e", borderRadius: 10, padding: "10px 18px", color: "#666", fontSize: 13, cursor: "pointer" }}>
              ← Rescan
            </button>
            <button onClick={handleConfirm} disabled={saving || items.filter(x => x.name.trim()).length === 0}
              style={{ flex: 1, background: accent + "20", border: `1px solid ${accent}55`, borderRadius: 10, padding: "10px 20px", color: accent, fontSize: 14, fontWeight: 800, cursor: "pointer", opacity: saving ? 0.6 : 1 }}>
              {saving ? "Saving…" : `Confirm & Save ${items.filter(x => x.name.trim()).length} Item${items.filter(x => x.name.trim()).length !== 1 ? "s" : ""}`}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
