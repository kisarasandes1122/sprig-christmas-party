import { useEffect, useRef, useState, type ComponentType } from 'react'
import { Link } from 'react-router'
import {
  DIRECTIONS_URL,
  EVENT,
  eventIcs,
  googleCalendarUrl,
  ICS_FILENAME,
  MAP_EMBED_URL,
} from '../../config/event'
import { downloadIcs } from '../../lib/ics'
import { PhotosIcon, PongIcon, TeamsIcon } from '../NavIcons'
import { Sparkle } from '../Sparkle'
import { Button, ButtonExternal } from '../ui/Button'
import {
  ArrowIcon,
  CalendarIcon,
  ClockIcon,
  CollarIcon,
  DownloadIcon,
  FlaresIcon,
  PinIcon,
  SequinIcon,
} from './HomeIcons'
import { ChromeText } from '../ui/ChromeText'

function SectionTitle({ id, eyebrow, children }: { id: string; eyebrow?: string; children: string }) {
  return (
    <div className="text-center">
      {eyebrow && <p className="label text-electric-ink">{eyebrow}</p>}
      <ChromeText as="h2" id={id} className="mt-2 text-[clamp(2.6rem,11vw,4.5rem)]">
        {children}
      </ChromeText>
    </div>
  )
}

/* 3. Detail strip ------------------------------------------------------- */

const details = [
  { Icon: CalendarIcon, label: 'Date', text: '18th December' },
  { Icon: ClockIcon, label: 'Time', text: '10:00 AM - 4:00 PM' },
  { Icon: PinIcon, label: 'Venue', text: `${EVENT.venue.name}, ${EVENT.venue.city}` },
]

export function DetailStrip() {
  return (
    <section aria-label="Event details" className="px-4">
      <dl className="mx-auto grid max-w-4xl grid-cols-3 divide-x-2 divide-navy/25 rounded-3xl border-2 border-navy bg-white/85 py-5 shadow-[6px_6px_0_0_var(--color-navy)] sm:py-8">
        {details.map(({ Icon, label, text }) => (
          <div key={label} className="flex flex-col items-center gap-2 px-2 text-center sm:px-6">
            <Icon className="h-7 w-7 text-electric sm:h-10 sm:w-10" />
            <dt className="sr-only">{label}</dt>
            <dd className="text-[11px] leading-snug font-extrabold tracking-[0.12em] text-navy uppercase sm:text-lg sm:tracking-[0.18em]">
              {text}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/* 4. Welcome + dress code ---------------------------------------------- */

const looks: { Icon: ComponentType<{ className?: string }>; label: string }[] = [
  { Icon: SequinIcon, label: 'Sequins' },
  { Icon: FlaresIcon, label: 'Flares' },
  { Icon: CollarIcon, label: 'Big collars' },
]

export function Welcome() {
  return (
    <section aria-labelledby="welcome-title" className="px-4 py-14 sm:py-20">
      <div className="mx-auto grid max-w-5xl items-center gap-10 md:grid-cols-2">
        <div className="text-center md:text-left">
          <p className="label text-electric-ink">Hey team</p>
          <h2 id="welcome-title" className="mt-2 font-display text-4xl font-black text-navy italic sm:text-5xl">
            Dust off your dancing shoes
          </h2>
          <p className="mt-5 text-lg leading-relaxed font-medium text-navy sm:text-xl">{EVENT.intro}</p>
        </div>

        <article className="card relative bg-white text-center" aria-labelledby="dress-title">
          <Sparkle size={30} color="electric" className="absolute -top-4 -right-3" />
          <Sparkle size={20} color="navy" className="absolute -bottom-3 -left-2" style={{ animationDelay: '1s' }} />
          <h3 id="dress-title" className="pill text-sm sm:text-base">
            Dress Code
          </h3>
          <p className="mt-5 font-display text-2xl font-black text-navy italic sm:text-3xl">Full-on 70s disco</p>
          <p className="mt-3 leading-relaxed text-navy">{EVENT.dressCode}</p>
          <ul className="mt-6 grid grid-cols-3 gap-3">
            {looks.map(({ Icon, label }) => (
              <li key={label} className="flex flex-col items-center gap-2">
                <span className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-navy bg-cream sm:h-20 sm:w-20">
                  <Icon className="h-10 w-10 sm:h-12 sm:w-12" />
                </span>
                <span className="label text-[10px] text-navy sm:text-xs">{label}</span>
              </li>
            ))}
          </ul>
        </article>
      </div>
    </section>
  )
}

/* 5. Venue -------------------------------------------------------------- */

/**
 * Google Maps iframe, mounted only when the visitor scrolls near it.
 * (Native loading="lazy" kicks in far too early on tall phone viewports and
 * the embed costs over a second of main-thread time on mid-range phones.)
 */
function MapEmbed() {
  const ref = useRef<HTMLDivElement>(null)
  const [show, setShow] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el || show) return
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setShow(true)
      },
      { rootMargin: '200px 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [show])

  return (
    // Fixed aspect ratio reserves the space: no layout shift when the map loads.
    <div
      ref={ref}
      className="relative mt-8 aspect-[4/3] overflow-hidden rounded-3xl border-2 border-navy bg-silver shadow-[6px_6px_0_0_var(--color-navy)] sm:aspect-[16/7]"
    >
      {show ? (
        <iframe
          title={`Map showing ${EVENT.venue.name}, ${EVENT.venue.city}`}
          src={MAP_EMBED_URL}
          referrerPolicy="no-referrer-when-downgrade"
          className="h-full w-full border-0"
          allowFullScreen
        />
      ) : (
        <button
          type="button"
          onClick={() => setShow(true)}
          className="mirror-grid flex h-full w-full flex-col items-center justify-center gap-3 text-navy"
        >
          <PinIcon className="h-10 w-10 text-electric" />
          <span className="label">Show map</span>
        </button>
      )}
    </div>
  )
}

export function Venue() {
  return (
    <section aria-labelledby="venue-title" className="mirror-grid px-4 py-14 sm:py-20">
      <div className="mx-auto max-w-5xl">
        <SectionTitle id="venue-title" eyebrow="Where to find us">
          The Venue
        </SectionTitle>
        <p className="mt-4 text-center text-lg font-semibold text-navy">
          {EVENT.venue.name}, {EVENT.venue.city}
        </p>

        <MapEmbed />

        <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:justify-center">
          <ButtonExternal href={EVENT.venue.mapsUrl}>
            <PinIcon className="h-5 w-5" /> Open in Google Maps
          </ButtonExternal>
          <ButtonExternal variant="secondary" href={DIRECTIONS_URL}>
            <ArrowIcon className="h-5 w-5" /> Get directions
          </ButtonExternal>
        </div>
      </div>
    </section>
  )
}

/* 6. Add to calendar ---------------------------------------------------- */

/** iPhone/iPad (incl. iPadOS reporting as Mac). */
function isAppleMobile() {
  const ua = navigator.userAgent
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)
}

function addToCalendar() {
  if (isAppleMobile()) {
    // iOS Safari opens a served text/calendar file straight into "Add to Calendar".
    // The file is generated from the same code at build time (vite.config.ts).
    window.location.href = `/${ICS_FILENAME}`
    return
  }
  downloadIcs(ICS_FILENAME, eventIcs())
}

export function AddToCalendar() {
  return (
    <section aria-labelledby="calendar-title" className="px-4 py-14 sm:py-20">
      <div className="card mx-auto max-w-2xl bg-white text-center">
        <CalendarIcon className="mx-auto h-10 w-10 text-electric" />
        <h2 id="calendar-title" className="mt-3 font-display text-3xl font-black text-navy italic sm:text-4xl">
          Save the date
        </h2>
        <p className="mt-2 font-medium text-navy">Friday 18 December, 10:00 AM to 4:00 PM (Sri Lanka time)</p>
        <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:justify-center">
          <Button onClick={addToCalendar}>
            <DownloadIcon className="h-5 w-5" /> Download .ics
          </Button>
          <ButtonExternal variant="secondary" href={googleCalendarUrl()}>
            Add to Google Calendar
          </ButtonExternal>
        </div>
        <p className="mt-4 text-sm text-navy/80">The .ics works with Apple Calendar, Outlook and Google Calendar.</p>
      </div>
    </section>
  )
}

/* 7. Explore cards ------------------------------------------------------ */

const explore = [
  { to: '/teams', title: 'Teams', blurb: 'Find your team', Icon: TeamsIcon },
  { to: '/beer-pong', title: 'Beer Pong', blurb: 'Live scores', Icon: PongIcon },
  { to: '/photos', title: 'Photo Dump', blurb: 'Share your moments', Icon: PhotosIcon },
]

export function Explore() {
  return (
    <section aria-labelledby="explore-title" className="bg-navy px-4 py-14 text-white sm:py-20">
      <div className="mx-auto max-w-5xl">
        <ChromeText as="h2" id="explore-title" className="block text-center text-[clamp(2.6rem,11vw,4.5rem)] [-webkit-text-stroke-color:var(--color-white)]">
          On the day
        </ChromeText>
        <ul className="mt-10 grid gap-5 md:grid-cols-3">
          {explore.map(({ to, title, blurb, Icon }) => (
            <li key={to}>
              <Link
                to={to}
                className="group flex h-full items-center gap-4 rounded-3xl border-2 border-white bg-electric p-5 shadow-[6px_6px_0_0_var(--color-silver)] transition-transform hover:-translate-y-1 focus-visible:outline-white md:flex-col md:items-start md:p-7"
              >
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white text-navy md:h-16 md:w-16">
                  <Icon className="h-8 w-8" />
                </span>
                <span className="flex-1">
                  <span className="block font-display text-2xl font-black italic md:text-3xl">{title}</span>
                  <span className="label mt-1 block text-white">{blurb}</span>
                </span>
                <ArrowIcon className="h-6 w-6 shrink-0 transition-transform group-hover:translate-x-1 md:self-end" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

/* 8. Sign-off ----------------------------------------------------------- */

export function SignOff() {
  return (
    <section aria-label="See you there" className="px-4 py-14 text-center sm:py-20">
      <div className="mx-auto flex max-w-md items-center gap-4" aria-hidden="true">
        <span className="h-[2px] flex-1 bg-navy/30" />
        <Sparkle size={18} color="navy" />
        <Sparkle size={30} color="electric" style={{ animationDelay: '0.6s' }} />
        <Sparkle size={18} color="navy" style={{ animationDelay: '1.2s' }} />
        <span className="h-[2px] flex-1 bg-navy/30" />
      </div>
      <p className="mx-auto mt-8 max-w-3xl font-display text-[clamp(1.8rem,6vw,3.2rem)] leading-tight font-black text-navy italic">
        {EVENT.signOff}
      </p>
    </section>
  )
}
