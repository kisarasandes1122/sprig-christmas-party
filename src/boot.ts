/**
 * Runs first (main.tsx imports it before React): on the photo wall, start the
 * first photo request and the page's code download straight away instead of
 * after React has started and the router has rendered once. Both are reused,
 * not repeated: earlyPhotos hands its result to the page, and the route
 * component (photosRoute.tsx) renders straight from the preloaded module.
 */
import { prefetchFirstPhotoPage } from './lib/earlyPhotos'
import { PhotosRoute } from './pages/photosRoute'

if (location.pathname.replace(/\/+$/, '') === '/photos') {
  if (!location.search.includes('mode=slideshow')) prefetchFirstPhotoPage(40)
  PhotosRoute.preload().catch(() => {}) // the route retries; its error boundary reports a failure
}
