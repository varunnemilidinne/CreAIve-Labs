"""Verified product facts for the website assistant. Code-owned and versioned: a fact changes only
in a reviewed commit, and every answer cites the fact ids it used (shown to visitors as sources)."""
from __future__ import annotations

import re
from dataclasses import dataclass

FACTS_VERSION = "2026-11-16.1"
SIGNUP = "https://app.creaivelabs.com/signup"
LOGIN = "https://app.creaivelabs.com/login"
CAL = "https://cal.com/creaivelabs"
EMAIL = "hello@creaivelabs.com"


@dataclass(frozen=True)
class Fact:
    id: str
    text: str
    topics: tuple[str, ...]
    url: str = "https://www.creaivelabs.com"
    trades: tuple[str, ...] = ()   # trade slugs (prefix match) this fact is featured for, e.g. "landscaping"


FACTS: tuple[Fact, ...] = (
    Fact("about", "CreAIve Labs is an AI operating system for local service businesses, built in Herndon, VA. One login replaces separate tools for calls, bookings, marketing and reporting.", ("general", "product")),
    Fact("own_dashboard", "Every business gets its own dashboard for its trade, named after the business, not a shared template.", ("product", "trade_fit")),
    Fact("trades_dedicated", "Restaurants, pet grooming, landscaping, contractors, spas, clinics, gyms, auto repair, food trucks and photography have dedicated dashboards.", ("trade_fit",)),
    Fact("trades_generated", "Any other trade (for example plumbing, HVAC, cleaning, pool service, dog walking, tutoring) gets a system generated for it from the owner's description, with its own records, pages, phone agent and marketing tools. Generated systems are checked automatically before they go live.", ("trade_fit", "product")),
    Fact("phone_agent", "The AI phone agent answers calls 24/7, logs and summarizes each call, and can book appointments or take orders. It answers from the business's own information and saves each caller as a customer profile.", ("product",)),
    Fact("landscaping_quote", "For landscaping businesses: phone-to-quote. When a customer calls, the AI phone agent takes their property address, measures the lawn from county parcel data and satellite imagery in a multi-step AI pipeline, prices it from the owner's own rates (for example price per square foot), and drafts an estimate with a quote link for the owner to review, so the owner does not have to drive out to measure first.",
         ("trade_fit", "product"), trades=("landscaping",)),
    Fact("marketing", "Marketing and ads are included for every business: a post composer and scheduler for Instagram and Facebook, AI captions, an AI ad studio, Google Business, Google Ads and Meta Ads, ad spend tracking and referrals.", ("product",)),
    Fact("ad_spend", "Ads run on the owner's own Google and Meta ad accounts. Ad spend goes straight to the ad platform; CreAIve Labs takes no cut.", ("pricing", "product")),
    Fact("customers", "Also included: review requests with AI reply drafts, SMS campaigns, loyalty, win-back of customers who go quiet, and customer profiles built from calls and visits.", ("product",)),
    Fact("operations", "Operations tools include bookings and jobs, orders (with table QR ordering for restaurants), expenses with receipt scanning, staff time cards and a crew portal for the field, where crews clock in and out from their phones.", ("product",)),
    Fact("brain", "The Business Brain answers questions from the business's own records, sends a daily briefing, and flags what needs attention.", ("product",)),
    Fact("approvals", "The owner approves anything that spends money or texts customers. The AI does not spend or message customers on its own without approval.", ("product", "general")),
    Fact("pricing", "It is free to get started, with no contracts and no setup fee. Pricing for a business's setup depends on what it needs and is covered on a short call; the assistant does not quote prices.", ("pricing",)),
    Fact("getting_started", f"To start, sign up at {SIGNUP} and describe the business in plain words. No developer is needed. The owner may be asked a few questions, such as hours, licenses and cancellation policy.", ("sales", "general")),
    Fact("devices", "The web app works on phone, tablet and desktop and installs from the browser. Native App Store and Google Play apps are not available yet.", ("product", "support")),
    Fact("coming_next", "Coming next: in-product Stripe payments and a Kitchen Display System. They are not available today.", ("product", "pricing")),
    Fact("demo", f"A demo or questions call can be booked at {CAL}. It is a free 30-minute call.", ("sales",)),
    Fact("security", "Security and data protection: each business can only see its own data, because customer records are isolated per business at the database level. Every request to the app requires a signed-in user unless the page is meant to be public. Data is encrypted in transit and at rest.", ("general", "product", "support")),
    Fact("security_backups", "Data safety: business data is backed up every day, and the backups are encrypted and test-restored. Payment and phone events are only accepted when they are signed by the provider. The AI never spends money or texts customers without the owner's approval.", ("general", "product", "support")),
    Fact("privacy", "Privacy: CreAIve Labs does not sell customer data. A business can ask for its data to be deleted by emailing hello@creaivelabs.com. Calls handled by the AI phone agent play a recording notice.", ("general", "product", "support")),
    Fact("contact", f"Email {EMAIL}. Existing customers sign in at {LOGIN}.", ("support", "sales", "general")),
    # Added 2026-11-16 for the ChatGPT card's full-product view; kept last so ties keep the older ranking.
    Fact("automation", "The idea behind CreAIve Labs: every step an owner or staff member would do by hand is done by AI, from answering the phone and quoting to posting, expense entry and reporting, on a dashboard built for that business. The owner approves anything that spends money or texts customers.", ("general", "product")),
    Fact("social", "Social scheduler: plan and schedule posts for Instagram, Facebook and TikTok from one calendar, with AI-written captions.", ("product",)),
    Fact("ai_images", "AI images: custom-generated photos and post images for the business, in its own style, ready for posts and ads.", ("product",)),
    Fact("expenses", "Expenses from a photo: snap any store receipt and AI reads it and adds it to the monthly spend. Crew members can submit receipts from the crew app, so spend is tracked per person.", ("product",)),
    Fact("crew_fleet", "Crew app and fleet for landscaping: crews see their jobs and upload before and after photos and receipts from the field, and the owner sees every truck on a live fleet map.", ("product",)),
    Fact("restaurant_orders", "For restaurants: the AI phone agent takes orders and table reservations during the rush, orders go straight to the orders board, and guests can also order by table QR code.", ("product",)),
)
BY_ID = {f.id: f for f in FACTS}


def trade_facts(trade: str | None) -> list[Fact]:
    """Facts featured first for a classified trade slug ("landscaping" matches "landscaping_service")."""
    t = (trade or "").lower()
    return [f for f in FACTS if t and any(t.startswith(x) for x in f.trades)]

_STOP = frozenset("a an and are can could did do does for from have how i in is it me my of on or the to what when will with you your".split())


def _stems(text: str) -> set[str]:
    return {w[:5] for w in re.findall(r"[a-z]+", text.lower()) if len(w) > 2 and w not in _STOP}


def relevance(f: Fact, query: str) -> int:
    """Word-stem overlap between the question and the fact ("receipts" matches "receipt scanning")."""
    return len(_stems(query) & _stems(f.text))


def facts_for(topics: set[str], limit: int = 8, query: str = "") -> list[Fact]:
    """Facts for the topics; with a question, the ones that match it come first so the cut keeps them."""
    hits = [f for f in FACTS if topics & set(f.topics)]
    if query:
        hits.sort(key=lambda f: -relevance(f, query))   # stable: ties keep the reviewed order
    return hits[:limit]
