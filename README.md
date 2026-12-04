# creAIve Labs — Multi-Tenant GenAI SaaS Platform

> **What:** an AI platform for local service businesses: 15 trade dashboards, a website assistant and AI phone agents on one multi-tenant runtime.
> **Why:** small businesses need AI they can trust: no wrong data written, no customer's records visible to another.
> **Proof:** 211 API routes · 121 backend tests · 120-case eval gate · 0 of 303 tables publicly readable · research cost $2.41 → $1.16 per run.
> **Design:** [Read the full system design](https://github.com/varunnemilidinne/varunnemilidinne/blob/main/docs/creaivelabs.md)

## Timeline

Built from **Apr 2026 to Nov 2026** in a private development repository: **396 commits**. This public repository is a cleaned copy of that code, with keys and personal data removed, so its own history starts in December 2026.

| Month | Commits | What shipped |
|---|---|---|
| Apr 2026 | `███       ` 36 | Grooming dashboard, multi-tenant system, staff portal, AI phone calls that collect deposits |
| May 2026 | `██████████` 133 | Universal dashboard for any business type, business template library, signup review portal |
| Jun 2026 | `████████  ` 103 | Auto-generated trade dashboards, admin build monitor with token-cost tracking |
| Sep 2026 | `██████    ` 75 | Default-deny API, tenant isolation in the database, strict webhooks, staged releases with rollback, website assistant on Kubernetes |
| Oct 2026 | `█         ` 18 | Security hardening (tenant pinning, signed OAuth state, scans), dependency patches |
| Nov 2026 | `██        ` 31 | ChatGPT app card with signup hand-off, landscaping phone-to-quote from owner rate cards |



**Live:** [app.creaivelabs.com](https://app.creaivelabs.com) · [iOS](https://apps.apple.com) · [Android](https://play.google.com)

Production multi-tenant AI platform built by a single engineer in under 3 months. Service businesses sign up, a zero-touch AI pipeline researches their industry, generates a fully custom dashboard, runs the database migration, and deploys to production — in under 10 minutes, with no manual engineering per client.

---

## What It Does

Any service business (grooming, landscaping, restaurant, contractor, spa, clinic, or any new vertical) signs up and gets:

- A fully custom dashboard built around their specific workflow
- AI phone receptionist that handles calls, bookings, and outreach
- SMS automation — appointment reminders, review requests, re-engagement campaigns
- Stripe invoice + payment collection
- Meta, TikTok, and Google Ads campaign management
- Proactive customer outreach driven by churn-risk and visit-interval signals
- All under their own tenant-isolated account

---

## Zero-Touch Dashboard Generation Pipeline

New business type signs up → fully custom production dashboard live in under 10 minutes.

```
Admin triggers build
        
        
GitHub Actions (repository_dispatch)
        
        
Claude Haiku — researches business type
generates: workflow, automations, industry features, accent color, DB schema
        
        
Claude Opus — generates 8–12 production files
dashboard layout, schedule, customers, invoices, industry-specific pages,
API routes, SQL migration with RLS policies
        
        
Auto-commit to main → Vercel deploys automatically
        
        
Supabase Management API runs SQL migration
        
        
app/login/page.tsx updated with new business type routing
Owner receives SMS with dashboard URL
```

Build status tracked live through 5 stages (queued → researching → building → deploying → complete), polled in real time by the building page.

---

## Computer Vision — Automated Property Measurement

Landscaping businesses get instant quote generation without a site visit.

- Custom CNN semantic segmentation model trained in TensorFlow from scratch
- 633 labeled satellite property images, 100 epochs, 15% validation holdout
- **val_IoU: 0.79** — strong result for property boundary segmentation
- OpenCV preprocessing pipeline: Google Maps Static API image → resize → normalize → CNN inference
- Pixel-level grass masks → polygon coordinates → area in sq ft
- Deployed as serverless Python functions on Vercel with 60s extended timeout
- Customer enters address → receives SMS price estimate in seconds

---

## Architecture

```

                   Next.js App Router                 
         190 endpoints (188 TS + 2 Python)            

  Supabase       Vercel          Twilio / Retell    
  PostgreSQL    Serverless     SMS · Voice AI       
  Auth + RLS    + CI/CD        Inbound + Outbound   

  Claude (Haiku · Opus) · OpenAI · Llama · fal.ai    

  Stripe · Meta Graph API · TikTok API · Google Ads  

  Capacitor → iOS App Store + Google Play            

```

**Multi-tenant isolation:** every API route is tenant-scoped. Full audit across all 188 routes — found and patched 7 critical cross-tenant vulnerabilities. CRON_SECRET server-to-server isolation on all cron endpoints.

---

## Key Systems

**7-Agent SSE Onboarding Pipeline** (`/api/pipeline`)
Agent 1 researches business type → Agent 2 generates brand strategy → Agent 3 designs dashboard config (colors, terminology, layout) → Agent 4 provisions Supabase tenant with RLS → Agent 5 creates Retell LLM → Agent 6 creates Retell voice agent → Agent 7 saves settings + sends welcome SMS. Full chain streamed live, zero manual setup.

**Agentic Brain** (`/api/brain`)
LLM reasoning over structured tenant data. Churn-interval prediction, visit-frequency signals, proactive outreach targeting, retention analysis, voice-of-market synthesis across the tenant base.

**Deliberate LLM Routing**
`claude-haiku-4-5-20251001` for fast tasks (captions, SMS generation, extractions). `claude-opus-4-7` for heavy reasoning (receipt OCR, prep sheets, code generation). Reduces latency and cost platform-wide.

**Serverless Cron Suite**
`daily-brain` · `social-fire` · `sms-fire` · `monthly-report` · `overdue` · `health-check` — scheduled functions handle social publishing, SMS delivery, predictive reporting, equipment maintenance alerts, and platform health monitoring with no manual intervention.

**Field Staff Portal**
Clock in/out with duration tracking, break management, call-out SMS reporting, before/after job photo upload, monthly timesheet, per-day availability scheduling, certifications management, real-time order updates via Supabase Postgres changes subscriptions with AudioContext sound alerts.

---

## Tech Stack

| Layer | Stack |
|---|---|
| Frontend | Next.js 16 App Router, React 19, TypeScript, inline styles |
| Mobile | Capacitor (iOS + Android), PWA, Service Workers, Push Notifications |
| Backend | Node.js, SSE, Vercel Serverless, Python (CV endpoints) |
| Database | Supabase — PostgreSQL, Auth, RLS, Storage |
| AI / LLM | Claude (Anthropic), OpenAI GPT, Llama, Retell AI, fal.ai |
| ML / CV | TensorFlow, OpenCV, CNN, Scikit-learn, pandas, NumPy |
| Payments | Stripe Checkout, Webhooks, Payment Links, Customer Portal |
| Messaging | Twilio SMS + Voice, Retell AI Voice Agents |
| Ads | Meta Graph API v19.0, TikTok API v2, Google Ads API v18 |
| Auth / Security | OAuth 2.0, CRON_SECRET isolation, tenant-scoped RLS |
| CI/CD | GitHub Actions, Vercel Git integration, Playwright E2E |
| Cloud | Vercel, Supabase, GCP, AWS, Azure |

---

## Scale

- **190 endpoints** — 188 TypeScript API routes + 2 Python serverless functions
- **6 dedicated verticals** — grooming, restaurant, landscaping, contractor, spa, clinic
- **Unlimited AI-generated verticals** — any new business type, built and deployed automatically
- **Native iOS + Android** — passed App Store and Google Play review
- **1 engineer** — designed, built, and shipped to production in under 3 months

---

## Certifications

Databricks Certified: Advanced MLOps · Machine Learning Associate · Generative AI Fundamentals · Data Engineer Fundamentals
