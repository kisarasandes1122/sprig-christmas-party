import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button } from './ui/Button'

type Props = { children: ReactNode; /** Full-screen version for errors outside the page frame. */ bare?: boolean }
type State = { error: Error | null }

const RELOAD_KEY = 'sprig-chunk-reload'

/** A lazy page failed to download: usually a new deploy replaced the old files, or the network dropped. */
function isChunkLoadError(e: unknown): boolean {
  const msg = e instanceof Error ? `${e.name} ${e.message}` : String(e)
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported|ChunkLoadError|Unable to preload CSS/i.test(msg)
}

/**
 * Catches render errors so one broken widget never leaves a blank screen.
 * Shows a friendly card with "Try again" (re-render) and "Reload".
 * After a deploy, an old tab may ask for page files that no longer exist:
 * that reloads once by itself to pick up the new version.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Message and component stack only: no app state, PINs or names.
    console.error('[ErrorBoundary]', error.message, info.componentStack?.split('\n').slice(0, 4).join('\n'))
    if (isChunkLoadError(error) && navigator.onLine) {
      try {
        if (!sessionStorage.getItem(RELOAD_KEY)) {
          sessionStorage.setItem(RELOAD_KEY, '1')
          window.location.reload()
        }
      } catch {
        /* storage blocked: the card's Reload button still works */
      }
    }
  }

  componentDidMount() {
    // Loaded fine: allow one auto-reload again next time.
    window.setTimeout(() => {
      try {
        if (!this.state.error) sessionStorage.removeItem(RELOAD_KEY)
      } catch {
        /* ignore */
      }
    }, 10_000)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    const chunk = isChunkLoadError(error)
    const offline = !navigator.onLine
    return (
      <div className={`grid place-items-center px-5 py-16 ${this.props.bare ? 'min-h-dvh bg-cream text-navy' : 'min-h-[60dvh]'}`}>
        <div role="alert" className="card max-w-md text-center">
          <p className="text-4xl" aria-hidden="true">🪩</p>
          <h1 className="font-display mt-2 text-3xl font-black italic">Something skipped a beat</h1>
          <p className="mt-3 text-navy/85">
            {offline
              ? "You're offline. Reconnect to the Wi-Fi or mobile data, then try again."
              : chunk
                ? 'The site was just updated. Reload to get the latest version.'
                : 'This part of the page hit a snag. Trying again usually fixes it.'}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {!chunk && <Button onClick={() => this.setState({ error: null })}>Try again</Button>}
            <Button variant={chunk ? 'primary' : 'secondary'} onClick={() => window.location.reload()}>
              Reload page
            </Button>
          </div>
        </div>
      </div>
    )
  }
}
