# Event-day runbook: Let's Get Groovy This Christmas! 🪩

**Fri 18 Dec 2026, 10:00–16:00, Tilapiya, Colombo · 25–30 people · Teams led by Kaush, Chris, Sajith, Lihini, Salmi**

Site: `https://<your-site>` · Admin: `/admin` (needs the admin PIN, which isn't written down anywhere in the repo) · Kiosk: `/teams?mode=kiosk` · Projector: `/beer-pong?mode=screen` and `/photos?mode=slideshow`

## T-1 (Thursday 17 Dec)

- [ ] **Supabase is awake.** Open `/teams` on your phone: the 5 teams load. If the dashboard says *Paused*, click **Restore** and wait ~2 minutes.
- [ ] **PIN is set.** `/admin` → enter the PIN → it unlocks. (To change it, see README, "Set the admin PIN".)
- [ ] **Test data wiped and real roster loaded.** `npm run reset:event -- roster.csv`, type `RESET`, wait for **"Clean. Ready for the party."** (anything else: run it again).
- [ ] **QR posters printed.** `npm run qr -- https://<your-site>`, then print `print/posters/photos-A4.pdf` (×2–3) and `teams-A4.pdf`. **Scan each one with a phone.**
- [ ] **Kiosk laptop:** Chrome open on `/teams?mode=kiosk`, unlocked with the PIN, Sound on. Test one spin **on the venue Wi-Fi or your phone hotspot**, then remove that test guest in Admin → Teams (**Remove**). Zoom 100%, F11 for full screen, sleep set to *Never*.
- [ ] **Projector laptop** (can be the same one): `/beer-pong?mode=screen` and `/photos?mode=slideshow` open in tabs.
- [ ] **Pack:** both chargers, HDMI adapter, phone hotspot ready, **printed roster (2 copies)**, a pen.

## On the day

| Time | What | Screen / who |
|---|---|---|
| 09:15 | Set up: kiosk at the door, projector on, QR posters up, check Wi-Fi | Organiser |
| 10:00 | **Check-in spins**: each guest finds their name on the kiosk and spins | Kiosk; one helper nearby |
| ~10:45 | Late arrivals: **"I'm not on the list"** on the kiosk adds and spins them | Kiosk |
| 11:00 | **Beer pong starts.** Admin → Beer Pong → **Generate schedule** (5 rounds, 2 tables, 1 team rests each round) | Projector: `/beer-pong?mode=screen` |
| 11:00–14:30 | Per game: **Mark live**, then after the game, enter score → **Save result**. Standings update live. | Score-keeper's phone on `/admin#beer-pong` |
| ~14:30 | **Final:** **Generate Final** (top 2), play, save result → champions screen on every device | Projector |
| 15:00 | **Slideshow**: `/photos?mode=slideshow` on the projector (new photos appear as "Just in") | Projector |
| 15:45 | Wrap-up: thank-yous, remind everyone to add their last photos | |
| 16:00 | End | |

## If something goes wrong

| Problem | Do this |
|---|---|
| **Wheel won't spin / kiosk frozen** | Reload the page (F5). If it asks for the PIN, unlock again. Still stuck: use the paper roster and assign the team in Admin → Teams (pick it in the person's **Team** dropdown). |
| **"Connection lost, retrying…" on the kiosk** | Wait 10 s. Then switch the laptop to the phone hotspot. Keep checking people in on paper; assign their teams in Admin later. |
| **Someone got the wrong team / wants to swap** | Admin → Teams → change the person's **Team** dropdown (or **No team** to undo). The site warns if teams become uneven. |
| **Score typed wrong** | Admin → Beer Pong → the match → **Edit score** → fix → **Save result**. Standings recalculate. |
| **Wrong teams in the Final** | Fix the group scores first, then **Generate Final** again. |
| **Photo upload failing** | Tap **Retry** on the failed photos. Pick fewer at a time (max 30). Move closer to the router or use mobile data. Nothing gets duplicated. |
| **An inappropriate photo** | Admin → Photos → **Hide**. It disappears from every screen within seconds. |
| **Wi-Fi is down completely** | Check-in: paper roster, write each person's team; enter them later in Admin → Teams. Beer pong: write scores on paper, enter later (standings catch up). Photos: people keep them on their phones and upload later from the QR poster. |
| **The whole site won't load** | Check the Supabase dashboard (paused? click **Restore**). Check Netlify/Cloudflare deploys. Fall back to paper. |
| **Forgot the PIN** | Set a new one with the SQL in README ("Set the admin PIN"). Needs the Supabase dashboard. |

## After the event

1. **Export everything:** `npm run export` → `export/2026-12-18/` (teams, results and standings CSVs, plus every original photo; hidden ones go in `photos/hidden/`). If it reports failed photos, run it again (it only fetches what's missing) until it ends with **0 failed**. Check the photo count matches **Admin → Photos**.
2. Share the photos folder (e.g. a shared drive) with the team.
3. Then **either** delete the Supabase project (**Settings → General → Delete project**), **or** leave it to auto-pause (free projects pause after 7 days idle) and disable the keep-alive workflow in GitHub (**Actions → Keep Supabase awake → Disable workflow**).
4. Take the site down or leave it as a memento; after the party, Home shows "Thanks for grooving with us!".
