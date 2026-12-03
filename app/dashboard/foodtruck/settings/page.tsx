"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { Settings, Save, RefreshCw, CheckCircle } from "lucide-react";

interface TruckSettings {
  truck_name: string;
  owner_name: string;
  phone: string;
  email: string;
  cuisine_type: string;
  description: string;
  opening_time: string;
  closing_time: string;
  operating_days: string[];
  tax_rate: number;
  accept_cash: boolean;
  accept_card: boolean;
  accept_digital: boolean;
  order_notifications_sms: boolean;
  order_notifications_email: boolean;
}

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const ACCENT = "#FF6B35";

const DEFAULT_SETTINGS: TruckSettings = {
  truck_name: "", owner_name: "", phone: "", email: "", cuisine_type: "", description: "",
  opening_time: "10:00", closing_time: "20:00",
  operating_days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
  tax_rate: 8.25, accept_cash: true, accept_card: true, accept_digital: true,
  order_notifications_sms: true, order_notifications_email: false,
};

export default function FoodtruckSettingsPage() {
  const router = useRouter();
  const [settings, setSettings] = useState<TruckSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) { router.replace("/login"); return; }
      setUserId(user.id);
      const { data } = await supabase.from("foodtruck_settings").select("*").eq("user_id", user.id).maybeSingle();
      if (data) {
        setSettings({ ...DEFAULT_SETTINGS, ...data });
      } else {
        const { data: profile } = await supabase.from("profiles").select("email").eq("id", user.id).maybeSingle();
        setSettings(s => ({ ...s, email: profile?.email || user.email || "" }));
      }
      setLoading(false);
    });
  }, [router]);

  function toggle(key: keyof TruckSettings) {
    setSettings(s => ({ ...s, [key]: !(s as any)[key] }));
  }

  function toggleDay(day: string) {
    setSettings(s => ({
      ...s,
      operating_days: s.operating_days.includes(day)
        ? s.operating_days.filter(d => d !== day)
        : [...s.operating_days, day],
    }));
  }

  async function save() {
    if (!userId) return;
    setSaving(true);
    const payload = { ...settings, user_id: userId };
    await supabase.from("foodtruck_settings").upsert(payload, { onConflict: "user_id" });
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  }

  if (loading) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "60vh", color: "#555", flexDirection: "column", gap: "12px" }}>
        <RefreshCw size={28} style={{ animation: "spin 1s linear infinite" }} />
        <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
      </div>
    );
  }

  const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <div style={{ background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: "12px", padding: "20px 24px", marginBottom: "16px" }}>
      <h2 style={{ color: "#fff", fontSize: "15px", fontWeight: 600, margin: "0 0 18px" }}>{title}</h2>
      {children}
    </div>
  );

  const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div style={{ marginBottom: "16px" }}>
      <label style={{ display: "block", color: "#666", fontSize: "12px", fontWeight: 600, marginBottom: "7px", textTransform: "uppercase", letterSpacing: "0.5px" }}>{label}</label>
      {children}
    </div>
  );

  const inputStyle = { width: "100%", background: "#111", border: "1px solid #222", borderRadius: "8px", padding: "10px 12px", color: "#fff", fontSize: "14px", outline: "none", boxSizing: "border-box" as const };

  return (
    <div style={{ padding: "24px 20px", maxWidth: "680px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "24px", flexWrap: "wrap", gap: "12px" }}>
        <div>
          <h1 style={{ color: "#fff", fontSize: "22px", fontWeight: 700, margin: 0 }}>Settings</h1>
          <p style={{ color: "#666", fontSize: "13px", margin: "4px 0 0" }}>Configure your food truck preferences</p>
        </div>
        <button onClick={save} disabled={saving}
          style={{ display: "flex", alignItems: "center", gap: "6px", padding: "9px 16px", background: saved ? "#22c55e" : ACCENT, border: "none", borderRadius: "8px", color: "#fff", cursor: "pointer", fontSize: "13px", fontWeight: 600, transition: "background 0.2s" }}>
          {saved ? <><CheckCircle size={14} /> Saved!</> : saving ? <><RefreshCw size={14} style={{ animation: "spin 1s linear infinite" }} /> Saving...</> : <><Save size={14} /> Save Settings</>}
        </button>
      </div>

      <Section title="Business Info">
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0 16px" }}>
          <Field label="Truck Name">
            <input value={settings.truck_name} onChange={e => setSettings(s => ({ ...s, truck_name: e.target.value }))} placeholder="e.g. Smoke & Fire BBQ" style={inputStyle} />
          </Field>
          <Field label="Owner Name">
            <input value={settings.owner_name} onChange={e => setSettings(s => ({ ...s, owner_name: e.target.value }))} placeholder="Your name" style={inputStyle} />
          </Field>
          <Field label="Phone">
            <input value={settings.phone} onChange={e => setSettings(s => ({ ...s, phone: e.target.value }))} placeholder="(555) 000-0000" style={inputStyle} />
          </Field>
          <Field label="Email">
            <input value={settings.email} onChange={e => setSettings(s => ({ ...s, email: e.target.value }))} placeholder="you@example.com" style={inputStyle} />
          </Field>
        </div>
        <Field label="Cuisine Type">
          <input value={settings.cuisine_type} onChange={e => setSettings(s => ({ ...s, cuisine_type: e.target.value }))} placeholder="e.g. BBQ, Mexican, American" style={inputStyle} />
        </Field>
        <Field label="Description">
          <textarea value={settings.description} onChange={e => setSettings(s => ({ ...s, description: e.target.value }))} placeholder="Brief description of your food truck..."
            style={{ ...inputStyle, minHeight: "80px", resize: "vertical" }} />
        </Field>
      </Section>

      <Section title="Operating Hours">
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0 16px" }}>
          <Field label="Opening Time">
            <input type="time" value={settings.opening_time} onChange={e => setSettings(s => ({ ...s, opening_time: e.target.value }))} style={inputStyle} />
          </Field>
          <Field label="Closing Time">
            <input type="time" value={settings.closing_time} onChange={e => setSettings(s => ({ ...s, closing_time: e.target.value }))} style={inputStyle} />
          </Field>
        </div>
        <Field label="Operating Days">
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
            {DAYS.map(day => (
              <button key={day} type="button" onClick={() => toggleDay(day)}
                style={{ padding: "6px 14px", borderRadius: "20px", border: "1px solid", borderColor: settings.operating_days.includes(day) ? ACCENT : "#222", background: settings.operating_days.includes(day) ? `${ACCENT}18` : "transparent", color: settings.operating_days.includes(day) ? ACCENT : "#555", fontSize: "12px", fontWeight: settings.operating_days.includes(day) ? 600 : 400, cursor: "pointer" }}>
                {day.slice(0, 3)}
              </button>
            ))}
          </div>
        </Field>
      </Section>

      <Section title="Payments & Tax">
        <Field label="Tax Rate (%)">
          <input type="number" step="0.01" value={settings.tax_rate} onChange={e => setSettings(s => ({ ...s, tax_rate: Number(e.target.value) }))} style={{ ...inputStyle, width: "160px" }} />
        </Field>
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {[{ key: "accept_cash", label: "Accept Cash" }, { key: "accept_card", label: "Accept Card" }, { key: "accept_digital", label: "Accept Digital Payments (Apple/Google Pay)" }].map(({ key, label }) => (
            <label key={key} style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer" }}>
              <input type="checkbox" checked={(settings as any)[key]} onChange={() => toggle(key as keyof TruckSettings)} />
              <span style={{ color: "#ccc", fontSize: "14px" }}>{label}</span>
            </label>
          ))}
        </div>
      </Section>

      <Section title="Notifications">
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {[{ key: "order_notifications_sms", label: "SMS alerts for new orders" }, { key: "order_notifications_email", label: "Email alerts for new orders" }].map(({ key, label }) => (
            <label key={key} style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer" }}>
              <input type="checkbox" checked={(settings as any)[key]} onChange={() => toggle(key as keyof TruckSettings)} />
              <span style={{ color: "#ccc", fontSize: "14px" }}>{label}</span>
            </label>
          ))}
        </div>
      </Section>

      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    </div>
  );
}
