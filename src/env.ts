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
  GA4_ID?: string
  META_PIXEL_ID?: string
  CLARITY_ID?: string
  ANALYTICS_FORCE?: string
  /** Meta Conversions API (secret: set with `wrangler pages secret put`, never in the repo) */
  META_CAPI_TOKEN?: string
  /** optional: Events Manager > Test events code; while set, CAPI events are tagged as test traffic */
  META_TEST_EVENT_CODE?: string
  /** set to 1 if Shiprocket Fastrr already fires Meta InitiateCheckout/Purchase itself (avoids double counting) */
  META_FASTRR_EVENTS?: string
  META_FASTRR_PURCHASE?: string
  META_GRAPH_BASE?: string
}

export type RuntimeCfg = {
  env: 'production' | 'staging'
  siteOrigin: string
  backendOrigin: string
  legacyOrigin: string
  host: string
  path: string
  indexable: boolean
  analytics: { ga4: string; meta: string; clarity: string; capi: boolean; fastrr: boolean; fastrrPurchase: boolean } | null
}

const DEFAULT_SITE = 'https://www.vyraherbals.com'
const DEFAULT_BACKEND = 'https://admin.vyraherbals.com'

const idOf = (v: string | undefined, re: RegExp) => ((v || '').trim().match(re) ? (v || '').trim() : '')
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
    // Vendors load only on the real production host (or when explicitly forced), so staging never pollutes real data.
    analytics:
      (env === 'production' && hostOk) || b?.ANALYTICS_FORCE === '1'
        ? { ga4: idOf(b?.GA4_ID, /^G-[A-Z0-9]{4,}$/), meta: idOf(b?.META_PIXEL_ID, /^\d{6,20}$/), clarity: idOf(b?.CLARITY_ID, /^[a-z0-9]{6,16}$/i), capi: !!(b?.META_CAPI_TOKEN && idOf(b?.META_PIXEL_ID, /^\d{6,20}$/)), fastrr: b?.META_FASTRR_EVENTS !== '0', fastrrPurchase: b?.META_FASTRR_PURCHASE === '1' }
        : null,
  }
}

/** Called by middleware before each render (rendering is synchronous, so a module-level value is safe). */
export function setRuntime(b: Bindings | undefined, url: URL): RuntimeCfg {
  cur = build(b, url)
  return cur
}
export const runtime = (): RuntimeCfg => cur
