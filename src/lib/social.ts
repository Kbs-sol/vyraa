/**
 * Weekly-orders social proof ("47+ ordered this week").
 *  - Source of truth: Supabase RPC public.weekly_units_by_sku (aggregate only, no PII).
 *  - Fetched at the edge, cached (Cache API, 30 min) and never blocks a page for more than ~700 ms.
 *  - Environment aware: real data only when APP_ENV=production (or SOCIAL_PROOF_LIVE=1); otherwise the safe floor.
 *  - The displayed value is NEVER lower than the base (47+).
 */
import type { Family } from './catalog'
import { truthy } from '../env'
import { keyHeaders } from './supa'

export const FLOOR = 47
export type SocialEnv = { APP_ENV?: string; SUPABASE_URL?: string; SUPABASE_ANON_KEY?: string; SOCIAL_PROOF_LIVE?: string }
export type SocialState = { source: 'live' | 'floor'; bySku: Record<string, number>; at: number }

let state: SocialState = { source: 'floor', bySku: {}, at: 0 }
export const socialState = () => state

export const weeklyLabel = (units: number) => {
  // base 47 + real units sold in the rolling 7-day window, so it moves with orders and with time
  return `${FLOOR + Math.max(0, Math.floor(units || 0))}+`
}
export const weeklyFor = (f: Family) => {
  let u = 0
  for (const v of f.variants) u += state.bySku[v.product.sku?.toLowerCase() || v.slug.toLowerCase()] || state.bySku[v.slug.toLowerCase()] || 0
  return weeklyLabel(u)
}

export async function loadSocial(env: SocialEnv | undefined, origin: string): Promise<SocialState> {
  const live = (env?.APP_ENV || '').toLowerCase() === 'production' || truthy(env?.SOCIAL_PROOF_LIVE)
  if (!live || !env?.SUPABASE_URL || !env?.SUPABASE_ANON_KEY) { state = { source: 'floor', bySku: {}, at: Date.now() }; return state }
  if (state.source === 'live' && Date.now() - state.at < 5 * 60_000) return state
  const cache = (globalThis as any).caches?.default as Cache | undefined
  const key = new Request(origin + '/__cache/weekly-units-v1')
  try {
    const hit = cache && (await cache.match(key))
    if (hit) { state = (await hit.json()) as SocialState; return state }
  } catch { /* ignore */ }
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 700)
    const r = await fetch(env.SUPABASE_URL.replace(/\/+$/, '') + '/rest/v1/rpc/weekly_units_by_sku', {
      method: 'POST', signal: ctl.signal,
      headers: { ...keyHeaders(env.SUPABASE_ANON_KEY.trim()), 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_days: 7 }),
    })
    clearTimeout(t)
    if (!r.ok) throw new Error('rpc ' + r.status)
    const rows = (await r.json()) as { sku: string; units: number }[]
    const bySku: Record<string, number> = {}
    for (const x of rows) bySku[String(x.sku).toLowerCase()] = Number(x.units) || 0
    state = { source: 'live', bySku, at: Date.now() }
    if (cache) await cache.put(key, new Response(JSON.stringify(state), { headers: { 'Cache-Control': 'public, max-age=1800' } }))
  } catch {
    if (!(state.source === 'live')) state = { source: 'floor', bySku: {}, at: Date.now() }
  }
  return state
}
