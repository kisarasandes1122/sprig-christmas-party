import { useEffect } from 'react'

/**
 * Marks the page as a big-screen view (kiosk, beer pong at ?mode=screen). On
 * wide screens the CSS then sizes everything from the screen width, so text
 * reads from ~5 m on a projector, whatever the laptop's display scaling.
 * Phones and tablets are unaffected (see [data-big-screen] in index.css).
 * Only for views opened on the projector: on an ordinary laptop it would make
 * the whole page look zoomed in.
 */
export function useBigScreen(enabled = true) {
  useEffect(() => {
    if (!enabled) return
    const html = document.documentElement
    html.dataset.bigScreen = ''
    return () => {
      delete html.dataset.bigScreen
    }
  }, [enabled])
}
