"use client"

import { useEffect, useRef, useState } from "react"
import { supabase } from "@/lib/supabase"
import { ChevronLeft, ChevronRight, Camera, Image, Phone, User, Clock, DollarSign, Receipt, Send, ImagePlus, Home, Calendar, Upload, LogOut, Shield, MapPin, CalendarCheck, AlertTriangle, Trash2, CheckCircle, ClipboardList, Award } from "lucide-react"

const STAFF_ROLES = ["crew","grooming_staff","restaurant_staff","landscaping_staff","contractor_staff","landscaping_crew","contractor_crew"]

const ROLE_META: Record<string, { label: string; color: string; bg: string; border: string }> = {
  grooming_staff:    { label: "Groomer",     color: "#c47a2b", bg: "#c47a2b20", border: "#c47a2b55" },
  restaurant_staff:  { label: "Restaurant",  color: "#e07030", bg: "#e0703020", border: "#e0703055" },
  landscaping_staff: { label: "Landscaping", color: "#50c8a0", bg: "#50c8a020", border: "#50c8a055" },
  landscaping_crew:  { label: "Landscaping", color: "#50c8a0", bg: "#50c8a020", border: "#50c8a055" },
  contractor_staff:  { label: "Contractor",  color: "#4a9edd", bg: "#4a9edd20", border: "#4a9edd55" },
  contractor_crew:   { label: "Contractor",  color: "#4a9edd", bg: "#4a9edd20", border: "#4a9edd55" },
  crew:              { label: "Crew",        color: "#50c8a0", bg: "#50c8a020", border: "#50c8a055" },
}

const DAY_NAMES = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"]
const MONTH_NAMES = ["January","February","March","April","May","June","July","August","September","October","November","December"]

type Tab = "dashboard" | "schedule" | "timesheet" | "submit" | "profile"

function localToday() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`
}
function fmtTime(iso: string) { return new Date(iso).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}) }
function fmtDuration(mins: number) { const h=Math.floor(mins/60),m=mins%60; return h>0?`${h}h ${m}m`:`${m}m` }
function minsElapsed(from: string) { return Math.floor((Date.now()-new Date(from).getTime())/60000) }
function fmt12(t: string) { if (!t) return ""; const [h,m]=t.split(":").map(Number); const ap=h>=12?"pm":"am"; return `${h%12||12}:${String(m).padStart(2,"0")}${ap}` }

export default function CrewPortal() {
  const [user, setUser] = useState<any>(null)
  const [crewName, setCrewName] = useState("")
  const [role, setRole] = useState("")
  const [token, setToken] = useState("")
  const [tenantId, setTenantId] = useState<string|null>(null)
  const [tab, setTab] = useState<Tab>("dashboard")
  const [loading, setLoading] = useState(true)

  // Clock state
  const [timecardId, setTimecardId] = useState<string|null>(null)
  const [clockInTime, setClockInTime] = useState<string|null>(null)
  const [elapsedMins, setElapsedMins] = useState(0)
  const [clockingIn, setClockingIn] = useState(false)
  const [clockingOut, setClockingOut] = useState(false)
  const [storeAddress, setStoreAddress] = useState<string|null>(null)
  // Break state
  const [onBreak, setOnBreak] = useState(false)
  const [breakInTime, setBreakInTime] = useState<string|null>(null)
  const [breakElapsedMins, setBreakElapsedMins] = useState(0)
  const [breakingIn, setBreakingIn] = useState(false)
  const [breakingOut, setBreakingOut] = useState(false)

  // Jobs
  const [todayJobs, setTodayJobs] = useState<any[]>([])
  const [monthJobs, setMonthJobs] = useState<any[]>([])
  const [groomingAppts, setGroomingAppts] = useState<any[]>([])

  // Restaurant orders
  const [orders, setOrders] = useState<any[]>([])
  const [updatingOrder, setUpdatingOrder] = useState<string|null>(null)

  // Timesheet
  const [timecards, setTimecards] = useState<any[]>([])
  const [selectedMonth, setSelectedMonth] = useState(() => { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}` })

  // Schedule calendar
  const [calMonth, setCalMonth] = useState(() => new Date())
  const [selectedDay, setSelectedDay] = useState<string|null>(null)

  // Profile / password
  const [newPwd, setNewPwd] = useState("")
  const [pwdMsg, setPwdMsg] = useState<{text:string;ok:boolean}|null>(null)
  const [pwdSaving, setPwdSaving] = useState(false)

  // Profile fields
  const [profilePhone, setProfilePhone] = useState("")
  const [profileAddress, setProfileAddress] = useState("")
  const [profileStartDate, setProfileStartDate] = useState("")
  const [emergencyName, setEmergencyName] = useState("")
  const [emergencyPhone, setEmergencyPhone] = useState("")
  const [profileSaving, setProfileSaving] = useState(false)
  const [profileMsg, setProfileMsg] = useState<{text:string;ok:boolean}|null>(null)

  // My recurring schedule
  const [mySchedule, setMySchedule] = useState<any[]>([])

  // Time off
  const [myTimeOff, setMyTimeOff] = useState<any[]>([])
  const [showTimeOffForm, setShowTimeOffForm] = useState(false)
  const [timeOffForm, setTimeOffForm] = useState({ start_date: "", end_date: "", reason: "" })
  const [savingTimeOff, setSavingTimeOff] = useState(false)
  const [timeOffMsg, setTimeOffMsg] = useState<{text:string;ok:boolean}|null>(null)

  // Feature 1: Clock-out notes
  const [showClockOutModal, setShowClockOutModal] = useState(false)
  const [clockOutNotes, setClockOutNotes] = useState("")

  // Feature 2: Availability
  const [availability, setAvailability] = useState<Record<number,{available:boolean;start:string;end:string}>>({
    1:{available:false,start:"09:00",end:"17:00"},
    2:{available:false,start:"09:00",end:"17:00"},
    3:{available:false,start:"09:00",end:"17:00"},
    4:{available:false,start:"09:00",end:"17:00"},
    5:{available:false,start:"09:00",end:"17:00"},
    6:{available:false,start:"09:00",end:"17:00"},
    0:{available:false,start:"09:00",end:"17:00"},
  })
  const [availSaving, setAvailSaving] = useState(false)
  const [availMsg, setAvailMsg] = useState<{text:string;ok:boolean}|null>(null)

  // Feature 3: Certifications
  const [certifications, setCertifications] = useState<any[]>([])
  const [showCertForm, setShowCertForm] = useState(false)
  const [newCert, setNewCert] = useState({name:"",issued_date:"",expiry_date:""})
  const [savingCert, setSavingCert] = useState(false)

  // Feature 4: Call-out system
  const [showCallOut, setShowCallOut] = useState(false)
  const [callOutReason, setCallOutReason] = useState("sick")
  const [callOutNotes, setCallOutNotes] = useState("")
  const [submittingCallOut, setSubmittingCallOut] = useState(false)
  const [callOutDone, setCallOutDone] = useState(false)
  const [tenantPhone, setTenantPhone] = useState("")

  // Job photos
  const [photoModalJob, setPhotoModalJob] = useState<any|null>(null)
  const [jobPhotos, setJobPhotos] = useState<Record<string,{before:string|null,after:string|null}>>({})
  const [photoUploading, setPhotoUploading] = useState<string|null>(null) // "before" | "after" | null

  // Submit tab
  type SubmitSection = "photos" | "receipts" | "posts"
  const [submitSection, setSubmitSection] = useState<SubmitSection>("photos")
  const [submitDone, setSubmitDone] = useState<string | null>(null)
  const [camDenied, setCamDenied] = useState(false)
  const [showCamModal, setShowCamModal] = useState(false)
  const [camRequesting, setCamRequesting] = useState(false)
  // Photo submission
  const [photoCaption, setPhotoCaption] = useState("")
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [photoPreview, setPhotoPreview] = useState<string | null>(null)
  const [submittingPhoto, setSubmittingPhoto] = useState(false)
  // Receipt submission
  const [receiptFile, setReceiptFile] = useState<File | null>(null)
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null)
  const [receiptAmount, setReceiptAmount] = useState("")
  const [receiptDesc, setReceiptDesc] = useState("")
  const [submittingReceipt, setSubmittingReceipt] = useState(false)
  // Post submission
  const [postText, setPostText] = useState("")
  const [postFile, setPostFile] = useState<File | null>(null)
  const [postPreview, setPostPreview] = useState<string | null>(null)
  const [submittingPost, setSubmittingPost] = useState(false)

  const timerRef = useRef<ReturnType<typeof setInterval>|null>(null)
  const overdueRef = useRef<ReturnType<typeof setInterval>|null>(null)
  const today = localToday()

  useEffect(() => {
    navigator.permissions?.query({ name: "camera" as PermissionName })
      .then(s => { setCamDenied(s.state === "denied"); s.onchange = () => setCamDenied(s.state === "denied") })
      .catch(() => {})
  }, [])

  async function askCameraPermission() {
    setCamRequesting(true)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false })
      stream.getTracks().forEach(t => t.stop())
      setCamDenied(false)
      setShowCamModal(false)
    } catch { /* still denied */ }
    setCamRequesting(false)
  }

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) { window.location.href="/login"; return }
      const { data: profile } = await supabase.from("profiles").select("role,name,full_name,tenant_id,phone,address,start_date,emergency_contact_name,emergency_contact_phone,availability").eq("id",session.user.id).single()
      if (!STAFF_ROLES.includes(profile?.role??"")) { window.location.href="/login"; return }
      const r = profile?.role??"crew"
      const name = profile?.name || profile?.full_name || session.user.email?.split("@")[0] || "Staff"
      setUser(session.user); setToken(session.access_token); setRole(r); setTenantId(profile?.tenant_id??null); setCrewName(name)
      if (profile?.phone) setProfilePhone(profile.phone)
      if (profile?.address) setProfileAddress(profile.address)
      if (profile?.start_date) setProfileStartDate(profile.start_date)
      if (profile?.emergency_contact_name) setEmergencyName(profile.emergency_contact_name)
      if (profile?.emergency_contact_phone) setEmergencyPhone(profile.emergency_contact_phone)
      if (profile?.availability) {
        setAvailability(prev => ({ ...prev, ...profile.availability }))
      }
      // Load store address for clock-in location
      if (profile?.tenant_id) {
        const { data: tenantData } = await supabase.from("tenants").select("store_address,phone").eq("id", profile.tenant_id).maybeSingle()
        if (tenantData?.store_address) setStoreAddress(tenantData.store_address)
        if (tenantData?.phone) setTenantPhone(tenantData.phone)
      }
      // Load certifications
      if (session.user.id) {
        const { data: certsData } = await supabase.from("crew_certifications").select("id,name,issued_date,expiry_date").eq("staff_id", session.user.id).order("expiry_date")
        setCertifications(certsData ?? [])
        // Check if staff has already called out today
        const todayStr = localToday()
        const { data: calloutData } = await supabase.from("crew_callouts").select("id").eq("staff_id", session.user.id).eq("callout_date", todayStr).limit(1)
        if (calloutData && calloutData.length > 0) setCallOutDone(true)
      }
      // Load this staff member's recurring schedule
      const { data: scheds } = await supabase.from("crew_schedules").select("*").eq("staff_id", session.user.id)
      setMySchedule(scheds ?? [])
      await Promise.all([
        checkExistingTimecard(session.user.id),
        loadTodayJobs(session.access_token, r),
        loadTimecards(selectedMonth, session.access_token),
        loadMyTimeOff(session.user.id),
      ])
      setLoading(false)
      registerPush(session.access_token)
      overdueRef.current = setInterval(() => checkOverdue(session.access_token, r), 5 * 60 * 1000)

      // Live orders for restaurant crew
      if (r === "restaurant_staff" && profile?.tenant_id) {
        const tid = profile.tenant_id
        supabase.from("orders").select("*")
          .eq("tenant_id", tid)
          .in("status", ["new","confirmed","ready"])
          .order("created_at", { ascending: false })
          .then(({ data }) => setOrders(data ?? []))

        supabase.channel("crew-orders-" + tid)
          .on("postgres_changes", { event: "INSERT", schema: "public", table: "orders" }, payload => {
            if (payload.new.tenant_id === tid) {
              setOrders(prev => [payload.new, ...prev])
              try {
                const ctx = new AudioContext()
                const o = ctx.createOscillator(); const g = ctx.createGain()
                o.connect(g); g.connect(ctx.destination)
                o.frequency.setValueAtTime(880, ctx.currentTime); o.frequency.setValueAtTime(660, ctx.currentTime + 0.15)
                g.gain.setValueAtTime(0.3, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5)
                o.start(ctx.currentTime); o.stop(ctx.currentTime + 0.5)
              } catch {}
            }
          })
          .on("postgres_changes", { event: "UPDATE", schema: "public", table: "orders" }, payload => {
            setOrders(prev => {
              if (["new","confirmed","ready"].includes(payload.new.status)) {
                return prev.map(o => o.id === payload.new.id ? payload.new : o)
              }
              return prev.filter(o => o.id !== payload.new.id)
            })
          })
          .subscribe()
      }
    })
    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
      if (overdueRef.current) clearInterval(overdueRef.current)
    }
  }, [])

  async function checkOverdue(tok: string, r: string) {
    if (r === "grooming_staff" || r === "restaurant_staff") return
    try {
      const now = new Date()
      const nowTime = `${String(now.getHours()).padStart(2,"0")}:${String(now.getMinutes()).padStart(2,"0")}`
      setTodayJobs(prev => {
        const toMark = prev.filter(j => j.status === "scheduled" && j.scheduled_time && j.scheduled_time.slice(0,5) < nowTime)
        if (toMark.length === 0) return prev
        // Update in DB (fire and forget)
        toMark.forEach(j => {
          fetch("/api/crew/jobs", {
            method: "PATCH",
            headers: { "Content-Type": "application/json", authorization: `Bearer ${tok}` },
            body: JSON.stringify({ jobId: j.id, status: "overdue" }),
          }).catch(() => {})
          // Local browser notification
          if (Notification.permission === "granted") {
            new Notification("Job Overdue", {
              body: `${j.title} was scheduled at ${j.scheduled_time?.slice(0,5)} and hasn't been started.`,
              icon: "/icon-192.png",
              tag: `overdue-${j.id}`,
            })
          }
        })
        return prev.map(j => toMark.find(m => m.id === j.id) ? { ...j, status: "overdue" } : j)
      })
    } catch {}
  }

  async function registerPush(tok: string) {
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) return
      const perm = await Notification.requestPermission()
      if (perm !== "granted") return
      const reg = await navigator.serviceWorker.register("/sw.js")
      await navigator.serviceWorker.ready
      const existing = await reg.pushManager.getSubscription()
      const sub = existing ?? await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!),
      })
      await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json", authorization: `Bearer ${tok}` },
        body: JSON.stringify({ subscription: sub }),
      })
    } catch {}
  }

  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current)
    if (clockInTime) {
      setElapsedMins(minsElapsed(clockInTime))
      timerRef.current = setInterval(()=>setElapsedMins(minsElapsed(clockInTime)),30000)
    }
  }, [clockInTime])

  useEffect(() => {
    if (!breakInTime) { setBreakElapsedMins(0); return }
    setBreakElapsedMins(minsElapsed(breakInTime))
    const t = setInterval(()=>setBreakElapsedMins(minsElapsed(breakInTime)),30000)
    return () => clearInterval(t)
  }, [breakInTime])

  useEffect(() => { if (token) loadTimecards(selectedMonth,token) }, [selectedMonth])

  useEffect(() => {
    if (tab==="schedule" && token && role) loadMonthJobs(token, role, calMonth)
  }, [tab, calMonth, token, role])

  async function loadMyTimeOff(userId: string) {
    const today2 = localToday()
    const { data } = await supabase.from("staff_time_off").select("*").eq("staff_id", userId).gte("end_date", today2).order("start_date")
    setMyTimeOff(data ?? [])
  }

  async function submitTimeOff(userId: string, tid: string | null) {
    if (!timeOffForm.start_date || !timeOffForm.end_date) return
    if (timeOffForm.end_date < timeOffForm.start_date) { setTimeOffMsg({text:"End date must be after start date",ok:false}); return }
    setSavingTimeOff(true); setTimeOffMsg(null)
    const { error } = await supabase.from("staff_time_off").insert({
      staff_id: userId, tenant_id: tid,
      start_date: timeOffForm.start_date, end_date: timeOffForm.end_date,
      reason: timeOffForm.reason || null,
    })
    if (error) {
      setTimeOffMsg({text:"Failed to submit request",ok:false})
    } else {
      setTimeOffMsg({text:"Time off request submitted",ok:true})
      setTimeOffForm({start_date:"",end_date:"",reason:""})
      setShowTimeOffForm(false)
      await loadMyTimeOff(userId)
    }
    setSavingTimeOff(false)
  }

  async function cancelTimeOff(id: string, userId: string) {
    await supabase.from("staff_time_off").delete().eq("id", id)
    await loadMyTimeOff(userId)
  }

  function fmtDateLocal(d: string) {
    const [y,m,day] = d.split("-").map(Number)
    return new Date(y,m-1,day).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"})
  }

  async function checkExistingTimecard(userId: string) {
    const { data } = await supabase.from("crew_timecards").select("id,clock_in,store_address,break_in,break_out").eq("user_id",userId).eq("date",today).is("clock_out",null).limit(1)
    if (data?.[0]) {
      setTimecardId(data[0].id)
      setClockInTime(data[0].clock_in)
      if (data[0].store_address) setStoreAddress(data[0].store_address)
      if (data[0].break_in && !data[0].break_out) {
        setBreakInTime(data[0].break_in)
        setOnBreak(true)
      }
    }
  }

  async function loadTodayJobs(tok: string, r: string) {
    if (r==="grooming_staff") {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch("/api/grooming/appointments",{headers:{Authorization:`Bearer ${tok}`}})
      const d = await res.json()
      setGroomingAppts((d.appointments??[]).filter((a:any)=>a.requested_date===today&&a.status!=="cancelled"))
    } else if (r!=="restaurant_staff") {
      const res = await fetch(`/api/crew/jobs?date=${today}`,{headers:{authorization:`Bearer ${tok}`}})
      const d = await res.json()
      setTodayJobs(d.jobs??[])
    }
  }

  async function loadMonthJobs(tok: string, r: string, month: Date) {
    if (r==="grooming_staff"||r==="restaurant_staff") return
    const m = `${month.getFullYear()}-${String(month.getMonth()+1).padStart(2,"0")}`
    const res = await fetch(`/api/crew/jobs?month=${m}`,{headers:{authorization:`Bearer ${tok}`}})
    const d = await res.json()
    setMonthJobs(d.jobs??[])
  }

  async function loadTimecards(month: string, tok: string) {
    const res = await fetch(`/api/crew/timecards?month=${month}`,{headers:{authorization:`Bearer ${tok}`}})
    const json = await res.json()
    setTimecards(json.timecards??[])
  }

  async function updateJobStatus(jobId: string, status: string) {
    setTodayJobs(prev=>prev.map(j=>j.id===jobId?{...j,status}:j))
    await fetch("/api/crew/jobs",{method:"PATCH",headers:{"Content-Type":"application/json",authorization:`Bearer ${token}`},body:JSON.stringify({jobId,status})})
  }

  async function updateOrderStatus(orderId: string, status: string) {
    setUpdatingOrder(orderId)
    setOrders(prev => prev.map(o => o.id === orderId ? { ...o, status } : o))
    try {
      await fetch("/api/orders/update-status", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({ orderId, status }),
      })
    } catch {}
    setUpdatingOrder(null)
  }

  async function openPhotoModal(job: any) {
    setPhotoModalJob(job)
    if (jobPhotos[job.id]) return
    const res = await fetch(`/api/crew/job-photos?jobId=${job.id}`)
    const d = await res.json()
    const photos = d.photos ?? []
    setJobPhotos(prev => ({
      ...prev,
      [job.id]: {
        before: photos.find((p:any) => p.type === "before")?.url ?? null,
        after:  photos.find((p:any) => p.type === "after")?.url  ?? null,
      }
    }))
  }

  function pickPhoto(type: "before" | "after", useCamera: boolean) {
    const input = document.createElement("input")
    input.type = "file"
    input.accept = "image/*"
    if (useCamera) input.setAttribute("capture", "environment")
    // Must be attached to body (not inside the fixed modal) for iOS Safari to open camera
    input.style.cssText = "position:fixed;top:-9999px;left:-9999px;opacity:0"
    document.body.appendChild(input)
    input.onchange = (e: Event) => {
      const file = (e.target as HTMLInputElement).files?.[0]
      if (file) uploadJobPhoto(type, file)
      document.body.removeChild(input)
    }
    input.click()
  }

  async function uploadJobPhoto(type: "before" | "after", file: File) {
    if (!photoModalJob || !token) return
    setPhotoUploading(type)
    const form = new FormData()
    form.append("file", file)
    form.append("jobId", photoModalJob.id)
    form.append("type", type)
    if (tenantId) form.append("tenantId", tenantId)
    const res = await fetch("/api/crew/job-photos", { method: "POST", headers: { authorization: `Bearer ${token}` }, body: form })
    const d = await res.json()
    if (d.photo) {
      setJobPhotos(prev => ({
        ...prev,
        [photoModalJob.id]: { ...prev[photoModalJob.id], [type]: d.photo.url }
      }))
    }
    setPhotoUploading(null)
  }

  function pickSubmitFile(setter: (f: File) => void, previewSetter: (s: string) => void, useCamera: boolean) {
    const input = document.createElement("input")
    input.type = "file"; input.accept = "image/*"
    if (useCamera) input.setAttribute("capture", "environment")
    input.style.cssText = "position:fixed;top:-9999px;left:-9999px;opacity:0"
    document.body.appendChild(input)
    input.onchange = (e: Event) => {
      const file = (e.target as HTMLInputElement).files?.[0]
      if (file) {
        setter(file)
        previewSetter(URL.createObjectURL(file))
      }
      document.body.removeChild(input)
    }
    input.click()
  }

  async function submitPhoto() {
    if (!photoFile || !tenantId) return
    setSubmittingPhoto(true)
    const path = `crew-photos/${tenantId}/${Date.now()}-${photoFile.name}`
    const { error: upErr } = await supabase.storage.from("uploads").upload(path, photoFile, { upsert: true })
    if (upErr) {
      alert("Upload failed: " + upErr.message)
      setSubmittingPhoto(false)
      return
    }
    const { data: pub } = supabase.storage.from("uploads").getPublicUrl(path)
    const { error: insErr } = await supabase.from("crew_photo_submissions").insert({
      tenant_id: tenantId,
      employee_id: user?.id,
      image_url: pub.publicUrl,
      caption: photoCaption || null,
      status: "pending",
    })
    if (insErr) {
      alert("Submit failed: " + insErr.message)
      setSubmittingPhoto(false)
      return
    }
    setPhotoFile(null); setPhotoPreview(null); setPhotoCaption("")
    setSubmitDone("Photo submitted! Your manager will review it.")
    setSubmittingPhoto(false)
    setTimeout(() => setSubmitDone(null), 4000)
  }

  async function submitReceipt() {
    if (!receiptFile || !tenantId) return
    setSubmittingReceipt(true)
    const form = new FormData()
    form.append("file", receiptFile)
    form.append("tenantId", tenantId)
    form.append("description", receiptDesc)
    if (receiptAmount) form.append("amount", receiptAmount)
    const res = await fetch("/api/expenses/scan", { method: "POST", headers: { authorization: `Bearer ${token}` }, body: form })
    const d = await res.json()
    if (d.error) {
      // Fallback: save directly without AI scan
      const path = `receipts/${tenantId}/${Date.now()}-${receiptFile.name}`
      const { error: upErr } = await supabase.storage.from("uploads").upload(path, receiptFile, { upsert: true })
      if (upErr) {
        alert("Upload failed: " + upErr.message)
        setSubmittingReceipt(false)
        return
      }
      const { data: pub } = supabase.storage.from("uploads").getPublicUrl(path)
      const { error: insErr } = await supabase.from("expenses").insert({
        tenant_id: tenantId,
        vendor_name: receiptDesc || "Receipt",
        total_amount: parseFloat(receiptAmount) || 0,
        receipt_url: pub.publicUrl,
        receipt_date: new Date().toISOString().split("T")[0],
        submitted_by: crewName,
      })
      if (insErr) {
        alert("Save failed: " + insErr.message)
        setSubmittingReceipt(false)
        return
      }
    }
    setReceiptFile(null); setReceiptPreview(null); setReceiptAmount(""); setReceiptDesc("")
    setSubmitDone("Receipt submitted for review!")
    setSubmittingReceipt(false)
    setTimeout(() => setSubmitDone(null), 4000)
  }

  async function submitPost() {
    if (!postText.trim() || !tenantId) return
    setSubmittingPost(true)
    let imageUrl: string | null = null
    if (postFile) {
      const path = `post-drafts/${tenantId}/${Date.now()}-${postFile.name}`
      await supabase.storage.from("uploads").upload(path, postFile, { upsert: true })
      const { data: pub } = supabase.storage.from("uploads").getPublicUrl(path)
      imageUrl = pub.publicUrl
    }
    const { error: postErr } = await supabase.from("crew_post_submissions").insert({
      tenant_id: tenantId,
      employee_id: user?.id,
      post_text: postText,
      image_url: imageUrl,
      platform: "instagram",
      status: "pending",
    })
    if (postErr) {
      alert("Submit failed: " + postErr.message)
      setSubmittingPost(false)
      return
    }
    setPostText(""); setPostFile(null); setPostPreview(null)
    setSubmitDone("Post submitted! Your manager will review before posting.")
    setSubmittingPost(false)
    setTimeout(() => setSubmitDone(null), 4000)
  }

  async function clockIn() {
    if (!user||clockingIn) return; setClockingIn(true)
    const now = new Date().toISOString()
    const { data, error } = await supabase.from("crew_timecards").insert([{
      user_id: user.id,
      email: user.email,
      date: today,
      clock_in: now,
      tenant_id: tenantId ?? undefined,
      store_address: storeAddress ?? null,
    }]).select().single()
    if (error) { alert("Clock in failed: " + error.message); setClockingIn(false); return }
    if (data) { setTimecardId(data.id); setClockInTime(data.clock_in) }
    setClockingIn(false)
  }

  async function clockOut(notes: string = "") {
    if (!timecardId||clockingOut) return; setClockingOut(true)
    setShowClockOutModal(false)
    const now = new Date().toISOString()
    // Auto-end break if still on break
    if (onBreak && breakInTime) {
      const breakMins = Math.round((new Date(now).getTime()-new Date(breakInTime).getTime())/60000)
      await supabase.from("crew_timecards").update({ break_out: now, break_mins: breakMins }).eq("id", timecardId)
    }
    const mins = clockInTime?minsElapsed(clockInTime):0
    await supabase.from("crew_timecards").update({clock_out:now,duration_mins:mins,notes:notes||null}).eq("id",timecardId)
    setTimecardId(null); setClockInTime(null); setElapsedMins(0)
    setOnBreak(false); setBreakInTime(null); setBreakElapsedMins(0)
    setClockOutNotes("")
    await loadTimecards(selectedMonth,token)
    setClockingOut(false)
  }

  async function startBreak() {
    if (!timecardId||breakingIn||onBreak) return; setBreakingIn(true)
    const now = new Date().toISOString()
    const { error } = await supabase.from("crew_timecards").update({ break_in: now }).eq("id", timecardId)
    if (error) { alert("Break failed: " + error.message); setBreakingIn(false); return }
    setBreakInTime(now); setOnBreak(true)
    setBreakingIn(false)
  }

  async function endBreak() {
    if (!timecardId||!breakInTime||breakingOut) return; setBreakingOut(true)
    const now = new Date().toISOString()
    const breakMins = Math.round((new Date(now).getTime()-new Date(breakInTime).getTime())/60000)
    const { error } = await supabase.from("crew_timecards").update({ break_out: now, break_mins: breakMins }).eq("id", timecardId)
    if (error) { alert("End break failed: " + error.message); setBreakingOut(false); return }
    setOnBreak(false); setBreakInTime(null); setBreakElapsedMins(0)
    setBreakingOut(false)
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault()
    if (newPwd.length<6) { setPwdMsg({text:"At least 6 characters",ok:false}); return }
    setPwdSaving(true); setPwdMsg(null)
    const { error } = await supabase.auth.updateUser({password:newPwd})
    if (error) setPwdMsg({text:error.message,ok:false})
    else { setPwdMsg({text:"Password updated successfully",ok:true}); setNewPwd("") }
    setPwdSaving(false)
  }

  async function signOut() {
    if (timecardId) await clockOut()
    await supabase.auth.signOut(); window.location.href="/login"
  }

  async function saveProfile() {
    if (!user) return
    setProfileSaving(true); setProfileMsg(null)
    const { error } = await supabase.from("profiles").update({
      phone: profilePhone || null,
      address: profileAddress || null,
      start_date: profileStartDate || null,
      emergency_contact_name: emergencyName || null,
      emergency_contact_phone: emergencyPhone || null,
    }).eq("id", user.id)
    if (error) setProfileMsg({ text: error.message, ok: false })
    else setProfileMsg({ text: "Profile saved", ok: true })
    setProfileSaving(false)
    setTimeout(() => setProfileMsg(null), 3000)
  }

  async function saveAvailability() {
    if (!user) return
    setAvailSaving(true); setAvailMsg(null)
    const { error } = await supabase.from("profiles").update({ availability }).eq("id", user.id)
    if (error) setAvailMsg({ text: error.message, ok: false })
    else setAvailMsg({ text: "Availability saved", ok: true })
    setAvailSaving(false)
    setTimeout(() => setAvailMsg(null), 3000)
  }

  async function deleteCert(certId: string) {
    await supabase.from("crew_certifications").delete().eq("id", certId)
    setCertifications(prev => prev.filter(c => c.id !== certId))
  }

  async function saveCert() {
    if (!user || !newCert.name || !newCert.expiry_date) return
    setSavingCert(true)
    const { data, error } = await supabase.from("crew_certifications").insert({
      staff_id: user.id,
      tenant_id: tenantId,
      name: newCert.name,
      issued_date: newCert.issued_date || null,
      expiry_date: newCert.expiry_date,
    }).select().single()
    if (!error && data) {
      setCertifications(prev => [...prev, data].sort((a,b) => (a.expiry_date||"").localeCompare(b.expiry_date||"")))
      setNewCert({name:"",issued_date:"",expiry_date:""})
      setShowCertForm(false)
    }
    setSavingCert(false)
  }

  async function submitCallOut() {
    if (!user || submittingCallOut) return
    setSubmittingCallOut(true)
    const todayStr = localToday()
    const { error } = await supabase.from("crew_callouts").insert({
      staff_id: user.id,
      tenant_id: tenantId,
      callout_date: todayStr,
      reason: callOutReason,
      notes: callOutNotes || null,
      staff_name: crewName,
    })
    if (!error) {
      if (tenantPhone) {
        try {
          await fetch("/api/restaurant/send-sms", {
            method: "POST",
            headers: { "Content-Type": "application/json", authorization: `Bearer ${token}` },
            body: JSON.stringify({
              to: tenantPhone,
              body: ` ${crewName} can't come in today (${callOutReason})${callOutNotes ? ": " + callOutNotes : ""}`,
            }),
          })
        } catch {}
      }
      setCallOutDone(true)
      setShowCallOut(false)
      setCallOutNotes("")
      setCallOutReason("sick")
      // Show success banner briefly via submitDone
      setTimeout(() => {}, 4000)
    }
    setSubmittingCallOut(false)
  }

  const meta = ROLE_META[role]??ROLE_META.crew
  const isClockedIn = !!clockInTime
  const monthTotal = timecards.reduce((s,tc)=>s+(tc.duration_mins??(tc.clock_out?Math.round((new Date(tc.clock_out).getTime()-new Date(tc.clock_in).getTime())/60000):0)),0)+(isClockedIn?elapsedMins:0)

  // Calendar grid
  const calYear=calMonth.getFullYear(), calMon=calMonth.getMonth()
  const firstWeekday=new Date(calYear,calMon,1).getDay()
  const daysInMonth=new Date(calYear,calMon+1,0).getDate()
  const calCells:(number|null)[]=[...Array(firstWeekday).fill(null),...Array.from({length:daysInMonth},(_,i)=>i+1)]
  while(calCells.length%7!==0) calCells.push(null)

  function jobsForDay(d:number) {
    const key=`${calYear}-${String(calMon+1).padStart(2,"0")}-${String(d).padStart(2,"0")}`
    return monthJobs.filter(j=>j.scheduled_date===key)
  }

  const upcomingJobs = [...todayJobs,...monthJobs.filter(j=>j.scheduled_date>today&&j.status!=="cancelled")].slice(0,5)
  const weekHours = timecards.filter(tc=>{ const d=new Date(tc.date+"T12:00:00"); const now=new Date(); const weekAgo=new Date(); weekAgo.setDate(now.getDate()-7); return d>=weekAgo }).reduce((s,tc)=>s+(tc.duration_mins??0),0)

  if (loading) return (
    <div style={{minHeight:"100vh",background:"#030303",display:"flex",alignItems:"center",justifyContent:"center"}}>
      <div style={{color:"#555",fontSize:14}}>Loading...</div>
    </div>
  )

  return (
    <div style={{minHeight:"100vh",background:"#030303",color:"#fff",fontFamily:"system-ui,sans-serif",paddingBottom:"calc(72px + env(safe-area-inset-bottom, 0px))"}}>
      <style>{`@media(max-width:400px){.crew-name{font-size:13px!important}.crew-sub{display:none!important}}`}</style>

      {/* Header */}
      <div style={{background:"#080808",borderBottom:"1px solid #111",padding:"12px 16px",display:"flex",justifyContent:"space-between",alignItems:"center",position:"sticky",top:0,zIndex:10,paddingTop:"max(12px, env(safe-area-inset-top))"}}>
        <div style={{display:"flex",alignItems:"center",gap:10,minWidth:0,flex:1}}>
          <div style={{background:meta.bg,border:`1px solid ${meta.border}`,borderRadius:10,width:36,height:36,flexShrink:0,display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,fontWeight:900,color:meta.color}}>{meta.label.slice(0,2).toUpperCase()}</div>
          <div style={{minWidth:0}}>
            <div className="crew-name" style={{fontWeight:800,fontSize:15,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{crewName}</div>
            <div className="crew-sub" style={{fontSize:11,color:"#555"}}>{meta.label} · {new Date().toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric"})}</div>
          </div>
        </div>
        <div style={{display:"flex",alignItems:"center",gap:8,flexShrink:0}}>
          {isClockedIn && (
            <div style={{display:"flex",alignItems:"center",gap:5,background:meta.bg,border:`1px solid ${meta.border}`,borderRadius:20,padding:"4px 10px"}}>
              <div style={{width:6,height:6,borderRadius:"50%",background:meta.color,boxShadow:`0 0 6px ${meta.color}`}}/>
              <span style={{fontSize:12,color:meta.color,fontWeight:700}}>{fmtDuration(elapsedMins)}</span>
            </div>
          )}
          <button onClick={signOut} style={{background:"#111",border:"1px solid #222",borderRadius:8,width:34,height:34,color:"#888",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}} title="Sign Out"><LogOut size={15}/></button>
        </div>
      </div>

      <div style={{padding:"20px 16px",maxWidth:600,margin:"0 auto"}}>

        {/*  DASHBOARD TAB  */}
        {tab==="dashboard" && (
          <>
            {/* Clock card */}
            <div style={{background:isClockedIn?"#071207":"#0a0a0a",border:`1px solid ${isClockedIn?meta.border:"#1a1a1a"}`,borderRadius:20,padding:24,marginBottom:16}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:storeAddress?12:20}}>
                <div>
                  <div style={{fontSize:11,color:"#555",fontWeight:700,textTransform:"uppercase",letterSpacing:0.5,marginBottom:6}}>Today's Shift</div>
                  <div style={{display:"flex",alignItems:"center",gap:8}}>
                    <div style={{width:8,height:8,borderRadius:"50%",background:isClockedIn?meta.color:"#333",boxShadow:isClockedIn?`0 0 8px ${meta.color}`:"none"}}/>
                    <span style={{fontSize:13,color:isClockedIn?meta.color:"#555",fontWeight:600}}>
                      {isClockedIn?`Since ${fmtTime(clockInTime!)}`:"Not Clocked In"}
                    </span>
                  </div>
                </div>
                <div style={{fontSize:40,fontWeight:900,color:isClockedIn?"#fff":"#222",letterSpacing:-1}}>{fmtDuration(elapsedMins)}</div>
              </div>
              {storeAddress && (
                <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:16,background:"#111",borderRadius:10,padding:"8px 12px"}}>
                  <span style={{fontSize:14}}></span>
                  <span style={{fontSize:12,color:"#888",fontWeight:600}}>{storeAddress}</span>
                </div>
              )}
              {!isClockedIn ? (
                <button onClick={clockIn} disabled={clockingIn} style={{width:"100%",background:meta.color,border:"none",borderRadius:14,padding:18,color:"#000",fontSize:17,fontWeight:900,cursor:clockingIn?"not-allowed":"pointer",opacity:clockingIn?0.7:1}}>
                  {clockingIn?"Clocking In...":"Clock In"}
                </button>
              ) : (
                <div style={{display:"flex",flexDirection:"column",gap:10}}>
                  {onBreak && (
                    <div style={{background:"#1a1400",border:"1px solid #f59e0b40",borderRadius:12,padding:"10px 16px",display:"flex",alignItems:"center",justifyContent:"space-between"}}>
                      <div style={{display:"flex",alignItems:"center",gap:8}}>
                        <div style={{width:8,height:8,borderRadius:"50%",background:"#f59e0b",boxShadow:"0 0 8px #f59e0b"}}/>
                        <span style={{fontSize:13,color:"#f59e0b",fontWeight:700}}>On Break</span>
                      </div>
                      <span style={{fontSize:13,color:"#f59e0b",fontWeight:800}}>{fmtDuration(breakElapsedMins)}</span>
                    </div>
                  )}
                  <div style={{display:"flex",gap:10}}>
                    {!onBreak ? (
                      <button onClick={startBreak} disabled={breakingIn} style={{flex:1,background:"#111",border:"1px solid #f59e0b40",borderRadius:14,padding:16,color:"#f59e0b",fontSize:15,fontWeight:800,cursor:breakingIn?"not-allowed":"pointer",opacity:breakingIn?0.7:1}}>
                        {breakingIn?"...":"Take Break"}
                      </button>
                    ) : (
                      <button onClick={endBreak} disabled={breakingOut} style={{flex:1,background:"#1a1400",border:"1px solid #f59e0b",borderRadius:14,padding:16,color:"#f59e0b",fontSize:15,fontWeight:800,cursor:breakingOut?"not-allowed":"pointer",opacity:breakingOut?0.7:1}}>
                        {breakingOut?"...":"End Break"}
                      </button>
                    )}
                    <button onClick={()=>setShowClockOutModal(true)} disabled={clockingOut} style={{flex:1,background:"#1a0a0a",border:"1px solid #e0555540",borderRadius:14,padding:16,color:"#e05555",fontSize:15,fontWeight:900,cursor:clockingOut?"not-allowed":"pointer",opacity:clockingOut?0.7:1}}>
                      {clockingOut?"Clocking Out...":"Clock Out"}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Call-out button / badge */}
            {callOutDone ? (
              <div style={{background:"#50c8a015",border:"1px solid #50c8a040",borderRadius:14,padding:"12px 16px",marginBottom:16,display:"flex",alignItems:"center",gap:10}}>
                <CheckCircle size={16} color="#50c8a0"/>
                <span style={{fontSize:13,fontWeight:700,color:"#50c8a0"}}>You reported out today</span>
              </div>
            ) : !isClockedIn && (
              <button onClick={()=>setShowCallOut(true)}
                style={{width:"100%",background:"#0a0a0a",border:"1px solid #e0555540",borderRadius:14,padding:"13px 16px",color:"#e05555",fontSize:14,fontWeight:800,cursor:"pointer",marginBottom:16,display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>
                <AlertTriangle size={15}/> Can't Come In Today
              </button>
            )}

            {/* Quick stats */}
            <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:8,marginBottom:16}}>
              {[
                {label:"Today's Jobs",value:String(role==="grooming_staff"?groomingAppts.length:todayJobs.length),color:meta.color},
                {label:"This Week",value:fmtDuration(weekHours),color:"#4a9edd"},
                {label:"This Month",value:fmtDuration(monthTotal),color:"#50c8a0"},
              ].map(s=>(
                <div key={s.label} style={{background:"#0a0a0a",border:"1px solid #111",borderRadius:14,padding:"12px 8px",textAlign:"center"}}>
                  <div style={{fontSize:18,fontWeight:900,color:s.color,marginBottom:3}}>{s.value}</div>
                  <div style={{fontSize:9,color:"#555",fontWeight:600,textTransform:"uppercase",letterSpacing:0.3,lineHeight:1.3}}>{s.label}</div>
                </div>
              ))}
            </div>

            {/* Today's jobs */}
            <div style={{fontSize:11,color:"#555",fontWeight:700,textTransform:"uppercase",letterSpacing:0.5,marginBottom:10}}>
              {role==="grooming_staff"?"Today's Appointments":role==="restaurant_staff"?"Active Orders":"Today's Jobs"}
            </div>

            {role==="restaurant_staff" && (
              orders.length === 0
                ? <EmptyState text="No active orders right now. New orders will appear here instantly."/>
                : orders.map(order => {
                  const isUpdating = updatingOrder === order.id
                  const conf = order.items?.[0]?.confirmation || order.items?.[0]?.raw || "Order details pending"
                  const statusColors: Record<string,string> = { new: "#e05555", confirmed: "#e07030", ready: "#50c8a0" }
                  const nextAction: Record<string,{label:string;status:string}> = {
                    new: { label: "Start Preparing", status: "confirmed" },
                    confirmed: { label: "Ready for Pickup", status: "ready" },
                    ready: { label: "Mark Completed", status: "completed" },
                  }
                  const next = nextAction[order.status]
                  const sColor = statusColors[order.status] ?? "#888"
                  return (
                    <JobCard key={order.id} color={sColor}>
                      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:10}}>
                        <div>
                          <div style={{fontSize:16,fontWeight:800,marginBottom:2,color:"#fff"}}>
                            {order.customer_phone || "Walk-in"}
                          </div>
                          <div style={{fontSize:12,color:"#666"}}>{new Date(order.created_at).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}</div>
                        </div>
                        <div style={{background:sColor+"20",border:`1px solid ${sColor}40`,borderRadius:8,padding:"4px 10px",fontSize:11,fontWeight:700,color:sColor,textTransform:"uppercase"}}>
                          {order.status}
                        </div>
                      </div>
                      <InfoBox>
                        <div style={{color:"#ccc",fontSize:13,lineHeight:1.5}}>{conf.length > 100 ? conf.slice(0,100) + "..." : conf}</div>
                      </InfoBox>
                      {next && (
                        <ActionBtn color={sColor} onClick={() => !isUpdating && updateOrderStatus(order.id, next.status)}>
                          {isUpdating ? "Updating..." : next.label}
                        </ActionBtn>
                      )}
                    </JobCard>
                  )
                })
            )}

            {role==="grooming_staff" && (
              groomingAppts.length===0
                ? <EmptyState text="No appointments today"/>
                : groomingAppts.sort((a,b)=>(a.requested_time||"").localeCompare(b.requested_time||"")).map(appt=>(
                  <JobCard key={appt.id} color={meta.color}>
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:10}}>
                      <div>
                        <div style={{fontSize:16,fontWeight:800,marginBottom:2}}>{appt.dog_name||"Dog"}</div>
                        <div style={{fontSize:12,color:"#666"}}>{appt.breed}{appt.breed&&appt.service_type?" · ":""}{appt.service_type||"Service TBD"}</div>
                      </div>
                      <div style={{textAlign:"right"}}>
                        <div style={{fontSize:15,fontWeight:800,color:"#fff"}}>{appt.requested_time||"TBD"}</div>
                        <StatusBadge status={appt.status} color={meta.color}/>
                      </div>
                    </div>
                    <InfoBox>
                      <div style={{fontWeight:600,marginBottom:2,display:"flex",alignItems:"center",gap:6}}><User size={12} color="#555"/>{appt.customer_name||"Owner"}</div>
                      {appt.customer_phone&&<a href={`tel:${appt.customer_phone}`} style={{color:meta.color,fontSize:12,textDecoration:"none",display:"flex",alignItems:"center",gap:4}}><Phone size={11}/>{appt.customer_phone}</a>}
                      {appt.notes&&<div style={{color:"#555",fontSize:12,marginTop:4}}>{appt.notes}</div>}
                    </InfoBox>
                    {appt.status==="confirmed"&&<ActionBtn color="#50c8a0" onClick={()=>{}}>Mark Done</ActionBtn>}
                    {appt.status==="completed"&&<div style={{textAlign:"center",color:"#50c8a0",fontSize:13,fontWeight:700,padding:8}}>Completed</div>}
                  </JobCard>
                ))
            )}

            {(role.includes("landscaping")||role.includes("contractor")||role==="crew") && (
              todayJobs.length===0
                ? <EmptyState text="No jobs assigned for today"/>
                : todayJobs.map(job=>(
                  <JobCard key={job.id} color={meta.color}>
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:10}}>
                      <div>
                        <div style={{fontSize:16,fontWeight:800,marginBottom:2}}>{job.title}</div>
                        {job.service_type&&<div style={{fontSize:12,color:"#666"}}>{job.service_type}</div>}
                        {job.scheduled_time&&<div style={{fontSize:12,color:"#555",marginTop:2,display:"flex",alignItems:"center",gap:4}}><Clock size={11}/>{fmt12(job.scheduled_time)}</div>}
                      </div>
                      <StatusBadge status={job.status} color={meta.color}/>
                    </div>
                    <InfoBox>
                      <div style={{fontWeight:600,marginBottom:2,display:"flex",alignItems:"center",gap:6}}><User size={12} color="#555"/>{job.client_name}</div>
                      {job.client_phone&&<a href={`tel:${job.client_phone}`} style={{color:meta.color,fontSize:12,textDecoration:"none",display:"flex",alignItems:"center",gap:4}}><Phone size={11}/>{job.client_phone}</a>}
                      {job.description&&<div style={{color:"#555",fontSize:12,marginTop:4}}>{job.description}</div>}
                      {job.value>0&&<div style={{color:"#50c8a0",fontSize:12,fontWeight:700,marginTop:4,display:"flex",alignItems:"center",gap:4}}><DollarSign size={11}/>{Number(job.value).toLocaleString()}</div>}
                    </InfoBox>
                    {(job.status==="scheduled"||job.status==="overdue")&&<ActionBtn color={job.status==="overdue"?"#f59e0b":meta.color} onClick={()=>updateJobStatus(job.id,"in_progress")}>Start Job — On Site</ActionBtn>}
                    {job.status==="in_progress"&&<ActionBtn color="#e05555" onClick={()=>updateJobStatus(job.id,"completed")}>Mark Complete</ActionBtn>}
                    {job.status==="completed"&&<div style={{textAlign:"center",color:"#50c8a0",fontSize:13,fontWeight:700,padding:8}}>Completed</div>}
                    {/* Before/After photo button — always visible */}
                    <button onClick={()=>openPhotoModal(job)}
                      style={{width:"100%",marginTop:8,background:"#111",border:"1px solid #1a1a1a",borderRadius:12,padding:"11px",color:"#888",fontSize:13,fontWeight:600,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>
                      <Camera size={14}/> {jobPhotos[job.id]?.before||jobPhotos[job.id]?.after ? "View / Update Photos" : "Add Before & After Photos"}
                    </button>
                  </JobCard>
                ))
            )}

            {/* Upcoming */}
            {monthJobs.filter(j=>j.scheduled_date>today&&j.status!=="cancelled").length>0 && (
              <>
                <div style={{fontSize:11,color:"#555",fontWeight:700,textTransform:"uppercase",letterSpacing:0.5,margin:"20px 0 10px"}}>Upcoming Jobs</div>
                {monthJobs.filter(j=>j.scheduled_date>today&&j.status!=="cancelled").slice(0,4).map(job=>(
                  <div key={job.id} style={{background:"#0a0a0a",border:"1px solid #111",borderRadius:14,padding:"14px 16px",marginBottom:8,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                    <div>
                      <div style={{fontSize:14,fontWeight:700,marginBottom:2}}>{job.title}</div>
                      <div style={{fontSize:12,color:"#555"}}>{job.client_name}{job.scheduled_time?` · ${fmt12(job.scheduled_time)}`:""}</div>
                    </div>
                    <div style={{textAlign:"right"}}>
                      <div style={{fontSize:12,color:"#888",fontWeight:600}}>{new Date(job.scheduled_date+"T12:00:00").toLocaleDateString("en-US",{month:"short",day:"numeric"})}</div>
                      <div style={{fontSize:10,color:job.status==="in_progress"?meta.color:"#444",marginTop:2,textTransform:"capitalize"}}>{job.status}</div>
                    </div>
                  </div>
                ))}
              </>
            )}
          </>
        )}

        {/*  SCHEDULE TAB  */}
        {tab==="schedule" && (
          <>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:16}}>
              <button onClick={()=>setCalMonth(d=>new Date(d.getFullYear(),d.getMonth()-1,1))} style={{background:"#111",border:"1px solid #1a1a1a",borderRadius:8,padding:"8px 12px",color:"#888",cursor:"pointer",display:"flex"}}><ChevronLeft size={16}/></button>
              <span style={{fontWeight:800,fontSize:16}}>{MONTH_NAMES[calMon]} {calYear}</span>
              <button onClick={()=>setCalMonth(d=>new Date(d.getFullYear(),d.getMonth()+1,1))} style={{background:"#111",border:"1px solid #1a1a1a",borderRadius:8,padding:"8px 12px",color:"#888",cursor:"pointer",display:"flex"}}><ChevronRight size={16}/></button>
            </div>
            {/* Day headers */}
            <div style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:1,marginBottom:1}}>
              {DAY_NAMES.map(d=><div key={d} style={{padding:"6px 0",textAlign:"center",fontSize:10,fontWeight:700,color:"#444",textTransform:"uppercase"}}>{d}</div>)}
            </div>
            {/* Calendar cells */}
            <div style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:1}}>
              {calCells.map((day,idx)=>{
                if (!day) return <div key={idx} style={{minHeight:72,background:"#050505",borderRadius:6}}/>
                const dateKey=`${calYear}-${String(calMon+1).padStart(2,"0")}-${String(day).padStart(2,"0")}`
                const dayJobList=jobsForDay(day)
                const dow = new Date(calYear, calMon, day).getDay()
                const sched = mySchedule.find(s => s.day_of_week === dow)
                const isOff = myTimeOff.some(t => t.start_date.slice(0,10) <= dateKey && t.end_date.slice(0,10) >= dateKey)
                const isToday2=dateKey===today
                const isSelected=selectedDay===dateKey
                return (
                  <div key={idx} onClick={()=>setSelectedDay(isSelected?null:dateKey)}
                    style={{minHeight:72,background:isToday2?meta.bg:isOff?"#e0703010":isSelected?"#1a1a1a":"#0a0a0a",border:`1px solid ${isToday2?meta.border:isOff?"#e0703040":isSelected?"#333":"#111"}`,borderRadius:6,padding:"5px 6px",cursor:"pointer"}}>
                    <div style={{fontSize:11,fontWeight:isToday2?800:600,color:isToday2?meta.color:"#777",marginBottom:3,display:"flex",alignItems:"center",gap:3}}>
                      {day}{isToday2&&<span style={{width:5,height:5,borderRadius:"50%",background:meta.color,display:"inline-block"}}/>}
                    </div>
                    {isOff && (
                      <div style={{background:"#e0703015",border:"1px solid #e0703040",borderRadius:3,padding:"1px 4px",fontSize:8,fontWeight:700,color:"#e07030",marginBottom:2}}>
                        Time Off
                      </div>
                    )}
                    {sched && !isOff && (
                      <div style={{background:meta.bg,border:`1px solid ${meta.border}`,borderRadius:3,padding:"1px 4px",fontSize:8,fontWeight:700,color:meta.color,marginBottom:2,whiteSpace:"nowrap"}}>
                        {fmt12(sched.start_time)}–{fmt12(sched.end_time)}
                      </div>
                    )}
                    {dayJobList.slice(0,1).map(j=>(
                      <div key={j.id} style={{background:meta.bg,border:`1px solid ${meta.border}`,borderRadius:3,padding:"1px 4px",fontSize:8,fontWeight:600,color:meta.color,marginBottom:2,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>
                        {j.scheduled_time?fmt12(j.scheduled_time)+" ":""}{j.title}
                      </div>
                    ))}
                    {dayJobList.length>1&&<div style={{fontSize:8,color:"#555"}}>+{dayJobList.length-1}</div>}
                  </div>
                )
              })}
            </div>

            {/* Selected day detail */}
            {selectedDay && (
              <div style={{marginTop:20}}>
                <div style={{fontSize:13,fontWeight:700,color:"#fff",marginBottom:12}}>
                  {new Date(selectedDay+"T12:00:00").toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric"})}
                </div>
                {/* Show shift if scheduled */}
                {(() => {
                  const dow2 = new Date(selectedDay+"T12:00:00").getDay()
                  const s = mySchedule.find(x => x.day_of_week === dow2)
                  const off = myTimeOff.find(t => t.start_date.slice(0,10) <= selectedDay && t.end_date.slice(0,10) >= selectedDay)
                  if (off) return <div style={{background:"#e0703015",border:"1px solid #e0703040",borderRadius:12,padding:"12px 16px",marginBottom:12,color:"#e07030",fontSize:13,fontWeight:700}}> Time Off</div>
                  if (s) return <div style={{background:meta.bg,border:`1px solid ${meta.border}`,borderRadius:12,padding:"12px 16px",marginBottom:12}}>
                    <div style={{fontSize:11,color:meta.color,fontWeight:700,textTransform:"uppercase",letterSpacing:0.5,marginBottom:4}}>Scheduled Shift</div>
                    <div style={{fontSize:20,fontWeight:900,color:"#fff"}}>{fmt12(s.start_time)} – {fmt12(s.end_time)}</div>
                    {s.breaks?.length > 0 && (
                      <div style={{marginTop:10,borderTop:`1px solid ${meta.border}`,paddingTop:8}}>
                        <div style={{fontSize:10,color:meta.color,fontWeight:700,textTransform:"uppercase",letterSpacing:0.5,marginBottom:6,opacity:0.7}}>Breaks</div>
                        {s.breaks.map((b: any, i: number) => (
                          <div key={i} style={{fontSize:13,color:"#888",marginBottom:3}}>{fmt12(b.start)} – {fmt12(b.end)}</div>
                        ))}
                      </div>
                    )}
                  </div>
                  return null
                })()}
                {jobsForDay(parseInt(selectedDay.split("-")[2])).length===0
                  ? (!mySchedule.find(x=>x.day_of_week===new Date(selectedDay+"T12:00:00").getDay()) && <EmptyState text="No jobs or shift this day"/>)
                  : jobsForDay(parseInt(selectedDay.split("-")[2])).map(job=>(
                    <div key={job.id} style={{background:"#0a0a0a",border:`1px solid ${meta.border}`,borderRadius:14,padding:"14px 16px",marginBottom:8}}>
                      <div style={{fontSize:15,fontWeight:700,marginBottom:4}}>{job.title}</div>
                      <div style={{fontSize:12,color:"#666",marginBottom:2,display:"flex",alignItems:"center",gap:4}}><User size={11}/>{job.client_name}</div>
                      {job.scheduled_time&&<div style={{fontSize:12,color:"#555",display:"flex",alignItems:"center",gap:4}}><Clock size={11}/>{fmt12(job.scheduled_time)}{job.duration_minutes?` · ${Math.floor(job.duration_minutes/60)}h${job.duration_minutes%60?job.duration_minutes%60+"m":""}`:""}</div>}
                      {job.value>0&&<div style={{fontSize:12,color:"#50c8a0",fontWeight:700,marginTop:4,display:"flex",alignItems:"center",gap:4}}><DollarSign size={11}/>{Number(job.value).toLocaleString()}</div>}
                      <div style={{marginTop:8}}><StatusBadge status={job.status} color={meta.color}/></div>
                    </div>
                  ))
                }
              </div>
            )}
          </>
        )}

        {/*  TIMESHEET TAB  */}
        {tab==="timesheet" && (
          <>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:16}}>
              <button onClick={()=>{const[y,m]=selectedMonth.split("-").map(Number);const prev=new Date(y,m-2,1);setSelectedMonth(`${prev.getFullYear()}-${String(prev.getMonth()+1).padStart(2,"0")}`)}} style={{background:"#111",border:"1px solid #222",borderRadius:8,padding:"8px 14px",color:"#888",fontSize:16,cursor:"pointer"}}>‹</button>
              <span style={{fontWeight:800,fontSize:15}}>{new Date(selectedMonth+"-15").toLocaleDateString("en-US",{month:"long",year:"numeric"})}</span>
              <button onClick={()=>{const[y,m]=selectedMonth.split("-").map(Number);const next=new Date(y,m,1);setSelectedMonth(`${next.getFullYear()}-${String(next.getMonth()+1).padStart(2,"0")}`)}} style={{background:"#111",border:"1px solid #222",borderRadius:8,padding:"8px 14px",color:"#888",fontSize:16,cursor:"pointer"}}>›</button>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:16}}>
              <div style={{background:"#0a0a0a",border:"1px solid #111",borderRadius:14,padding:"14px 16px"}}>
                <div style={{fontSize:10,color:"#555",fontWeight:700,textTransform:"uppercase",letterSpacing:0.5,marginBottom:6}}>Total Hours</div>
                <div style={{fontSize:28,fontWeight:900,color:meta.color}}>{fmtDuration(monthTotal)}</div>
              </div>
              <div style={{background:"#0a0a0a",border:"1px solid #111",borderRadius:14,padding:"14px 16px"}}>
                <div style={{fontSize:10,color:"#555",fontWeight:700,textTransform:"uppercase",letterSpacing:0.5,marginBottom:6}}>Days Worked</div>
                <div style={{fontSize:28,fontWeight:900,color:"#4a9edd"}}>{timecards.filter(tc=>tc.clock_out).length}</div>
              </div>
            </div>
            {timecards.length===0
              ? <EmptyState text="No timecards this month"/>
              : timecards.map((tc,i)=>{
                const mins=tc.duration_mins??(tc.clock_out?Math.round((new Date(tc.clock_out).getTime()-new Date(tc.clock_in).getTime())/60000):isClockedIn&&tc.id===timecardId?elapsedMins:0)
                const isToday2=tc.date===today
                return (
                  <div key={tc.id} style={{background:isToday2?"#0d150d":"#0a0a0a",border:`1px solid ${isToday2?meta.border:"#111"}`,borderRadius:14,padding:"14px 16px",marginBottom:8,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                    <div>
                      <div style={{fontSize:14,fontWeight:700,color:isToday2?meta.color:"#fff",marginBottom:4}}>
                        {new Date(tc.date+"T12:00:00").toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric"})}
                        {isToday2&&<span style={{fontSize:10,marginLeft:6,color:meta.color,fontWeight:600}}>TODAY</span>}
                      </div>
                      <div style={{fontSize:12,color:"#555"}}>{fmtTime(tc.clock_in)} — {tc.clock_out?fmtTime(tc.clock_out):<span style={{color:meta.color}}>Active</span>}</div>
                    </div>
                    <div style={{fontSize:18,fontWeight:800,color:tc.clock_out?"#fff":meta.color}}>{fmtDuration(mins)}</div>
                  </div>
                )
              })
            }
          </>
        )}

        {/*  SUBMIT TAB  */}
        {tab==="submit" && (
          <>
            {submitDone && (
              <div style={{background:"#50c8a015",border:"1px solid #50c8a040",borderRadius:12,padding:"12px 16px",marginBottom:16,color:"#50c8a0",fontWeight:700,fontSize:13,textAlign:"center"}}>
                 {submitDone}
              </div>
            )}

            {/* Section tabs */}
            <div style={{display:"flex",gap:6,marginBottom:20,background:"#0a0a0a",border:"1px solid #111",borderRadius:14,padding:4}}>
              {([
                {key:"photos",  label:" Photos"},
                {key:"receipts",label:" Receipts"},
                {key:"posts",   label:" Posts"},
              ] as {key:SubmitSection;label:string}[]).map(s=>(
                <button key={s.key} onClick={()=>setSubmitSection(s.key)}
                  style={{flex:1,background:submitSection===s.key?meta.bg:"transparent",border:submitSection===s.key?`1px solid ${meta.border}`:"1px solid transparent",borderRadius:10,padding:"10px 4px",color:submitSection===s.key?meta.color:"#444",fontSize:12,fontWeight:700,cursor:"pointer"}}>
                  {s.label}
                </button>
              ))}
            </div>

            {/*  PHOTOS  */}
            {submitSection==="photos" && (
              <div style={{background:"#0a0a0a",border:"1px solid #111",borderRadius:20,padding:20}}>
                <div style={{fontSize:15,fontWeight:800,color:"#fff",marginBottom:4}}>Submit a Photo</div>
                <div style={{fontSize:12,color:"#555",marginBottom:20}}>Send photos to your manager — job site, food, events</div>

                {photoPreview ? (
                  <div style={{marginBottom:16,position:"relative"}}>
                    <img src={photoPreview} style={{width:"100%",aspectRatio:"4/3",objectFit:"cover",borderRadius:12,border:"1px solid #222"}}/>
                    <button onClick={()=>{setPhotoFile(null);setPhotoPreview(null)}}
                      style={{position:"absolute",top:8,right:8,background:"rgba(0,0,0,0.7)",border:"none",borderRadius:"50%",width:28,height:28,color:"#fff",cursor:"pointer",fontSize:16,display:"flex",alignItems:"center",justifyContent:"center"}}>×</button>
                  </div>
                ) : (
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:16}}>
                    {camDenied ? (
                      <button onClick={()=>setShowCamModal(true)}
                        style={{background:"#1a0a0a",border:"1px solid #e0555540",borderRadius:12,padding:"16px",color:"#e05555",fontSize:14,fontWeight:800,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>
                        <Camera size={16}/> Camera
                      </button>
                    ) : (
                      <label style={{background:meta.color,border:"none",borderRadius:12,padding:"16px",color:"#000",fontSize:14,fontWeight:800,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>
                        <Camera size={16}/> Camera
                        <input type="file" accept="image/*" capture="environment" style={{display:"none"}}
                          onChange={e=>{const f=e.target.files?.[0];if(f){setPhotoFile(f);setPhotoPreview(URL.createObjectURL(f))};e.target.value=""}}/>
                      </label>
                    )}
                    <label style={{background:"#111",border:`1px solid ${meta.border}`,borderRadius:12,padding:"16px",color:meta.color,fontSize:14,fontWeight:800,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>
                      <ImagePlus size={16}/> Library
                      <input type="file" accept="image/*" style={{display:"none"}}
                        onChange={e=>{const f=e.target.files?.[0];if(f){setPhotoFile(f);setPhotoPreview(URL.createObjectURL(f))};e.target.value=""}}/>
                    </label>
                  </div>
                )}

                <div style={{marginBottom:14}}>
                  <div style={{fontSize:11,color:"#555",fontWeight:700,marginBottom:5}}>Caption (optional)</div>
                  <textarea value={photoCaption} onChange={e=>setPhotoCaption(e.target.value)}
                    placeholder="Describe the photo..."
                    rows={3} style={{width:"100%",background:"#111",border:"1px solid #1a1a1a",borderRadius:10,padding:"10px 12px",color:"#fff",fontSize:13,outline:"none",resize:"none",boxSizing:"border-box"}}/>
                </div>

                <button onClick={submitPhoto} disabled={!photoFile||submittingPhoto}
                  style={{width:"100%",background:photoFile?meta.color:"#111",border:"none",borderRadius:12,padding:"14px",color:photoFile?"#000":"#333",fontSize:14,fontWeight:800,cursor:photoFile?"pointer":"not-allowed",display:"flex",alignItems:"center",justifyContent:"center",gap:8,opacity:submittingPhoto?0.7:1}}>
                  <Send size={15}/> {submittingPhoto?"Submitting...":"Submit Photo"}
                </button>
              </div>
            )}

            {/*  RECEIPTS  */}
            {submitSection==="receipts" && (
              <div style={{background:"#0a0a0a",border:"1px solid #111",borderRadius:20,padding:20}}>
                <div style={{fontSize:15,fontWeight:800,color:"#fff",marginBottom:4}}>Submit a Receipt</div>
                <div style={{fontSize:12,color:"#555",marginBottom:20}}>Take a photo of your receipt — AI will scan the amount</div>

                {receiptPreview ? (
                  <div style={{marginBottom:16,position:"relative"}}>
                    <img src={receiptPreview} style={{width:"100%",maxHeight:220,objectFit:"contain",borderRadius:12,border:"1px solid #222",background:"#111"}}/>
                    <button onClick={()=>{setReceiptFile(null);setReceiptPreview(null)}}
                      style={{position:"absolute",top:8,right:8,background:"rgba(0,0,0,0.7)",border:"none",borderRadius:"50%",width:28,height:28,color:"#fff",cursor:"pointer",fontSize:16,display:"flex",alignItems:"center",justifyContent:"center"}}>×</button>
                  </div>
                ) : (
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:16}}>
                    {camDenied ? (
                      <button onClick={()=>setShowCamModal(true)}
                        style={{background:"#1a0a0a",border:"1px solid #e0555540",borderRadius:12,padding:"16px",color:"#e05555",fontSize:14,fontWeight:800,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>
                        <Camera size={16}/> Camera
                      </button>
                    ) : (
                      <label style={{background:"#50c8a0",border:"none",borderRadius:12,padding:"16px",color:"#000",fontSize:14,fontWeight:800,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>
                        <Camera size={16}/> Camera
                        <input type="file" accept="image/*" capture="environment" style={{display:"none"}}
                          onChange={e=>{const f=e.target.files?.[0];if(f){setReceiptFile(f);setReceiptPreview(URL.createObjectURL(f))};e.target.value=""}}/>
                      </label>
                    )}
                    <label style={{background:"#111",border:"1px solid #50c8a040",borderRadius:12,padding:"16px",color:"#50c8a0",fontSize:14,fontWeight:800,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>
                      <Receipt size={16}/> Library
                      <input type="file" accept="image/*" style={{display:"none"}}
                        onChange={e=>{const f=e.target.files?.[0];if(f){setReceiptFile(f);setReceiptPreview(URL.createObjectURL(f))};e.target.value=""}}/>
                    </label>
                  </div>
                )}

                <div style={{display:"flex",flexDirection:"column",gap:10,marginBottom:14}}>
                  <div>
                    <div style={{fontSize:11,color:"#555",fontWeight:700,marginBottom:5}}>Amount ($)</div>
                    <input type="number" value={receiptAmount} onChange={e=>setReceiptAmount(e.target.value)}
                      placeholder="0.00" step="0.01"
                      style={{width:"100%",background:"#111",border:"1px solid #1a1a1a",borderRadius:10,padding:"10px 12px",color:"#fff",fontSize:14,outline:"none",boxSizing:"border-box"}}/>
                  </div>
                  <div>
                    <div style={{fontSize:11,color:"#555",fontWeight:700,marginBottom:5}}>Description</div>
                    <input value={receiptDesc} onChange={e=>setReceiptDesc(e.target.value)}
                      placeholder="e.g. Fuel, supplies, materials..."
                      style={{width:"100%",background:"#111",border:"1px solid #1a1a1a",borderRadius:10,padding:"10px 12px",color:"#fff",fontSize:13,outline:"none",boxSizing:"border-box"}}/>
                  </div>
                </div>

                <button onClick={submitReceipt} disabled={!receiptFile||submittingReceipt}
                  style={{width:"100%",background:receiptFile?"#50c8a0":"#111",border:"none",borderRadius:12,padding:"14px",color:receiptFile?"#000":"#333",fontSize:14,fontWeight:800,cursor:receiptFile?"pointer":"not-allowed",display:"flex",alignItems:"center",justifyContent:"center",gap:8,opacity:submittingReceipt?0.7:1}}>
                  <Send size={15}/> {submittingReceipt?"Submitting...":"Submit Receipt"}
                </button>
              </div>
            )}

            {/*  POSTS  */}
            {submitSection==="posts" && (
              <div style={{background:"#0a0a0a",border:"1px solid #111",borderRadius:20,padding:20}}>
                <div style={{fontSize:15,fontWeight:800,color:"#fff",marginBottom:4}}>Submit a Post</div>
                <div style={{fontSize:12,color:"#555",marginBottom:20}}>Write a caption + photo — your manager approves before it posts</div>

                {postPreview && (
                  <div style={{marginBottom:16,position:"relative"}}>
                    <img src={postPreview} style={{width:"100%",aspectRatio:"4/3",objectFit:"cover",borderRadius:12,border:"1px solid #222"}}/>
                    <button onClick={()=>{setPostFile(null);setPostPreview(null)}}
                      style={{position:"absolute",top:8,right:8,background:"rgba(0,0,0,0.7)",border:"none",borderRadius:"50%",width:28,height:28,color:"#fff",cursor:"pointer",fontSize:16,display:"flex",alignItems:"center",justifyContent:"center"}}>×</button>
                  </div>
                )}

                <div style={{marginBottom:14}}>
                  <div style={{fontSize:11,color:"#555",fontWeight:700,marginBottom:5}}>Post Caption *</div>
                  <textarea value={postText} onChange={e=>setPostText(e.target.value)}
                    placeholder="Write your post... What's the story behind it?"
                    rows={4} style={{width:"100%",background:"#111",border:"1px solid #1a1a1a",borderRadius:10,padding:"10px 12px",color:"#fff",fontSize:13,outline:"none",resize:"none",boxSizing:"border-box"}}/>
                  <div style={{textAlign:"right",fontSize:10,color:"#333",marginTop:3}}>{postText.length}/300</div>
                </div>

                <button onClick={()=>pickSubmitFile(f=>{setPostFile(f)},setPostPreview,false)}
                  style={{width:"100%",background:"#111",border:"1px dashed #333",borderRadius:12,padding:"12px",color:"#555",fontSize:13,fontWeight:700,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:8,marginBottom:14}}>
                  <ImagePlus size={14}/> {postFile?"Change Photo":"Add Photo (optional)"}
                </button>

                <button onClick={submitPost} disabled={!postText.trim()||submittingPost}
                  style={{width:"100%",background:postText.trim()?"#4a9edd":"#111",border:"none",borderRadius:12,padding:"14px",color:postText.trim()?"#fff":"#333",fontSize:14,fontWeight:800,cursor:postText.trim()?"pointer":"not-allowed",display:"flex",alignItems:"center",justifyContent:"center",gap:8,opacity:submittingPost?0.7:1}}>
                  <Send size={15}/> {submittingPost?"Submitting...":"Submit for Review"}
                </button>
              </div>
            )}
          </>
        )}

        {/*  PROFILE TAB  */}
        {tab==="profile" && (
          <>
            {/* Profile card */}
            <div style={{background:"#0a0a0a",border:"1px solid #111",borderRadius:20,padding:24,marginBottom:16}}>
              <div style={{display:"flex",alignItems:"center",gap:14,marginBottom:20}}>
                <div style={{width:56,height:56,borderRadius:"50%",background:meta.bg,border:`2px solid ${meta.border}`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:22,fontWeight:900,color:meta.color}}>
                  {crewName.split(" ").map(w=>w[0]).join("").toUpperCase().slice(0,2)}
                </div>
                <div>
                  <div style={{fontSize:18,fontWeight:800}}>{crewName}</div>
                  <div style={{fontSize:13,color:"#555"}}>{user?.email}</div>
                  <div style={{fontSize:11,marginTop:2,background:meta.bg,color:meta.color,border:`1px solid ${meta.border}`,borderRadius:20,padding:"2px 10px",display:"inline-block",fontWeight:700}}>{meta.label}</div>
                </div>
              </div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                {[
                  {label:"Total Hours",value:fmtDuration(monthTotal),color:meta.color},
                  {label:"Days This Month",value:String(timecards.filter(tc=>tc.clock_out).length),color:"#4a9edd"},
                ].map(s=>(
                  <div key={s.label} style={{background:"#111",borderRadius:10,padding:"12px 14px",textAlign:"center"}}>
                    <div style={{fontSize:20,fontWeight:800,color:s.color,marginBottom:2}}>{s.value}</div>
                    <div style={{fontSize:10,color:"#555",fontWeight:600,textTransform:"uppercase"}}>{s.label}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Availability */}
            <div style={{background:"#0a0a0a",border:"1px solid #111",borderRadius:20,padding:24,marginBottom:16}}>
              <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:16}}>
                <CalendarCheck size={14} color="#555"/><span style={{fontSize:14,fontWeight:700}}>Availability</span>
              </div>
              {availMsg && (
                <div style={{background:availMsg.ok?"#50c8a015":"#e0555515",border:`1px solid ${availMsg.ok?"#50c8a040":"#e0555540"}`,borderRadius:10,padding:"10px 14px",color:availMsg.ok?"#50c8a0":"#e05555",fontSize:13,marginBottom:14}}>
                  {availMsg.text}
                </div>
              )}
              <div style={{display:"flex",flexDirection:"column",gap:8,marginBottom:16}}>
                {([
                  {day:1,label:"Mon"},{day:2,label:"Tue"},{day:3,label:"Wed"},{day:4,label:"Thu"},{day:5,label:"Fri"},{day:6,label:"Sat"},{day:0,label:"Sun"}
                ] as {day:number;label:string}[]).map(({day,label})=>{
                  const av = availability[day]
                  return (
                    <div key={day} style={{display:"flex",alignItems:"center",gap:10,background:"#111",borderRadius:10,padding:"10px 12px"}}>
                      <div style={{width:36,fontSize:12,fontWeight:700,color:"#888",flexShrink:0}}>{label}</div>
                      <button onClick={()=>setAvailability(prev=>({...prev,[day]:{...prev[day],available:!prev[day].available}}))}
                        style={{background:av.available?meta.color:"#333",border:"none",borderRadius:20,padding:"4px 12px",color:av.available?"#000":"#666",fontSize:11,fontWeight:700,cursor:"pointer",flexShrink:0,minWidth:72}}>
                        {av.available?"Available":"Off"}
                      </button>
                      {av.available && (
                        <div style={{display:"flex",alignItems:"center",gap:6,flex:1}}>
                          <input type="time" value={av.start} onChange={e=>setAvailability(prev=>({...prev,[day]:{...prev[day],start:e.target.value}}))}
                            style={{flex:1,background:"#0a0a0a",border:"1px solid #222",borderRadius:8,padding:"5px 8px",color:"#fff",fontSize:12,outline:"none"}}/>
                          <span style={{color:"#555",fontSize:11}}>to</span>
                          <input type="time" value={av.end} onChange={e=>setAvailability(prev=>({...prev,[day]:{...prev[day],end:e.target.value}}))}
                            style={{flex:1,background:"#0a0a0a",border:"1px solid #222",borderRadius:8,padding:"5px 8px",color:"#fff",fontSize:12,outline:"none"}}/>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
              <button onClick={saveAvailability} disabled={availSaving}
                style={{width:"100%",background:meta.color,border:"none",borderRadius:12,padding:"13px",color:"#000",fontSize:14,fontWeight:800,cursor:"pointer",opacity:availSaving?0.7:1}}>
                {availSaving?"Saving...":"Save Availability"}
              </button>
            </div>

            {/* Personal Info */}
            <div style={{background:"#0a0a0a",border:"1px solid #111",borderRadius:20,padding:24,marginBottom:16}}>
              <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:16}}>
                <User size={14} color="#555"/><span style={{fontSize:14,fontWeight:700}}>Personal Information</span>
              </div>
              {profileMsg && (
                <div style={{background:profileMsg.ok?"#50c8a015":"#e0555515",border:`1px solid ${profileMsg.ok?"#50c8a040":"#e0555540"}`,borderRadius:10,padding:"10px 14px",color:profileMsg.ok?"#50c8a0":"#e05555",fontSize:13,marginBottom:14}}>
                  {profileMsg.text}
                </div>
              )}
              <div style={{display:"flex",flexDirection:"column",gap:12,marginBottom:16}}>
                {[
                  {label:"Phone Number",value:profilePhone,set:setProfilePhone,type:"tel",placeholder:"+1 (555) 000-0000",Icon:Phone},
                  {label:"Home Address",value:profileAddress,set:setProfileAddress,type:"text",placeholder:"123 Main St, City, State",Icon:MapPin},
                  {label:"Start Date",value:profileStartDate,set:setProfileStartDate,type:"date",placeholder:"",Icon:CalendarCheck},
                ].map(f=>(
                  <div key={f.label}>
                    <div style={{fontSize:10,color:"#555",fontWeight:700,textTransform:"uppercase",letterSpacing:0.5,marginBottom:5,display:"flex",alignItems:"center",gap:5}}>
                      <f.Icon size={10}/>{f.label}
                    </div>
                    <input type={f.type} value={f.value} placeholder={f.placeholder}
                      onChange={e=>f.set(e.target.value)}
                      style={{width:"100%",background:"#111",border:"1px solid #1a1a1a",borderRadius:10,padding:"11px 14px",color:"#fff",fontSize:14,outline:"none",boxSizing:"border-box"}}/>
                  </div>
                ))}
              </div>
              <div style={{borderTop:"1px solid #1a1a1a",paddingTop:16,marginBottom:16}}>
                <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:12}}>
                  <Shield size={13} color="#e07030"/><span style={{fontSize:13,fontWeight:700,color:"#e07030"}}>Emergency Contact</span>
                </div>
                <div style={{display:"flex",flexDirection:"column",gap:10}}>
                  <div>
                    <div style={{fontSize:10,color:"#555",fontWeight:700,textTransform:"uppercase",letterSpacing:0.5,marginBottom:5}}>Contact Name</div>
                    <input value={emergencyName} placeholder="Full name" onChange={e=>setEmergencyName(e.target.value)}
                      style={{width:"100%",background:"#111",border:"1px solid #1a1a1a",borderRadius:10,padding:"11px 14px",color:"#fff",fontSize:14,outline:"none",boxSizing:"border-box"}}/>
                  </div>
                  <div>
                    <div style={{fontSize:10,color:"#555",fontWeight:700,textTransform:"uppercase",letterSpacing:0.5,marginBottom:5}}>Contact Phone</div>
                    <input type="tel" value={emergencyPhone} placeholder="+1 (555) 000-0000" onChange={e=>setEmergencyPhone(e.target.value)}
                      style={{width:"100%",background:"#111",border:"1px solid #1a1a1a",borderRadius:10,padding:"11px 14px",color:"#fff",fontSize:14,outline:"none",boxSizing:"border-box"}}/>
                  </div>
                </div>
              </div>
              <button onClick={saveProfile} disabled={profileSaving}
                style={{width:"100%",background:meta.color,border:"none",borderRadius:12,padding:"13px",color:"#000",fontSize:14,fontWeight:800,cursor:"pointer",opacity:profileSaving?0.7:1}}>
                {profileSaving?"Saving...":"Save Profile"}
              </button>
            </div>

            {/* Certifications & Licenses */}
            <div style={{background:"#0a0a0a",border:"1px solid #111",borderRadius:20,padding:24,marginBottom:16}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:16}}>
                <div style={{display:"flex",alignItems:"center",gap:8}}>
                  <Award size={14} color="#555"/><span style={{fontSize:14,fontWeight:700}}>Certifications &amp; Licenses</span>
                </div>
                {!showCertForm && (
                  <button onClick={()=>setShowCertForm(true)}
                    style={{background:meta.bg,border:`1px solid ${meta.border}`,borderRadius:8,padding:"7px 14px",color:meta.color,fontSize:12,fontWeight:700,cursor:"pointer"}}>
                    + Add
                  </button>
                )}
              </div>

              {certifications.length === 0 && !showCertForm && (
                <div style={{textAlign:"center",color:"#333",fontSize:13,padding:"10px 0"}}>No certifications added</div>
              )}

              {certifications.map(cert => {
                const now2 = new Date()
                const exp = cert.expiry_date ? new Date(cert.expiry_date+"T12:00:00") : null
                const daysLeft = exp ? Math.floor((exp.getTime()-now2.getTime())/86400000) : null
                const expColor = daysLeft === null ? "#888" : daysLeft < 0 ? "#e05555" : daysLeft <= 30 ? "#e05555" : daysLeft <= 90 ? "#e07030" : "#50c8a0"
                const badge = daysLeft === null ? "VALID" : daysLeft < 0 ? "EXPIRED" : daysLeft <= 90 ? "EXPIRING SOON" : "VALID"
                return (
                  <div key={cert.id} style={{display:"flex",alignItems:"center",gap:10,background:"#111",borderRadius:10,padding:"12px 14px",marginBottom:8}}>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{fontSize:13,fontWeight:700,color:"#fff",marginBottom:3}}>{cert.name}</div>
                      {cert.expiry_date && (
                        <div style={{fontSize:11,color:expColor,fontWeight:600}}>
                          Expires {new Date(cert.expiry_date+"T12:00:00").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"})}
                        </div>
                      )}
                    </div>
                    <span style={{background:`${expColor}22`,color:expColor,padding:"2px 8px",borderRadius:20,fontSize:9,fontWeight:700,flexShrink:0}}>{badge}</span>
                    <button onClick={()=>deleteCert(cert.id)}
                      style={{background:"none",border:"1px solid #1a1a1a",borderRadius:7,width:28,height:28,color:"#555",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                      <Trash2 size={12}/>
                    </button>
                  </div>
                )
              })}

              {showCertForm && (
                <div style={{background:"#111",borderRadius:12,padding:16,marginTop:8,display:"flex",flexDirection:"column",gap:10}}>
                  <div>
                    <div style={{fontSize:10,color:"#555",fontWeight:700,textTransform:"uppercase",marginBottom:5}}>Certification Name *</div>
                    <input value={newCert.name} onChange={e=>setNewCert(c=>({...c,name:e.target.value}))}
                      placeholder="e.g. Food Handler's Permit, CPR..."
                      style={{width:"100%",background:"#0a0a0a",border:"1px solid #222",borderRadius:8,padding:"9px 12px",color:"#fff",fontSize:13,outline:"none",boxSizing:"border-box"}}/>
                  </div>
                  <div>
                    <div style={{fontSize:10,color:"#555",fontWeight:700,textTransform:"uppercase",marginBottom:5}}>Issue Date</div>
                    <input type="date" value={newCert.issued_date} onChange={e=>setNewCert(c=>({...c,issued_date:e.target.value}))}
                      style={{width:"100%",background:"#0a0a0a",border:"1px solid #222",borderRadius:8,padding:"9px 12px",color:"#fff",fontSize:13,outline:"none",boxSizing:"border-box"}}/>
                  </div>
                  <div>
                    <div style={{fontSize:10,color:"#555",fontWeight:700,textTransform:"uppercase",marginBottom:5}}>Expiry Date *</div>
                    <input type="date" value={newCert.expiry_date} onChange={e=>setNewCert(c=>({...c,expiry_date:e.target.value}))}
                      style={{width:"100%",background:"#0a0a0a",border:"1px solid #222",borderRadius:8,padding:"9px 12px",color:"#fff",fontSize:13,outline:"none",boxSizing:"border-box"}}/>
                  </div>
                  <div style={{display:"flex",gap:8}}>
                    <button onClick={saveCert} disabled={savingCert||!newCert.name||!newCert.expiry_date}
                      style={{flex:1,background:meta.color,border:"none",borderRadius:10,padding:12,color:"#000",fontSize:14,fontWeight:800,cursor:"pointer",opacity:savingCert?0.7:1}}>
                      {savingCert?"Saving...":"Save"}
                    </button>
                    <button onClick={()=>{setShowCertForm(false);setNewCert({name:"",issued_date:"",expiry_date:""})}}
                      style={{background:"#1a1a1a",border:"1px solid #222",borderRadius:10,padding:"12px 16px",color:"#666",fontSize:14,cursor:"pointer"}}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Time Off */}
            <div style={{background:"#0a0a0a",border:"1px solid #111",borderRadius:20,padding:24,marginBottom:16}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:16}}>
                <div style={{fontSize:14,fontWeight:700}}>Time Off Requests</div>
                {!showTimeOffForm && (
                  <button onClick={()=>{setShowTimeOffForm(true);setTimeOffMsg(null)}}
                    style={{background:meta.bg,border:`1px solid ${meta.border}`,borderRadius:8,padding:"7px 14px",color:meta.color,fontSize:12,fontWeight:700,cursor:"pointer"}}>
                    + Request
                  </button>
                )}
              </div>

              {timeOffMsg && (
                <div style={{background:timeOffMsg.ok?"#50c8a015":"#e0555515",border:`1px solid ${timeOffMsg.ok?"#50c8a040":"#e0555540"}`,borderRadius:10,padding:"10px 14px",color:timeOffMsg.ok?"#50c8a0":"#e05555",fontSize:13,marginBottom:14}}>
                  {timeOffMsg.text}
                </div>
              )}

              {showTimeOffForm && (
                <div style={{background:"#111",borderRadius:12,padding:16,marginBottom:14,display:"flex",flexDirection:"column",gap:10}}>
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                    <div>
                      <div style={{fontSize:10,color:"#555",fontWeight:700,textTransform:"uppercase",marginBottom:5}}>Start Date</div>
                      <input type="date" value={timeOffForm.start_date} onChange={e=>setTimeOffForm(f=>({...f,start_date:e.target.value}))}
                        style={{background:"#0a0a0a",border:"1px solid #222",borderRadius:8,padding:"9px 12px",color:"#fff",fontSize:13,width:"100%",outline:"none",boxSizing:"border-box"}}/>
                    </div>
                    <div>
                      <div style={{fontSize:10,color:"#555",fontWeight:700,textTransform:"uppercase",marginBottom:5}}>End Date</div>
                      <input type="date" value={timeOffForm.end_date} onChange={e=>setTimeOffForm(f=>({...f,end_date:e.target.value}))}
                        style={{background:"#0a0a0a",border:"1px solid #222",borderRadius:8,padding:"9px 12px",color:"#fff",fontSize:13,width:"100%",outline:"none",boxSizing:"border-box"}}/>
                    </div>
                  </div>
                  <div>
                    <div style={{fontSize:10,color:"#555",fontWeight:700,textTransform:"uppercase",marginBottom:5}}>Reason (optional)</div>
                    <input value={timeOffForm.reason} placeholder="Vacation, sick leave, personal..."
                      onChange={e=>setTimeOffForm(f=>({...f,reason:e.target.value}))}
                      style={{background:"#0a0a0a",border:"1px solid #222",borderRadius:8,padding:"9px 12px",color:"#fff",fontSize:13,width:"100%",outline:"none",boxSizing:"border-box"}}/>
                  </div>
                  <div style={{display:"flex",gap:8}}>
                    <button onClick={()=>submitTimeOff(user.id, tenantId)} disabled={savingTimeOff||!timeOffForm.start_date||!timeOffForm.end_date}
                      style={{flex:1,background:meta.color,border:"none",borderRadius:10,padding:12,color:"#000",fontSize:14,fontWeight:800,cursor:"pointer",opacity:savingTimeOff?0.7:1}}>
                      {savingTimeOff?"Submitting...":"Submit Request"}
                    </button>
                    <button onClick={()=>{setShowTimeOffForm(false);setTimeOffForm({start_date:"",end_date:"",reason:""})}}
                      style={{background:"#1a1a1a",border:"1px solid #222",borderRadius:10,padding:"12px 16px",color:"#666",fontSize:14,cursor:"pointer"}}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {myTimeOff.length === 0 && !showTimeOffForm ? (
                <div style={{textAlign:"center",color:"#333",fontSize:13,padding:"10px 0"}}>No upcoming time off</div>
              ) : myTimeOff.map(to=>(
                <div key={to.id} style={{display:"flex",alignItems:"center",gap:10,background:"#111",borderRadius:10,padding:"12px 14px",marginBottom:8}}>
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{fontSize:13,fontWeight:700,color:"#e07030"}}>
                      {fmtDateLocal(to.start_date)}{to.start_date!==to.end_date?` – ${fmtDateLocal(to.end_date)}`:""}
                    </div>
                    {to.reason&&<div style={{fontSize:12,color:"#555",marginTop:2}}>{to.reason}</div>}
                  </div>
                  <button onClick={()=>cancelTimeOff(to.id, user.id)}
                    style={{background:"none",border:"1px solid #1a1a1a",borderRadius:7,padding:"5px 10px",color:"#555",fontSize:12,cursor:"pointer"}}>
                    Cancel
                  </button>
                </div>
              ))}
            </div>

            {/* Change password */}
            <div style={{background:"#0a0a0a",border:"1px solid #111",borderRadius:20,padding:24,marginTop:0}}>
              <div style={{fontSize:14,fontWeight:700,marginBottom:16}}>Change Password</div>
              {pwdMsg&&(
                <div style={{background:pwdMsg.ok?"#50c8a015":"#e0555515",border:`1px solid ${pwdMsg.ok?"#50c8a040":"#e0555540"}`,borderRadius:10,padding:"10px 14px",color:pwdMsg.ok?"#50c8a0":"#e05555",fontSize:13,marginBottom:14}}>
                  {pwdMsg.text}
                </div>
              )}
              <form onSubmit={changePassword} style={{display:"flex",flexDirection:"column",gap:12}}>
                <input type="password" value={newPwd} onChange={e=>setNewPwd(e.target.value)} placeholder="New password (min 6 characters)"
                  style={{background:"#111",border:"1px solid #222",borderRadius:10,padding:"12px 14px",color:"#fff",fontSize:14,outline:"none",width:"100%",boxSizing:"border-box"}}/>
                <button type="submit" disabled={pwdSaving} style={{background:meta.color,border:"none",borderRadius:10,padding:"13px",color:"#000",fontSize:14,fontWeight:800,cursor:pwdSaving?"not-allowed":"pointer",opacity:pwdSaving?0.7:1}}>
                  {pwdSaving?"Updating...":"Update Password"}
                </button>
              </form>
            </div>
          </>
        )}
      </div>

      {/*  Clock-out Notes Modal  */}
      {showClockOutModal && (
        <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.85)",zIndex:300,display:"flex",alignItems:"flex-end",justifyContent:"center"}}
          onClick={e=>{if(e.target===e.currentTarget)setShowClockOutModal(false)}}>
          <div style={{background:"#0d0d0d",border:"1px solid #1a1a1a",borderRadius:"20px 20px 0 0",padding:24,width:"100%",maxWidth:480,maxHeight:"80vh",overflowY:"auto"}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:20}}>
              <div>
                <div style={{fontSize:17,fontWeight:800,color:"#fff"}}>End of Shift</div>
                <div style={{fontSize:13,color:"#555",marginTop:3}}>{fmtDuration(elapsedMins)} worked</div>
              </div>
              <button onClick={()=>setShowClockOutModal(false)} style={{background:"#111",border:"1px solid #222",borderRadius:8,width:32,height:32,color:"#888",cursor:"pointer",fontSize:16,display:"flex",alignItems:"center",justifyContent:"center"}}>×</button>
            </div>
            <div style={{marginBottom:16}}>
              <div style={{fontSize:11,color:"#555",fontWeight:700,textTransform:"uppercase",letterSpacing:0.5,marginBottom:8}}>Shift Notes</div>
              <textarea value={clockOutNotes} onChange={e=>setClockOutNotes(e.target.value)}
                placeholder="How did the shift go? Any issues to report?"
                rows={4} style={{width:"100%",background:"#111",border:"1px solid #1a1a1a",borderRadius:12,padding:"12px 14px",color:"#fff",fontSize:14,outline:"none",resize:"none",boxSizing:"border-box"}}/>
            </div>
            <div style={{display:"flex",gap:10}}>
              <button onClick={()=>clockOut("")}
                style={{flex:1,background:"#111",border:"1px solid #222",borderRadius:14,padding:16,color:"#888",fontSize:14,fontWeight:700,cursor:"pointer"}}>
                Skip
              </button>
              <button onClick={()=>clockOut(clockOutNotes)} disabled={clockingOut}
                style={{flex:1,background:"#1a0a0a",border:"1px solid #e0555540",borderRadius:14,padding:16,color:"#e05555",fontSize:15,fontWeight:900,cursor:clockingOut?"not-allowed":"pointer",opacity:clockingOut?0.7:1}}>
                {clockingOut?"Clocking Out...":"Clock Out"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/*  Call-out Modal  */}
      {showCallOut && (
        <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.85)",zIndex:300,display:"flex",alignItems:"flex-end",justifyContent:"center"}}
          onClick={e=>{if(e.target===e.currentTarget)setShowCallOut(false)}}>
          <div style={{background:"#0d0d0d",border:"1px solid #1a1a1a",borderRadius:"20px 20px 0 0",padding:24,width:"100%",maxWidth:480,maxHeight:"80vh",overflowY:"auto"}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:20}}>
              <div>
                <div style={{fontSize:17,fontWeight:800,color:"#fff"}}>Report Absence</div>
                <div style={{fontSize:13,color:"#555",marginTop:3}}>{new Date().toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric"})}</div>
              </div>
              <button onClick={()=>setShowCallOut(false)} style={{background:"#111",border:"1px solid #222",borderRadius:8,width:32,height:32,color:"#888",cursor:"pointer",fontSize:16,display:"flex",alignItems:"center",justifyContent:"center"}}>×</button>
            </div>
            <div style={{marginBottom:16}}>
              <div style={{fontSize:11,color:"#555",fontWeight:700,textTransform:"uppercase",letterSpacing:0.5,marginBottom:8}}>Reason</div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
                {(["sick","personal","emergency","other"] as const).map(r=>(
                  <button key={r} onClick={()=>setCallOutReason(r)}
                    style={{background:callOutReason===r?meta.color:"#111",border:`1px solid ${callOutReason===r?meta.color:"#222"}`,borderRadius:10,padding:"11px",color:callOutReason===r?"#000":"#888",fontSize:13,fontWeight:700,cursor:"pointer",textTransform:"capitalize"}}>
                    {r.charAt(0).toUpperCase()+r.slice(1)}
                  </button>
                ))}
              </div>
            </div>
            <div style={{marginBottom:20}}>
              <div style={{fontSize:11,color:"#555",fontWeight:700,textTransform:"uppercase",letterSpacing:0.5,marginBottom:8}}>Notes</div>
              <textarea value={callOutNotes} onChange={e=>setCallOutNotes(e.target.value)}
                placeholder="Anything the manager should know? (optional)"
                rows={3} style={{width:"100%",background:"#111",border:"1px solid #1a1a1a",borderRadius:12,padding:"12px 14px",color:"#fff",fontSize:14,outline:"none",resize:"none",boxSizing:"border-box"}}/>
            </div>
            <button onClick={submitCallOut} disabled={submittingCallOut}
              style={{width:"100%",background:meta.color,border:"none",borderRadius:14,padding:18,color:"#000",fontSize:16,fontWeight:900,cursor:submittingCallOut?"not-allowed":"pointer",opacity:submittingCallOut?0.7:1,display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>
              <AlertTriangle size={16}/> {submittingCallOut?"Submitting...":"Notify Manager"}
            </button>
          </div>
        </div>
      )}

      {/* Camera permission modal */}
      {showCamModal && (
        <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.88)",zIndex:500,display:"flex",alignItems:"center",justifyContent:"center",padding:24}}>
          <div style={{background:"#111",border:"1px solid #222",borderRadius:20,padding:28,maxWidth:340,width:"100%"}}>
            <div style={{fontSize:36,textAlign:"center",marginBottom:12}}></div>
            <div style={{fontSize:17,fontWeight:800,color:"#fff",textAlign:"center",marginBottom:8}}>Camera Access Needed</div>
            <div style={{fontSize:13,color:"#888",lineHeight:1.65,textAlign:"center",marginBottom:20}}>
              {camDenied
                ? "Camera was blocked. To fix it:\n\n iOS: Settings → Safari (or your browser) → Camera → Allow\n\n Android: Settings → Apps → [Browser] → Permissions → Camera → Allow"
                : "Allow this app to use your camera for photos and receipts."}
            </div>
            <button onClick={askCameraPermission} disabled={camRequesting}
              style={{width:"100%",background:meta.color,border:"none",borderRadius:12,padding:"13px",color:"#000",fontSize:14,fontWeight:800,cursor:"pointer",marginBottom:10,opacity:camRequesting?0.6:1}}>
              {camRequesting ? "Requesting…" : "Request Camera Access"}
            </button>
            <button onClick={()=>setShowCamModal(false)}
              style={{width:"100%",background:"transparent",border:"1px solid #222",borderRadius:12,padding:"12px",color:"#666",fontSize:14,cursor:"pointer"}}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Bottom nav */}
      <div style={{position:"fixed",bottom:0,left:0,right:0,background:"#080808",borderTop:"1px solid #111",display:"flex",zIndex:20,paddingBottom:"env(safe-area-inset-bottom, 0px)"}}>
        {([
          {key:"dashboard", Icon:Home,     label:"Home"},
          {key:"schedule",  Icon:Calendar,  label:"Schedule"},
          {key:"timesheet", Icon:Clock,     label:"Time"},
          {key:"submit",    Icon:Upload,    label:"Submit"},
          {key:"profile",   Icon:User,      label:"Profile"},
        ] as {key:Tab;Icon:any;label:string}[]).map(({key,Icon,label})=>(
          <button key={key} onClick={()=>setTab(key)} style={{flex:1,padding:"10px 0 8px",background:"transparent",border:"none",cursor:"pointer",display:"flex",flexDirection:"column",alignItems:"center",gap:3,WebkitTapHighlightColor:"transparent"}}>
            <Icon size={20} color={tab===key?meta.color:"#444"} strokeWidth={tab===key?2.2:1.6}/>
            <span style={{fontSize:9,fontWeight:700,color:tab===key?meta.color:"#444",letterSpacing:0.2}}>{label}</span>
          </button>
        ))}
      </div>

      {/*  Before/After Photo Modal  */}
      {photoModalJob && (
        <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.85)",zIndex:200,display:"flex",alignItems:"flex-end",justifyContent:"center"}}
          onClick={e=>{if(e.target===e.currentTarget)setPhotoModalJob(null)}}>
          <div style={{background:"#0d0d0d",border:"1px solid #1a1a1a",borderRadius:"20px 20px 0 0",padding:24,width:"100%",maxWidth:480,maxHeight:"85vh",overflowY:"auto"}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:20}}>
              <div>
                <div style={{fontSize:16,fontWeight:800,color:"#fff"}}>{photoModalJob.title}</div>
                <div style={{fontSize:12,color:"#555",marginTop:2}}>{photoModalJob.client_name}</div>
              </div>
              <button onClick={()=>setPhotoModalJob(null)} style={{background:"#111",border:"1px solid #222",borderRadius:8,width:32,height:32,color:"#888",cursor:"pointer",fontSize:16}}>×</button>
            </div>

            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
              {(["before","after"] as const).map(type=>{
                const url = jobPhotos[photoModalJob.id]?.[type]
                const isUploading = photoUploading === type
                return (
                  <div key={type}>
                    <div style={{fontSize:11,fontWeight:700,color:"#555",textTransform:"uppercase",letterSpacing:0.5,marginBottom:8,textAlign:"center"}}>
                      {type === "before" ? "Before" : "After"}
                    </div>
                    {url ? (
                      <div>
                        <img src={url} alt={type} style={{width:"100%",aspectRatio:"4/3",objectFit:"cover",borderRadius:10,border:`1px solid ${type==="after"?"#50c8a044":"#1a1a1a"}`,display:"block"}}/>
                        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6,marginTop:8}}>
                          <button onClick={()=>pickPhoto(type,true)} style={{display:"block",textAlign:"center",padding:"8px 4px",background:"#111",border:"1px solid #222",borderRadius:8,color:"#888",fontSize:11,fontWeight:600,cursor:"pointer",width:"100%"}}>
                            Camera
                          </button>
                          <button onClick={()=>pickPhoto(type,false)} style={{display:"block",textAlign:"center",padding:"8px 4px",background:"#111",border:"1px solid #222",borderRadius:8,color:"#888",fontSize:11,fontWeight:600,cursor:"pointer",width:"100%"}}>
                            Library
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div style={{aspectRatio:"4/3",background:"#111",border:"1px dashed #222",borderRadius:10,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:10}}>
                        {isUploading ? (
                          <div style={{color:meta.color,fontSize:13,fontWeight:600}}>Uploading...</div>
                        ) : (
                          <>
                            <div style={{display:"flex",justifyContent:"center",marginBottom:4}}>{type==="before"?<Camera size={24} color="#555"/>:<Camera size={24} color="#50c8a0"/>}</div>
                            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6,width:"80%"}}>
                              <button onClick={()=>pickPhoto(type,true)} style={{display:"block",textAlign:"center",padding:"10px 4px",background:meta.color,border:"none",borderRadius:10,color:"#000",fontSize:12,fontWeight:800,cursor:"pointer",width:"100%"}}>
                                Camera
                              </button>
                              <button onClick={()=>pickPhoto(type,false)} style={{display:"block",textAlign:"center",padding:"10px 4px",background:"#1a1a1a",border:`1px solid ${meta.color}`,borderRadius:10,color:meta.color,fontSize:12,fontWeight:800,cursor:"pointer",width:"100%"}}>
                                Library
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            {jobPhotos[photoModalJob.id]?.before && jobPhotos[photoModalJob.id]?.after && (
              <div style={{marginTop:16,background:"#50c8a015",border:"1px solid #50c8a030",borderRadius:12,padding:"12px 16px",textAlign:"center",color:"#50c8a0",fontWeight:700,fontSize:14}}>
                Both photos submitted — owner can see the difference!
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function JobCard({children,color}:{children:React.ReactNode;color:string}) {
  return <div style={{background:"#0a0a0a",border:"1px solid #1a1a1a",borderRadius:16,padding:18,marginBottom:12,borderLeft:`3px solid ${color}`}}>{children}</div>
}
function InfoBox({children}:{children:React.ReactNode}) {
  return <div style={{background:"#111",borderRadius:10,padding:"10px 12px",marginBottom:12,fontSize:13}}>{children}</div>
}
function ActionBtn({children,color,onClick}:{children:React.ReactNode;color:string;onClick:()=>void}) {
  return <button onClick={onClick} style={{width:"100%",background:color,border:"none",borderRadius:12,padding:14,color:color==="#e05555"?"#fff":"#000",fontSize:14,fontWeight:800,cursor:"pointer"}}>{children}</button>
}
function StatusBadge({status,color}:{status:string;color:string}) {
  const map:Record<string,string> = {scheduled:color,in_progress:"#e07030",completed:"#50c8a0",cancelled:"#555",confirmed:color,new:color,overdue:"#f59e0b"}
  const c=map[status]||"#555"
  return <span style={{background:`${c}22`,color:c,padding:"2px 10px",borderRadius:20,fontSize:10,fontWeight:700,textTransform:"capitalize"}}>{status.replace("_"," ")}</span>
}
function EmptyState({text}:{text:string}) {
  return (
    <div style={{background:"#0a0a0a",border:"1px solid #111",borderRadius:14,padding:"28px 20px",textAlign:"center"}}>
      <p style={{color:"#444",fontSize:13}}>{text}</p>
    </div>
  )
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/")
  const rawData = atob(base64)
  return Uint8Array.from([...rawData].map(c => c.charCodeAt(0)))
}
