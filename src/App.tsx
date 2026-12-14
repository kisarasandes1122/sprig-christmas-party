import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'
import { PageShell } from './components/PageShell'
import HomePage from './pages/HomePage'
import NotFoundPage from './pages/NotFoundPage'
import PhotosPage from './pages/PhotosPage'

// Data pages pull in supabase-js; load them only when visited so the home
// page stays light.
const AdminPage = lazy(() => import('./pages/AdminPage'))
const TeamsPage = lazy(() => import('./pages/TeamsPage'))
const BeerPongPage = lazy(() => import('./pages/BeerPongPage'))

const fallback = <p className="label p-10 text-center">Loading…</p>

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
          <Route path="photos" element={<PhotosPage />} />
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
