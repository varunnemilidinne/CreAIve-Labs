"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { LayoutDashboard, RefreshCw, Trash2 } from "lucide-react"

export default function TemplatesPage() {
  const [templates, setTemplates] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [deleting, setDeleting] = useState<string | null>(null)

  async function load() {
    setLoading(true)
    const { data } = await supabase
      .from("business_templates")
      .select("*")
      .order("use_count", { ascending: false })
    setTemplates(data ?? [])
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  async function deleteTemplate(id: string) {
    setDeleting(id)
    await supabase.from("business_templates").delete().eq("id", id)
    setTemplates(prev => prev.filter(t => t.id !== id))
    setDeleting(null)
  }

  if (loading) return <div style={{ padding: 40, color: "#555", fontSize: 14, textAlign: "center" }}>Loading...</div>

  return (
    <div style={{ padding: "32px 28px", maxWidth: 900, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 28 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 900, margin: 0 }}>Business Templates</h1>
          <p style={{ fontSize: 13, color: "#444", marginTop: 6 }}>
            Every unique business type that has signed up — reused automatically for new signups of the same type.
          </p>
        </div>
        <button onClick={load} style={{ background: "#111", border: "1px solid #1a1a1a", borderRadius: 10, padding: "8px 14px", color: "#666", fontSize: 12, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
          <RefreshCw size={12} /> Refresh
        </button>
      </div>

      {templates.length === 0 ? (
        <div style={{ textAlign: "center", padding: "80px 0", color: "#333" }}>
          <LayoutDashboard size={36} style={{ marginBottom: 16, opacity: 0.2 }} />
          <p style={{ fontSize: 15, fontWeight: 600, color: "#444", marginBottom: 6 }}>No templates yet</p>
          <p style={{ fontSize: 13 }}>Templates are created automatically when new business types sign up</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {templates.map(t => {
            const cfg = t.dashboard_config
            const color = cfg?.color ?? "#6366f1"
            const sections = cfg?.sections?.filter((s: any) => s.show) ?? []
            return (
              <div key={t.id} style={{ background: "#080808", border: `1px solid ${color}20`, borderRadius: 14, padding: "18px 20px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
                      <div style={{ width: 10, height: 10, borderRadius: "50%", background: color, flexShrink: 0 }} />
                      <span style={{ fontSize: 15, fontWeight: 800, textTransform: "capitalize" }}>{t.business_type}</span>
                      <span style={{ fontSize: 11, fontWeight: 700, color: "#50c8a0", background: "#50c8a015", border: "1px solid #50c8a030", padding: "2px 8px", borderRadius: 20 }}>
                        Used {t.use_count}×
                      </span>
                    </div>

                    {/* Terminology */}
                    {cfg?.terminology && (
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                        {Object.entries(cfg.terminology).filter(([k]) => ["customers","appointments","jobs","staff"].includes(k)).map(([k, v]) => (
                          <span key={k} style={{ fontSize: 11, color: "#555", background: "#111", border: "1px solid #1a1a1a", padding: "2px 8px", borderRadius: 6 }}>
                            {k} → <span style={{ color: "#888", fontWeight: 700 }}>{v as string}</span>
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Sections */}
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {sections.map((s: any) => (
                        <span key={s.id} style={{ fontSize: 11, color: color, background: `${color}12`, border: `1px solid ${color}25`, padding: "2px 8px", borderRadius: 6 }}>
                          {s.label}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8, marginLeft: 16, flexShrink: 0 }}>
                    <div style={{ fontSize: 11, color: "#333" }}>
                      {new Date(t.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                    </div>
                    <button
                      onClick={() => deleteTemplate(t.id)}
                      disabled={deleting === t.id}
                      style={{ background: "none", border: "1px solid #1a1a1a", borderRadius: 8, padding: "5px 8px", color: "#333", cursor: "pointer" }}
                      title="Delete template (next signup of this type will generate a fresh one)"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <p style={{ fontSize: 12, color: "#222", marginTop: 20, textAlign: "center" }}>
        Deleting a template forces the next signup of that type to generate a fresh one with AI
      </p>
    </div>
  )
}
