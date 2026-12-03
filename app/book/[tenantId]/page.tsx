"use client"

import { useEffect, useState } from "react"
import { useParams } from "next/navigation"
import { Check, Calendar, Clock, Users, Phone, User, PawPrint, ChevronDown } from "lucide-react"

const SERVICES = ["Bath", "Haircut", "Full Groom", "Nail Trim", "De-shed", "Ear Clean", "Teeth Brush", "Bath + Haircut"]
const LAWN_SERVICES = ["Lawn Mowing", "Lawn Cleanup", "Fertilization", "Tree & Hedge Trimming", "Mulching", "Edging", "Aeration", "Weed Control", "Other"]
const PHOTO_SERVICES = ["Portrait Session", "Wedding Photography", "Family Photos", "Headshots", "Event Photography", "Newborn Session", "Engagement Photos", "Product Photography"]
const SPA_SERVICES = ["Swedish Massage", "Deep Tissue Massage", "Hot Stone Massage", "Facial", "Body Wrap", "Couple's Massage", "Aromatherapy", "Manicure", "Pedicure", "Waxing"]
const CLINIC_SERVICES = ["General Consultation", "Wellness Exam", "Follow-up Visit", "Physical Therapy", "Chiropractic Adjustment", "Dental Cleaning", "Eye Exam", "Vaccination", "Urgent Care"]
const FOODTRUCK_EVENTS = ["Catering Event", "Corporate Lunch", "Private Party", "Wedding", "Festival / Farmers Market", "Other"]
const PARTY_SIZES = [1,2,3,4,5,6,7,8,9,10]
const TIME_SLOTS = [
  "11:00","11:30","12:00","12:30","13:00","13:30","14:00","14:30",
  "15:00","15:30","16:00","16:30","17:00","17:30","18:00","18:30",
  "19:00","19:30","20:00","20:30","21:00","21:30",
]
function fmt12(t: string) {
  const [h, m] = t.split(":").map(Number)
  const ap = h >= 12 ? "pm" : "am"
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${ap}`
}

interface Tenant { id: string; name: string; business_type: string; phone: string | null }

export default function BookingPage() {
  const { tenantId } = useParams<{ tenantId: string }>()
  const [tenant, setTenant] = useState<Tenant | null>(null)
  const [loadError, setLoadError] = useState("")
  const [submitted, setSubmitted] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState("")

  const today = new Date().toISOString().split("T")[0]

  // Restaurant form
  const [rForm, setRForm] = useState({
    customer_name: "", customer_phone: "", party_size: "2",
    date: today, time: "18:00", special_requests: "",
  })

  // Grooming form
  const [gForm, setGForm] = useState({
    customer_name: "", customer_phone: "", dog_name: "",
    breed: "", service_type: "Full Groom", requested_date: today, notes: "",
  })

  // Landscaping form
  const [lForm, setLForm] = useState({
    customer_name: "", customer_phone: "", address: "",
    service_type: "Lawn Mowing", requested_date: today, notes: "",
  })

  // Gym lead form
  const [gymForm, setGymForm] = useState({ customer_name: "", customer_phone: "", customer_email: "", notes: "" })

  // Photography form
  const [photoForm, setPhotoForm] = useState({ customer_name: "", customer_phone: "", service_type: "Portrait Session", requested_date: today, notes: "" })

  // Spa form
  const [spaForm, setSpaForm] = useState({ customer_name: "", customer_phone: "", service_type: "Swedish Massage", requested_date: today, requested_time: "10:00", notes: "" })

  // Clinic form
  const [clinicForm, setClinicForm] = useState({ patient_name: "", customer_phone: "", service_type: "General Consultation", requested_date: today, notes: "" })

  // Food truck form
  const [ftForm, setFtForm] = useState({ customer_name: "", customer_phone: "", event_type: "Catering Event", requested_date: today, location: "", expected_guests: "", notes: "" })
  const [ctForm, setCtForm] = useState({ customer_name: "", customer_phone: "", service_type: "General Repair", address: "", requested_date: today, notes: "" })
  const [autoForm, setAutoForm] = useState({ customer_name: "", customer_phone: "", vehicle: "", service_type: "Oil Change", requested_date: today, notes: "" })

  useEffect(() => {
    fetch(`/api/book?tenantId=${tenantId}`)
      .then(r => r.json())
      .then(d => { if (d.error) setLoadError(d.error); else setTenant(d) })
      .catch(() => setLoadError("Could not load business info"))
  }, [tenantId])

  async function submitRestaurant(e: React.FormEvent) {
    e.preventDefault()
    setSubmitting(true); setSubmitError("")
    try {
      const res = await fetch("/api/book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId, businessType: "restaurant", ...rForm }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      setSubmitted(true)
    } catch (err: any) {
      setSubmitError(err.message)
    }
    setSubmitting(false)
  }

  async function submitLandscaping(e: React.FormEvent) {
    e.preventDefault()
    setSubmitting(true); setSubmitError("")
    try {
      const res = await fetch("/api/book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId, businessType: "landscaping", ...lForm }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      setSubmitted(true)
    } catch (err: any) {
      setSubmitError(err.message)
    }
    setSubmitting(false)
  }

  async function submitGeneric(e: React.FormEvent, businessType: string, formData: Record<string, string>) {
    e.preventDefault()
    setSubmitting(true); setSubmitError("")
    try {
      const res = await fetch("/api/book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId, businessType, ...formData }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      setSubmitted(true)
    } catch (err: any) { setSubmitError(err.message) }
    setSubmitting(false)
  }

  async function submitGrooming(e: React.FormEvent) {
    e.preventDefault()
    setSubmitting(true); setSubmitError("")
    try {
      const res = await fetch("/api/book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId, businessType: "grooming", ...gForm }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      setSubmitted(true)
    } catch (err: any) {
      setSubmitError(err.message)
    }
    setSubmitting(false)
  }

  const accent = tenant?.business_type === "grooming" ? "#c47a2b"
    : tenant?.business_type === "landscaping" ? "#50c8a0"
    : tenant?.business_type === "contractor" ? "#4a9edd"
    : tenant?.business_type === "gym" ? "#16a34a"
    : tenant?.business_type === "photography" ? "#6366f1"
    : tenant?.business_type === "spa" || tenant?.business_type === "medspa" ? "#db2777"
    : tenant?.business_type === "clinic" ? "#0891b2"
    : tenant?.business_type === "foodtruck" ? "#f97316"
    : "#e05555"

  const inp: React.CSSProperties = {
    width: "100%", background: "#111", border: "1px solid #222", borderRadius: 10,
    padding: "12px 14px", color: "#fff", fontSize: 15, outline: "none",
    boxSizing: "border-box", appearance: "none" as any,
  }

  if (loadError) return (
    <div style={{ minHeight: "100vh", background: "#0a0a0a", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div style={{ textAlign: "center", color: "#555", fontSize: 15 }}>{loadError}</div>
    </div>
  )

  if (!tenant) return (
    <div style={{ minHeight: "100vh", background: "#0a0a0a", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ width: 32, height: 32, border: "3px solid #222", borderTopColor: "#555", borderRadius: "50%", animation: "spin 0.7s linear infinite" }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
    </div>
  )

  if (submitted) return (
    <div style={{ minHeight: "100vh", background: "#0a0a0a", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div style={{ textAlign: "center", maxWidth: 360 }}>
        <div style={{ width: 72, height: 72, borderRadius: "50%", background: `${accent}20`, border: `2px solid ${accent}`, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 20px" }}>
          <Check size={32} color={accent} />
        </div>
        <div style={{ fontSize: 22, fontWeight: 800, color: "#fff", marginBottom: 8 }}>Booking Confirmed!</div>
        <div style={{ fontSize: 14, color: "#555", marginBottom: 24 }}>
          {tenant.business_type === "restaurant"
            ? `Your table at ${tenant.name} is reserved. We'll see you then!`
            : tenant.business_type === "landscaping"
            ? `Your lawn service request has been received. We'll confirm the time shortly!`
            : tenant.business_type === "gym"
            ? `Thanks for your interest in ${tenant.name}! We'll be in touch soon.`
            : tenant.business_type === "photography"
            ? `Your photography session request has been received. We'll confirm the details!`
            : tenant.business_type === "spa" || tenant.business_type === "medspa"
            ? `Your appointment request at ${tenant.name} has been received!`
            : tenant.business_type === "clinic"
            ? `Your appointment request at ${tenant.name} has been submitted. We'll confirm shortly!`
            : tenant.business_type === "foodtruck"
            ? `Your catering inquiry has been received. We'll reach out to discuss details!`
            : `Your appointment at ${tenant.name} is booked. See you soon!`}
        </div>
        {tenant.phone && (
          <a href={`tel:${tenant.phone}`} style={{ display: "inline-block", background: `${accent}20`, border: `1px solid ${accent}40`, borderRadius: 10, padding: "10px 20px", color: accent, fontSize: 14, textDecoration: "none" }}>
            Call {tenant.name}
          </a>
        )}
      </div>
    </div>
  )

  return (
    <div style={{ minHeight: "100vh", background: "#0a0a0a", color: "#fff" }}>
      <style>{`@keyframes spin { to { transform: rotate(360deg) } } * { box-sizing: border-box; }`}</style>

      {/* Header */}
      <div style={{ background: "#111", borderBottom: "1px solid #1a1a1a", padding: "20px 24px", textAlign: "center" }}>
        <div style={{ width: 44, height: 44, borderRadius: 12, background: `${accent}20`, border: `1px solid ${accent}40`, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 10px" }}>
          <span style={{ fontSize: 20 }}>
            {tenant.business_type === "grooming" ? ""
              : tenant.business_type === "landscaping" ? ""
              : tenant.business_type === "contractor" ? ""
              : tenant.business_type === "gym" ? ""
              : tenant.business_type === "photography" ? ""
              : tenant.business_type === "spa" || tenant.business_type === "medspa" ? ""
              : tenant.business_type === "clinic" ? ""
              : tenant.business_type === "foodtruck" ? ""
              : ""}
          </span>
        </div>
        <div style={{ fontSize: 20, fontWeight: 800, color: "#fff" }}>{tenant.name}</div>
        <div style={{ fontSize: 13, color: "#555", marginTop: 4 }}>
          {tenant.business_type === "grooming" ? "Book a grooming appointment"
            : tenant.business_type === "restaurant" ? "Reserve a table"
            : tenant.business_type === "landscaping" ? "Request a lawn service"
            : tenant.business_type === "gym" ? "Claim your free trial"
            : tenant.business_type === "photography" ? "Book a photo session"
            : tenant.business_type === "spa" || tenant.business_type === "medspa" ? "Book an appointment"
            : tenant.business_type === "clinic" ? "Request an appointment"
            : tenant.business_type === "foodtruck" ? "Catering inquiry"
            : "Book a service"}
        </div>
      </div>

      <div style={{ maxWidth: 480, margin: "0 auto", padding: "28px 20px 60px" }}>

        {submitError && (
          <div style={{ background: "#e0555520", border: "1px solid #e05555", borderRadius: 10, padding: "12px 16px", color: "#e05555", fontSize: 13, marginBottom: 20 }}>
            {submitError}
          </div>
        )}

        {/* RESTAURANT FORM */}
        {tenant.business_type === "restaurant" && (
          <form onSubmit={submitRestaurant} style={{ display: "flex", flexDirection: "column", gap: 16 }}>

            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Your Name *</label>
              <div style={{ position: "relative" }}>
                <User size={15} color="#444" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
                <input required value={rForm.customer_name} onChange={e => setRForm(p => ({ ...p, customer_name: e.target.value }))}
                  placeholder="Full name" style={{ ...inp, paddingLeft: 36 }} />
              </div>
            </div>

            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Phone Number</label>
              <div style={{ position: "relative" }}>
                <Phone size={15} color="#444" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
                <input type="tel" value={rForm.customer_phone} onChange={e => setRForm(p => ({ ...p, customer_phone: e.target.value }))}
                  placeholder="+1 (555) 000-0000" style={{ ...inp, paddingLeft: 36 }} />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Date *</label>
                <div style={{ position: "relative" }}>
                  <Calendar size={15} color="#444" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
                  <input required type="date" min={today} value={rForm.date} onChange={e => setRForm(p => ({ ...p, date: e.target.value }))}
                    style={{ ...inp, paddingLeft: 36, colorScheme: "dark" }} />
                </div>
              </div>
              <div>
                <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Party Size *</label>
                <div style={{ position: "relative" }}>
                  <Users size={15} color="#444" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
                  <select value={rForm.party_size} onChange={e => setRForm(p => ({ ...p, party_size: e.target.value }))}
                    style={{ ...inp, paddingLeft: 36 }}>
                    {PARTY_SIZES.map(n => <option key={n} value={n}>{n} {n === 1 ? "person" : "people"}</option>)}
                  </select>
                  <ChevronDown size={14} color="#444" style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
                </div>
              </div>
            </div>

            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 8 }}>Time *</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {TIME_SLOTS.map(t => (
                  <button key={t} type="button" onClick={() => setRForm(p => ({ ...p, time: t }))} style={{
                    background: rForm.time === t ? `${accent}25` : "#111",
                    border: `1px solid ${rForm.time === t ? accent : "#222"}`,
                    borderRadius: 8, padding: "7px 12px", color: rForm.time === t ? accent : "#666",
                    fontSize: 13, cursor: "pointer", fontWeight: rForm.time === t ? 700 : 400,
                  }}>{fmt12(t)}</button>
                ))}
              </div>
            </div>

            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Special Requests</label>
              <textarea value={rForm.special_requests} onChange={e => setRForm(p => ({ ...p, special_requests: e.target.value }))}
                placeholder="Allergies, birthday celebration, high chair needed..."
                rows={3} style={{ ...inp, resize: "none" }} />
            </div>

            <button type="submit" disabled={submitting} style={{
              background: accent, border: "none", borderRadius: 12, padding: "15px 0",
              color: "#fff", fontSize: 16, fontWeight: 800, cursor: "pointer",
              opacity: submitting ? 0.6 : 1, marginTop: 4,
            }}>
              {submitting ? "Booking..." : "Reserve Table"}
            </button>
          </form>
        )}

        {/* GROOMING FORM */}
        {tenant.business_type === "grooming" && (
          <form onSubmit={submitGrooming} style={{ display: "flex", flexDirection: "column", gap: 16 }}>

            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Your Name *</label>
              <div style={{ position: "relative" }}>
                <User size={15} color="#444" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
                <input required value={gForm.customer_name} onChange={e => setGForm(p => ({ ...p, customer_name: e.target.value }))}
                  placeholder="Your full name" style={{ ...inp, paddingLeft: 36 }} />
              </div>
            </div>

            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Phone Number</label>
              <div style={{ position: "relative" }}>
                <Phone size={15} color="#444" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
                <input type="tel" value={gForm.customer_phone} onChange={e => setGForm(p => ({ ...p, customer_phone: e.target.value }))}
                  placeholder="+1 (555) 000-0000" style={{ ...inp, paddingLeft: 36 }} />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Pet Name</label>
                <div style={{ position: "relative" }}>
                  <PawPrint size={15} color="#444" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
                  <input value={gForm.dog_name} onChange={e => setGForm(p => ({ ...p, dog_name: e.target.value }))}
                    placeholder="Buddy" style={{ ...inp, paddingLeft: 36 }} />
                </div>
              </div>
              <div>
                <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Breed</label>
                <input value={gForm.breed} onChange={e => setGForm(p => ({ ...p, breed: e.target.value }))}
                  placeholder="Golden Retriever" style={inp} />
              </div>
            </div>

            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 8 }}>Service *</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {SERVICES.map(s => (
                  <button key={s} type="button" onClick={() => setGForm(p => ({ ...p, service_type: s }))} style={{
                    background: gForm.service_type === s ? `${accent}25` : "#111",
                    border: `1px solid ${gForm.service_type === s ? accent : "#222"}`,
                    borderRadius: 8, padding: "8px 14px", color: gForm.service_type === s ? accent : "#666",
                    fontSize: 13, cursor: "pointer", fontWeight: gForm.service_type === s ? 700 : 400,
                  }}>{s}</button>
                ))}
              </div>
            </div>

            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Preferred Date *</label>
              <div style={{ position: "relative" }}>
                <Calendar size={15} color="#444" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
                <input required type="date" min={today} value={gForm.requested_date}
                  onChange={e => setGForm(p => ({ ...p, requested_date: e.target.value }))}
                  style={{ ...inp, paddingLeft: 36, colorScheme: "dark" }} />
              </div>
            </div>

            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Notes</label>
              <textarea value={gForm.notes} onChange={e => setGForm(p => ({ ...p, notes: e.target.value }))}
                placeholder="Any health issues, behavioral notes, special requests..."
                rows={3} style={{ ...inp, resize: "none" }} />
            </div>

            <button type="submit" disabled={submitting} style={{
              background: accent, border: "none", borderRadius: 12, padding: "15px 0",
              color: "#fff", fontSize: 16, fontWeight: 800, cursor: "pointer",
              opacity: submitting ? 0.6 : 1, marginTop: 4,
            }}>
              {submitting ? "Booking..." : "Book Appointment"}
            </button>
          </form>
        )}

        {/* Landscaping booking */}
        {tenant.business_type === "landscaping" && (
          <form onSubmit={submitLandscaping} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: "#fff", marginBottom: 4 }}>Book a Lawn Service</div>
            <input required placeholder="Your name *" value={lForm.customer_name} onChange={e => setLForm(f => ({ ...f, customer_name: e.target.value }))} style={inp} />
            <input type="tel" placeholder="Phone number" value={lForm.customer_phone} onChange={e => setLForm(f => ({ ...f, customer_phone: e.target.value }))} style={inp} />
            <input required placeholder="Property address *" value={lForm.address} onChange={e => setLForm(f => ({ ...f, address: e.target.value }))} style={inp} />
            <div style={{ position: "relative" }}>
              <select required value={lForm.service_type} onChange={e => setLForm(f => ({ ...f, service_type: e.target.value }))} style={{ ...inp, paddingRight: 36 }}>
                {LAWN_SERVICES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
              <ChevronDown size={16} style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", color: "#555", pointerEvents: "none" }} />
            </div>
            <div style={{ position: "relative" }}>
              <input required type="date" value={lForm.requested_date} min={today} onChange={e => setLForm(f => ({ ...f, requested_date: e.target.value }))} style={{ ...inp, colorScheme: "dark" }} />
            </div>
            <textarea placeholder="Notes (gate code, special instructions...)" value={lForm.notes} onChange={e => setLForm(f => ({ ...f, notes: e.target.value }))} rows={3} style={{ ...inp, resize: "vertical" }} />
            {submitError && <div style={{ color: "#e05555", fontSize: 13 }}>{submitError}</div>}
            <button type="submit" disabled={submitting} style={{ width: "100%", background: accent, border: "none", borderRadius: 12, padding: "14px 0", color: "#000", fontWeight: 700, fontSize: 16, cursor: submitting ? "not-allowed" : "pointer", opacity: submitting ? 0.7 : 1 }}>
              {submitting ? "Submitting..." : "Request Service"}
            </button>
          </form>
        )}

        {/* GYM — Lead Capture Form */}
        {tenant.business_type === "gym" && (
          <form onSubmit={e => submitGeneric(e, "gym", gymForm)} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: "#fff", marginBottom: 4 }}>Get Started — Free Trial</div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Your Name *</label>
              <input required value={gymForm.customer_name} onChange={e => setGymForm(f => ({ ...f, customer_name: e.target.value }))} placeholder="Full name" style={inp} />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Phone Number</label>
              <input type="tel" value={gymForm.customer_phone} onChange={e => setGymForm(f => ({ ...f, customer_phone: e.target.value }))} placeholder="+1 (555) 000-0000" style={inp} />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Email</label>
              <input type="email" value={gymForm.customer_email} onChange={e => setGymForm(f => ({ ...f, customer_email: e.target.value }))} placeholder="you@email.com" style={inp} />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>What are your fitness goals?</label>
              <textarea value={gymForm.notes} onChange={e => setGymForm(f => ({ ...f, notes: e.target.value }))} placeholder="Weight loss, strength, cardio, classes..." rows={3} style={{ ...inp, resize: "none" }} />
            </div>
            <button type="submit" disabled={submitting} style={{ background: accent, border: "none", borderRadius: 12, padding: "15px 0", color: "#fff", fontSize: 16, fontWeight: 800, cursor: "pointer", opacity: submitting ? 0.6 : 1, marginTop: 4 }}>
              {submitting ? "Sending..." : "Claim Free Trial"}
            </button>
          </form>
        )}

        {/* PHOTOGRAPHY FORM */}
        {tenant.business_type === "photography" && (
          <form onSubmit={e => submitGeneric(e, "photography", photoForm)} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: "#fff", marginBottom: 4 }}>Book a Session</div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Your Name *</label>
              <input required value={photoForm.customer_name} onChange={e => setPhotoForm(f => ({ ...f, customer_name: e.target.value }))} placeholder="Full name" style={inp} />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Phone Number</label>
              <input type="tel" value={photoForm.customer_phone} onChange={e => setPhotoForm(f => ({ ...f, customer_phone: e.target.value }))} placeholder="+1 (555) 000-0000" style={inp} />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 8 }}>Session Type *</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {PHOTO_SERVICES.map(s => (
                  <button key={s} type="button" onClick={() => setPhotoForm(f => ({ ...f, service_type: s }))} style={{ background: photoForm.service_type === s ? `${accent}25` : "#111", border: `1px solid ${photoForm.service_type === s ? accent : "#222"}`, borderRadius: 8, padding: "7px 12px", color: photoForm.service_type === s ? accent : "#666", fontSize: 13, cursor: "pointer", fontWeight: photoForm.service_type === s ? 700 : 400 }}>{s}</button>
                ))}
              </div>
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Preferred Date *</label>
              <input required type="date" min={today} value={photoForm.requested_date} onChange={e => setPhotoForm(f => ({ ...f, requested_date: e.target.value }))} style={{ ...inp, colorScheme: "dark" }} />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Notes</label>
              <textarea value={photoForm.notes} onChange={e => setPhotoForm(f => ({ ...f, notes: e.target.value }))} placeholder="Event details, location, special requests..." rows={3} style={{ ...inp, resize: "none" }} />
            </div>
            <button type="submit" disabled={submitting} style={{ background: accent, border: "none", borderRadius: 12, padding: "15px 0", color: "#fff", fontSize: 16, fontWeight: 800, cursor: "pointer", opacity: submitting ? 0.6 : 1, marginTop: 4 }}>
              {submitting ? "Booking..." : "Request Session"}
            </button>
          </form>
        )}

        {/* SPA FORM */}
        {(tenant.business_type === "spa" || tenant.business_type === "medspa") && (
          <form onSubmit={e => submitGeneric(e, "spa", spaForm)} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: "#fff", marginBottom: 4 }}>Book an Appointment</div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Your Name *</label>
              <input required value={spaForm.customer_name} onChange={e => setSpaForm(f => ({ ...f, customer_name: e.target.value }))} placeholder="Full name" style={inp} />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Phone Number</label>
              <input type="tel" value={spaForm.customer_phone} onChange={e => setSpaForm(f => ({ ...f, customer_phone: e.target.value }))} placeholder="+1 (555) 000-0000" style={inp} />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 8 }}>Service *</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {SPA_SERVICES.map(s => (
                  <button key={s} type="button" onClick={() => setSpaForm(f => ({ ...f, service_type: s }))} style={{ background: spaForm.service_type === s ? `${accent}25` : "#111", border: `1px solid ${spaForm.service_type === s ? accent : "#222"}`, borderRadius: 8, padding: "7px 12px", color: spaForm.service_type === s ? accent : "#666", fontSize: 13, cursor: "pointer", fontWeight: spaForm.service_type === s ? 700 : 400 }}>{s}</button>
                ))}
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Preferred Date *</label>
                <input required type="date" min={today} value={spaForm.requested_date} onChange={e => setSpaForm(f => ({ ...f, requested_date: e.target.value }))} style={{ ...inp, colorScheme: "dark" }} />
              </div>
              <div>
                <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Preferred Time</label>
                <input type="time" value={spaForm.requested_time} onChange={e => setSpaForm(f => ({ ...f, requested_time: e.target.value }))} style={{ ...inp, colorScheme: "dark" }} />
              </div>
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Notes</label>
              <textarea value={spaForm.notes} onChange={e => setSpaForm(f => ({ ...f, notes: e.target.value }))} placeholder="Health conditions, allergies, preferences..." rows={3} style={{ ...inp, resize: "none" }} />
            </div>
            <button type="submit" disabled={submitting} style={{ background: accent, border: "none", borderRadius: 12, padding: "15px 0", color: "#fff", fontSize: 16, fontWeight: 800, cursor: "pointer", opacity: submitting ? 0.6 : 1, marginTop: 4 }}>
              {submitting ? "Booking..." : "Book Appointment"}
            </button>
          </form>
        )}

        {/* CLINIC FORM */}
        {tenant.business_type === "clinic" && (
          <form onSubmit={e => submitGeneric(e, "clinic", { ...clinicForm, customer_name: clinicForm.patient_name })} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: "#fff", marginBottom: 4 }}>Request an Appointment</div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Patient Name *</label>
              <input required value={clinicForm.patient_name} onChange={e => setClinicForm(f => ({ ...f, patient_name: e.target.value }))} placeholder="Full name" style={inp} />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Phone Number</label>
              <input type="tel" value={clinicForm.customer_phone} onChange={e => setClinicForm(f => ({ ...f, customer_phone: e.target.value }))} placeholder="+1 (555) 000-0000" style={inp} />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 8 }}>Reason for Visit *</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {CLINIC_SERVICES.map(s => (
                  <button key={s} type="button" onClick={() => setClinicForm(f => ({ ...f, service_type: s }))} style={{ background: clinicForm.service_type === s ? `${accent}25` : "#111", border: `1px solid ${clinicForm.service_type === s ? accent : "#222"}`, borderRadius: 8, padding: "7px 12px", color: clinicForm.service_type === s ? accent : "#666", fontSize: 13, cursor: "pointer", fontWeight: clinicForm.service_type === s ? 700 : 400 }}>{s}</button>
                ))}
              </div>
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Preferred Date *</label>
              <input required type="date" min={today} value={clinicForm.requested_date} onChange={e => setClinicForm(f => ({ ...f, requested_date: e.target.value }))} style={{ ...inp, colorScheme: "dark" }} />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Additional Notes</label>
              <textarea value={clinicForm.notes} onChange={e => setClinicForm(f => ({ ...f, notes: e.target.value }))} placeholder="Insurance, symptoms, current medications..." rows={3} style={{ ...inp, resize: "none" }} />
            </div>
            <button type="submit" disabled={submitting} style={{ background: accent, border: "none", borderRadius: 12, padding: "15px 0", color: "#fff", fontSize: 16, fontWeight: 800, cursor: "pointer", opacity: submitting ? 0.6 : 1, marginTop: 4 }}>
              {submitting ? "Submitting..." : "Request Appointment"}
            </button>
          </form>
        )}

        {/* FOOD TRUCK CATERING FORM */}
        {tenant.business_type === "foodtruck" && (
          <form onSubmit={e => submitGeneric(e, "foodtruck", ftForm)} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: "#fff", marginBottom: 4 }}>Catering Inquiry</div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Your Name *</label>
              <input required value={ftForm.customer_name} onChange={e => setFtForm(f => ({ ...f, customer_name: e.target.value }))} placeholder="Full name" style={inp} />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Phone Number</label>
              <input type="tel" value={ftForm.customer_phone} onChange={e => setFtForm(f => ({ ...f, customer_phone: e.target.value }))} placeholder="+1 (555) 000-0000" style={inp} />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 8 }}>Event Type *</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {FOODTRUCK_EVENTS.map(s => (
                  <button key={s} type="button" onClick={() => setFtForm(f => ({ ...f, event_type: s }))} style={{ background: ftForm.event_type === s ? `${accent}25` : "#111", border: `1px solid ${ftForm.event_type === s ? accent : "#222"}`, borderRadius: 8, padding: "7px 12px", color: ftForm.event_type === s ? accent : "#666", fontSize: 13, cursor: "pointer", fontWeight: ftForm.event_type === s ? 700 : 400 }}>{s}</button>
                ))}
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Event Date *</label>
                <input required type="date" min={today} value={ftForm.requested_date} onChange={e => setFtForm(f => ({ ...f, requested_date: e.target.value }))} style={{ ...inp, colorScheme: "dark" }} />
              </div>
              <div>
                <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Guest Count</label>
                <input type="number" value={ftForm.expected_guests} onChange={e => setFtForm(f => ({ ...f, expected_guests: e.target.value }))} placeholder="50" min="1" style={inp} />
              </div>
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Event Location</label>
              <input value={ftForm.location} onChange={e => setFtForm(f => ({ ...f, location: e.target.value }))} placeholder="Address or venue name" style={inp} />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Additional Details</label>
              <textarea value={ftForm.notes} onChange={e => setFtForm(f => ({ ...f, notes: e.target.value }))} placeholder="Menu preferences, dietary restrictions, budget..." rows={3} style={{ ...inp, resize: "none" }} />
            </div>
            <button type="submit" disabled={submitting} style={{ background: accent, border: "none", borderRadius: 12, padding: "15px 0", color: "#fff", fontSize: 16, fontWeight: 800, cursor: "pointer", opacity: submitting ? 0.6 : 1, marginTop: 4 }}>
              {submitting ? "Sending..." : "Send Catering Inquiry"}
            </button>
          </form>
        )}

        {/* CONTRACTOR FORM */}
        {tenant.business_type === "contractor" && (
          <form onSubmit={e => submitGeneric(e, "contractor", ctForm)} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Your Name *</label>
              <input required value={ctForm.customer_name} onChange={e => setCtForm(f => ({ ...f, customer_name: e.target.value }))} placeholder="Full name" style={inp} />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Phone Number</label>
              <input type="tel" value={ctForm.customer_phone} onChange={e => setCtForm(f => ({ ...f, customer_phone: e.target.value }))} placeholder="+1 (555) 000-0000" style={inp} />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Service Needed</label>
              <div style={{ display: "flex", flexWrap: "wrap" as const, gap: 8 }}>
                {["Roofing", "Plumbing", "Electrical", "HVAC", "Flooring", "Painting", "Drywall", "Other"].map(s => (
                  <button key={s} type="button" onClick={() => setCtForm(f => ({ ...f, service_type: s }))} style={{ background: ctForm.service_type === s ? `${accent}25` : "#111", border: `1px solid ${ctForm.service_type === s ? accent : "#222"}`, borderRadius: 8, padding: "7px 12px", color: ctForm.service_type === s ? accent : "#666", fontSize: 13, cursor: "pointer", fontWeight: ctForm.service_type === s ? 700 : 400 }}>{s}</button>
                ))}
              </div>
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Property Address *</label>
              <input required value={ctForm.address} onChange={e => setCtForm(f => ({ ...f, address: e.target.value }))} placeholder="123 Main St, City, State" style={inp} />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Preferred Date</label>
              <input type="date" min={today} value={ctForm.requested_date} onChange={e => setCtForm(f => ({ ...f, requested_date: e.target.value }))} style={{ ...inp, colorScheme: "dark" }} />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Project Details</label>
              <textarea value={ctForm.notes} onChange={e => setCtForm(f => ({ ...f, notes: e.target.value }))} placeholder="Describe the work needed, any relevant details..." rows={3} style={{ ...inp, resize: "none" }} />
            </div>
            <button type="submit" disabled={submitting} style={{ background: accent, border: "none", borderRadius: 12, padding: "15px 0", color: "#fff", fontSize: 16, fontWeight: 800, cursor: "pointer", opacity: submitting ? 0.6 : 1, marginTop: 4 }}>
              {submitting ? "Sending..." : "Request Estimate"}
            </button>
          </form>
        )}

        {/* AUTO SHOP FORM */}
        {tenant.business_type === "auto" && (
          <form onSubmit={e => submitGeneric(e, "auto", autoForm)} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Your Name *</label>
              <input required value={autoForm.customer_name} onChange={e => setAutoForm(f => ({ ...f, customer_name: e.target.value }))} placeholder="Full name" style={inp} />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Phone Number</label>
              <input type="tel" value={autoForm.customer_phone} onChange={e => setAutoForm(f => ({ ...f, customer_phone: e.target.value }))} placeholder="+1 (555) 000-0000" style={inp} />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Vehicle (Year / Make / Model)</label>
              <input value={autoForm.vehicle} onChange={e => setAutoForm(f => ({ ...f, vehicle: e.target.value }))} placeholder="2020 Toyota Camry" style={inp} />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Service Needed</label>
              <div style={{ display: "flex", flexWrap: "wrap" as const, gap: 8 }}>
                {["Oil Change", "Brakes", "Tires", "Engine", "AC / Heat", "Inspection", "Other"].map(s => (
                  <button key={s} type="button" onClick={() => setAutoForm(f => ({ ...f, service_type: s }))} style={{ background: autoForm.service_type === s ? `${accent}25` : "#111", border: `1px solid ${autoForm.service_type === s ? accent : "#222"}`, borderRadius: 8, padding: "7px 12px", color: autoForm.service_type === s ? accent : "#666", fontSize: 13, cursor: "pointer", fontWeight: autoForm.service_type === s ? 700 : 400 }}>{s}</button>
                ))}
              </div>
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Drop-off Date</label>
              <input type="date" min={today} value={autoForm.requested_date} onChange={e => setAutoForm(f => ({ ...f, requested_date: e.target.value }))} style={{ ...inp, colorScheme: "dark" }} />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#555", fontWeight: 600, display: "block", marginBottom: 6 }}>Additional Notes</label>
              <textarea value={autoForm.notes} onChange={e => setAutoForm(f => ({ ...f, notes: e.target.value }))} placeholder="Describe the issue, warning lights, sounds..." rows={3} style={{ ...inp, resize: "none" }} />
            </div>
            <button type="submit" disabled={submitting} style={{ background: accent, border: "none", borderRadius: 12, padding: "15px 0", color: "#fff", fontSize: 16, fontWeight: 800, cursor: "pointer", opacity: submitting ? 0.6 : 1, marginTop: 4 }}>
              {submitting ? "Sending..." : "Schedule Service"}
            </button>
          </form>
        )}

        {/* Unsupported type */}
        {!["restaurant", "grooming", "landscaping", "gym", "photography", "spa", "medspa", "clinic", "foodtruck", "contractor", "auto"].includes(tenant.business_type) && (
          <div style={{ textAlign: "center", color: "#555", fontSize: 14, padding: 40 }}>
            Online booking coming soon for {tenant.name}.
            {tenant.phone && <><br /><br /><a href={`tel:${tenant.phone}`} style={{ color: accent }}>Call us to book</a></>}
          </div>
        )}

      </div>
    </div>
  )
}
