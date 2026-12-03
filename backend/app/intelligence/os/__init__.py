"""Generated business operating systems (OS blueprints).

A trade that has no hand-built dashboard gets an OS blueprint: its own record
types, fields, statuses, screens, home widgets, automations and phone intake,
plus the platform features. One tested renderer (Next.js, /dashboard/os)
draws any valid blueprint; records live in one tenant-scoped store. The model
only designs the blueprint; deterministic code validates, simulates and
verifies it before anything is published.
"""
