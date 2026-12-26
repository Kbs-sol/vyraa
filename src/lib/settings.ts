/**
 * Runtime settings from Supabase `public.site_settings` (key = 'runtime_config', value = { NAME: "text" }), merged over the
 * Cloudflare env. Edited in the Vercel admin (Settings > Integrations). Only a WHITELIST of non-secret names can be set this
 * way; APP_ENV and every secret (service-role key, API keys/secrets, webhook token, CAPI token, iCarry login, WhatsApp token)
 * can never come from the database, so a database mistake cannot flip staging <-> production or leak a credential.
 *
 * Cost: one tiny row, read with the service-role key at most once per 60 s per Cloudflare location (Cache API) and once per
 * 20 s per isolate (memory). On any failure the env values are used unchanged (fail-safe).
 */
import type { Bindings } from '../env'
import { keyHeaders } from './supa'

export const SETTING_KEYS = [
  'SHIPROCKET_CHECKOUT_ENABLED', 'SOCIAL_PROOF_LIVE', 'META_TEST_EVENT_CODE', 'META_FASTRR_EVENTS', 'META_FASTRR_PURCHASE',
  'WHATSAPP_ENABLED', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_SEND_ORDER_PLACED', 'WHATSAPP_TEMPLATE_ORDER_PLACED', 'WHATSAPP_TEMPLATE_LANGUAGE',
  'WHATSAPP_TRACK_BUTTON_MODE', 'WHATSAPP_TEST_ALLOWLIST',
  'ICARRY_PICKUP_ADDRESS_ID', 'ICARRY_ORIGIN_PINCODE', 'ICARRY_BOOK_ON_CREATE', 'ICARRY_SELECT_CHEAPEST', 'ICARRY_COURIER_PRIORITY', 'ICARRY_MAX_COURIER_ATTEMPTS',
  'STAGING_ALLOW_FULFILMENT', 'MEDIA_BASE_URL',
] as const
const ALLOWED = new Set<string>(SETTING_KEYS)
export const SETTINGS_ROW = 'runtime_config'

/** keep only whitelisted names with short, single-line text values */
export function sanitize(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!ALLOWED.has(k) || (typeof v !== 'string' && typeof v !== 'number' && typeof v !== 'boolean')) continue
    const s = String(v).trim()
    if (s && s.length <= 300 && !/[\r\n]/.test(s)) out[k] = s
  }
  return out
}

let mem: { at: number; v: Record<string, string> } | null = null
const TTL_MEM = 20_000

async function fetchRow(env: Bindings): Promise<Record<string, string> | null> {
  const base = (env.SUPABASE_URL || '').trim().replace(/\/+$/, ''), key = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
  if (!base || !key) return null
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 1500)
  try {
    const r = await fetch(`${base}/rest/v1/site_settings?select=value&key=eq.${SETTINGS_ROW}&limit=1`, { signal: ctl.signal, headers: keyHeaders(key) })
    if (r.status === 404 || r.status === 400) return {} /* table not created yet: behave as "no overrides" and cache that too */
    if (!r.ok) return null
    const rows = (await r.json()) as { value?: unknown }[]
    return sanitize(rows?.[0]?.value)
  } catch { return null } finally { clearTimeout(t) }
}

/** Returns env with the database overrides applied (a new object; the original binding object is never mutated). */
export async function withSettings(env: Bindings | undefined, origin: string): Promise<Bindings | undefined> {
  if (!env?.SUPABASE_URL || !env?.SUPABASE_SERVICE_ROLE_KEY) return env
  let v: Record<string, string> | null = null
  if (mem && Date.now() - mem.at < TTL_MEM) v = mem.v
  else {
    const cache = (globalThis as any).caches?.default as Cache | undefined
    const ck = new Request(`${origin}/__cache/site-settings-v1?p=${encodeURIComponent((env.SUPABASE_URL || '').slice(8, 28))}`)
    try { const hit = cache && (await cache.match(ck)); if (hit) v = sanitize(await hit.json()) } catch { /* ignore */ }
    if (!v) {
      v = await fetchRow(env)
      if (v && cache) { try { await cache.put(ck, new Response(JSON.stringify(v), { headers: { 'Cache-Control': 'public, max-age=60' } })) } catch { /* ignore */ } }
    }
    if (v) mem = { at: Date.now(), v }
    else if (mem) v = mem.v /* Supabase hiccup: keep the last good values */
  }
  return v && Object.keys(v).length ? ({ ...env, ...v } as Bindings) : env
}
export const _resetSettingsForTests = () => { mem = null }
