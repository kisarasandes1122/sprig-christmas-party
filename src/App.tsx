import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'
import { PageShell } from './components/PageShell'
import HomePage from './pages/HomePage'
import NotFoundPage from './pages/NotFoundPage'

// Data pages pull in supabase-js; load them only when visited so the home
// page stays light.
const AdminPage = lazy(() => import('./pages/AdminPage'))
const TeamsPage = lazy(() => import('./pages/TeamsPage'))
const BeerPongPage = lazy(() => import('./pages/BeerPongPage'))
const PhotosPage = lazy(() => import('./pages/PhotosPage'))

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
            path="photos"
            element={
              <Suspense fallback={fallback}>
                <PhotosPage />
              </Suspense>
            }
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
