/**
 * Per-deployment runtime configuration (Cloudflare Pages vars).
 *
 * Fail-safe SEO rule: a page is only indexable when APP_ENV === "production"
 * AND the request host is the canonical production host (or its www/apex twin).
 * Anything else (pages.dev previews, staging, unknown hosts, missing vars) is
 * noindex,nofollow and excluded from feeds.
 */
export type Bindings = {
  APP_ENV?: string
  SITE_ORIGIN?: string
  BACKEND_ORIGIN?: string
  LEGACY_ORIGIN?: string
  SUPABASE_URL?: string
  SUPABASE_ANON_KEY?: string
  SOCIAL_PROOF_LIVE?: string
}

export type RuntimeCfg = {
  env: 'production' | 'staging'
  siteOrigin: string
  backendOrigin: string
  legacyOrigin: string
  host: string
  path: string
  indexable: boolean
}

const DEFAULT_SITE = 'https://www.vyraherbals.com'
const DEFAULT_BACKEND = 'https://admin.vyraherbals.com'

const clean = (v: string | undefined, d: string) => (v || d).trim().replace(/\/+$/, '')
const twin = (h: string) => (h.startsWith('www.') ? h.slice(4) : 'www.' + h)

let cur: RuntimeCfg = build(undefined, new URL(DEFAULT_SITE + '/'))

function build(b: Bindings | undefined, url: URL): RuntimeCfg {
  const siteOrigin = clean(b?.SITE_ORIGIN, DEFAULT_SITE)
  const siteHost = new URL(siteOrigin).host
  const env = (b?.APP_ENV || '').trim().toLowerCase() === 'production' ? 'production' : 'staging'
  const host = url.host
  const hostOk = host === siteHost || host === twin(siteHost)
  return {
    env,
    siteOrigin,
    backendOrigin: clean(b?.BACKEND_ORIGIN, DEFAULT_BACKEND),
    legacyOrigin: clean(b?.LEGACY_ORIGIN, ''),
    host,
    path: url.pathname,
    indexable: env === 'production' && hostOk,
  }
}

/** Called by middleware before each render (rendering is synchronous, so a module-level value is safe). */
export function setRuntime(b: Bindings | undefined, url: URL): RuntimeCfg {
  cur = build(b, url)
  return cur
}
export const runtime = (): RuntimeCfg => cur
