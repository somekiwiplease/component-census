<div align="center">

# ComponentCensus

**Paste any URL. Get a full visual inventory of every UI component and design token on that page.**

No login. No opinions.

[Run locally from GitHub](#running-locally) &nbsp;·&nbsp; [Open an issue](https://github.com/somekiwiplease/component-census/issues)

![License: MIT](https://img.shields.io/badge/license-MIT-orange.svg)
![Next.js](https://img.shields.io/badge/Next.js-15-black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-blue)

</div>


ComponentCensus is an open source tool for designers and developers who want to understand page components without digging through DevTools.

Drop any URL and it returns a structured, scrollable report of every design decision on that page: the full color palette, every typeface and size in use, the spacing scale, border radii, shadows, and screenshots of component grouped by visual similarity.

The goal is a neutral inventory. No scoring, no suggestions, no opinions. Just a clean document you can share, download as PDF, or reference while building.

## What's in a report

**Tokens** — the visual atoms of the page

- **Colors** — every unique hex value, sorted by how often it appears
- **Typography** — font families, weights, and a live specimen at every size found
- **Spacing** — every padding, margin, and gap value visualised as a bar chart
- **Radii** — all unique border-radius values shown at actual size
- **Shadows** — every box-shadow rendered on a white tile

**Components** — every interactive and structural element, screenshotted and clustered by visual similarity

- Buttons & CTAs
- Form inputs
- Navigation
- Cards & containers
- Badges & chips

Reports are shareable by local URL while your app is running and downloadable as PDF.


## Prerequisites

- Node.js 20+ (recommended: latest LTS)
- npm 10+
- macOS, Linux, or Windows with internet access (needed for Playwright browser download)


## Running locally

Prefer `git clone` over downloading the GitHub ZIP to avoid occasional Next.js build-cache issues.

```bash
git clone https://github.com/somekiwiplease/component-census.git
cd component-census

npm install
npx playwright install chromium

npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and paste any URL.

Reports are saved to `./data/reports.db` — created automatically, git-ignored.

### Troubleshooting

- **Playwright install fails:** run `npx playwright install chromium` again and ensure your connection allows large downloads.
- **Port 3000 already in use:** run `PORT=3001 npm run dev` and open `http://localhost:3001`.
- **Scan fails on some sites:** some pages block headless browsers or require login/captcha.
- **ENOENT: `.next/server/app/page.js` on first run:** clean and reinstall, then retry:
  `rm -rf .next node_modules package-lock.json && npm install && npx playwright install chromium && npm run dev`
  If it still appears, stop and restart once (`Ctrl+C`, then `npm run dev`).


## Configuration

All optional. Set them as environment variables.

| Variable | Default | What it does |
| --- | --- | --- |
| `TRUST_PROXY_HEADERS` | `false` | Set `true` behind a reverse proxy so limits apply per visitor (uses the right-most `X-Forwarded-For` entry). Without it, limits are shared by everyone. |
| `MAX_CONCURRENT_BROWSERS` | `2` | How many headless browsers (scans + PDF exports) may run at once. |
| `REPORT_TTL_DAYS` | `90` | Reports older than this are deleted. `0` keeps them forever. |
| `INTERNAL_APP_URL` | `http://127.0.0.1:$PORT` | Where the PDF exporter loads reports from. |
| `CHROMIUM_NO_SANDBOX` | `false` | Only for containers that cannot run Chromium's sandbox. Prefer running as a non-root user instead. |

### How scanning stays contained

The headless browser sends every request through a small local proxy (`lib/egress-proxy.ts`) that refuses private, loopback, link-local and cloud-metadata addresses. That covers redirects, iframes, scripts and WebSockets, not just the URL you typed, and the proxy connects to the exact address it checked, so DNS rebinding cannot slip past it.

## Stack

| | |
|---|---|
| Framework | Next.js 15 (App Router) |
| Scanner | Playwright (headless Chromium) |
| Database | SQLite via better-sqlite3 |
| Fonts | Syne + DM Sans |


## License

MIT
