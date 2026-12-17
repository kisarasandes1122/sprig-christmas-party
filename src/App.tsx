import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'
import { PageShell } from './components/PageShell'
import HomePage from './pages/HomePage'
import NotFoundPage from './pages/NotFoundPage'
import { PhotosRoute } from './pages/photosRoute'

// Data pages pull in supabase-js; load them only when visited so the home
// page stays light.
const AdminPage = lazy(() => import('./pages/AdminPage'))
const TeamsPage = lazy(() => import('./pages/TeamsPage'))
const BeerPongPage = lazy(() => import('./pages/BeerPongPage'))
const ScoresPage = lazy(() => import('./pages/ScoresPage'))
const VotePage = lazy(() => import('./pages/VotePage'))

// Full-height so the footer doesn't flash into view and then jump (layout shift).
const fallback = <p className="label min-h-dvh p-10 text-center">Loading…</p>

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<PageShell />}>
          <Route index element={<HomePage />} />
          <Route
            path="teams"
            element={
              <Suspense fallback={fallback}>
                <TeamsPage />
              </Suspense>
            }
          />
          <Route
            path="beer-pong"
            element={
              <Suspense fallback={fallback}>
                <BeerPongPage />
              </Suspense>
            }
          />
          <Route
            path="scores"
            element={
              <Suspense fallback={fallback}>
                <ScoresPage />
              </Suspense>
            }
          />
          <Route
            path="vote"
            element={
              <Suspense fallback={fallback}>
                <VotePage />
              </Suspense>
            }
          />
          <Route
            path="photos"
            // No Suspense here: see preloadable.tsx (the photo wall shows its first photos sooner).
            element={<PhotosRoute />}
          />
          <Route
            path="admin"
            element={
              <Suspense fallback={fallback}>
                <AdminPage />
              </Suspense>
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
