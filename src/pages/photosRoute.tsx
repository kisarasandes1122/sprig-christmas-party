import { preloadable } from '../lib/preloadable'

/** The photo wall, loaded on demand; boot.ts preloads it when the app opens on /photos. */
export const PhotosRoute = preloadable(
  () => import('./PhotosPage'),
  // Same as the other routes' fallback: full height, so the footer doesn't jump.
  <p className="label min-h-dvh p-10 text-center">Loading…</p>,
)
