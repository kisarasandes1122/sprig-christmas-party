import type { ReactNode } from 'react'
import { Countdown } from '../components/Countdown'
import { DiscoBall } from '../components/DiscoBall'
import { Sparkle, SparkleField } from '../components/Sparkle'
import { EVENT, formatEventDate, formatEventTimeRange, googleCalendarUrl } from '../config/event'

function Hero() {
  return (
    <section className="relative isolate overflow-hidden px-5 pt-6 pb-14 sm:pt-10 sm:pb-20">
      <div className="blue-glow absolute top-0 left-1/2 -z-10 h-[520px] w-[520px] -translate-x-1/2 sm:h-[760px] sm:w-[760px]" />
      <SparkleField className="-z-10" />

      <div className="mx-auto flex max-w-5xl flex-col items-center text-center">
        <DiscoBall size={170} className="animate-float sm:hidden" />
        <DiscoBall size={240} className="animate-float hidden sm:block" />

        <p className="label mt-6 text-electric">{EVENT.host} Christmas Party 2026</p>

        <h1 className="mt-3">
          <span className="chrome-text block text-[3.4rem] sm:text-7xl lg:text-8xl">Let's Get</span>
          <span className="chrome-text block text-[4.2rem] sm:text-8xl lg:text-9xl">Groovy</span>
          <span className="mt-2 block font-sans text-sm font-extrabold tracking-[0.3em] text-navy uppercase sm:text-lg">
            This Christmas!
          </span>
        </h1>

        <p className="mt-6 max-w-xl text-base leading-relaxed font-medium text-navy/90 sm:text-lg">{EVENT.intro}</p>

        <div className="mt-8 w-full max-w-md">
          <Countdown />
        </div>
      </div>
    </section>
  )
}

function DetailCard({ label, children }: { label: string; children: ReactNode }) {
  return (
    <article className="card relative">
      <Sparkle size={22} color="electric" className="absolute -top-3 -right-3" twinkle={false} />
      <h2 className="label text-electric">{label}</h2>
      <div className="mt-3">{children}</div>
    </article>
  )
}

function Details() {
  return (
    <section aria-labelledby="details-heading" className="mirror-grid relative px-5 py-14 sm:py-20">
      <div className="mx-auto max-w-5xl">
        <h2 id="details-heading" className="chrome-text text-center text-5xl sm:text-6xl">
          The Details
        </h2>

        <div className="mt-10 grid gap-6 md:grid-cols-3">
          <DetailCard label="When">
            <p className="font-display text-2xl font-black italic">{formatEventDate()}</p>
            <p className="mt-1 font-semibold">{formatEventTimeRange()}</p>
            <p className="mt-1 text-sm text-navy/70">Sri Lanka time (UTC+5:30)</p>
            <a className="btn-secondary mt-5 w-full" href={googleCalendarUrl()} target="_blank" rel="noopener noreferrer">
              Add to calendar
            </a>
          </DetailCard>

          <DetailCard label="Where">
            <p className="font-display text-2xl font-black italic">{EVENT.venue.name}</p>
            <p className="mt-1 font-semibold">{EVENT.venue.city}</p>
            <a
              className="btn-primary mt-5 w-full"
              href={EVENT.venue.mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open in Maps
            </a>
          </DetailCard>

          <DetailCard label="Dress code">
            <p className="font-display text-2xl font-black italic">Full 70s Disco</p>
            <p className="mt-2 leading-relaxed">{EVENT.dressCode}</p>
          </DetailCard>
        </div>
      </div>
    </section>
  )
}

export default function HomePage() {
  return (
    <>
      <Hero />
      <Details />
    </>
  )
}
