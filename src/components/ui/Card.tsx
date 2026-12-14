import type { HTMLAttributes, ReactNode } from 'react'
import { Sparkle } from '../Sparkle'

type CardProps = HTMLAttributes<HTMLElement> & {
  /** Small uppercase label above the content. */
  label?: string
  /** Decorative sparkle on the top-right corner. */
  sparkle?: boolean
  as?: 'article' | 'section' | 'div'
  children: ReactNode
}

export function Card({ label, sparkle = false, as: Tag = 'article', className = '', children, ...rest }: CardProps) {
  return (
    <Tag className={`card relative ${className}`} {...rest}>
      {sparkle && <Sparkle size={22} color="electric" className="absolute -top-3 -right-3" twinkle={false} />}
      {label && <h2 className="label text-electric">{label}</h2>}
      <div className={label ? 'mt-3' : ''}>{children}</div>
    </Tag>
  )
}
