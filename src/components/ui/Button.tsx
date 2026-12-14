import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react'
import { Link, type LinkProps } from 'react-router'

export type ButtonVariant = 'primary' | 'secondary'

const variantClass: Record<ButtonVariant, string> = {
  primary: 'btn-primary',
  secondary: 'btn-secondary',
}

type Common = { variant?: ButtonVariant; block?: boolean; className?: string; children: ReactNode }

function classes({ variant = 'primary', block, className = '' }: Omit<Common, 'children'>) {
  return `${variantClass[variant]} ${block ? 'w-full' : ''} disabled:cursor-not-allowed disabled:opacity-50 ${className}`
}

/** Native <button> with the poster style. Defaults to type="button". */
export function Button({ variant, block, className, children, type = 'button', ...rest }: Common & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type={type} className={classes({ variant, block, className })} {...rest}>
      {children}
    </button>
  )
}

/** Internal route link styled as a button. */
export function ButtonLink({ variant, block, className, children, ...rest }: Common & LinkProps) {
  return (
    <Link className={classes({ variant, block, className })} {...rest}>
      {children}
    </Link>
  )
}

/** External link styled as a button; opens in a new tab safely. */
export function ButtonExternal({ variant, block, className, children, ...rest }: Common & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a target="_blank" rel="noopener noreferrer" className={classes({ variant, block, className })} {...rest}>
      {children}
    </a>
  )
}
