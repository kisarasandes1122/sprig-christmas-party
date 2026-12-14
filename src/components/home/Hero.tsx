import { EVENT } from '../../config/event'
import { DiscoBall } from '../DiscoBall'
import { Sparkle } from '../Sparkle'
import { ChromeText } from '../ui/ChromeText'

const sparkles = [
  { top: '6%', left: '8%', size: 30, color: 'navy', delay: 0 },
  { top: '14%', left: '84%', size: 40, color: 'white', delay: 0.7 },
  { top: '36%', left: '4%', size: 22, color: 'white', delay: 1.4 },
  { top: '30%', left: '92%', size: 18, color: 'navy', delay: 2 },
  { top: '58%', left: '90%', size: 30, color: 'white', delay: 0.4 },
  { top: '66%', left: '6%', size: 26, color: 'navy', delay: 1.1 },
  { top: '84%', left: '16%', size: 18, color: 'white', delay: 1.8 },
  { top: '88%', left: '82%', size: 24, color: 'navy', delay: 2.4 },
] as const

/** Poster-style hero: disco ball, glow, sparkles and the stacked title. */
export function Hero() {
  return (
    <section className="relative isolate overflow-hidden px-4 pt-4 pb-10 sm:pt-8 sm:pb-16" aria-labelledby="hero-title">
      <div className="mirror-grid absolute inset-0 -z-20 opacity-60" />
      <div className="blue-glow absolute top-[-6%] left-1/2 -z-10 aspect-square w-[150vw] max-w-[900px] -translate-x-1/2" />
      <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
        {sparkles.map((s, i) => (
          <Sparkle
            key={i}
            size={s.size}
            color={s.color}
            className="absolute"
            style={{ top: s.top, left: s.left, animationDelay: `${s.delay}s` }}
          />
        ))}
      </div>

      <div className="mx-auto flex max-w-5xl flex-col items-center text-center">
        <DiscoBall size={260} width="clamp(150px, 42vw, 260px)" className="animate-float" />

        <h1 id="hero-title" className="mt-4 flex flex-col items-center sm:mt-6">
          <span className="pill -rotate-3 text-sm sm:text-xl">Let&apos;s Get</span>{' '}
          <ChromeText className="mt-2 block text-[clamp(4.2rem,19vw,11rem)] uppercase">Groovy</ChromeText>{' '}
          <span className="pill mt-1 rotate-2 px-4 text-xs sm:text-lg">This</span>{' '}
          <span className="script-text -mt-1 block -rotate-6 text-[clamp(3.6rem,17vw,8.5rem)] sm:-mt-2">
            Christmas!
          </span>
        </h1>

        <p className="label mt-6 text-navy">
          {EVENT.host}&apos;s official Christmas party · 2026
        </p>
      </div>
    </section>
  )
}
