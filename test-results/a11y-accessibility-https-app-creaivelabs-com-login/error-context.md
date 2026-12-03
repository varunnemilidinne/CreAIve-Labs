# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: a11y.spec.ts >> accessibility: https://app.creaivelabs.com/login
- Location: tests/ops/a11y.spec.ts:11:7

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 0
Received: 1
```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - generic [ref=e3]:
    - generic [ref=e4]:
      - img [ref=e5]
      - heading "creAIve Labs" [level=1] [ref=e10]
      - paragraph [ref=e11]: Sign in to your account
    - generic [ref=e12]:
      - generic [ref=e13]:
        - generic [ref=e14]: Email
        - textbox "you@company.com" [ref=e15]
      - generic [ref=e16]:
        - generic [ref=e17]:
          - generic [ref=e18]: Password
          - button "Forgot password?" [ref=e19]
        - generic [ref=e20]:
          - textbox "••••••••" [ref=e21]
          - button [ref=e22]:
            - img [ref=e23]
      - button "Sign In" [ref=e26]
      - generic [ref=e31]: or
      - generic [ref=e32]:
        - button "View Demo" [ref=e33]
        - button "Try Demo" [ref=e34]
    - paragraph [ref=e35]:
      - text: Don't have an account?
      - link "Create one free →" [ref=e36] [cursor=pointer]:
        - /url: /signup
    - paragraph [ref=e37]:
      - link "Privacy Policy" [ref=e38] [cursor=pointer]:
        - /url: /privacy
      - text: ·
      - link "Contact" [ref=e39] [cursor=pointer]:
        - /url: mailto:hello@creaivelabs.com
  - alert [ref=e40]
```

# Test source

```ts
  1  | import { test, expect } from "@playwright/test"
  2  | import AxeBuilder from "@axe-core/playwright"
  3  | import fs from "node:fs"
  4  | 
  5  | // Accessibility (checklist 40): WCAG 2.2 AA scan with axe-core.
  6  | // Records violation counts per page to ops-a11y.json for the ops dashboard.
  7  | const PAGES = ["https://creaivelabs.com", "https://app.creaivelabs.com/signup", "https://app.creaivelabs.com/login"]
  8  | const out: Record<string, { critical: number; serious: number; moderate: number; minor: number; rules: string[] }> = {}
  9  | 
  10 | for (const url of PAGES) {
  11 |   test(`accessibility: ${url}`, async ({ page }) => {
  12 |     await page.goto(url)
  13 |     const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()
  14 |     const count = (lvl: string) => r.violations.filter((v) => v.impact === lvl).reduce((n, v) => n + v.nodes.length, 0)
  15 |     out[url] = { critical: count("critical"), serious: count("serious"), moderate: count("moderate"), minor: count("minor"), rules: r.violations.map((v) => v.id) }
  16 |     fs.writeFileSync("ops-a11y.json", JSON.stringify(out))
> 17 |     expect(count("critical")).toBe(0)
     |                               ^ Error: expect(received).toBe(expected) // Object.is equality
  18 |   })
  19 | }
  20 | 
```