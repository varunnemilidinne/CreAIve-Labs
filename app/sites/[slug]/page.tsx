import { createClient } from "@supabase/supabase-js"
import { notFound } from "next/navigation"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

interface SiteData {
  businessName: string
  slug: string
  tagline: string
  heroHeadline: string
  heroSubheadline: string
  about: string
  cta: string
  items: { name: string; price: string; desc: string }[]
  hours: string
  phone: string
  address: string
  color: string
  businessType: string
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const { data } = await supabase
    .from("tenant_websites")
    .select("site_data")
    .eq("slug", slug)
    .eq("published", true)
    .maybeSingle()

  const s = data?.site_data as SiteData | null
  return {
    title: s ? `${s.businessName} — ${s.tagline}` : "Business Website",
    description: s?.about ?? "",
  }
}

export default async function PublicSitePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const { data } = await supabase
    .from("tenant_websites")
    .select("site_data")
    .eq("slug", slug)
    .eq("published", true)
    .maybeSingle()

  if (!data) notFound()

  const s = data.site_data as SiteData
  const c = s.color || "#e05555"
  const ctaHref = s.phone ? `tel:${s.phone.replace(/\D/g, "")}` : "mailto:hello@creaivelabs.com"

  return (
    <div style={{ background: "#050505", color: "#fff", fontFamily: "system-ui,-apple-system,sans-serif", minHeight: "100vh" }}>

      {/* NAV */}
      <nav style={{ position: "sticky", top: 0, zIndex: 50, background: "#050505e8", backdropFilter: "blur(12px)", borderBottom: "1px solid #111", padding: "14px 24px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ fontWeight: 800, fontSize: 18, letterSpacing: -0.5 }}>
          {s.businessName}
        </span>
        <a href={ctaHref}
          style={{ background: c, color: "#fff", padding: "10px 22px", borderRadius: 10, fontWeight: 700, fontSize: 13, textDecoration: "none", border: "none", cursor: "pointer" }}>
          {s.cta}
        </a>
      </nav>

      {/* HERO */}
      <section style={{ position: "relative", overflow: "hidden", padding: "clamp(70px,12vw,120px) 24px clamp(60px,10vw,100px)", textAlign: "center" }}>
        <div style={{ position: "absolute", inset: 0, background: `radial-gradient(ellipse at 50% 30%, ${c}22 0%, transparent 65%)`, pointerEvents: "none" }} />
        <div style={{ position: "relative", maxWidth: 760, margin: "0 auto" }}>
          <div style={{ display: "inline-block", background: `${c}18`, border: `1px solid ${c}44`, borderRadius: 20, padding: "5px 16px", fontSize: 11, color: c, fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 24 }}>
            {s.businessType || "Local Business"}
          </div>
          <h1 style={{ fontSize: "clamp(36px,6vw,72px)", fontWeight: 900, lineHeight: 1.06, letterSpacing: -1.5, marginBottom: 20 }}>
            {s.heroHeadline}
          </h1>
          <p style={{ fontSize: "clamp(16px,2.5vw,22px)", color: "#888", lineHeight: 1.65, marginBottom: 36, maxWidth: 580, margin: "0 auto 36px" }}>
            {s.heroSubheadline}
          </p>
          <div style={{ display: "flex", gap: 14, justifyContent: "center", flexWrap: "wrap" }}>
            <a href={ctaHref}
              style={{ background: c, color: "#fff", padding: "16px 40px", borderRadius: 12, fontWeight: 700, fontSize: 16, textDecoration: "none" }}>
              {s.cta}
            </a>
            {s.phone && (
              <a href={`tel:${s.phone.replace(/\D/g, "")}`}
                style={{ background: "transparent", border: "1px solid #222", color: "#888", padding: "16px 32px", borderRadius: 12, fontWeight: 600, fontSize: 15, textDecoration: "none" }}>
                {s.phone}
              </a>
            )}
          </div>
        </div>
      </section>

      {/* ABOUT */}
      <section style={{ background: "#080808", borderTop: "1px solid #111", borderBottom: "1px solid #111", padding: "72px 24px" }}>
        <div style={{ maxWidth: 720, margin: "0 auto", textAlign: "center" }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: c, letterSpacing: 2, textTransform: "uppercase", marginBottom: 16 }}>About Us</div>
          <p style={{ fontSize: "clamp(16px,2vw,20px)", color: "#aaa", lineHeight: 1.75 }}>{s.about}</p>
        </div>
      </section>

      {/* ITEMS — Menu or Services */}
      {s.items && s.items.length > 0 && (
        <section style={{ padding: "80px 24px" }}>
          <div style={{ maxWidth: 1000, margin: "0 auto" }}>
            <div style={{ textAlign: "center", marginBottom: 52 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: c, letterSpacing: 2, textTransform: "uppercase", marginBottom: 14 }}>
                {["restaurant"].includes(s.businessType) ? "Our Menu" : "Our Services"}
              </div>
              <h2 style={{ fontSize: "clamp(26px,4vw,40px)", fontWeight: 900 }}>
                {["restaurant"].includes(s.businessType) ? "What We Serve" : "What We Offer"}
              </h2>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(280px,1fr))", gap: 18 }}>
              {s.items.map((item, i) => (
                <div key={i} style={{ background: "#080808", border: "1px solid #151515", borderRadius: 16, padding: "24px 22px" }}
                  onMouseEnter={e => ((e.currentTarget as HTMLElement).style.borderColor = c + "44")}
                  onMouseLeave={e => ((e.currentTarget as HTMLElement).style.borderColor = "#151515")}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8, gap: 12 }}>
                    <h3 style={{ fontSize: 15, fontWeight: 800, color: "#e8e8e8", margin: 0 }}>{item.name}</h3>
                    {item.price && (
                      <span style={{ color: c, fontWeight: 900, fontSize: 15, whiteSpace: "nowrap" }}>{item.price}</span>
                    )}
                  </div>
                  {item.desc && (
                    <p style={{ color: "#555", fontSize: 13, lineHeight: 1.65, margin: 0 }}>{item.desc}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* HOURS & CONTACT */}
      {(s.hours || s.phone || s.address) && (
        <section style={{ background: "#080808", borderTop: "1px solid #111", padding: "72px 24px" }}>
          <div style={{ maxWidth: 860, margin: "0 auto" }}>
            <div style={{ textAlign: "center", marginBottom: 48 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: c, letterSpacing: 2, textTransform: "uppercase", marginBottom: 14 }}>Find Us</div>
              <h2 style={{ fontSize: "clamp(24px,3vw,36px)", fontWeight: 900 }}>Hours & Contact</h2>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: 18 }}>
              {s.hours && (
                <div style={{ background: "#0d0d0d", border: "1px solid #151515", borderRadius: 16, padding: "28px 24px" }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: "#555", letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 12 }}>Hours</div>
                  <p style={{ color: "#aaa", fontSize: 15, lineHeight: 1.8, margin: 0 }}>{s.hours}</p>
                </div>
              )}
              {(s.phone || s.address) && (
                <div style={{ background: "#0d0d0d", border: "1px solid #151515", borderRadius: 16, padding: "28px 24px" }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: "#555", letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 12 }}>Contact</div>
                  {s.phone && (
                    <a href={`tel:${s.phone.replace(/\D/g, "")}`} style={{ display: "block", color: c, fontSize: 18, fontWeight: 800, textDecoration: "none", marginBottom: 8 }}>
                      {s.phone}
                    </a>
                  )}
                  {s.address && (
                    <p style={{ color: "#666", fontSize: 13, lineHeight: 1.7, margin: 0 }}>{s.address}</p>
                  )}
                </div>
              )}
              <div style={{ background: `${c}12`, border: `1px solid ${c}25`, borderRadius: 16, padding: "28px 24px", display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#555", letterSpacing: 1.5, textTransform: "uppercase" }}>Ready to visit?</div>
                <a href={ctaHref}
                  style={{ background: c, color: "#fff", padding: "14px 24px", borderRadius: 10, fontWeight: 700, fontSize: 14, textDecoration: "none", textAlign: "center" }}>
                  {s.cta}
                </a>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* FOOTER */}
      <footer style={{ borderTop: "1px solid #0a0a0a", padding: "24px 32px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <span style={{ color: "#2a2a2a", fontSize: 12 }}>© {new Date().getFullYear()} {s.businessName}. All rights reserved.</span>
        <span style={{ color: "#1a1a1a", fontSize: 11 }}>
          Powered by{" "}
          <a href="https://creaivelabs.com" style={{ color: "#333", textDecoration: "none" }}>creAIve Labs</a>
        </span>
      </footer>
    </div>
  )
}
