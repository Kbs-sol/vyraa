/**
 * Live product ratings + review counts from Supabase (public, approved reviews only).
 *  - Source: REST `reviews?status=eq.1` (RLS policy "Public read approved reviews" for anon). No PII is selected:
 *    only product_id + rating. Aggregated here, cached at the edge for 30 min (Cache API) + 5 min in memory.
 *  - Fallback: src/data/reviews.json (static) whenever live mode is off, Supabase is slow (>700 ms) or errors.
 *  - Live only when APP_ENV=production or SOCIAL_PROOF_LIVE=1 (same switch as weekly orders), so staging never shows prod numbers by accident.
 */
import { setLiveRatings, type LiveStat } from './catalog'
import type { SocialEnv } from './social'
import { truthy } from '../env'
import { keyHeaders } from './supa'

export type RatingsState = { source: 'live' | 'static'; at: number; stats: Record<string, LiveStat> }
let state: RatingsState = { source: 'static', at: 0, stats: {} }
export const ratingsState = () => state

export function aggregate(rows: { product_id: number | string; rating: number }[]): Record<string, LiveStat> {
  const out: Record<string, LiveStat> = {}
  for (const r of rows) {
    const k = String(r.product_id), v = Number(r.rating)
    if (!k || !(v >= 1 && v <= 5)) continue
    const o = (out[k] ||= { n: 0, sum: 0 })
    o.n++; o.sum += v
  }
  return out
}

export async function loadRatings(env: SocialEnv | undefined, origin: string): Promise<RatingsState> {
  const live = (env?.APP_ENV || '').toLowerCase() === 'production' || truthy(env?.SOCIAL_PROOF_LIVE)
  if (!live || !env?.SUPABASE_URL || !env?.SUPABASE_ANON_KEY) { state = { source: 'static', at: Date.now(), stats: {} }; setLiveRatings(null); return state }
  if (state.source === 'live' && Date.now() - state.at < 5 * 60_000) { setLiveRatings(state.stats); return state }
  const cache = (globalThis as any).caches?.default as Cache | undefined
  const key = new Request(origin + '/__cache/review-stats-v1')
  try {
    const hit = cache && (await cache.match(key))
    if (hit) { state = (await hit.json()) as RatingsState; setLiveRatings(state.stats); return state }
  } catch { /* ignore */ }
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 700)
    const r = await fetch(env.SUPABASE_URL.replace(/\/+$/, '') + '/rest/v1/reviews?select=product_id,rating&status=eq.1&limit=1000', {
      signal: ctl.signal, headers: keyHeaders(env.SUPABASE_ANON_KEY.trim()),
    })
    clearTimeout(t)
    if (!r.ok) throw new Error('reviews ' + r.status)
    const rows = (await r.json()) as { product_id: number | string; rating: number }[]
    if (!Array.isArray(rows)) throw new Error('bad payload')
    state = { source: 'live', at: Date.now(), stats: aggregate(rows) }
    if (cache) await cache.put(key, new Response(JSON.stringify(state), { headers: { 'Cache-Control': 'public, max-age=1800' } }))
  } catch {
    if (state.source !== 'live') state = { source: 'static', at: Date.now(), stats: {} }
  }
  setLiveRatings(state.source === 'live' ? state.stats : null)
  return state
}
