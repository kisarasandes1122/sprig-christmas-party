import { useEffect } from 'react'

/**
 * Marks the page as a big-screen view (kiosk, beer-pong standings). On wide
 * screens the CSS then sizes everything from the screen width, so text reads
 * from ~5 m on a projector, whatever the laptop's display scaling. Phones and
 * tablets are unaffected (see [data-big-screen] in index.css).
 */
export function useBigScreen() {
  useEffect(() => {
    const html = document.documentElement
    html.dataset.bigScreen = ''
    return () => {
      delete html.dataset.bigScreen
    }
  }, [])
}
