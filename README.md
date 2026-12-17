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
| `npm run test:db`         | All database tests (teams balance, concurrency, beer pong) on a local Postgres |
| `npm run local:backend`   | Local stand-in for Supabase, for clicking through the kiosk     |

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
supabase/seed.sql         5 teams (names editable in Admin)
scripts/                  seed-roster.ts, verify-security.ts
roster.csv                one name per line (sample placeholders)
```

## Security model

- The public (anon key) can **read** teams, attendees, matches and non-hidden photos.
- **No direct writes** for the public: insert/update/delete privileges are revoked on top of RLS. Settings (which holds the PIN hash) are not readable at all.
- The one public write is **adding a photo row**, and only with the columns `path`, `thumb_path`, `uploader_name`, `width`, `height`. Paths must be `originals/<uuid>.jpg` and `thumbs/<same uuid>.jpg` (since migration 0009), and both files must already exist in the bucket.
- Privileged writes go through `SECURITY DEFINER` functions that start with `perform public.require_admin(pin)`. The PIN is checked server-side against a bcrypt hash (`pgcrypto`) in `settings`. The plain PIN is never stored, and `require_admin` can't be called from the browser.
- Storage bucket `party-photos` is public: 5 MB per file, JPEG/PNG/WebP only. Guests can read and upload but never update, overwrite or delete.
- **Choose a strong PIN** (8+ characters, not a 4-digit code). `verify_admin_pin` is public, so a short PIN could be guessed by repeated calls.

## Setup and deploy

### 1. Create the Supabase project

1. Sign in at [supabase.com](https://supabase.com) and click **New project** (Free plan).
2. Pick a region close to Sri Lanka (e.g. **Mumbai, ap-south-1** or Singapore) and set a database password (keep it in a password manager; the app never needs it).

### 2. Run the migrations

**Option A, SQL Editor (simplest):** in the dashboard open **SQL Editor**, then paste and run each file in `supabase/migrations/` **in order** (`0001` to the highest number), then run `supabase/seed.sql`.

Already set up before Phase 6? Run just the new files: `0012_team_names_leaders.sql`, `0013_outfit_vote.sql`, `0014_team_scores.sql` and `0015_safe_deletes.sql`, in that order.

`0015` fixes "DELETE requires a WHERE clause" when regenerating the beer pong schedule or resetting the event: Supabase refuses a `DELETE` without `WHERE` coming through the API. `npm run test:db:hardening` now checks every function for this.

Don't skip `0011_explicit_read_grants.sql`: newer Supabase projects no longer give the public role read access to new tables automatically. Without it the site shows "permission denied for table attendees" (and `401 Unauthorized` in the browser console).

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
- **Storage** should show a public bucket `party-photos` with a 5 MB limit (JPEG only after migration 0009).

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

It asks for the admin PIN (or reads `ADMIN_PIN` from the environment). List **everyone**, the five team leaders too (leaders are chosen on the day, see Phase 6). Duplicates are skipped case-insensitively. Before committing a real roster, consider whether staff names should be in the repo.

### 7. Verify security

```bash
npm run verify:security
```

It checks, using only the anon key (what any visitor has):

- every table and the `team_counts` view refuse direct inserts, updates, upserts and deletes (the one allowed write is a photo insert with a valid path);
- `settings` (the PIN hash) can't be read;
- every admin function rejects a wrong, empty or missing PIN, and a 200 KB "PIN";
- the bucket refuses PNGs, non-images, files over 5 MB and bad paths, and the public can't delete or overwrite files;
- an uploader name with HTML comes back cleaned, and a hidden photo isn't returned by id, by path or in the list.

It leaves a few tiny test rows and files; `npm run reset:event` removes them.

### 8. Deploy

**Netlify:** *Add new site > Import an existing project*, pick the repo. Build settings come from `netlify.toml` (`npm run build`, publish `dist`, Node 22). Under **Site configuration > Environment variables** add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, then **Deploy**.

**Cloudflare Pages:** *Workers & Pages > Create > Pages > Connect to Git*. Framework preset **Vite** (build `npm run build`, output `dist`). Add env vars `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `NODE_VERSION=22`.

The build writes the security headers (`_headers`), the SPA fallback and the themed 404 itself, for whichever host it runs on (see Phase 5, "Production deploy config"). Set `VITE_SUPABASE_URL` **before** the first build: the Content-Security-Policy only allows that one Supabase project.

Also set `VITE_SITE_URL` to the production URL (e.g. `https://sprig-xmas.netlify.app`) so link previews get an absolute image URL. Netlify falls back to its own `URL` automatically.

Env vars are baked in at build time, so **redeploy after changing them**. Then open `/teams` on the live site: the 5 teams should load.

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

## Phase 3: Team divider

At the entrance each guest spins a wheel of the five teams. The **server picks the team**; the wheel only reveals it. (Since Phase 6 everyone, the leaders too, spins; each team then picks its leader.)

### How balance works (`supabase/migrations/0007_team_assignment.sql`)

`assign_team(pin, attendee_id)` runs as one transaction:

1. `require_admin(pin)`.
2. `pg_advisory_xact_lock(7270001)`, so concurrent kiosks queue up one at a time. Every function that changes team membership takes the same lock.
3. If the guest already has a team, it raises `already assigned` with the existing team id in `DETAIL`, so spinning twice never changes a team.
4. Counts each team.
5. Picks at random among the teams with the **minimum** count.
6. Sets `team_id` and `checked_in_at`, then returns the team, the eligible team ids and the counts.

Teams start empty. Each person only ever joins a smallest team, so sizes never differ by more than one, whatever the arrival order or final headcount: 25 guests gives 5/5/5/5/5, 27 gives 6/6/5/5/5, and 30 gives 6/6/6/6/6.

Also in 0007, all PIN-protected and taking the same lock:
- `add_walkin`: trims and collapses spaces, and rejects duplicate names regardless of capitals.
- `admin_reassign` and `admin_unassign`.
- `admin_reset_teams`: clears everyone's team, check-in and (since 0012) leader role.
- `admin_remove_attendee`.
- The `team_counts` view.

Manual moves can unbalance teams. The admin page shows a warning, and later spins even them out again.

### Kiosk: `/teams?mode=kiosk`

- Locked behind the admin PIN. Once accepted, the PIN is kept in **sessionStorage** for that tab only (never localStorage), and every action re-checks it on the server.
- The flow: search your name, or tap "I'm not on the list" to add a walk-in. Then press **SPIN**:
  1. `assign_team` is called first.
  2. The wheel turns 5 or 6 full rotations over 4 to 6 s, easing out to a random point inside the winning slice.
  3. Confetti, then the reveal card with the team roster.
  4. It goes back to the name list after 8 s, or on a tap.
- Slices for teams that are one person ahead are greyed out ("FULL") for that round.
- Tick and fanfare sounds are generated in the browser, with a mute toggle. Sound is off by default on touch devices.
- **Errors:** a network failure shows "Try again". Retrying is always safe. If the first call did go through, the retry gets `already assigned` and the wheel reveals that same team.
- Under reduced motion, the wheel jumps straight to the result with no confetti.

Tip for the entrance: open the kiosk on a tablet or laptop, unlock it, and add it to the home screen or go full-screen.

### Public teams page: `/teams`

- Five team cards with the team name, the leader once chosen ("Leader to be chosen" until then) and members A to Z.
- "Find my team" search, the "23 of 28 checked in" progress line and the balance explainer.
- Updates live through Supabase Realtime (`postgres_changes` on `attendees`). If the socket drops, it checks every 20 s and catches up on reconnect.

### Admin: `/admin`

After the PIN:
- Each team's name (editable) and leader picker, with a balance check.
- Add names (one per line; duplicates skipped).
- A roster with a team drop-down per person (move someone, or "No team" to unassign; a leader who moves stops being leader).
- Remove someone, with a confirm dialog.
- **Reset teams**, with a confirm dialog, for after a rehearsal.

The Phase 1 debug card is gone.

### Tests

`npm run test:db` starts a throwaway **real PostgreSQL 17** (the `embedded-postgres` package), with stand-ins for Supabase's roles and storage tables. It applies every migration plus the seed and calls the functions as the `anon` role, like the browser does.

- `scripts/db-test/simulate-teams.ts` covers every headcount from 20 to 30, 200 random arrival orders each (44,000 check-ins). It asserts:
  - max minus min team size is at most 1 after **every** check-in;
  - the chosen team was at the minimum;
  - the exact 25, 27 and 30 splits;
  - spinning twice never changes a team;
  - a wrong PIN is rejected;
  - the random pick covers all eligible teams.
- `scripts/db-test/concurrency-teams.ts` runs 50 rounds on 10 separate connections. Each round fires 20 simultaneous `assign_team` calls (every guest spun twice at once). It asserts:
  - exactly one success per guest, with the rest getting `already assigned`;
  - the stored team matches the winning call;
  - teams stay balanced.

  With the advisory lock removed, this test fails straight away ("assigned twice"), so it really does catch the race.
- `npm test` also checks the wheel maths: 10,000 random spins all land inside the requested slice, away from its edges.

### Trying it locally without Supabase

```powershell
npm run local:backend
```

Then, in a second terminal:

```powershell
$env:VITE_SUPABASE_URL='http://127.0.0.1:54321'; $env:VITE_SUPABASE_ANON_KEY='local'; npm run dev
```

This is a small stand-in for Supabase's REST, RPC, Storage and Realtime APIs (including broadcast), running on the same local Postgres and migrations, with 23 sample guests. Uploaded files live in memory. Its admin PIN is `test-pin-1977`. Data is wiped when it stops. Open `/teams` in one tab and `/teams?mode=kiosk` in another to watch live updates.

**Windows note:** if `embedded-postgres` fails with exit code `3221225734`, the project path is too long for Postgres' DLLs. Run it from a short path instead, for example a directory junction (`New-Item -ItemType Junction C:\gx -Target <project>`, then `cd C:\gx`), with `$env:NODE_OPTIONS='--preserve-symlinks --preserve-symlinks-main'`.

## Phase 4A: Beer Pong (`/beer-pong`)

5 teams play a round robin (10 games), then the top 2 play the Final. There are 2 tables.

### Database (`supabase/migrations/0008_beer_pong.sql`)

| Function | What it does |
| --- | --- |
| `generate_group_schedule(pin, force?)` | Builds the schedule with the circle method. A "bye" slot makes 6 slots, giving 5 rounds of 2 games on tables 1 and 2, with one team sitting out each round. It refuses if matches already exist unless `force` is set, and `force` deletes all results. |
| `set_match_status(pin, match, status)` | Sets `scheduled`, `live` or `done`. `done` needs a score. |
| `record_result(pin, match, a, b, overtime?)` | Saves the result and marks the match done. Score = cups made. The winner must have exactly 10 and the loser 0 to 9. With `overtime` the winner can have more than 10. Ties are rejected. Also used to correct a mistaken score. |
| `generate_final(pin, force?, team_a?, team_b?)` | Only works when all group games are done. Creates the Final on table 1 from the top 2. If a tie means the top 2 can't be decided, it returns `needs_decision` and the admin picks the finalists from the tied teams (a team clearly in 1st can't be left out). |
| `beer_pong_standings()` | Public. Played, wins, losses, cups for and against, cup difference, rank and `tied`. Ranks by wins, then cup difference, then head-to-head (two-way ties only), then cups for. Teams still level share a rank, and `tied` marks them. |

Group standings only count finished group games. The Final doesn't change them.

### Pages

- **Public page:**
  - A "Now playing / Up next" banner, readable on a projector.
  - Rounds with match cards. Each shows the table, an Upcoming, pulsing LIVE or Final score chip, and the round's bye.
  - The live standings table. The leader's row has a slow shimmer, and tied teams fighting for a Final spot show "Tie: admin decides".
  - The Final as a bracket card with a chrome trophy.
  - When the Final is recorded, a full-screen **CHAMPIONS 🏆** screen appears with confetti and the team's members. It shows once per device per result, and tapping or Esc closes it.
- **Admin page** (`/admin#beer-pong`):
  - Generate or regenerate the schedule, with a confirm dialog.
  - Mark a match live or move it back to upcoming.
  - Enter or edit a score with big − / + buttons and a "Won (10)" shortcut. The form checks the same rules as the database before saving.
  - Generate or recreate the Final, with finalist pickers when there's a tie.
- Updates arrive live through Realtime on `matches`. Each change reloads the small dataset, so the standings always match the database.

### Tests

`npm run test:db:beer-pong` runs against the real migrations on a local Postgres. It checks:
- the schedule: exactly 10 distinct pairings, 2 per round on tables 1 and 2, 4 games and 1 bye per team, and no overwriting without `force`;
- score rules: ties, wrong winning scores and negative scores are rejected, and overtime is accepted with the flag;
- a **hand-checked set of results** (written out at the top of the test) gives exactly the expected table: 1st Kaush +17, 2nd Sajith +3, 3rd Lihini +1, 4th Chris −7, 5th Salmi −14;
- the Final is refused until every group game is done, and then it's 1st vs 2nd;
- editing a score recalculates the standings, and a two-way tie is broken by head-to-head before cups for;
- a five-way deadlock and a three-way tie for 2nd both require the admin to pick the finalists;
- a wrong PIN and direct table writes are rejected.

## Phase 4B: Photo Dump (`/photos`)

Guests add photos from their phones and see everyone's photos live. The projector shows a slideshow.

### Uploading
Tap **Add photos**, then either **Take photo** (camera) or **Choose from gallery** (up to 30 at a time). There's an optional "Your name" field, and the browser remembers it (`localStorage`).

Every photo is prepared **on the phone** before upload (`src/lib/imagePipeline.ts`):

1. **Decode.** If the browser can't open HEIC/HEIF (e.g. Chrome on Android or desktop), the [`heic-to`](https://github.com/hoppergee/heic-to) converter is downloaded on demand to convert it. It's a 3.2 MB chunk (LGPL-3.0, separate file) and is only fetched by those browsers. The build warns about its size; that's expected.
2. **Upright.** Browsers apply EXIF orientation when decoding. If one doesn't (old engines), the code rotates the photo itself, covering all 8 EXIF orientations.
3. **Full image:** max 1600 px, JPEG quality 0.8. If it's over 500 KB, quality steps down to 0.72 and then 0.64. If it's still over 600 KB, it's redrawn at 1280 px.
4. **Thumbnail:** max 480 px, under 60 KB.
5. Re-encoding through a canvas strips all metadata, **including GPS location**.

Files go to `party-photos/originals/<uuid>.jpg` and `thumbs/<uuid>.jpg`, and then a `photos` row is added with the photo's width and height.

Upload queue (`src/lib/uploadQueue.ts`):
- Photos are prepared one at a time, so 12-megapixel photos don't run a phone out of memory.
- 3 uploads run at once, with a progress bar for each photo.
- Network and server errors retry automatically after 1 s, 3 s and 7 s. After that the photo shows as failed, with a **Retry** button.
- A retry reuses the same uuid. "Already exists" counts as success, so a lost response never creates a duplicate.
- The page asks before closing mid-upload.
- A toast says **"Added to the dump! 🪩"**.

### Gallery, viewer, slideshow
- **Gallery:**
  - Masonry columns (2 on phones, up to 5 wide). Each tile reserves its space from the stored width and height, so nothing jumps.
  - Shimmer placeholders, lazily loaded thumbnails, newest first.
  - Pages of 40, with infinite scroll plus a "Load more" button.
- **Live:**
  - New photos sparkle in at the top.
  - When you're scrolled down they wait behind a **"✨ N new photos"** pill instead of pushing the page around. Photos keep their column once placed.
  - The counter shows the total against **Aim: 300 photos**.
- **Viewer:** swipe or arrow keys, pinch, wheel or double-tap to zoom, drag to pan, swipe down to close, **Download** (the full image, with a readable file name).
- **Slideshow:**
  - At `/photos?mode=slideshow`, full screen for the projector. A new photo every 7 s in shuffled order, with crossfade and a slow zoom.
  - New uploads jump the queue with a **Just in** badge.
  - Keys: Space pauses, ← → navigate, F toggles full screen.
  - The cursor and controls hide when the mouse rests.
- All animation respects `prefers-reduced-motion`.

### Admin (`/admin#photos`)
- **Storage meter** against the 1 GB free-plan limit, with the average size per photo and a projection for 300 photos.
- **Hide / Unhide** (`set_photo_hidden`, PIN-checked).
  - Realtime never sends the public the update that hides a row (RLS), so the admin page also broadcasts a hint on the `photos-live` channel.
  - Open galleries and slideshows then re-check that photo **with a normal query**. A forged hint therefore can't reveal a hidden photo or hide one for good.
  - Hidden files are still in the public bucket by URL; nothing links to them.
- **Download all:**
  - A zip of the full-size photos, built in the browser with JSZip (loaded only here). 4 fetches run in parallel, with a progress bar. JPEGs are stored without recompressing. Optionally includes hidden photos.
  - About 120 MB for 300 photos, which is fine on a laptop.

### Database (`supabase/migrations/0009_photo_dump.sql`)
- `photos.width` / `photos.height`.
- Storage and insert policies accept only `originals/<uuid>.jpg` + `thumbs/<same uuid>.jpg`, and the bucket accepts only JPEG.
- Admin functions `admin_list_photos`, `set_photo_hidden` and `admin_storage_usage`, all PIN-checked.

### Budget (free plan)
- About 300–500 KB full + about 40 KB thumbnail per real phone photo, so **300 photos ≈ 100–165 MB** of the 1 GB storage.
- The gallery downloads thumbnails, the viewer and slideshow download full images. Files never change, so browsers cache them for a year (`cache-control`).
- Even 30 people each scrolling everything and the projector looping all day stays well inside 5 GB of egress.

### Tests
- `npm run test:db:photos`:
  - storage path rules;
  - photo rows need both files, with matching uuids and sane sizes;
  - the public can't update, delete or set `hidden`;
  - hide/unhide with the PIN, and hidden photos are invisible to the public;
  - the storage usage sums.
- `npm test` covers the EXIF/JPEG header parser, resize maths, the rotate-by-hand decision, and the masonry layout (sticky columns, new photos on top, removal).
- The browser checks are listed in `PROGRESS.md`.

## Phase 5: Testing, hardening and launch

The event-day plan is in [`RUNBOOK.md`](RUNBOOK.md); the manual device checks are in [`docs/DEVICE-CHECKLIST.md`](docs/DEVICE-CHECKLIST.md).

> **PowerShell:** PowerShell swallows a bare `--`, so quote it to pass options through npm: `npm run load:photos '--' --users 5`. The examples below use bash/cmd syntax.

### Database (`supabase/migrations/0010_hardening.sql`)

Run it like the others (SQL Editor, in order). It adds:

- **Name cleaning on the server:** HTML tags, control and zero-width characters stripped, whitespace collapsed. Guest names must be 1–60 characters after cleaning (anything over 1000 bytes is rejected before it's even parsed), and an import takes at most 500 names. Photo uploader names are cleaned the same way and cut to 40 characters. Check constraints stop any markup reaching the tables.
- **`admin_reset_event`** (PIN + the confirmation phrase): deletes matches, photos and every guest (since 0014 also votes and scores, and closes voting), and keeps the teams with their names, the games and the PIN.
- **Photo file purge window:** Supabase doesn't allow deleting Storage files with SQL, so the reset opens a 15-minute window in which the Storage API accepts deletes, **only for files no photo row uses** (hidden photos' files stay protected). The reset script closes the window when it's done; it also closes itself after 15 minutes.

### Tests

| Command | What it does | Where |
|---|---|---|
| `npm run test:db:hardening` | admin functions reject wrong/empty/missing PINs (and the list matches the database), name cleaning and limits, reset + purge rules | local embedded Postgres |
| `npm run e2e` | Playwright: Home, Teams (kiosk unlock, wrong PIN, walk-in spin matches `/teams`), Beer Pong (schedule, results, standings, Final, champions), Photos (5 uploads, gallery, lightbox, admin hide; a real HEIC). Each test runs on **iPhone 13 (WebKit), Pixel 7 and desktop**. Fails on any page error or CSP violation. | builds the site and starts the local stand-in |
| `E2E_BASE_URL=https://<site> E2E_ADMIN_PIN=… npm run e2e` | the same, against the deployed site | **writes test data**: run `npm run reset:event` afterwards, and never after beer pong has started (it regenerates the schedule) |

First time only: `npx playwright install chromium webkit`.

### Load and concurrency (against the real project)

```bash
npm run load:photos                    # 30 phones × 10 photos at once; fails on any error; reports times and storage
npm run load:photos -- --users 5 --photos 4
npm run load:teams                     # the Phase 3 race test over the API: every guest spun twice at once
npm run dry-run                        # the whole day: reset, 30 guests spun, full schedule + Final, 300 photos, hide, reset
```

`dry-run` asks you to type `DRY RUN`, and `reset:event` asks for `RESET`; add `--yes` to skip in CI. All of them need `ADMIN_PIN` (asked for if not set). Each writes test data, so finish with `npm run reset:event -- roster.csv`.

### Launch tools

- **`npm run qr -- https://<site>`**: QR codes for `/photos`, `/teams` and the home page in `print/qr/` (SVG + 1600 px PNG, each decoded again to check it), and disco posters in `print/posters/`: A4 and A5 PDFs plus a PNG preview each ("Scan to add your photos 🪩", and so on). `print/` is git-ignored.
- **`npm run reset:event [-- roster.csv] [--no-roster]`**: shows what will be deleted, asks for `RESET`, wipes guests, assignments, matches, photos **and their files**, re-imports the roster and checks that only the roster is left, with no teams or leaders. Without the right PIN nothing happens.
- **`npm run export [-- folder]`**: `export/<date>/` with `teams.csv`, `attendees.csv`, `matches.csv`, `standings.csv`, `photos.csv` and `summary.json`, plus every original photo (hidden ones in `photos/hidden/`). Run it again to fetch only what's missing. CSV cells are protected against spreadsheet formula injection.
- **Keep-alive** (`.github/workflows/keep-alive.yml`): every 3 days a GitHub Action makes one tiny read so the free project doesn't pause after 7 idle days. Add repository secrets `SUPABASE_URL` and `SUPABASE_ANON_KEY` (Settings → Secrets and variables → Actions). It can also be run by hand (Actions → Keep Supabase awake → Run workflow). **If the project has paused anyway:** Supabase dashboard → the project → **Restore project** (a minute or two; data is kept). Disable the workflow after the event.

### Production deploy config (`deploy.config.ts`)

The build writes `dist/_headers`. On Netlify (not Cloudflare, which does SPA routing itself) it also writes `dist/_redirects` and a static themed `404.html`:

- **Content-Security-Policy:** scripts only from the site itself (plus WebAssembly for the HEIC converter); connections only to the site and **your** Supabase project (HTTPS and WebSocket); images from the site, Supabase, `data:` and `blob:`; fonts and styles from the site and Google Fonts; frames only from Google Maps; no plugins, no framing of the site, forms only to itself.
- `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` (camera, microphone, location and payment off; the photo picker still opens the camera through the file input), `Cross-Origin-Opener-Policy` and HSTS.
- **Caching:** hashed `/assets/*` and `/fonts/*` are immutable for a year; the link-preview image for a day; the calendar file for an hour. HTML is always revalidated, so a new deploy shows up on the next load (an old tab reloads itself once if a page chunk has gone).
- **SPA fallback** to `index.html`, while a missing `/assets/…` file gets a real 404 rather than the app. Unknown pages show the themed "Lost the beat?" page.

`vite preview` serves the same headers, so `npm run e2e` tests the real policy.

### Hardening in the app

- An **error boundary** around every page ("Something skipped a beat", with Try again and Reload), offline-aware messages, and one automatic reload when a deploy removed an old page chunk. Only the error message and a short stack are logged: never PINs, names or photo data.
- A magenta **"You're offline"** strip on every page. Uploads pause while offline (without using up their retries) and resume by themselves.
- The **kiosk** shows **"Connection lost, retrying…"** (with the hotspot / paper-list hint) as soon as the device goes offline, or when the live connection has been down for 4 s.
- HEIC conversion uses heic-to's CSP build (no `eval`).

### Performance

- Heavy parts are separate chunks loaded only when needed: the kiosk wheel, the HEIC converter (3.2 MB), the zip library, the admin and beer-pong pages, and supabase-js itself (loaded on first use).
- The photo wall starts its first request and downloads the first thumbnails while the app is still starting. The page renders without waiting on a Suspense fallback, and Realtime and the photo count wait until the first photos are on screen. The time label uses plain arithmetic (Colombo is UTC+5:30 all year) instead of `Intl`, which cost ~200 ms on a slow phone.
- **Lighthouse (mobile, simulated, local production build):** Home 90–98; Photos 73–80 with a 300-photo wall; accessibility, best practices and SEO 100 on both. In a real browser at 4× CPU throttling the first photo paints at about 1.9 s (it was 2.0–3.0 s with a tenth of the photos). This machine benchmarks slow for Lighthouse (index ~1000), so measure the deployed site with [PageSpeed Insights](https://pagespeed.web.dev/) as well.

### Big screens

On wide landscape screens the kiosk and the beer-pong projector view (`/beer-pong?mode=screen`) size everything from the screen width (`html[data-big-screen]`, 1.4vw). Text then takes the same share of a projected image whatever the laptop's display scaling: at 1920×1080, guest names are 30 px, standings 24–40 px and labels at least 17 px. Phones and tablets are unchanged. Plain `/beer-pong` stays normal size, so it doesn't look zoomed in on guests' laptops.

## Phase 6: Team names, outfit vote, team scoreboard

### Teams (`supabase/migrations/0012_team_names_leaders.sql`)

- Teams have **names the admin edits** (Admin → Teams; 1–40 characters, unique). Every screen shows the name: the wheel, the reveal, `/teams`, beer pong and the scoreboard. Renames reach open screens live (`teams` is on Realtime).
- **Leaders are chosen on the day.** Everyone, the old leaders too, spins at the kiosk. Each team then picks a leader and the admin selects them in that team's **Leader** drop-down (`admin_set_leader`: the person must be on the team; one per team). A leader who moves team, is unassigned or removed stops being leader.
- 0012 turns the pre-set leaders (Kaush, Chris, Sajith, Lihini, Salmi) into ordinary guests without a team. Re-running it keeps leaders chosen on the day.
- `roster.csv` must list everyone; `reset:event` removes every guest.

### Best outfit vote: `/vote` (`0013_outfit_vote.sql`)

- Admin → **Voting**: tag each guest **Men** or **Women** (a filter shows who is still untagged), then set the status: **Closed** → **Open** → **Reveal winners**.
- On `/vote` a guest finds their own name ("Who are you?", remembered on that phone), then taps one name per category. Voting for yourself is allowed; tapping someone else replaces the vote. Only checked-in guests can vote or be voted for, and only in their tagged category.
- **Votes are private.** The `votes` table has no public access. `cast_vote` checks everything on the server (voting open, voter checked in, nominee checked in and in that category). `vote_public_state` returns the status and number of voters, and the winners (all of them on a tie) only after Reveal. The admin sees tallies and **who voted for whom**, and can delete a vote.
- No logins, so someone could pick another person's name. The admin table shows every voter, so a suspicious vote can be spotted and deleted.
- `/vote?mode=screen` shows the winners on the projector. The page checks the status every 10 s.

### Team scores: `/scores` (`0014_team_scores.sql`)

- Games: Guess the Link, Categories, GK Trivia, Bingo, Beer Pong (`games` table).
- Admin → **Scores**: a grid of teams × games. Type the points (0–999) and press Enter or leave the box; ✓ shows it saved (`admin_set_score`). **Bingo** = the number of tasks the team crossed off. **Beer Pong** points are up to you; each cell shows the team's current tournament place as a hint.
- `/scores` ranks teams by total (ties share a place), with a per-game table, live through Realtime. `/scores?mode=screen` is the projector view.
- Navigation: the phone tab bar is Home, Teams, Scores, Vote, Photos; Beer Pong is linked from `/scores` (and in the desktop menu).

### Tests

- `npm run test:db:teams`, `test:db:vote` and `test:db:scores` (part of `npm run test:db`): rename and leader rules, the 0012 conversion, every vote rule, private votes, winners only after Reveal, ties, score bounds, and the reset. The PIN check covers all 24 admin functions.
- `npm run verify:security` also checks that votes can't be read, that scores, votes and games can't be written directly, and that `cast_vote` refuses an unknown voter.
- e2e: `teams.spec.ts` (rename + leader), `vote.spec.ts` (two phones, a self-vote, the admin view, Reveal), `scores.spec.ts` (live leaderboard).

