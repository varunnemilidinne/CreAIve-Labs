"use client"
// Create or edit any OS record: every field of the entity, status and repeat.
import { useState } from "react"
import { X } from "lucide-react"
import type { OSEntity, OSRecord } from "@/lib/os/types"
import { ApiError, osApi, useOS } from "./context"
import { FieldInput } from "./fields"
import { Button, T, inputStyle } from "./kit"

export function RecordForm({ entity, record, preset, onSaved, onCancel }: {
  entity: OSEntity; record?: OSRecord | null; preset?: Record<string, unknown>; onSaved: (r: OSRecord) => void; onCancel: () => void
}) {
  const os = useOS()
  const [data, setData] = useState<Record<string, unknown>>({ ...(preset ?? {}), ...(record?.data ?? {}) })
  const [status, setStatus] = useState<string>(record?.status ?? entity.statuses?.[0]?.id ?? "")
  const [repeat, setRepeat] = useState<string>(record?.repeat ?? "none")
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState<string>()
  const [saving, setSaving] = useState(false)

  async function save() {
    setSaving(true); setErrors({}); setError(undefined)
    const body: Record<string, unknown> = { entity: entity.id, data }
    if (entity.statuses?.length) body.status = status
    if (entity.recurring) body.repeat = repeat
    try {
      const d = record ? await osApi(`/api/os/records/${record.id}`, { method: "PATCH", body: JSON.stringify(body) })
        : await osApi("/api/os/records", { method: "POST", body: JSON.stringify(body) })
      onSaved(d.record)
    } catch (e) {
      if (e instanceof ApiError) { setErrors(e.fields ?? {}); setError(e.message) } else setError("Could not save")
    }
    setSaving(false)
  }

  const set = (k: string, v: unknown) => setData((d) => ({ ...d, [k]: v }))
  return (
    <form onSubmit={(e) => { e.preventDefault(); save() }} aria-label={`${record ? "Edit" : "New"} ${entity.label}`}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <div style={{ fontWeight: 800, fontSize: 18 }}>{record ? `Edit ${entity.label.toLowerCase()}` : `New ${entity.label.toLowerCase()}`}</div>
        <button type="button" aria-label="Close" onClick={onCancel} style={{ background: "none", border: "none", color: T.muted, cursor: "pointer" }}><X size={20} /></button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,220px),1fr))", gap: 14 }}>
        {entity.fields.map((f) => (
          <div key={f.key} style={{ gridColumn: f.type === "long_text" || f.type === "multi_choice" || f.type === "photo" ? "1 / -1" : undefined }}>
            {f.type !== "boolean" && <label style={{ display: "block", fontSize: 12.5, color: T.muted, marginBottom: 6 }}>
              {f.label}{f.unit ? ` (${f.unit})` : ""}{f.required ? <span style={{ color: os.accent }}> *</span> : null}</label>}
            <FieldInput f={f} value={data[f.key]} onChange={(v) => set(f.key, v)} />
            {f.help && <div style={{ fontSize: 11.5, color: T.faint, marginTop: 4 }}>{f.help}</div>}
            {errors[f.key] && <div role="alert" style={{ fontSize: 12, color: T.red, marginTop: 4 }}>{f.label} {errors[f.key]}</div>}
          </div>
        ))}
        {!!entity.statuses?.length && (
          <div>
            <label style={{ display: "block", fontSize: 12.5, color: T.muted, marginBottom: 6 }}>Status</label>
            <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} style={inputStyle}>
              {entity.statuses.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </div>
        )}
        {entity.recurring && (
          <div>
            <label style={{ display: "block", fontSize: 12.5, color: T.muted, marginBottom: 6 }}>Repeats</label>
            <select aria-label="Repeats" value={repeat} onChange={(e) => setRepeat(e.target.value)} style={inputStyle}>
              <option value="none">Does not repeat</option><option value="weekly">Every week</option>
              <option value="biweekly">Every 2 weeks</option><option value="monthly">Every month</option>
            </select>
            {errors.repeat && <div style={{ fontSize: 12, color: T.red, marginTop: 4 }}>{errors.repeat}</div>}
          </div>
        )}
      </div>
      {error && <div role="alert" style={{ color: T.red, fontSize: 13, marginTop: 14 }}>{error}</div>}
      <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
        <Button type="submit" accent={os.accent} disabled={saving}>{saving ? "Saving..." : record ? "Save changes" : `Add ${entity.label.toLowerCase()}`}</Button>
        <Button kind="ghost" accent={os.accent} onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  )
}

export function Drawer({ open, onClose, children }: { open: boolean; onClose: () => void; children: React.ReactNode }) {
  if (!open) return null
  return (
    <div role="dialog" aria-modal="true" style={{ position: "fixed", inset: 0, zIndex: 60, display: "flex", justifyContent: "flex-end" }}>
      <div onClick={onClose} style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.6)" }} />
      <div style={{ position: "relative", width: "min(640px, 100%)", height: "100%", overflowY: "auto", background: T.panel, borderLeft: `1px solid ${T.line}`,
        padding: "calc(env(safe-area-inset-top) + 22px) 22px 32px" }}>{children}</div>
    </div>
  )
}
