/** Meta Conversions API helpers shared by /api/capi (browser relay) and the server-side Purchase after an order is saved. */
import { truthy, type Bindings } from '../env'

export const GRAPH = 'https://graph.facebook.com/v21.0'
/* local testing only: a mock Graph endpoint is honoured ONLY when ANALYTICS_FORCE is on (never on the production host) */
export const graphBase = (env?: Bindings) =>
  truthy(env?.ANALYTICS_FORCE) && env?.META_GRAPH_BASE && /^http:\/\/(127\.0\.0\.1|localhost):\d+/.test(env.META_GRAPH_BASE) ? env.META_GRAPH_BASE.replace(/\/$/, '') : GRAPH

export const sha256 = async (v: string) => {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
export const normEmail = (v: unknown) => (typeof v === 'string' && /^[^@\s]{1,64}@[^@\s]{1,190}$/.test(v.trim()) ? v.trim().toLowerCase() : '')
export const normPhone = (v: unknown) => {
  const d = String(v ?? '').replace(/\D/g, '')
  if (d.length === 10) return '91' + d
  return d.length >= 11 && d.length <= 15 ? d : ''
}
export const num = (v: unknown) => (typeof v === 'number' && isFinite(v) && v >= 0 && v < 1e7 ? v : undefined)
export const str = (v: unknown, n = 200) => (typeof v === 'string' ? v.slice(0, n) : undefined)

/** POST events to Graph. In test mode (META_TEST_EVENT_CODE) the response body is returned so Events Manager results can be inspected. */
export async function sendCapi(env: Bindings | undefined, pixel: string, token: string, data: any[]): Promise<{ status: number; body?: string; test: boolean }> {
  const test = env?.META_TEST_EVENT_CODE?.trim()
  const payload = JSON.stringify({ data, ...(test ? { test_event_code: test } : {}) })
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 5000)
  try {
    const r = await fetch(`${graphBase(env)}/${pixel}/events?access_token=${encodeURIComponent(token)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, signal: ctl.signal })
    return { status: r.status, body: test ? await r.text() : undefined, test: !!test }
  } catch { return { status: 0, body: undefined, test: !!test } } finally { clearTimeout(t) }
}
