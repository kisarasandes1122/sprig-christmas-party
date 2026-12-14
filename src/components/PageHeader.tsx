import type { ReactNode } from 'react'
import { SparkleField } from './Sparkle'
import { ChromeText } from './ui/ChromeText'

type PageHeaderProps = { eyebrow?: string; title: string; children?: ReactNode }

/** Themed page title block with glow and sparkles. */
export function PageHeader({ eyebrow, title, children }: PageHeaderProps) {
  return (
    <header className="relative isolate overflow-hidden px-5 pt-10 pb-8 text-center sm:pt-14">
      <div className="blue-glow absolute top-0 left-1/2 -z-10 h-[360px] w-[360px] -translate-x-1/2 sm:h-[520px] sm:w-[520px]" />
      <SparkleField className="-z-10" />
      {eyebrow && <p className="label text-electric-ink">{eyebrow}</p>}
      <ChromeText as="h1" className="mt-2 inline-block text-5xl sm:text-7xl">{title}</ChromeText>
      {children && <div className="mx-auto mt-4 max-w-xl font-medium text-navy/90">{children}</div>}
    </header>
  )
}

/** Placeholder body for sections that arrive in later phases. */
export function ComingSoon({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto max-w-md px-5 pb-16">
      <div className="card text-center">
        <p className="label text-electric">Coming soon</p>
        <p className="mt-3 leading-relaxed">{children}</p>
      </div>
    </div>
  )
}
