"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Eye, EyeOff, ArrowLeft, Plus, Trash2, Check, Copy, RefreshCw, ChevronRight } from "lucide-react"

/*  types  */
interface Tenant {
  id: string; name: string; business_type: string
  phone: string | null; email?: string | null; created_at: string
}
interface Settings {
  // Social
  instagramAccessToken: string; instagramUserId: string
  facebookAccessToken: string;  facebookPageId: string
  tiktokAccessToken: string
  // AI Phone
  retellApiKey: string; retellAgentId: string; retellFromNumber: string
  // Google
  googleReviewLink: string; googleBusinessId: string; googleAccessToken: string
  // SMS
  twilioAccountSid: string; twilioAuthToken: string; twilioPhoneNumber: string
  // Features
  enableAICalls: boolean; enableSMS: boolean; enableSocial: boolean
  enableReviews: boolean; enableRebook: boolean; enableBrain: boolean
  // Account
  newPassword: string
}

const BLANK: Settings = {
  instagramAccessToken:"", instagramUserId:"",
  facebookAccessToken:"",  facebookPageId:"", tiktokAccessToken:"",
  retellApiKey:"", retellAgentId:"", retellFromNumber:"",
  googleReviewLink:"", googleBusinessId:"", googleAccessToken:"",
  twilioAccountSid:"", twilioAuthToken:"", twilioPhoneNumber:"",
  enableAICalls:false, enableSMS:false, enableSocial:false,
  enableReviews:false, enableRebook:false, enableBrain:false,
  newPassword:"",
}

const BIZ_TYPES = ["grooming","landscaping","restaurant","contractor","salon","spa","cleaning","gym","retail","bakery","clinic","photography"]

const FEATURES = [
  { key:"enableAICalls", label:"AI Phone Calls",    desc:"Retell AI answers inbound calls" },
  { key:"enableSMS",     label:"SMS Campaigns",     desc:"Bulk & automated SMS to customers" },
  { key:"enableSocial",  label:"Social Media",      desc:"Auto-post to Instagram, Facebook, TikTok" },
  { key:"enableReviews", label:"Review Requests",   desc:"Auto-send Google review asks post-service" },
  { key:"enableRebook",  label:"Rebook Reminders",  desc:"Bring customers back automatically" },
  { key:"enableBrain",   label:"AI Business Brain", desc:"Daily briefings & market intelligence" },
]

/*  helpers  */
const inp: React.CSSProperties = {
  width:"100%", background:"#0d0d0d", border:"1px solid #1e1e1e",
  borderRadius:8, padding:"10px 12px", color:"#fff", fontSize:13,
  outline:"none", boxSizing:"border-box",
}
const lbl: React.CSSProperties = { fontSize:11, color:"#555", fontWeight:700, marginBottom:5, display:"block" }

function genPassword() {
  const c = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$"
  return Array.from({length:14},()=>c[Math.floor(Math.random()*c.length)]).join("")
}

function setupScore(s: Settings) {
  return [
    !!(s.instagramAccessToken && s.instagramUserId),
    !!(s.retellApiKey && s.retellAgentId),
    !!(s.googleReviewLink),
    !!(s.twilioAccountSid && s.twilioAuthToken),
  ].filter(Boolean).length
}

function SecretField({ label, value, onChange, placeholder, hint }: {
  label:string; value:string; onChange:(v:string)=>void; placeholder?:string; hint?:string
}) {
  const [show,setShow] = useState(false)
  return (
    <div>
      <label style={lbl}>{label}</label>
      <div style={{position:"relative"}}>
        <input type={show?"text":"password"} value={value} onChange={e=>onChange(e.target.value)}
          placeholder={placeholder??"Paste here..."} style={{...inp,paddingRight:36}} />
        <button type="button" onClick={()=>setShow(p=>!p)}
          style={{position:"absolute",right:10,top:"50%",transform:"translateY(-50%)",background:"none",border:"none",color:"#555",cursor:"pointer"}}>
          {show ? <EyeOff size={14}/> : <Eye size={14}/>}
        </button>
      </div>
      {hint && <div style={{fontSize:11,color:"#333",marginTop:4}}>{hint}</div>}
    </div>
  )
}

function Toggle({on,onToggle}:{on:boolean;onToggle:()=>void}) {
  return (
    <button onClick={onToggle}
      style={{width:44,height:24,borderRadius:12,border:"none",cursor:"pointer",background:on?"#800000":"#222",position:"relative",transition:"background 0.2s",flexShrink:0}}>
      <span style={{position:"absolute",top:2,left:on?22:2,width:20,height:20,borderRadius:"50%",background:"#fff",transition:"left 0.2s"}}/>
    </button>
  )
}

function SectionHead({title,icon,done}:{title:string;icon:string;done?:boolean}) {
  return (
    <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:16,paddingBottom:10,borderBottom:"1px solid #111"}}>
      <span style={{fontSize:18}}>{icon}</span>
      <span style={{fontSize:13,fontWeight:800,color:"#ccc"}}>{title}</span>
      {done!==undefined && (
        <span style={{marginLeft:"auto",fontSize:11,fontWeight:700,
          color:done?"#50c8a0":"#555",background:done?"#50c8a015":"#111",
          border:`1px solid ${done?"#50c8a030":"#222"}`,borderRadius:6,padding:"2px 8px"}}>
          {done?" Complete":"Incomplete"}
        </span>
      )}
    </div>
  )
}

/*  MAIN  */
type View = "list" | "new" | "edit"

export default function AdminPage() {
  const [view,    setView]    = useState<View>("list")
  const [tenants, setTenants] = useState<Tenant[]>([])
  const [settings,setSettings]= useState<Record<string,Settings>>({})
  const [selected,setSelected]= useState<Tenant|null>(null)
  const [loading, setLoading] = useState(true)
  const [saving,  setSaving]  = useState(false)
  const [toast,   setToast]   = useState<{ok:boolean;msg:string}|null>(null)
  const [token,   setToken]   = useState("")
  const [copied,  setCopied]  = useState<string|null>(null)

  // New client wizard
  const [alertPhone, setAlertPhone] = useState("")
  const [alertPhoneSaving, setAlertPhoneSaving] = useState(false)
  const [alertPhoneMsg, setAlertPhoneMsg] = useState<{ok:boolean;text:string}|null>(null)

  const [wizStep, setWizStep] = useState(1)
  const [newInfo, setNewInfo] = useState({businessName:"",businessType:"",email:"",phone:"",googleReviewLink:""})
  const [newFeatures, setNewFeatures] = useState({enableAICalls:false,enableSMS:false,enableSocial:false,enableReviews:false,enableRebook:false,enableBrain:false})
  const [newKeys, setNewKeys] = useState({retellApiKey:"",retellAgentId:"",retellFromNumber:"",twilioAccountSid:"",twilioAuthToken:"",twilioPhoneNumber:"",instagramAccessToken:"",instagramUserId:"",facebookAccessToken:"",facebookPageId:"",tiktokAccessToken:"",googleReviewLink:"",googleBusinessId:"",googleAccessToken:""})
  const [newPwd, setNewPwd] = useState(genPassword())
  const [createdCreds, setCreatedCreds] = useState<{email:string;setupLink:string;smsSent:boolean}|null>(null)

  const sf  = selected ? (settings[selected.id] ?? BLANK) : BLANK
  const setSF = (p: Partial<Settings>) => {
    if(!selected) return
    setSettings(prev=>({...prev,[selected.id]:{...(prev[selected.id]??BLANK),...p}}))
  }

  function showToast(ok:boolean,msg:string) {
    setToast({ok,msg})
    setTimeout(()=>setToast(null),5000)
  }

  function copyText(text:string,key:string) {
    navigator.clipboard.writeText(text)
    setCopied(key)
    setTimeout(()=>setCopied(null),2000)
  }

  useEffect(()=>{
    supabase.auth.getUser().then(({data:{user}})=>{
      if(!user) return
      supabase.from("profiles").select("phone").eq("id",user.id).single().then(({data})=>{
        if(data?.phone) setAlertPhone(data.phone)
      })
    })
  },[])

  useEffect(()=>{
    supabase.auth.getSession().then(({data})=>{
      const tok = data.session?.access_token??""
      setToken(tok)
      fetch("/api/admin/tenants",{headers:{authorization:`Bearer ${tok}`}})
        .then(r=>r.json())
        .then(async d=>{
          const list:Tenant[] = d.tenants??[]
          setTenants(list)
          const entries = await Promise.all(list.map(async t=>{
            const res = await fetch(`/api/admin/setup?tenantId=${t.id}`,{headers:{authorization:`Bearer ${tok}`}})
            const json = await res.json()
            return [t.id, json.settings?{...BLANK,...json.settings}:BLANK] as const
          }))
          setSettings(Object.fromEntries(entries))
          setLoading(false)
        }).catch(()=>setLoading(false))
    })
  },[])

  async function saveAlertPhone() {
    setAlertPhoneSaving(true)
    setAlertPhoneMsg(null)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const { error } = await supabase.from("profiles").update({ phone: alertPhone }).eq("id", user.id)
    setAlertPhoneMsg(error ? { ok: false, text: error.message } : { ok: true, text: "Saved — alerts will go to this number" })
    setAlertPhoneSaving(false)
    setTimeout(() => setAlertPhoneMsg(null), 4000)
  }

  async function saveClient() {
    if(!selected) return
    setSaving(true)
    const res = await fetch("/api/admin/setup",{
      method:"POST",
      headers:{"Content-Type":"application/json",authorization:`Bearer ${token}`},
      body:JSON.stringify({tenantId:selected.id, settings:sf}),
    })
    const d = await res.json()
    showToast(!d.error, d.error??" All settings saved!")
    setSaving(false)
  }

  async function deleteClient(t:Tenant) {
    if(!confirm(`Permanently delete "${t.name}" and all their data?`)) return
    await fetch("/api/admin/create-client",{
      method:"DELETE",
      headers:{"Content-Type":"application/json",authorization:`Bearer ${token}`},
      body:JSON.stringify({tenantId:t.id}),
    })
    setTenants(prev=>prev.filter(x=>x.id!==t.id))
    if(selected?.id===t.id){ setSelected(null); setView("list") }
  }

  async function createAndSend() {
    setSaving(true)
    const res = await fetch("/api/admin/onboard",{
      method:"POST",
      headers:{"Content-Type":"application/json",authorization:`Bearer ${token}`},
      body:JSON.stringify({
        ...newInfo,
        googleReviewLink: newKeys.googleReviewLink||newInfo.googleReviewLink,
        features: newFeatures,
        integrations: newKeys,
      }),
    })
    const d = await res.json()
    if(d.error){ showToast(false,d.error); setSaving(false); return }
    setCreatedCreds({email:newInfo.email, setupLink:d.credentials?.setupLink??"Not available: client can use Forgot password", smsSent:d.smsSent})
    const tr = await fetch("/api/admin/tenants",{headers:{authorization:`Bearer ${token}`}})
    const td = await tr.json()
    const list:Tenant[] = td.tenants??[]
    setTenants(list)
    const settingsEntries = await Promise.all(list.map(async t=>{
      const r = await fetch(`/api/admin/setup?tenantId=${t.id}`,{headers:{authorization:`Bearer ${token}`}})
      const j = await r.json()
      return [t.id, j.settings?{...BLANK,...j.settings}:BLANK] as const
    }))
    setSettings(Object.fromEntries(settingsEntries))
    setSaving(false)
    setWizStep(5) // success step
  }

  function resetWizard() {
    setWizStep(1)
    setNewInfo({businessName:"",businessType:"",email:"",phone:"",googleReviewLink:""})
    setNewFeatures({enableAICalls:false,enableSMS:false,enableSocial:false,enableReviews:false,enableRebook:false,enableBrain:false})
    setNewKeys({retellApiKey:"",retellAgentId:"",retellFromNumber:"",twilioAccountSid:"",twilioAuthToken:"",twilioPhoneNumber:"",instagramAccessToken:"",instagramUserId:"",facebookAccessToken:"",facebookPageId:"",tiktokAccessToken:"",googleReviewLink:"",googleBusinessId:"",googleAccessToken:""})
    setNewPwd(genPassword())
    setCreatedCreds(null)
  }

  /*  Toast  */
  const Toast = toast ? (
    <div style={{position:"fixed",bottom:24,left:"50%",transform:"translateX(-50%)",
      background:toast.ok?"#50c8a0":"#e05555",color:"#000",fontWeight:700,fontSize:13,
      borderRadius:10,padding:"12px 20px",zIndex:9999,boxShadow:"0 4px 20px rgba(0,0,0,0.5)",
      maxWidth:"90vw",textAlign:"center"}}>
      {toast.msg}
    </div>
  ) : null

  /*  WIZARD SUCCESS  */
  if(view==="new" && wizStep===5 && createdCreds) return (
    <div style={{padding:"24px 20px",maxWidth:500,margin:"0 auto"}}>
      {Toast}
      <div style={{textAlign:"center",marginBottom:32}}>
        <div style={{fontSize:52,marginBottom:12}}></div>
        <div style={{fontSize:22,fontWeight:900,color:"#fff"}}>{newInfo.businessName} is live!</div>
        <div style={{fontSize:13,color:"#555",marginTop:6}}>
          Account created · {createdCreds.smsSent?"SMS sent ":"No phone — share credentials below"}
        </div>
      </div>
      <div style={{background:"#0a0a0a",border:"1px solid #1a1a1a",borderRadius:16,padding:20,marginBottom:16}}>
        <div style={{fontSize:11,fontWeight:700,color:"#555",textTransform:"uppercase",letterSpacing:0.5,marginBottom:14}}>Login Credentials</div>
        {[
          {label:"Login URL",value:"https://app.creaivelabs.com",key:"url"},
          {label:"Email",    value:createdCreds.email,          key:"email"},
          {label:"Set-password link (one-time)", value:createdCreds.setupLink, key:"pw"},
        ].map(row=>(
          <div key={row.key} style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"10px 0",borderBottom:"1px solid #111"}}>
            <div>
              <div style={{fontSize:11,color:"#444",marginBottom:3}}>{row.label}</div>
              <div style={{fontSize:13,color:"#fff",fontFamily:"monospace",fontWeight:600}}>{row.value}</div>
            </div>
            <button onClick={()=>copyText(row.value,row.key)}
              style={{background:copied===row.key?"#50c8a020":"#111",border:`1px solid ${copied===row.key?"#50c8a040":"#222"}`,borderRadius:8,padding:"6px 12px",color:copied===row.key?"#50c8a0":"#555",fontSize:11,fontWeight:700,cursor:"pointer",display:"flex",alignItems:"center",gap:4}}>
              {copied===row.key?<Check size={11}/>:<Copy size={11}/>}
              {copied===row.key?"Copied":"Copy"}
            </button>
          </div>
        ))}
      </div>
      <div style={{display:"flex",gap:10}}>
        <button onClick={()=>{resetWizard();setView("new")}}
          style={{flex:1,background:"#800000",border:"none",borderRadius:10,padding:"13px 0",color:"#fff",fontSize:13,fontWeight:700,cursor:"pointer"}}>
          + Add Another
        </button>
        <button onClick={()=>{resetWizard();setView("list")}}
          style={{flex:1,background:"#111",border:"1px solid #222",borderRadius:10,padding:"13px 0",color:"#888",fontSize:13,fontWeight:700,cursor:"pointer"}}>
          View All Clients
        </button>
      </div>
    </div>
  )

  /*  NEW CLIENT WIZARD  */
  if(view==="new") {
    const canStep1 = !!(newInfo.businessName && newInfo.businessType && newInfo.email)
    const STEPS = ["Business","Features","AI & SMS","Social","Review"]

    return (
      <div style={{padding:"24px 20px",maxWidth:620,margin:"0 auto"}}>
        {Toast}
        {/* Header */}
        <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:24}}>
          <button onClick={()=>{resetWizard();setView("list")}}
            style={{background:"#111",border:"1px solid #222",borderRadius:8,padding:"8px 12px",color:"#888",cursor:"pointer",display:"flex",alignItems:"center",gap:6,fontSize:13}}>
            <ArrowLeft size={13}/> Back
          </button>
          <div>
            <div style={{fontSize:16,fontWeight:800,color:"#fff"}}>Onboard New Client</div>
            <div style={{fontSize:11,color:"#555"}}>Step {wizStep} of 5 — {STEPS[wizStep-1]}</div>
          </div>
        </div>

        {/* Step bar */}
        <div style={{display:"flex",gap:4,marginBottom:28}}>
          {STEPS.map((s,i)=>(
            <div key={s} style={{flex:1,height:4,borderRadius:2,background:wizStep>i+1?"#800000":wizStep===i+1?"#cc3333":"#1a1a1a"}}/>
          ))}
        </div>

        {/*  STEP 1: Business Info  */}
        {wizStep===1 && (
          <div style={{display:"flex",flexDirection:"column",gap:14}}>
            <div style={{fontSize:16,fontWeight:800,color:"#fff",marginBottom:4}}>Business Details</div>

            <div><label style={lbl}>Business Name *</label>
              <input value={newInfo.businessName} onChange={e=>setNewInfo(p=>({...p,businessName:e.target.value}))} placeholder="e.g. Smith's Barbershop" style={inp}/>
            </div>

            <div><label style={lbl}>Business Type *</label>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:6}}>
                {["Restaurant ","Grooming ","Contractor ","Landscaping ","Salon ","Cleaning ","Gym ","Retail ","Clinic ","Bakery ","Other ","Custom "].map(bt=>{
                  const id = bt.split(" ")[0].toLowerCase()
                  const isCustom = id==="custom"
                  if(isCustom) return (
                    <div key="custom" style={{gridColumn:"1/-1"}}>
                      <input list="biz-types" value={["restaurant","grooming","contractor","landscaping","salon","cleaning","gym","retail","clinic","bakery","other"].includes(newInfo.businessType)?"":newInfo.businessType}
                        onChange={e=>setNewInfo(p=>({...p,businessType:e.target.value.toLowerCase().replace(/\s+/g,"_")}))}
                        placeholder="Type custom business type..." style={inp}/>
                      <datalist id="biz-types">{BIZ_TYPES.map(t=><option key={t} value={t}/>)}</datalist>
                    </div>
                  )
                  return (
                    <button key={id} onClick={()=>setNewInfo(p=>({...p,businessType:id}))}
                      style={{background:newInfo.businessType===id?"#1a0000":"#0d0d0d",border:`1.5px solid ${newInfo.businessType===id?"#800000":"#1a1a1a"}`,borderRadius:8,padding:"8px 6px",cursor:"pointer",fontSize:12,fontWeight:600,color:newInfo.businessType===id?"#fff":"#555",textAlign:"center"}}>
                      {bt}
                    </button>
                  )
                })}
              </div>
            </div>

            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
              <div><label style={lbl}>Owner Email *</label>
                <input type="email" value={newInfo.email} onChange={e=>setNewInfo(p=>({...p,email:e.target.value}))} placeholder="owner@business.com" style={inp}/>
              </div>
              <div><label style={lbl}>Phone (for welcome SMS)</label>
                <input type="tel" value={newInfo.phone} onChange={e=>setNewInfo(p=>({...p,phone:e.target.value}))} placeholder="+1 (555) 000-0000" style={inp}/>
              </div>
            </div>

            <div><label style={lbl}>Google Review Link</label>
              <input value={newInfo.googleReviewLink} onChange={e=>setNewInfo(p=>({...p,googleReviewLink:e.target.value}))} placeholder="https://g.page/r/..." style={inp}/>
            </div>

            <div style={{background:"#0d0d0d",border:"1px solid #1a1a1a",borderRadius:10,padding:"12px 14px"}}>
              <div style={{fontSize:11,color:"#555",marginBottom:8}}>Auto-generated password (sent via SMS if phone provided)</div>
              <div style={{display:"flex",alignItems:"center",gap:10}}>
                <div style={{flex:1,fontFamily:"monospace",fontSize:14,color:"#fff",fontWeight:600}}>{newPwd}</div>
                <button onClick={()=>setNewPwd(genPassword())} style={{background:"none",border:"1px solid #222",borderRadius:6,padding:"4px 8px",color:"#555",cursor:"pointer",display:"flex",alignItems:"center",gap:4,fontSize:11}}>
                  <RefreshCw size={11}/> New
                </button>
                <button onClick={()=>copyText(newPwd,"pwd")} style={{background:copied==="pwd"?"#50c8a020":"#111",border:`1px solid ${copied==="pwd"?"#50c8a040":"#222"}`,borderRadius:6,padding:"4px 10px",color:copied==="pwd"?"#50c8a0":"#555",cursor:"pointer",fontSize:11,fontWeight:700,display:"flex",alignItems:"center",gap:4}}>
                  {copied==="pwd"?<Check size={11}/>:<Copy size={11}/>} Copy
                </button>
              </div>
            </div>

            <button onClick={()=>setWizStep(2)} disabled={!canStep1}
              style={{background:canStep1?"#800000":"#111",border:canStep1?"none":"1px solid #222",borderRadius:10,padding:"14px",color:canStep1?"#fff":"#333",fontSize:14,fontWeight:700,cursor:canStep1?"pointer":"not-allowed",display:"flex",alignItems:"center",justifyContent:"center",gap:8,marginTop:8}}>
              Continue to Features <ChevronRight size={16}/>
            </button>
          </div>
        )}

        {/*  STEP 2: Features  */}
        {wizStep===2 && (
          <div>
            <div style={{fontSize:16,fontWeight:800,color:"#fff",marginBottom:4}}>Enable Features</div>
            <div style={{fontSize:12,color:"#555",marginBottom:20}}>What does this client get access to?</div>
            <div style={{display:"flex",flexDirection:"column",gap:8,marginBottom:24}}>
              {FEATURES.map(f=>{
                const on = newFeatures[f.key as keyof typeof newFeatures]
                return (
                  <button key={f.key} onClick={()=>setNewFeatures(p=>({...p,[f.key]:!on}))}
                    style={{background:on?"#1a0000":"#0a0a0a",border:`1.5px solid ${on?"#800000":"#1a1a1a"}`,borderRadius:12,padding:"13px 16px",cursor:"pointer",display:"flex",alignItems:"center",gap:14,textAlign:"left"}}>
                    <div style={{flex:1}}>
                      <div style={{fontSize:13,fontWeight:700,color:on?"#fff":"#666"}}>{f.label}</div>
                      <div style={{fontSize:11,color:"#444",marginTop:2}}>{f.desc}</div>
                    </div>
                    <div style={{width:40,height:22,borderRadius:11,background:on?"#800000":"#222",position:"relative",flexShrink:0}}>
                      <div style={{position:"absolute",top:2,left:on?20:2,width:18,height:18,borderRadius:"50%",background:"#fff",transition:"left 0.15s"}}/>
                    </div>
                  </button>
                )
              })}
            </div>
            <div style={{display:"flex",gap:10}}>
              <button onClick={()=>setWizStep(1)} style={{flex:1,background:"#111",border:"1px solid #222",borderRadius:10,padding:"13px",color:"#888",fontSize:13,fontWeight:700,cursor:"pointer"}}>Back</button>
              <button onClick={()=>setWizStep(3)} style={{flex:2,background:"#800000",border:"none",borderRadius:10,padding:"13px",color:"#fff",fontSize:14,fontWeight:700,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>
                AI & SMS Setup <ChevronRight size={16}/>
              </button>
            </div>
          </div>
        )}

        {/*  STEP 3: AI Phone + SMS  */}
        {wizStep===3 && (
          <div>
            <div style={{fontSize:16,fontWeight:800,color:"#fff",marginBottom:4}}>AI Phone & SMS</div>
            <div style={{fontSize:12,color:"#555",marginBottom:20}}>Paste their API keys — skip anything you'll add later</div>

            <div style={{display:"flex",flexDirection:"column",gap:16,marginBottom:24}}>
              {/* Retell */}
              <div style={{background:"#0a0a0a",border:"1px solid #1a1a1a",borderRadius:12,padding:16}}>
                <div style={{fontSize:11,fontWeight:800,color:"#888",textTransform:"uppercase",letterSpacing:0.5,marginBottom:12}}> Retell AI Phone</div>
                <div style={{display:"flex",flexDirection:"column",gap:10}}>
                  <SecretField label="Retell API Key" value={newKeys.retellApiKey} onChange={v=>setNewKeys(p=>({...p,retellApiKey:v}))} placeholder="key_..." hint="Get from retellai.com → Settings → API Keys"/>
                  <div><label style={lbl}>Agent ID</label><input value={newKeys.retellAgentId} onChange={e=>setNewKeys(p=>({...p,retellAgentId:e.target.value}))} placeholder="agent_..." style={inp}/></div>
                  <div><label style={lbl}>From Phone Number (Retell number)</label><input value={newKeys.retellFromNumber} onChange={e=>setNewKeys(p=>({...p,retellFromNumber:e.target.value}))} placeholder="+15551234567" style={inp}/></div>
                </div>
              </div>

              {/* Twilio */}
              <div style={{background:"#0a0a0a",border:"1px solid #1a1a1a",borderRadius:12,padding:16}}>
                <div style={{fontSize:11,fontWeight:800,color:"#888",textTransform:"uppercase",letterSpacing:0.5,marginBottom:12}}> Twilio SMS</div>
                <div style={{display:"flex",flexDirection:"column",gap:10}}>
                  <div><label style={lbl}>Account SID</label><input value={newKeys.twilioAccountSid} onChange={e=>setNewKeys(p=>({...p,twilioAccountSid:e.target.value}))} placeholder="AC..." style={inp}/></div>
                  <SecretField label="Auth Token" value={newKeys.twilioAuthToken} onChange={v=>setNewKeys(p=>({...p,twilioAuthToken:v}))} placeholder="Auth token..." hint="Get from console.twilio.com"/>
                  <div><label style={lbl}>Twilio Phone Number</label><input value={newKeys.twilioPhoneNumber} onChange={e=>setNewKeys(p=>({...p,twilioPhoneNumber:e.target.value}))} placeholder="+15551234567" style={inp}/></div>
                </div>
              </div>
            </div>

            <div style={{display:"flex",gap:10}}>
              <button onClick={()=>setWizStep(2)} style={{flex:1,background:"#111",border:"1px solid #222",borderRadius:10,padding:"13px",color:"#888",fontSize:13,fontWeight:700,cursor:"pointer"}}>Back</button>
              <button onClick={()=>setWizStep(4)} style={{flex:2,background:"#800000",border:"none",borderRadius:10,padding:"13px",color:"#fff",fontSize:14,fontWeight:700,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>
                Social & Google <ChevronRight size={16}/>
              </button>
            </div>
          </div>
        )}

        {/*  STEP 4: Social + Google  */}
        {wizStep===4 && (
          <div>
            <div style={{fontSize:16,fontWeight:800,color:"#fff",marginBottom:4}}>Social Media & Google</div>
            <div style={{fontSize:12,color:"#555",marginBottom:20}}>Skip anything you'll connect later</div>

            <div style={{display:"flex",flexDirection:"column",gap:16,marginBottom:24}}>
              {/* Instagram */}
              <div style={{background:"#0a0a0a",border:"1px solid #1a1a1a",borderRadius:12,padding:16}}>
                <div style={{fontSize:11,fontWeight:800,color:"#888",textTransform:"uppercase",letterSpacing:0.5,marginBottom:12}}> Instagram</div>
                <div style={{display:"flex",flexDirection:"column",gap:10}}>
                  <SecretField label="Access Token" value={newKeys.instagramAccessToken} onChange={v=>setNewKeys(p=>({...p,instagramAccessToken:v}))} placeholder="IGQV..." hint="Meta Business Suite → System Users → Generate Token"/>
                  <div><label style={lbl}>Instagram User ID</label><input value={newKeys.instagramUserId} onChange={e=>setNewKeys(p=>({...p,instagramUserId:e.target.value}))} placeholder="17841400..." style={inp}/></div>
                </div>
              </div>

              {/* Facebook */}
              <div style={{background:"#0a0a0a",border:"1px solid #1a1a1a",borderRadius:12,padding:16}}>
                <div style={{fontSize:11,fontWeight:800,color:"#888",textTransform:"uppercase",letterSpacing:0.5,marginBottom:12}}> Facebook</div>
                <div style={{display:"flex",flexDirection:"column",gap:10}}>
                  <SecretField label="Page Access Token" value={newKeys.facebookAccessToken} onChange={v=>setNewKeys(p=>({...p,facebookAccessToken:v}))} placeholder="EAA..."/>
                  <div><label style={lbl}>Page ID</label><input value={newKeys.facebookPageId} onChange={e=>setNewKeys(p=>({...p,facebookPageId:e.target.value}))} placeholder="123456789" style={inp}/></div>
                </div>
              </div>

              {/* Google */}
              <div style={{background:"#0a0a0a",border:"1px solid #1a1a1a",borderRadius:12,padding:16}}>
                <div style={{fontSize:11,fontWeight:800,color:"#888",textTransform:"uppercase",letterSpacing:0.5,marginBottom:12}}> Google Business</div>
                <div style={{display:"flex",flexDirection:"column",gap:10}}>
                  <div><label style={lbl}>Google Review Link</label><input value={newKeys.googleReviewLink} onChange={e=>setNewKeys(p=>({...p,googleReviewLink:e.target.value}))} placeholder="https://g.page/r/..." style={inp}/></div>
                  <div><label style={lbl}>Business Profile ID</label><input value={newKeys.googleBusinessId} onChange={e=>setNewKeys(p=>({...p,googleBusinessId:e.target.value}))} placeholder="accounts/123/locations/456" style={inp}/></div>
                  <SecretField label="OAuth Token" value={newKeys.googleAccessToken} onChange={v=>setNewKeys(p=>({...p,googleAccessToken:v}))} placeholder="ya29...."/>
                </div>
              </div>

              {/* TikTok */}
              <div style={{background:"#0a0a0a",border:"1px solid #1a1a1a",borderRadius:12,padding:16}}>
                <div style={{fontSize:11,fontWeight:800,color:"#888",textTransform:"uppercase",letterSpacing:0.5,marginBottom:12}}> TikTok</div>
                <SecretField label="Access Token" value={newKeys.tiktokAccessToken} onChange={v=>setNewKeys(p=>({...p,tiktokAccessToken:v}))} placeholder="act...."/>
              </div>
            </div>

            {/* Review summary */}
            <div style={{background:"#50c8a010",border:"1px solid #50c8a025",borderRadius:12,padding:"14px 16px",marginBottom:20}}>
              <div style={{fontSize:12,fontWeight:700,color:"#50c8a0",marginBottom:10}}>Ready to create:</div>
              <div style={{fontSize:12,color:"#50c8a080",lineHeight:1.8}}>
                 <strong style={{color:"#fff"}}>{newInfo.businessName}</strong> ({newInfo.businessType})<br/>
                 Login: <strong style={{color:"#fff"}}>{newInfo.email}</strong><br/>
                {newInfo.phone ? <> Welcome SMS → <strong style={{color:"#fff"}}>{newInfo.phone}</strong><br/></> : <> No phone — share credentials manually<br/></>}
                 {Object.values(newFeatures).filter(Boolean).length} features enabled<br/>
                 {[newKeys.retellApiKey,newKeys.twilioAccountSid,newKeys.instagramAccessToken,newKeys.facebookAccessToken,newKeys.googleReviewLink].filter(Boolean).length} integrations configured
              </div>
            </div>

            <div style={{display:"flex",gap:10}}>
              <button onClick={()=>setWizStep(3)} style={{flex:1,background:"#111",border:"1px solid #222",borderRadius:10,padding:"13px",color:"#888",fontSize:13,fontWeight:700,cursor:"pointer"}}>Back</button>
              <button onClick={createAndSend} disabled={saving}
                style={{flex:2,background:"#800000",border:"none",borderRadius:10,padding:"13px",color:"#fff",fontSize:14,fontWeight:700,cursor:saving?"not-allowed":"pointer",opacity:saving?0.7:1,display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>
                {saving?"Creating Account...":" Create & Send"}
              </button>
            </div>
          </div>
        )}
      </div>
    )
  }

  /*  CLIENT EDIT VIEW  */
  if(view==="edit" && selected) {
    const score = setupScore(sf)
    const pct = Math.round((score/4)*100)

    return (
      <div style={{padding:"20px 20px",maxWidth:720,margin:"0 auto"}}>
        {Toast}

        {/* Header */}
        <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:20}}>
          <button onClick={()=>{setView("list");setSelected(null)}}
            style={{background:"#111",border:"1px solid #222",borderRadius:8,padding:"8px 12px",color:"#888",cursor:"pointer",display:"flex",alignItems:"center",gap:6,fontSize:13}}>
            <ArrowLeft size={13}/> All Clients
          </button>
          <div style={{flex:1}}>
            <div style={{fontSize:18,fontWeight:900,color:"#fff"}}>{selected.name}</div>
            <div style={{fontSize:12,color:"#555",textTransform:"capitalize",marginTop:2}}>
              {selected.business_type}{selected.email?` · ${selected.email}`:""}
            </div>
          </div>
          <div style={{textAlign:"right"}}>
            <div style={{fontSize:18,fontWeight:900,color:pct>=75?"#50c8a0":pct>=50?"#e07030":"#e05555"}}>{pct}%</div>
            <div style={{fontSize:10,color:"#444"}}>setup done</div>
          </div>
          <button onClick={saveClient} disabled={saving}
            style={{padding:"10px 22px",borderRadius:10,background:"#800000",border:"none",color:"#fff",fontSize:13,fontWeight:700,cursor:"pointer",opacity:saving?0.6:1}}>
            {saving?"Saving...":"Save All"}
          </button>
        </div>

        {/* Progress bar */}
        <div style={{height:5,background:"#111",borderRadius:3,overflow:"hidden",marginBottom:24}}>
          <div style={{height:"100%",width:`${pct}%`,background:pct>=75?"#50c8a0":pct>=50?"#e07030":"#800000",borderRadius:3,transition:"width 0.3s"}}/>
        </div>

        <div style={{display:"flex",flexDirection:"column",gap:16}}>

          {/* Account */}
          <div style={{background:"#0a0a0a",border:"1px solid #1a1a1a",borderRadius:14,padding:"18px 20px"}}>
            <SectionHead title="Account & Login" icon=""/>
            <div style={{display:"flex",flexDirection:"column",gap:12}}>
              <div style={{background:"#111",borderRadius:8,padding:"10px 14px",fontSize:13,color:"#666"}}>
                Login Email: <span style={{color:"#fff",fontWeight:700}}>{selected.email??"—"}</span>
              </div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                <div>
                  <SecretField label="Reset Password (leave blank to keep)" value={sf.newPassword} onChange={v=>setSF({newPassword:v})} placeholder="New password (8+ chars)"/>
                </div>
                <div>
                  <label style={lbl}>Generate New Password</label>
                  <button onClick={()=>setSF({newPassword:genPassword()})}
                    style={{...inp,cursor:"pointer",background:"#111",display:"flex",alignItems:"center",gap:6,color:"#555",fontFamily:"inherit",justifyContent:"center"}}>
                    <RefreshCw size={13}/> Auto-generate
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Features */}
          <div style={{background:"#0a0a0a",border:"1px solid #1a1a1a",borderRadius:14,padding:"18px 20px"}}>
            <SectionHead title="Features" icon=""/>
            <div style={{display:"flex",flexDirection:"column",gap:8}}>
              {FEATURES.map(f=>(
                <div key={f.key} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"11px 14px",background:"#0d0d0d",borderRadius:10,border:`1px solid ${(sf as any)[f.key]?"#1a0000":"#111"}`}}>
                  <div>
                    <div style={{fontSize:13,fontWeight:600,color:"#ddd"}}>{f.label}</div>
                    <div style={{fontSize:11,color:"#444",marginTop:1}}>{f.desc}</div>
                  </div>
                  <Toggle on={(sf as any)[f.key]} onToggle={()=>setSF({[f.key]:!(sf as any)[f.key]} as any)}/>
                </div>
              ))}
            </div>
          </div>

          {/* AI Phone */}
          <div style={{background:"#0a0a0a",border:"1px solid #1a1a1a",borderRadius:14,padding:"18px 20px"}}>
            <SectionHead title="AI Phone — Retell" icon="" done={!!(sf.retellApiKey && sf.retellAgentId)}/>
            <div style={{display:"flex",flexDirection:"column",gap:12}}>
              <SecretField label="Retell API Key" value={sf.retellApiKey} onChange={v=>setSF({retellApiKey:v})} placeholder="key_..." hint="retellai.com → Settings → API Keys"/>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                <div><label style={lbl}>Agent ID</label><input value={sf.retellAgentId} onChange={e=>setSF({retellAgentId:e.target.value})} placeholder="agent_..." style={inp}/></div>
                <div><label style={lbl}>From Phone Number</label><input value={sf.retellFromNumber} onChange={e=>setSF({retellFromNumber:e.target.value})} placeholder="+15551234567" style={inp}/></div>
              </div>
            </div>
          </div>

          {/* SMS */}
          <div style={{background:"#0a0a0a",border:"1px solid #1a1a1a",borderRadius:14,padding:"18px 20px"}}>
            <SectionHead title="SMS — Twilio" icon="" done={!!(sf.twilioAccountSid && sf.twilioAuthToken && sf.twilioPhoneNumber)}/>
            <div style={{display:"flex",flexDirection:"column",gap:12}}>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                <div><label style={lbl}>Account SID</label><input value={sf.twilioAccountSid} onChange={e=>setSF({twilioAccountSid:e.target.value})} placeholder="AC..." style={inp}/></div>
                <div><label style={lbl}>Phone Number</label><input value={sf.twilioPhoneNumber} onChange={e=>setSF({twilioPhoneNumber:e.target.value})} placeholder="+15551234567" style={inp}/></div>
              </div>
              <SecretField label="Auth Token" value={sf.twilioAuthToken} onChange={v=>setSF({twilioAuthToken:v})} placeholder="Auth token..." hint="console.twilio.com → Account → Auth Token"/>
            </div>
          </div>

          {/* Google */}
          <div style={{background:"#0a0a0a",border:"1px solid #1a1a1a",borderRadius:14,padding:"18px 20px"}}>
            <SectionHead title="Google Business" icon="" done={!!(sf.googleReviewLink)}/>
            <div style={{display:"flex",flexDirection:"column",gap:12}}>
              <div><label style={lbl}>Google Review Link</label><input value={sf.googleReviewLink} onChange={e=>setSF({googleReviewLink:e.target.value})} placeholder="https://g.page/r/..." style={inp}/></div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                <div><label style={lbl}>Business Profile ID</label><input value={sf.googleBusinessId} onChange={e=>setSF({googleBusinessId:e.target.value})} placeholder="accounts/.../locations/..." style={inp}/></div>
                <SecretField label="OAuth Access Token" value={sf.googleAccessToken} onChange={v=>setSF({googleAccessToken:v})} placeholder="ya29...."/>
              </div>
            </div>
          </div>

          {/* Instagram */}
          <div style={{background:"#0a0a0a",border:"1px solid #1a1a1a",borderRadius:14,padding:"18px 20px"}}>
            <SectionHead title="Instagram" icon="" done={!!(sf.instagramAccessToken && sf.instagramUserId)}/>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
              <SecretField label="Access Token" value={sf.instagramAccessToken} onChange={v=>setSF({instagramAccessToken:v})} placeholder="IGQV..." hint="Meta Business Suite → System Users"/>
              <div><label style={lbl}>User ID</label><input value={sf.instagramUserId} onChange={e=>setSF({instagramUserId:e.target.value})} placeholder="17841400..." style={inp}/></div>
            </div>
          </div>

          {/* Facebook */}
          <div style={{background:"#0a0a0a",border:"1px solid #1a1a1a",borderRadius:14,padding:"18px 20px"}}>
            <SectionHead title="Facebook" icon="" done={!!(sf.facebookAccessToken && sf.facebookPageId)}/>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
              <SecretField label="Page Access Token" value={sf.facebookAccessToken} onChange={v=>setSF({facebookAccessToken:v})} placeholder="EAA..."/>
              <div><label style={lbl}>Page ID</label><input value={sf.facebookPageId} onChange={e=>setSF({facebookPageId:e.target.value})} placeholder="123456789" style={inp}/></div>
            </div>
          </div>

          {/* TikTok */}
          <div style={{background:"#0a0a0a",border:"1px solid #1a1a1a",borderRadius:14,padding:"18px 20px"}}>
            <SectionHead title="TikTok" icon="" done={!!(sf.tiktokAccessToken)}/>
            <SecretField label="Access Token" value={sf.tiktokAccessToken} onChange={v=>setSF({tiktokAccessToken:v})} placeholder="act...."/>
          </div>

          {/* Save + Danger */}
          <div style={{display:"flex",gap:10}}>
            <button onClick={saveClient} disabled={saving}
              style={{flex:1,background:"#800000",border:"none",borderRadius:10,padding:"14px",color:"#fff",fontSize:14,fontWeight:700,cursor:"pointer",opacity:saving?0.6:1}}>
              {saving?"Saving...":" Save All Settings"}
            </button>
          </div>

          <div style={{background:"#0d0d0d",border:"1px solid #1a0000",borderRadius:14,padding:"18px 20px",marginTop:8}}>
            <div style={{fontSize:13,fontWeight:700,color:"#e05555",marginBottom:8}}>Danger Zone</div>
            <div style={{fontSize:12,color:"#555",marginBottom:14}}>This will permanently delete {selected.name} and all their data.</div>
            <button onClick={()=>deleteClient(selected)}
              style={{background:"#1a0000",border:"1px solid #2a0000",borderRadius:8,padding:"10px 20px",color:"#e05555",fontSize:13,fontWeight:700,cursor:"pointer",display:"flex",alignItems:"center",gap:6}}>
              <Trash2 size={13}/> Delete {selected.name}
            </button>
          </div>
        </div>
      </div>
    )
  }

  /*  CLIENT LIST VIEW  */
  const fullySetUp = tenants.filter(t=>setupScore(settings[t.id]??BLANK)>=3).length

  return (
    <div style={{padding:"24px 20px",maxWidth:900,margin:"0 auto"}}>
      {Toast}

      {/* Header */}
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:22,flexWrap:"wrap",gap:12}}>
        <div>
          <h1 style={{fontSize:22,fontWeight:900,margin:0,color:"#fff"}}>Admin — Client Setup</h1>
          <p style={{color:"#555",fontSize:13,margin:"4px 0 0"}}>Create clients, configure every key, they're live instantly.</p>
        </div>
        <button onClick={()=>{resetWizard();setView("new")}}
          style={{background:"#800000",border:"none",borderRadius:10,padding:"10px 20px",color:"#fff",fontSize:13,fontWeight:700,cursor:"pointer",display:"flex",alignItems:"center",gap:8}}>
          <Plus size={14}/> New Client
        </button>
      </div>

      {/* Stats */}
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(110px,1fr))",gap:10,marginBottom:24}}>
        {[
          {label:"Total Clients",   value:tenants.length,                   color:"#4a9edd"},
          {label:"Fully Set Up",    value:fullySetUp,                        color:"#50c8a0"},
          {label:"Needs Attention", value:tenants.length-fullySetUp,         color:"#e07030"},
          {label:"Restaurants",     value:tenants.filter(t=>t.business_type==="restaurant").length, color:"#e05555"},
          {label:"Grooming",        value:tenants.filter(t=>t.business_type==="grooming").length,   color:"#c47a2b"},
        ].map(s=>(
          <div key={s.label} style={{background:"#0a0a0a",border:"1px solid #111",borderRadius:12,padding:"13px 14px"}}>
            <div style={{fontSize:22,fontWeight:900,color:s.color}}>{loading?"—":s.value}</div>
            <div style={{fontSize:10,color:"#444",fontWeight:700,textTransform:"uppercase",letterSpacing:0.4,marginTop:2}}>{s.label}</div>
          </div>
        ))}
      </div>

      {/* Client list */}
      {loading ? (
        <div style={{padding:60,textAlign:"center",color:"#333",fontSize:14}}>Loading clients...</div>
      ) : tenants.length===0 ? (
        <div style={{background:"#0a0a0a",border:"1px dashed #1a1a1a",borderRadius:16,padding:60,textAlign:"center"}}>
          <div style={{fontSize:40,marginBottom:12}}></div>
          <div style={{fontSize:15,fontWeight:700,color:"#555",marginBottom:16}}>No clients yet</div>
          <button onClick={()=>{resetWizard();setView("new")}}
            style={{background:"#800000",border:"none",borderRadius:10,padding:"12px 28px",color:"#fff",fontSize:13,fontWeight:700,cursor:"pointer"}}>
            + Onboard First Client
          </button>
        </div>
      ) : (
        <div style={{display:"flex",flexDirection:"column",gap:8}}>
          {tenants.map(t=>{
            const s = settings[t.id]??BLANK
            const score = setupScore(s)
            const pct = Math.round((score/4)*100)
            const chips = [
              {label:"AI Phone", done:!!(s.retellApiKey && s.retellAgentId)},
              {label:"SMS",      done:!!(s.twilioAccountSid && s.twilioAuthToken)},
              {label:"Social",   done:!!(s.instagramAccessToken && s.instagramUserId)},
              {label:"Google",   done:!!(s.googleReviewLink)},
            ]
            return (
              <div key={t.id} style={{background:"#0a0a0a",border:"1px solid #1a1a1a",borderRadius:14,padding:"16px 18px"}}>
                <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",gap:12,marginBottom:12}}>
                  <div style={{display:"flex",alignItems:"center",gap:12,minWidth:0}}>
                    <div style={{width:40,height:40,borderRadius:10,background:pct>=75?"#50c8a020":pct>=50?"#e0703020":"#80000020",border:`1px solid ${pct>=75?"#50c8a040":pct>=50?"#e0703040":"#80000040"}`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:11,fontWeight:900,color:pct>=75?"#50c8a0":pct>=50?"#e07030":"#e05555",flexShrink:0}}>
                      {pct}%
                    </div>
                    <div style={{minWidth:0}}>
                      <div style={{fontSize:14,fontWeight:800,color:"#fff"}}>{t.name}</div>
                      <div style={{fontSize:12,color:"#555",marginTop:2,textTransform:"capitalize"}}>
                        {t.business_type}{t.email?` · ${t.email}`:""}
                      </div>
                    </div>
                  </div>
                  <div style={{display:"flex",gap:6,flexShrink:0}}>
                    <button onClick={()=>{setSelected(t);setView("edit")}}
                      style={{background:"#111",border:"1px solid #2a2a2a",borderRadius:8,padding:"7px 16px",color:"#ccc",fontSize:12,fontWeight:700,cursor:"pointer",display:"flex",alignItems:"center",gap:5}}>
                      Setup <ChevronRight size={11}/>
                    </button>
                    <button onClick={()=>deleteClient(t)}
                      style={{background:"#1a0000",border:"1px solid #2a0000",borderRadius:8,padding:"7px 10px",color:"#e05555",cursor:"pointer"}}>
                      <Trash2 size={12}/>
                    </button>
                  </div>
                </div>

                {/* Integration chips */}
                <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:10}}>
                  {chips.map(c=>(
                    <span key={c.label} style={{fontSize:11,fontWeight:600,padding:"3px 10px",borderRadius:20,border:`1px solid ${c.done?"#50c8a030":"#1a1a1a"}`,background:c.done?"#50c8a010":"transparent",color:c.done?"#50c8a0":"#333"}}>
                      {c.done?"":""} {c.label}
                    </span>
                  ))}
                  {Object.entries({enableAICalls:s.enableAICalls,enableSMS:s.enableSMS,enableSocial:s.enableSocial,enableBrain:s.enableBrain}).filter(([,v])=>v).map(([k])=>{
                    const labels:Record<string,string>={enableAICalls:"AI Calls",enableSMS:"SMS",enableSocial:"Social",enableBrain:"Brain"}
                    return <span key={k} style={{fontSize:11,fontWeight:600,padding:"3px 10px",borderRadius:20,border:"1px solid #1a0000",background:"#80000015",color:"#cc4444"}}>{labels[k]}</span>
                  })}
                </div>

                {/* Progress */}
                <div style={{height:4,background:"#111",borderRadius:2,overflow:"hidden"}}>
                  <div style={{height:"100%",width:`${pct}%`,background:pct>=75?"#50c8a0":pct>=50?"#e07030":"#800000",borderRadius:2,transition:"width 0.3s"}}/>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Alert Phone */}
      <div style={{marginTop:32,background:"#0a0a0a",border:"1px solid #1a1a1a",borderRadius:14,padding:"18px 20px"}}>
        <div style={{fontSize:13,fontWeight:800,color:"#ccc",marginBottom:4}}> Your Alert Phone</div>
        <div style={{fontSize:12,color:"#555",marginBottom:14}}>Health check alerts go here. Set it once — stored in your profile, no env var needed.</div>
        {alertPhoneMsg && (
          <div style={{background:alertPhoneMsg.ok?"#50c8a015":"#80000020",border:`1px solid ${alertPhoneMsg.ok?"#50c8a040":"#e0555540"}`,borderRadius:8,padding:"8px 12px",color:alertPhoneMsg.ok?"#50c8a0":"#e05555",fontSize:12,marginBottom:12}}>
            {alertPhoneMsg.text}
          </div>
        )}
        <div style={{display:"flex",gap:10}}>
          <input
            value={alertPhone}
            onChange={e=>setAlertPhone(e.target.value)}
            placeholder="+15551234567"
            style={{flex:1,background:"#0d0d0d",border:"1px solid #1e1e1e",borderRadius:8,padding:"10px 12px",color:"#fff",fontSize:13,outline:"none"}}
          />
          <button onClick={saveAlertPhone} disabled={alertPhoneSaving}
            style={{background:"#800000",border:"none",borderRadius:8,padding:"10px 20px",color:"#fff",fontSize:13,fontWeight:700,cursor:"pointer",opacity:alertPhoneSaving?0.6:1,whiteSpace:"nowrap"}}>
            {alertPhoneSaving?"Saving...":"Save"}
          </button>
        </div>
      </div>
    </div>
  )
}
