# Let's Get Groovy This Christmas!

Event website for Sprig's 70s-disco office Christmas party: **Friday 18 December 2026, 10:00 AM to 4:00 PM (Asia/Colombo), Tilapiya, Colombo.**

Stack: Vite + React + TypeScript, Tailwind CSS v4, React Router, Supabase (free plan, browser-only via `@supabase/supabase-js`). Deployed as a static site on Netlify or Cloudflare Pages.

## Getting started

Requires **Node 22.12+** (or 20.19+). Vite 8 will not build on older versions.

```bash
npm install
cp .env.example .env.local   # fill in your Supabase URL and anon key
npm run dev
```

| Script          | What it does                     |
| --------------- | -------------------------------- |
| `npm run dev`   | Local dev server                 |
| `npm run build` | Typecheck and production build   |
| `npm run lint`  | Lint with oxlint                 |

### Environment variables

| Name                     | Where to find it                         |
| ------------------------ | ---------------------------------------- |
| `VITE_SUPABASE_URL`      | Supabase > Project Settings > API        |
| `VITE_SUPABASE_ANON_KEY` | Supabase > Project Settings > API (anon) |

Anything prefixed `VITE_` ends up in the public bundle. **Never** put the `service_role` key here.

## Project layout

```
src/
  config/event.ts      event facts (date, venue, copy): single source of truth
  components/          DiscoBall, Sparkle/SparkleField, Countdown, Layout
  pages/               route pages
  lib/supabase.ts      browser Supabase client (anon key only; null if unconfigured)
  index.css            Tailwind theme tokens, chrome text, mirror grid, reduced motion
supabase/migrations/   numbered SQL migrations (from Phase 2)
```

## Phase 1: Foundation and event page

- Scaffolded the app and wired Tailwind v4 (`@tailwindcss/vite`) and React Router.
- **Design system** in `src/index.css`: poster colours as Tailwind tokens (`cream`, `electric`, `navy`, `silver`), Playfair Display 900 italic for headlines, Montserrat for body. Helper classes: `.chrome-text` (silver gradient, navy outline and drop shadow), `.label` (uppercase, wide tracking), `.mirror-grid`, `.blue-glow`, `.card`, `.btn-primary`, `.btn-secondary`.
- **Motifs**: SVG disco ball with sliding mirror tiles, 4-point sparkles (navy/white/blue), mirror-tile grid, blue radial glow.
- **Home page**: hero with countdown (switches to a "party is on" message during the event), intro copy, and detail cards for When (with Google Calendar link), Where (Maps link) and Dress code.
- All animation is switched off under `prefers-reduced-motion: reduce`.
- Times are stored with an explicit `+05:30` offset and formatted in `Asia/Colombo`, so they read correctly on any device.
- `lib/supabase.ts` creates the client only when env vars are present; no feature uses it yet.

### Deploying

- **Netlify**: `netlify.toml` sets the build command, `dist` output, Node 22 and an SPA fallback. Add the two env vars in Site settings.
- **Cloudflare Pages**: build command `npm run build`, output `dist`, set `NODE_VERSION=22` and the env vars. `public/_redirects` provides the SPA fallback.
