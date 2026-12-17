# Cross-device checklist

Run this on the **deployed** site (with the real Supabase project) before the event. Tick each box; note the device and browser version next to anything that fails.

Automated coverage: `npm run e2e` already runs every flow on iPhone 13 (WebKit), Pixel 7 (Chromium) and a 1440×900 desktop. This list covers what emulation can't: real cameras, HEIC from a real iPhone, real networks, the projector and the room.

## 1. iPhone, Safari (ideally 2 phones: a recent one and an older one)

- [ ] Scan each QR poster with the Camera app: **Photos**, **Teams** and **Home** open the right pages.
- [ ] Home: countdown ticks, map loads, **Open in Google Maps** opens the Maps app, **Add to calendar** offers to add the event.
- [ ] Teams: search your name, see your team; the list updates when someone spins on the kiosk.
- [ ] Photos → **Add photos** → **Take photo**: the camera opens, the photo uploads, and it shows **upright**.
- [ ] Photos → **Choose from gallery**: pick 10 including a **portrait HEIC** and a Live Photo. All are added and upright, each with a progress bar.
- [ ] Switch to Aeroplane mode halfway through an upload: "You're offline. Waiting for a connection…", then it resumes when you switch back, with **no duplicates**.
- [ ] Lightbox: swipe, pinch to zoom, double-tap, **Download** saves to Photos (or opens the share sheet).
- [ ] Rotate the phone during the lightbox and slideshow: layout holds.
- [ ] Settings → Accessibility → **Reduce Motion** on: no spinning ball or confetti; the wheel result still shows.
- [ ] Text size set to large (Settings → Display → Text Size): nothing is cut off on Home and Teams.

## 2. Android, Chrome (a mid-range phone if possible)

- [ ] QR codes from Google Lens or the camera open the right pages.
- [ ] Photos: **Take photo** and **Choose from gallery** (10 photos, including portrait ones): all upright.
- [ ] Scroll a gallery of ~300 photos: smooth, with no blank gaps that stay blank.
- [ ] Turn mobile data off mid-upload: the magenta "You're offline" strip shows, and uploads resume afterwards.
- [ ] Beer pong standings readable in portrait; the champions screen shows after the Final.

## 3. Kiosk laptop (at the door)

- [ ] Chrome, `/teams?mode=kiosk`, unlocked with the PIN, F11 full screen, zoom 100%.
- [ ] Spin 3 test guests: sound plays, confetti shows, and the team appears on a phone's `/teams` within ~2 s. Then remove them in Admin → Teams.
- [ ] Unplug the network or turn Wi-Fi off: **"Connection lost, retrying…"** appears within ~4 s and disappears after reconnecting.
- [ ] Laptop plugged in; sleep and screen-off set to *Never*; notifications off (Focus / Do Not Disturb).

## 4. Laptop on a 1080p projector (the room)

Stand **5 m** from the screen for each check.

- [ ] Kiosk (`/teams?mode=kiosk`): guest names and "Find your name" readable; the wheel and the **SPIN** button fit without scrolling.
- [ ] Beer pong (`/beer-pong?mode=screen`): team names, scores, and the standings numbers (P, W, L, +/−) readable; "Now playing / Up next" readable.
- [ ] Scoreboard (`/scores?mode=screen`): all 5 teams fit on one screen; names and totals readable from the back.
- [ ] Outfit winners (`/vote?mode=screen` after Reveal): both names readable.
- [ ] Voting on a phone: find your name on `/vote`, vote in both categories, long names wrap.
- [ ] Slideshow (`/photos?mode=slideshow`): photos fill the screen; uploader name and "Add yours" URL readable.
- [ ] Try the laptop's display scaling at both 100% and 125/150% (Windows: Settings → Display → Scale). The kiosk and `/beer-pong?mode=screen` size their text from the screen width, so they should look the same.
- [ ] Mirror vs extend: with **Duplicate** the laptop's own resolution is what's projected, so check at that resolution.
- [ ] Colours on the projector: the grey "already full" wheel slices are still distinguishable from the coloured ones.

## 5. Venue network

- [ ] On the venue Wi-Fi: load Home, Teams and Photos on 2 phones and upload 10 photos at once from each.
- [ ] Same on the backup phone hotspot.
- [ ] Note the Wi-Fi name and password for the QR posters or a sign.
