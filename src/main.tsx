import './boot' // first: starts the photo wall's downloads before React loads
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './components/ErrorBoundary'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary bare>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
