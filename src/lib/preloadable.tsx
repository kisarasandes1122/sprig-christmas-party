import { type ComponentType, type ReactNode, useEffect, useReducer, useState } from 'react'

/**
 * Like React.lazy, minus Suspense: preload() can start the download early, and
 * the component renders the real page the moment the module is there. That
 * skips React's Suspense reveal throttle (~300 ms after a fallback has shown),
 * which was the single biggest delay before the photo wall's first photos.
 * A failed download is thrown during render, so the error boundary handles it
 * like any lazy chunk (including its one-off reload after a deploy).
 */
export function preloadable<P extends object>(factory: () => Promise<{ default: ComponentType<P> }>, fallback: ReactNode) {
  let Loaded: ComponentType<P> | null = null
  let loading: Promise<ComponentType<P>> | null = null

  const preload = () => {
    loading ??= factory().then(
      (m) => (Loaded = m.default),
      (err: unknown) => {
        loading = null // let a retry download it again
        throw err
      },
    )
    return loading
  }

  function Preloadable(props: P) {
    const [, rerender] = useReducer((n: number) => n + 1, 0)
    const [error, setError] = useState<unknown>(null)
    // What this render showed. Not `Loaded` itself: the module can arrive between
    // this render (fallback) and the effect, and then we still need a re-render.
    const showedPage = Loaded !== null
    useEffect(() => {
      if (showedPage) return
      let live = true
      preload().then(
        () => live && rerender(),
        (err: unknown) => live && setError(() => err),
      )
      return () => {
        live = false
      }
    }, [showedPage])
    if (error) throw error
    return Loaded ? <Loaded {...props} /> : fallback
  }

  return Object.assign(Preloadable, { preload })
}
