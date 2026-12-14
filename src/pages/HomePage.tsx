import { Countdown } from '../components/Countdown'
import { Hero } from '../components/home/Hero'
import { AddToCalendar, DetailStrip, Explore, SignOff, Venue, Welcome } from '../components/home/Sections'

export default function HomePage() {
  return (
    <>
      <Hero />
      <section aria-label="Countdown" className="px-4 pb-10 sm:pb-14">
        <div className="mx-auto max-w-2xl">
          <Countdown />
        </div>
      </section>
      <DetailStrip />
      <Welcome />
      <Venue />
      <AddToCalendar />
      <Explore />
      <SignOff />
    </>
  )
}
