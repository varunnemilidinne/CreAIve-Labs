"""
AGENTS.py — Master Registry of All Named AI Agents in CreativeLabs Platform
============================================================================

Every autonomous, scheduled, real-time, or agentic process that takes action
on behalf of the platform or its business owners. Grouped by layer.

LAYER 1 — REAL-TIME AGENTS (fire instantly on events)
LAYER 2 — SCHEDULED AGENTS (cron-driven, run on a timer)
LAYER 3 — ON-DEMAND AGENTS (owner clicks → agent runs)
LAYER 4 — AGENTIC LOOPS (Claude tool_use, multi-step autonomous)
LAYER 5 — META INTEGRATION AGENTS (Facebook/Instagram pipeline)
LAYER 6 — PYTHON TEST AGENTS (simulate human flows, validate system)
"""

from __future__ import annotations
from dataclasses import dataclass, field
from typing import Literal

AgentLayer = Literal["real-time", "scheduled", "on-demand", "agentic", "meta", "test"]


@dataclass
class Agent:
    id: str                          # kebab-case unique ID
    name: str                        # human-readable name
    layer: AgentLayer
    trigger: str                     # what fires this agent
    file: str                        # primary source file (relative to repo root)
    powered_by: str                  # model / service driving it
    business_types: list[str]        # which dashboards / business types it serves
    what_it_does: list[str]          # plain-English capabilities
    tables_read: list[str] = field(default_factory=list)
    tables_written: list[str] = field(default_factory=list)
    outputs: list[str] = field(default_factory=list)   # what it produces
    status: str = "active"


# ══════════════════════════════════════════════════════════════════════════════
# LAYER 1 — REAL-TIME AGENTS
# ══════════════════════════════════════════════════════════════════════════════

AI_PHONE_AGENT = Agent(
    id="ai-phone-agent",
    name="AI Phone Agent",
    layer="real-time",
    trigger="Every incoming phone call (Retell webhook)",
    file="app/api/retell-webhook/route.ts",
    powered_by="Retell AI + Claude Haiku",
    business_types=["all"],
    what_it_does=[
        "Answers every call 24/7 — never misses a lead",
        "Takes reservations, orders, and bookings by voice",
        "Qualifies the caller and asks the right questions per business type",
        "Sends SMS confirmation to the customer after booking",
        "Logs the call, transcript, and extracted data to Supabase",
        "Analyzes caller sentiment and intent",
        "Creates reservation/appointment/order records in real time",
    ],
    tables_read=["tenants", "retell_agents"],
    tables_written=["calls", "reservations", "appointments", "orders"],
    outputs=["call transcript", "customer SMS confirmation", "booking record"],
)

CALL_INSIGHT_AGENT = Agent(
    id="call-insight-agent",
    name="Call Insight Agent",
    layer="real-time",
    trigger="After every phone call completes (post-call webhook)",
    file="app/api/ai/call-insight/route.ts",
    powered_by="Claude Haiku",
    business_types=["all"],
    what_it_does=[
        "Reads the call transcript or summary from Retell",
        "Determines caller sentiment: happy, neutral, or frustrated",
        "Extracts key insight: what they wanted and what the outcome was",
        "Stores sentiment + insight for display in the Calls dashboard",
    ],
    tables_read=["calls"],
    tables_written=["calls"],
    outputs=["sentiment score", "call insight summary"],
)

STRIPE_WEBHOOK_AGENT = Agent(
    id="stripe-webhook-agent",
    name="Stripe Payment Agent",
    layer="real-time",
    trigger="Stripe checkout.session.completed webhook",
    file="app/api/stripe-webhook/route.ts",
    powered_by="Stripe",
    business_types=["all"],
    what_it_does=[
        "Receives payment confirmation from Stripe",
        "Activates subscription and updates tenant billing status",
        "Handles subscription cancellations and downgrades",
        "Sends payment receipt or failure notification",
    ],
    tables_read=["tenants"],
    tables_written=["tenants"],
    outputs=["subscription activated", "billing status updated"],
)


# ══════════════════════════════════════════════════════════════════════════════
# LAYER 2 — SCHEDULED AGENTS (Vercel Cron)
# ══════════════════════════════════════════════════════════════════════════════

DAILY_BRAIN_AGENT = Agent(
    id="daily-brain-agent",
    name="Daily Brain Agent",
    layer="scheduled",
    trigger="Every morning at 9am UTC (Vercel Cron)",
    file="app/api/cron/daily-brain/route.ts",
    powered_by="Claude Haiku + Vercel Cron",
    business_types=["grooming", "restaurant", "landscaping", "contractor"],
    what_it_does=[
        "Fetches today's appointments, reservations, and orders",
        "Reads crew schedules and who is working today",
        "Generates a personalized morning briefing for the owner",
        "Triggers predict-intervals to recalculate customer return windows",
        "Triggers proactive-outreach for customers due for a visit",
    ],
    tables_read=["appointments", "reservations", "crew_schedules", "customers"],
    tables_written=[],
    outputs=["morning briefing", "predict-intervals trigger", "outreach trigger"],
)

SOCIAL_FIRE_AGENT = Agent(
    id="social-fire-agent",
    name="Social Media Post Agent",
    layer="scheduled",
    trigger="Every hour (Vercel Cron)",
    file="app/api/cron/social-fire/route.ts",
    powered_by="Meta Graph API + Claude Haiku + Vercel Cron",
    business_types=["all"],
    what_it_does=[
        "Checks scheduled_posts table for posts due right now",
        "Posts to Facebook (/PAGE_ID/feed) or Instagram (media → publish)",
        "Marks posts as 'posted' or 'failed' with timestamp",
        "Sends push notification to owner when post goes live",
        "Auto-refreshes Meta access tokens within 7 days of expiry",
        "Handles AI caption generation for crew-submitted photos",
    ],
    tables_read=["scheduled_posts", "tenants"],
    tables_written=["scheduled_posts", "tenants"],
    outputs=["Facebook post", "Instagram post", "push notification", "refreshed token"],
)

SMS_FIRE_AGENT = Agent(
    id="sms-fire-agent",
    name="SMS Campaign Agent",
    layer="scheduled",
    trigger="Every hour (Vercel Cron)",
    file="app/api/cron/sms-fire/route.ts",
    powered_by="Twilio + Vercel Cron",
    business_types=["all"],
    what_it_does=[
        "Checks for one-time campaigns scheduled for right now",
        "Checks for recurring campaigns (weekly, monthly) due to fire",
        "Sends SMS to entire customer list via Twilio",
        "Handles opt-out compliance — skips STOP numbers",
        "Marks campaigns as sent with delivery count",
    ],
    tables_read=["sms_campaigns", "customers", "sms_optouts"],
    tables_written=["sms_campaigns"],
    outputs=["bulk SMS messages", "campaign delivery report"],
)

MONTHLY_REPORT_AGENT = Agent(
    id="monthly-report-agent",
    name="Monthly Report Agent",
    layer="scheduled",
    trigger="1st of every month (Vercel Cron)",
    file="app/api/cron/monthly-report/route.ts",
    powered_by="Claude Haiku + Resend + Vercel Cron",
    business_types=["all"],
    what_it_does=[
        "Aggregates last month's revenue, calls, bookings, and customer counts",
        "Generates a plain-English monthly summary for the owner",
        "Sends report via email (Resend)",
        "Highlights month-over-month trends and anomalies",
    ],
    tables_read=["tenants", "calls", "reservations", "customers"],
    tables_written=[],
    outputs=["monthly email report"],
)

OVERDUE_AGENT = Agent(
    id="overdue-agent",
    name="Overdue Invoice Agent",
    layer="scheduled",
    trigger="Daily (Vercel Cron)",
    file="app/api/cron/overdue/route.ts",
    powered_by="Twilio + Vercel Cron",
    business_types=["all"],
    what_it_does=[
        "Checks for invoices past their due date",
        "Marks invoices as 'overdue' in the database",
        "Sends overdue reminder SMS to customer",
        "Notifies owner of outstanding invoices",
    ],
    tables_read=["invoices", "customers"],
    tables_written=["invoices"],
    outputs=["invoice status update", "overdue SMS to customer"],
)

HEALTH_CHECK_AGENT = Agent(
    id="health-check-agent",
    name="Health Check Agent",
    layer="scheduled",
    trigger="Every 5 minutes (Vercel Cron)",
    file="app/api/cron/health-check/route.ts",
    powered_by="Vercel Cron",
    business_types=["platform"],
    what_it_does=[
        "Pings all critical API routes to verify they respond",
        "Checks Supabase connectivity",
        "Alerts on any 500 errors or timeouts",
        "Records uptime metrics",
    ],
    tables_read=[],
    tables_written=["health_logs"],
    outputs=["uptime status", "error alerts"],
)

BUILD_TRIGGER_AGENT = Agent(
    id="build-trigger-agent",
    name="Build Trigger Agent",
    layer="scheduled",
    trigger="On demand via cron API",
    file="app/api/cron/build-trigger/route.ts",
    powered_by="Vercel API + Cron",
    business_types=["platform"],
    what_it_does=[
        "Triggers a Vercel rebuild/redeploy when needed",
        "Used for cache invalidation or post-DB-migration redeploys",
    ],
    tables_read=[],
    tables_written=[],
    outputs=["Vercel deployment triggered"],
)


# ══════════════════════════════════════════════════════════════════════════════
# LAYER 3 — ON-DEMAND AGENTS (owner triggers from dashboard)
# ══════════════════════════════════════════════════════════════════════════════

ONBOARDING_AGENT = Agent(
    id="onboarding-agent",
    name="Onboarding Agent",
    layer="on-demand",
    trigger="Every new business signup (POST /api/signup)",
    file="app/api/signup/route.ts",
    powered_by="Claude Haiku + Retell AI",
    business_types=["all"],
    what_it_does=[
        "Reads the owner's 2-sentence business description",
        "Uses Claude Haiku to extract: type, menu, services, hours, tone",
        "Creates a fully configured Retell AI phone agent automatically",
        "Sets up the correct dashboard and feature flags for their business type",
        "Provisions tenant record + all related tables in Supabase",
        "Seeds initial service/menu items for relevant business types",
    ],
    tables_read=[],
    tables_written=["tenants", "services", "menu_items", "retell_agents"],
    outputs=["tenant created", "Retell agent provisioned", "dashboard configured"],
)

REVIEW_REPLY_AGENT = Agent(
    id="review-reply-agent",
    name="Review Reply Agent",
    layer="on-demand",
    trigger="Owner clicks Reply on a Google Review",
    file="app/api/ai/review-reply/route.ts",
    powered_by="Claude Haiku",
    business_types=["all"],
    what_it_does=[
        "Reads the Google review text and business context",
        "Writes a professional, warm owner reply under 80 words",
        "Adapts tone: empathetic for negative reviews, thankful for positive",
        "Avoids corporate phrases — sounds like the actual owner wrote it",
    ],
    tables_read=["tenants"],
    tables_written=[],
    outputs=["review reply text"],
)

PREDICT_INTERVALS_AGENT = Agent(
    id="predict-intervals-agent",
    name="Predict Intervals Agent",
    layer="on-demand",
    trigger="Triggered by Daily Brain at 9am, or on demand",
    file="app/api/brain/predict-intervals/route.ts",
    powered_by="Claude Haiku",
    business_types=["grooming", "restaurant", "landscaping", "contractor", "spa", "clinic"],
    what_it_does=[
        "Analyzes each customer's full visit history",
        "Calculates their average return interval in days",
        "Predicts their next expected visit date",
        "Stores predicted_next_visit on customer record",
        "Powers the Retention Agent's targeting",
    ],
    tables_read=["customers", "appointments", "reservations"],
    tables_written=["customers"],
    outputs=["predicted_next_visit per customer"],
)

PROACTIVE_OUTREACH_AGENT = Agent(
    id="proactive-outreach-agent",
    name="Proactive Outreach Agent",
    layer="on-demand",
    trigger="Triggered by Daily Brain at 9am",
    file="app/api/brain/proactive-outreach/route.ts",
    powered_by="Claude Haiku + Twilio",
    business_types=["grooming", "restaurant", "landscaping", "contractor"],
    what_it_does=[
        "Identifies customers whose predicted_next_visit is in 3–5 days",
        "Writes a personalized 'you're due' SMS for each customer",
        "Sends via Twilio — respects STOP opt-outs",
        "Skips customers contacted recently to prevent over-messaging",
    ],
    tables_read=["customers", "sms_optouts", "sms_log"],
    tables_written=["sms_log"],
    outputs=["personalized outreach SMS per customer"],
)

RETENTION_AGENT = Agent(
    id="retention-agent",
    name="Retention Agent",
    layer="on-demand",
    trigger="On demand or triggered by Daily Brain",
    file="app/api/brain/retention/route.ts",
    powered_by="Claude Haiku",
    business_types=["all"],
    what_it_does=[
        "Identifies at-risk customers who haven't returned in over 2× their average interval",
        "Generates win-back SMS messages",
        "Tracks re-engagement after message sent",
    ],
    tables_read=["customers", "appointments"],
    tables_written=["customers"],
    outputs=["at-risk customer list", "win-back messages"],
)

VOICE_OF_MARKET_AGENT = Agent(
    id="voice-of-market-agent",
    name="Voice of Market Agent",
    layer="on-demand",
    trigger="On demand from AI Intelligence dashboard",
    file="app/api/brain/voice-of-market/route.ts",
    powered_by="Claude Haiku",
    business_types=["restaurant", "grooming", "spa", "gym"],
    what_it_does=[
        "Analyzes aggregated customer feedback and call transcripts",
        "Identifies trending complaints and compliments",
        "Surfaces top requested services or menu items",
        "Generates actionable market insight report for the owner",
    ],
    tables_read=["calls", "reviews", "customers"],
    tables_written=[],
    outputs=["market insight report"],
)

BRIEFING_AGENT = Agent(
    id="briefing-agent",
    name="Morning Briefing Agent",
    layer="on-demand",
    trigger="Called by Daily Brain at 9am; also on demand",
    file="app/api/brain/briefing/route.ts",
    powered_by="Claude Haiku",
    business_types=["all"],
    what_it_does=[
        "Reads today's bookings, crew schedule, and pending tasks",
        "Generates a personalized morning briefing for the owner",
        "Highlights any risks: no-shows predicted, low inventory, equipment overdue",
        "Delivers via push notification or in-app notification center",
    ],
    tables_read=["appointments", "reservations", "crew_schedules", "equipment", "inventory"],
    tables_written=["notifications"],
    outputs=["morning briefing push notification"],
)


# ══════════════════════════════════════════════════════════════════════════════
# LAYER 4 — AGENTIC LOOPS (multi-step, Claude tool_use)
# ══════════════════════════════════════════════════════════════════════════════

WEBSITE_BUILDER_AGENT = Agent(
    id="website-builder-agent",
    name="Website Builder Agent",
    layer="agentic",
    trigger="Owner opens Website Builder in dashboard",
    file="app/api/website/agent-v2/route.ts",
    powered_by="Claude Sonnet (agent loop) + Claude Haiku (generation)",
    business_types=["all"],
    what_it_does=[
        "Converses with the owner — asks questions one at a time",
        "Scrapes their existing website automatically if they provide a URL",
        "Decides autonomously what to ask, in what order, when to generate",
        "Generates complete website JSON: headline, about, menu, hours, contact",
        "Publishes the site live at app.creaivelabs.com/sites/[slug]",
        "Uses Claude tool_use loop — not a pre-programmed state machine",
    ],
    tables_read=["tenants", "websites"],
    tables_written=["websites"],
    outputs=["published website at /sites/[slug]"],
)


# ══════════════════════════════════════════════════════════════════════════════
# LAYER 5 — META INTEGRATION AGENTS (Facebook/Instagram pipeline)
# ══════════════════════════════════════════════════════════════════════════════

META_CONNECTION_MONITOR = Agent(
    id="meta-connection-monitor",
    name="MetaConnectionMonitorAgent",
    layer="meta",
    trigger="On demand / admin audit",
    file="agent/app/agents/agent_11_meta.py → MetaConnectionMonitorAgent",
    powered_by="Meta Graph API",
    business_types=["all"],
    what_it_does=[
        "Checks which tenants have Meta OAuth tokens connected",
        "Verifies meta_page_id and meta_ad_account_id are populated",
        "Validates OAuth URL contains all required scopes",
        "Reports connection health across the platform",
    ],
    tables_read=["tenants"],
    tables_written=[],
    outputs=["Meta connection health report"],
)

META_TOKEN_HEALTH = Agent(
    id="meta-token-health",
    name="MetaTokenHealthAgent",
    layer="meta",
    trigger="On demand / admin audit",
    file="agent/app/agents/agent_11_meta.py → MetaTokenHealthAgent",
    powered_by="Meta Graph API",
    business_types=["all"],
    what_it_does=[
        "Checks token freshness against Graph API /me endpoint",
        "Detects expired or near-expiry tokens",
        "Verifies social-fire cron auto-refreshes tokens correctly",
        "Tests all 3 token-dependent routes: adaccounts, campaigns, pages",
    ],
    tables_read=["tenants"],
    tables_written=[],
    outputs=["token health status per tenant"],
)

META_AD_ACCOUNT = Agent(
    id="meta-ad-account",
    name="MetaAdAccountAgent",
    layer="meta",
    trigger="On demand when owner views Meta Ads dashboard",
    file="agent/app/agents/agent_11_meta.py → MetaAdAccountAgent",
    powered_by="Meta Graph API (Graph v19.0)",
    business_types=["all"],
    what_it_does=[
        "Discovers connected ad accounts for this tenant",
        "Fetches campaign list with performance insights",
        "Returns: impressions, clicks, spend (USD), reach, CTR per campaign",
        "Powers the Meta Ads dashboard stat cards",
    ],
    tables_read=["tenants"],
    tables_written=[],
    outputs=["campaign performance data"],
)

META_SOCIAL_POST = Agent(
    id="meta-social-post",
    name="MetaSocialPostAgent",
    layer="meta",
    trigger="Hourly via social-fire cron; on demand for manual post",
    file="agent/app/agents/agent_11_meta.py → MetaSocialPostAgent",
    powered_by="Meta Graph API + Vercel Cron",
    business_types=["all"],
    what_it_does=[
        "Monitors scheduled_posts queue for due posts",
        "Posts to Facebook via /PAGE_ID/feed endpoint",
        "Posts to Instagram via media container → publish flow",
        "Handles token refresh when within 7 days of expiry",
        "Sends push notification to owner after successful post",
    ],
    tables_read=["scheduled_posts", "tenants"],
    tables_written=["scheduled_posts", "tenants"],
    outputs=["live Facebook/Instagram post", "push notification"],
)

META_OAUTH_FLOW = Agent(
    id="meta-oauth-flow",
    name="MetaOAuthFlowAgent",
    layer="meta",
    trigger="Owner initiates Meta connection from dashboard",
    file="agent/app/agents/agent_11_meta.py → MetaOAuthFlowAgent",
    powered_by="Meta OAuth 2.0 (v19.0)",
    business_types=["all"],
    what_it_does=[
        "Builds Facebook OAuth dialog URL with scopes: ads_management, ads_read, business_management, pages_read_engagement",
        "Handles callback: verifies state, exchanges code for long-lived token",
        "Stores token + expiry + page_id + ad_account_id in tenants table",
        "Redirects owner to Meta Ads dashboard after connection",
        "Validates all 6 Meta routes are reachable and returning correct shapes",
    ],
    tables_read=["tenants"],
    tables_written=["tenants"],
    outputs=["Meta OAuth token stored", "tenant connected to Meta"],
)


# ══════════════════════════════════════════════════════════════════════════════
# LAYER 6 — PYTHON TEST AGENTS (simulate human flows, validate system integrity)
# ══════════════════════════════════════════════════════════════════════════════

PYTHON_AGENTS = [
    Agent(
        id="test-dashboard-agent",
        name="DashboardTestAgent",
        layer="test",
        trigger="CI / manual run via orchestrator.py",
        file="agent/app/agents/agent_01_dashboard.py",
        powered_by="Python asyncio + api_client",
        business_types=["all"],
        what_it_does=[
            "Verifies business classification for all 11 business types",
            "Tests dashboard creation returns correct route + tenant_id",
            "Verifies seed data for gym, auto, landscaping dashboards",
            "Checks correct sections are present per business type",
        ],
        tables_read=[],
        tables_written=[],
        outputs=["AgentReport with pass/fail per step"],
    ),
    Agent(
        id="test-gym-agent",
        name="GymTestAgent",
        layer="test",
        trigger="CI / manual run",
        file="agent/app/agents/agent_02_gym.py",
        powered_by="Python asyncio + api_client",
        business_types=["gym"],
        what_it_does=[
            "Tests member CRUD: add, search, update membership tier",
            "Tests class scheduling and capacity management",
            "Tests check-in recording and attendance tracking",
        ],
        tables_read=[], tables_written=[], outputs=["AgentReport"],
    ),
    Agent(
        id="test-auto-agent",
        name="AutoTestAgent",
        layer="test",
        trigger="CI / manual run",
        file="agent/app/agents/agent_03_auto.py",
        powered_by="Python asyncio + api_client",
        business_types=["auto"],
        what_it_does=[
            "Tests repair order creation: vehicle, service, technician assignment",
            "Tests customer vehicle history lookup",
            "Tests invoice generation from completed repair orders",
        ],
        tables_read=[], tables_written=[], outputs=["AgentReport"],
    ),
    Agent(
        id="test-grooming-agent",
        name="GroomingTestAgent",
        layer="test",
        trigger="CI / manual run",
        file="agent/app/agents/agent_04_grooming.py",
        powered_by="Python asyncio + api_client",
        business_types=["grooming"],
        what_it_does=[
            "Tests appointment booking: customer, pet, service, time slot",
            "Tests reminder SMS send",
            "Tests AI phone agent booking via simulated call",
        ],
        tables_read=[], tables_written=[], outputs=["AgentReport"],
    ),
    Agent(
        id="test-spa-agent",
        name="SpaTestAgent",
        layer="test",
        trigger="CI / manual run",
        file="agent/app/agents/agent_05_spa.py",
        powered_by="Python asyncio + api_client",
        business_types=["spa"],
        what_it_does=[
            "Tests appointment booking with service + therapist selection",
            "Tests package purchase and redemption tracking",
            "Tests online booking page renders for spa tenant",
        ],
        tables_read=[], tables_written=[], outputs=["AgentReport"],
    ),
    Agent(
        id="test-clinic-agent",
        name="ClinicTestAgent",
        layer="test",
        trigger="CI / manual run",
        file="agent/app/agents/agent_06_clinic.py",
        powered_by="Python asyncio + api_client",
        business_types=["clinic"],
        what_it_does=[
            "Tests patient record creation and HIPAA-safe storage",
            "Tests appointment scheduling with provider assignment",
            "Tests visit note creation",
        ],
        tables_read=[], tables_written=[], outputs=["AgentReport"],
    ),
    Agent(
        id="test-photography-agent",
        name="PhotographyTestAgent",
        layer="test",
        trigger="CI / manual run",
        file="agent/app/agents/agent_07_photography.py",
        powered_by="Python asyncio + api_client",
        business_types=["photography"],
        what_it_does=[
            "Tests client booking with shoot type and location",
            "Tests gallery delivery link generation",
            "Tests invoice creation from completed session",
        ],
        tables_read=[], tables_written=[], outputs=["AgentReport"],
    ),
    Agent(
        id="test-landscaping-agent",
        name="LandscapingTestAgent",
        layer="test",
        trigger="CI / manual run",
        file="agent/app/agents/agent_08_landscaping.py",
        powered_by="Python asyncio + api_client",
        business_types=["landscaping"],
        what_it_does=[
            "Tests job creation: address, service, crew assignment",
            "Tests estimate creation and PDF generation",
            "Tests auto-measure area calculation via Google Maps API",
            "Tests job completion → invoice trigger",
        ],
        tables_read=[], tables_written=[], outputs=["AgentReport"],
    ),
    Agent(
        id="test-foodtruck-agent",
        name="FoodtruckTestAgent",
        layer="test",
        trigger="CI / manual run",
        file="agent/app/agents/agent_09_foodtruck.py",
        powered_by="Python asyncio + api_client",
        business_types=["foodtruck"],
        what_it_does=[
            "Tests order creation and status machine: pending → preparing → ready → completed",
            "Tests inventory deduction on order completion",
            "Tests location and permit management",
            "Tests daily deployment scheduling",
        ],
        tables_read=[], tables_written=[], outputs=["AgentReport"],
    ),
    Agent(
        id="test-restaurant-agent",
        name="RestaurantTestAgent",
        layer="test",
        trigger="CI / manual run",
        file="agent/app/agents/agent_10_restaurant.py",
        powered_by="Python asyncio + api_client",
        business_types=["restaurant"],
        what_it_does=[
            "Tests reservation creation: party size, time, table assignment",
            "Tests online ordering flow: cart → checkout → order created",
            "Tests kitchen ticket generation",
            "Tests AI phone agent taking a reservation via simulated Retell call",
        ],
        tables_read=[], tables_written=[], outputs=["AgentReport"],
    ),
    Agent(
        id="test-meta-agent",
        name="MetaIntegrationTestAgent",
        layer="test",
        trigger="CI / manual run",
        file="agent/app/agents/agent_11_meta.py",
        powered_by="Python asyncio + api_client",
        business_types=["all"],
        what_it_does=[
            "MetaConnectionMonitorAgent: verifies OAuth URL scopes + tenant connection state",
            "MetaTokenHealthAgent: checks token freshness across all 3 Meta endpoints",
            "MetaAdAccountAgent: validates campaign insights response shape",
            "MetaSocialPostAgent: verifies social-fire cron pipeline",
            "MetaOAuthFlowAgent: validates full 5-step OAuth handshake routes",
        ],
        tables_read=[], tables_written=[], outputs=["AgentReport"],
    ),
]


# ══════════════════════════════════════════════════════════════════════════════
# MASTER REGISTRY — flat list of all agents
# ══════════════════════════════════════════════════════════════════════════════

ALL_AGENTS: list[Agent] = [
    # Layer 1 — Real-time
    AI_PHONE_AGENT,
    CALL_INSIGHT_AGENT,
    STRIPE_WEBHOOK_AGENT,
    # Layer 2 — Scheduled
    DAILY_BRAIN_AGENT,
    SOCIAL_FIRE_AGENT,
    SMS_FIRE_AGENT,
    MONTHLY_REPORT_AGENT,
    OVERDUE_AGENT,
    HEALTH_CHECK_AGENT,
    BUILD_TRIGGER_AGENT,
    # Layer 3 — On-demand
    ONBOARDING_AGENT,
    REVIEW_REPLY_AGENT,
    PREDICT_INTERVALS_AGENT,
    PROACTIVE_OUTREACH_AGENT,
    RETENTION_AGENT,
    VOICE_OF_MARKET_AGENT,
    BRIEFING_AGENT,
    # Layer 4 — Agentic
    WEBSITE_BUILDER_AGENT,
    # Layer 5 — Meta
    META_CONNECTION_MONITOR,
    META_TOKEN_HEALTH,
    META_AD_ACCOUNT,
    META_SOCIAL_POST,
    META_OAUTH_FLOW,
    # Layer 6 — Python test agents
    *PYTHON_AGENTS,
]

AGENTS_BY_LAYER: dict[AgentLayer, list[Agent]] = {
    "real-time": [a for a in ALL_AGENTS if a.layer == "real-time"],
    "scheduled":  [a for a in ALL_AGENTS if a.layer == "scheduled"],
    "on-demand":  [a for a in ALL_AGENTS if a.layer == "on-demand"],
    "agentic":    [a for a in ALL_AGENTS if a.layer == "agentic"],
    "meta":       [a for a in ALL_AGENTS if a.layer == "meta"],
    "test":       [a for a in ALL_AGENTS if a.layer == "test"],
}

AGENTS_BY_ID: dict[str, Agent] = {a.id: a for a in ALL_AGENTS}


def agents_for_business(biz_type: str) -> list[Agent]:
    return [a for a in ALL_AGENTS if biz_type in a.business_types or "all" in a.business_types]


if __name__ == "__main__":
    print(f"\n{'='*60}")
    print(f"  CreativeLabs Agent Registry — {len(ALL_AGENTS)} total agents")
    print(f"{'='*60}")
    for layer, agents in AGENTS_BY_LAYER.items():
        print(f"\n  [{layer.upper()}] ({len(agents)} agents)")
        for a in agents:
            print(f"    • {a.name}")
            print(f"      trigger : {a.trigger}")
            print(f"      powered : {a.powered_by}")
    print()
