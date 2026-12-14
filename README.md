# Let's Get Groovy This Christmas!

Event website for Sprig's 70s-disco office Christmas party: **Friday 18 December 2026, 10:00 AM to 4:00 PM (Asia/Colombo), Tilapiya, Colombo.**

Stack: Vite + React + TypeScript, Tailwind CSS v4, React Router, Supabase free plan (Postgres, Storage, Realtime) used directly from the browser with the anon key. Deployed as a static site on Netlify or Cloudflare Pages. No custom server.

## Quick start (local)

Requires **Node 22.12+** (or 20.19+).

```bash
npm install
cp .env.example .env.local   # fill in the two values (see Setup step 5)
npm run dev
```

| Script                    | What it does                                                   |
| ------------------------- | -------------------------------------------------------------- |
| `npm run dev`             | Local dev server                                               |
| `npm run build`           | Typecheck (app + scripts) and production build                 |
| `npm run lint`            | Lint with oxlint                                               |
| `npm run seed:roster`     | Import `roster.csv` into attendees (asks for the admin PIN)    |
| `npm run verify:security` | Run the Phase 1 security checks against your Supabase project  |
| `npm test`                | Countdown/timezone and .ics unit tests                         |
| `npm run og`              | Re-render `public/og-image.jpg` from `scripts/og/og.html`      |

## Project layout

```
src/
  config/event.ts         event facts and copy (single source of truth)
  components/PageShell    layout: top nav (desktop), bottom tab bar (mobile)
  components/ui/          Button, ButtonLink, ButtonExternal, Card
  components/             DiscoBall, Sparkle, Countdown, PageHeader, NavIcons
  pages/                  Home, Teams, BeerPong, Photos, Admin, NotFound
  lib/supabase.ts         getSupabase(): anon client, clear error if env is missing
  lib/database.types.ts   table/function types
supabase/migrations/      0001..0006 numbered SQL migrations
supabase/seed.sql         5 teams + leaders
scripts/                  seed-roster.ts, verify-security.ts
roster.csv                one name per line (sample placeholders)
```

## Security model

- The public (anon key) can **read** teams, attendees, matches and non-hidden photos.
- **No direct writes** for the public: insert/update/delete privileges are revoked on top of RLS. Settings (which holds the PIN hash) are not readable at all.
- The one public write is **adding a photo row**, and only with the columns `path`, `thumb_path`, `uploader_name`. Paths must be `full/<uuid>.<jpg|png|webp>` and `thumbs/<same uuid>.<ext>`, and both files must already exist in the bucket.
- Privileged writes go through `SECURITY DEFINER` functions that start with `perform public.require_admin(pin)`. The PIN is checked server-side against a bcrypt hash (`pgcrypto`) in `settings`. The plain PIN is never stored, and `require_admin` can't be called from the browser.
- Storage bucket `party-photos` is public: 5 MB per file, JPEG/PNG/WebP only. Guests can read and upload but never update, overwrite or delete.
- **Choose a strong PIN** (8+ characters, not a 4-digit code). `verify_admin_pin` is public, so a short PIN could be guessed by repeated calls.

## Setup and deploy

### 1. Create the Supabase project

1. Sign in at [supabase.com](https://supabase.com) and click **New project** (Free plan).
2. Pick a region close to Sri Lanka (e.g. **Mumbai, ap-south-1** or Singapore) and set a database password (keep it in a password manager; the app never needs it).

### 2. Run the migrations

**Option A, SQL Editor (simplest):** in the dashboard open **SQL Editor**, then paste and run each file in `supabase/migrations/` **in order** (`0001` to `0006`), then run `supabase/seed.sql`.

**Option B, Supabase CLI:**

```bash
npx supabase init            # creates supabase/config.toml (keep existing migrations)
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push --include-seed
```

### 3. Set the admin PIN

In **SQL Editor**, run this once (replace the PIN), then **delete the saved query** so the PIN isn't left in your snippet history:

```sql
insert into public.settings (key, value)
values ('admin_pin_hash', extensions.crypt('<YOUR-PIN>', extensions.gen_salt('bf', 10)))
on conflict (key) do update set value = excluded.value;
```

Run it again with a new PIN to change it.

### 4. Check Realtime and Storage

- **Database > Publications > supabase_realtime** should list `attendees`, `matches`, `photos`.
- **Storage** should show a public bucket `party-photos` with a 5 MB limit.

### 5. Environment variables

From **Project Settings > API** copy the **Project URL** and the **anon public** key into `.env.local`:

```
VITE_SUPABASE_URL=https://<ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key>
```

Never use the `service_role` key anywhere in this project: everything prefixed `VITE_` is shipped to browsers.

### 6. Import the roster

Put one name per line in `roster.csv` (an optional `name` header line is skipped), then:

```bash
npm run seed:roster                 # or: npm run seed:roster -- path/to/other.csv
```

It asks for the admin PIN (or reads `ADMIN_PIN` from the environment). Duplicates, including the 5 leaders, are skipped case-insensitively. Before committing a real roster, consider whether staff names should be in the repo.

### 7. Verify security

```bash
npm run verify:security
```

It checks, using only the anon key: teams are readable; inserts into attendees/matches/teams fail; updates/deletes fail; settings are hidden; `verify_admin_pin` is true only for the right PIN; `require_admin` is not callable; a small JPEG uploads; it can't be deleted or overwritten; a 10 MB file, a non-image and a bad path are rejected. It leaves one tiny unlinked test JPEG in `party-photos/full/`, which you can delete from the dashboard.

### 8. Deploy

**Netlify:** *Add new site > Import an existing project*, pick the repo. Build settings come from `netlify.toml` (`npm run build`, publish `dist`, Node 22, SPA redirect). Under **Site configuration > Environment variables** add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, then **Deploy**.

**Cloudflare Pages:** *Workers & Pages > Create > Pages > Connect to Git*. Framework preset **Vite** (build `npm run build`, output `dist`). Add env vars `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `NODE_VERSION=22`. `public/_redirects` handles SPA routing.

Also set `VITE_SITE_URL` to the production URL (e.g. `https://sprig-xmas.netlify.app`) so link previews get an absolute image URL. Netlify falls back to its own `URL` automatically.

Env vars are baked in at build time, so **redeploy after changing them**. Then open `/admin` on the live site: the debug card should list the 5 teams.

## Phase 1: Foundation

- **Routes:** `/` (event info), `/teams`, `/beer-pong`, `/photos`, `/admin`, all inside `PageShell` (top nav on desktop, bottom tab bar on mobile, safe-area aware). Admin is lazy-loaded and kept out of the mobile tab bar; there's a small link in the footer.
- **Design system** (`src/index.css`): poster colours as Tailwind tokens (`cream`, `electric`, `navy`, `silver`), Playfair Display 900 italic and Montserrat, `.chrome-text`, `.label`, `.mirror-grid`, `.blue-glow`, `.card`, button styles. Components: `Sparkle`, `SparkleField`, `DiscoBall`, `Button`/`ButtonLink`/`ButtonExternal`, `Card`, `PageHeader`. All animation is off under `prefers-reduced-motion`.
- **Database:** tables `teams`, `attendees` (unique on `lower(name)`), `matches`, `photos`, `settings`. RLS on all of them, `verify_admin_pin`, `require_admin`, `admin_import_attendees`, the storage bucket and its policies, and Realtime on attendees/matches/photos.
- **Seed:** 5 teams (placeholder names, distinct colours) with leaders Kaush, Chris, Sajith, Lihini and Salmi as attendees.
- **Temporary:** the debug card on `/admin` that lists teams from Supabase. Remove it in Phase 2.

## Phase 2: Home page

`/` is now the full poster-style landing page (`src/pages/HomePage.tsx`, sections in `src/components/home/`).

1. **Hero:** canvas mirror-ball (`DiscoBall.tsx`, no libraries). Tiles are lit with diffuse and specular light, plus a per-tile shimmer, so they catch the light as it turns. It floats gently and has a blue glow and twinkling sparkles. The title is stacked like the poster: navy pills "Let's Get" / "This", chrome "GROOVY", and a Yellowtail script "Christmas!".
2. **Countdown:** chrome tiles. Three states: before the party, "The party is ON! 🪩" (10:00 to 16:00), and a thank-you with a link to /photos. All maths uses absolute instants (`src/lib/time.ts`).
3. **Detail strip:** calendar, clock and pin icons, with thin vertical dividers.
4. **Welcome and dress code:** the intro copy plus a dress code card with sequin, flare and collar icons.
5. **Venue:** a keyless Google Maps embed, mounted only when scrolled near (keeps it off the startup path), plus "Open in Google Maps" and "Get directions".
   - **TODO:** `VENUE_ADDRESS` in `src/config/event.ts` drives the map search, directions and calendar location. Correct it there if needed.
6. **Add to calendar:** the .ics is generated client-side (`src/lib/ics.ts`) using `TZID=Asia/Colombo` with a VTIMEZONE, CRLF line endings, line folding and escaping, plus a 1-hour reminder. On iPhone/iPad the button opens a static copy, `/sprig-christmas-party.ics`, which the build emits from the same code, because iOS Safari imports served calendar files directly. There's also an "Add to Google Calendar" link.
7. **Explore cards:** Teams, Beer Pong, Photo Dump.
8. **Sign-off** with a sparkle divider.

### Testing the countdown

- Add `?now=` to simulate a moment, read as Colombo time unless it carries a zone:
  - `/?now=2026-12-18T09:59:55` ticks into the live state.
  - `/?now=2026-12-18T11:00` shows the live state.
  - `/?now=2026-12-18T16:00` shows the thank-you.
- `npm test` checks the phase boundaries, `?now` parsing and the .ics output.
- Run it under other timezones in PowerShell: `$env:TZ='America/Los_Angeles'; npm test`.

### Performance and accessibility

- Fonts are self-hosted latin subsets in `public/fonts`, preloaded with `font-display: swap` (OFL licence in that folder).
- The disco ball starts spinning 1.5 s after load, pauses off-screen or in hidden tabs, and draws a single still frame under reduced motion.
- The chrome headline shadow is a text layer rather than a CSS filter. Filters on very large text were the main paint cost on throttled mobile.
- Small text on cream uses `electric-ink` (#1A4FE0, 5.3:1) because electric blue is only 4.27:1 on cream. Electric blue stays for icons, buttons and large text.
- Link previews: `og-image.jpg` (1200x630, 116 KB, under WhatsApp's ~300 KB limit) plus OG and Twitter tags in `index.html`.
