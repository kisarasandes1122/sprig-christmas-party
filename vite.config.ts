import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { deployConfigPlugin, previewHeadersPlugin } from './deploy.config'
import { eventIcs, ICS_FILENAME } from './src/config/event'

/**
 * Public site origin for absolute Open Graph URLs (WhatsApp/Slack need them).
 * Netlify sets URL; Cloudflare Pages sets CF_PAGES_URL (per-deployment, so
 * prefer setting VITE_SITE_URL to your production domain there).
 */
function siteUrl(): string {
  const url = process.env.VITE_SITE_URL || process.env.URL || process.env.CF_PAGES_URL || ''
  return url.replace(/\/+$/, '')
}

/** Fills %SITE_URL% in index.html. */
/**
 * Opens the connection to Supabase while the app's JS is still loading, so the
 * first data request and the first photos start sooner. Two hints: fetch()
 * uses CORS connections, <img> doesn't, and the browser keeps them apart.
 */
function preconnectPlugin(supabaseUrl: string | undefined): Plugin {
  return {
    name: 'supabase-preconnect',
    transformIndexHtml() {
      if (!supabaseUrl) return
      const href = new URL(supabaseUrl).origin
      return [
        { tag: 'link', attrs: { rel: 'preconnect', href, crossorigin: '' }, injectTo: 'head' },
        { tag: 'link', attrs: { rel: 'preconnect', href }, injectTo: 'head' },
      ]
    },
  }
}

function siteUrlPlugin(): Plugin {
  return {
    name: 'site-url',
    transformIndexHtml(html) {
      const url = siteUrl()
      if (!url) this.warn?.('VITE_SITE_URL not set: Open Graph URLs will be relative (link previews may not show the image).')
      return html.replaceAll('%SITE_URL%', url)
    },
  }
}

/**
 * Serves/emits a static copy of the .ics (same generator as the in-page
 * download). iOS Safari opens a served text/calendar file directly in Calendar.
 */
function icsPlugin(): Plugin {
  return {
    name: 'event-ics',
    configureServer(server) {
      server.middlewares.use(`/${ICS_FILENAME}`, (_req, res) => {
        res.setHeader('Content-Type', 'text/calendar; charset=utf-8')
        res.end(eventIcs())
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: ICS_FILENAME, source: eventIcs() })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const supabaseUrl = loadEnv(mode, process.cwd(), 'VITE_').VITE_SUPABASE_URL
  return {
    plugins: [react(), tailwindcss(), siteUrlPlugin(), preconnectPlugin(supabaseUrl), icsPlugin(), deployConfigPlugin(supabaseUrl), previewHeadersPlugin(supabaseUrl)],
  }
})
