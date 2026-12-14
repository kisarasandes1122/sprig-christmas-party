/**
 * Resolves once the page has finished its initial load (the first photos are
 * on screen), or straight away after that. Non-urgent work, like loading
 * supabase-js for Realtime and the photo count, waits for this so it doesn't
 * compete with the first paint on a slow phone.
 */
let loaded: Promise<void> | null = null

export function pageLoaded(): Promise<void> {
  loaded ??= new Promise<void>((resolve) => {
    const done = () => setTimeout(resolve, 0)
    if (document.readyState === 'complete') done()
    else window.addEventListener('load', done, { once: true })
  })
  return loaded
}
