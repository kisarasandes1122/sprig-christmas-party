import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'
import { PageShell } from './components/PageShell'
import BeerPongPage from './pages/BeerPongPage'
import HomePage from './pages/HomePage'
import NotFoundPage from './pages/NotFoundPage'
import PhotosPage from './pages/PhotosPage'
import TeamsPage from './pages/TeamsPage'

// Admin pulls in supabase-js; load it only when visited.
const AdminPage = lazy(() => import('./pages/AdminPage'))

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<PageShell />}>
          <Route index element={<HomePage />} />
          <Route path="teams" element={<TeamsPage />} />
          <Route path="beer-pong" element={<BeerPongPage />} />
          <Route path="photos" element={<PhotosPage />} />
          <Route
            path="admin"
            element={
              <Suspense fallback={<p className="label p-10 text-center">Loading…</p>}>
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
