import type { HTMLAttributes } from 'react'

type ChromeTextProps = HTMLAttributes<HTMLElement> & {
  as?: 'h1' | 'h2' | 'h3' | 'span'
  /** Plain-text content (mirrored into data-text for the chrome layer). */
  children: string
}

/** Poster-style chrome headline. See `.chrome-text` in index.css. */
export function ChromeText({ as: Tag = 'span', className = '', children, ...rest }: ChromeTextProps) {
  return (
    <Tag className={`chrome-text ${className}`} data-text={children} {...rest}>
      {children}
    </Tag>
  )
}
