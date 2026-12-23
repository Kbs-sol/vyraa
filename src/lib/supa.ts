/**
 * Minimal Supabase REST (PostgREST) client for the Cloudflare edge. No SDK: it must stay tiny and run on Workers.
 *
 * Key formats (Supabase "new API keys"):
 *   sb_publishable_... / sb_secret_...  are NOT JWTs. They go in the `apikey` header ONLY; sending them as
 *                                       `Authorization: Bearer` is rejected by the gateway.
 *   eyJ... (legacy anon / service_role) are JWTs: send both `apikey` and `Authorization: Bearer`.
 * The secret / service-role key bypasses RLS, so every query written with it filters explicitly.
 */
import type { Bindings } from '../env'

export const keyHeaders = (key: string): Record<string, string> => (key.startsWith('sb_') ? { apikey: key } : { apikey: key, Authorization: 'Bearer ' + key })

export type Db = { base: string; key: string; admin: boolean }
const baseOf = (u?: string) => (u || '').trim().replace(/\/+$/, '')

/** Read-only (anon / publishable) client, or null when not configured. */
export const anonDb = (env?: Bindings): Db | null => (env?.SUPABASE_URL && env?.SUPABASE_ANON_KEY ? { base: baseOf(env.SUPABASE_URL), key: env.SUPABASE_ANON_KEY.trim(), admin: false } : null)
/** Server-side client that can write orders. Falls back to null (never to the anon key) when the secret is missing. */
export const adminDb = (env?: Bindings): Db | null => (env?.SUPABASE_URL && env?.SUPABASE_SERVICE_ROLE_KEY ? { base: baseOf(env.SUPABASE_URL), key: env.SUPABASE_SERVICE_ROLE_KEY.trim(), admin: true } : null)

export type Res<T = any> = { ok: boolean; status: number; data: T | null; error?: string; code?: string }

export async function rest<T = any>(db: Db, method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown, prefer?: string, ms = 8000): Promise<Res<T>> {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms)
  try {
    const r = await fetch(`${db.base}/rest/v1/${path}`, {
      method, signal: ctl.signal,
      headers: { ...keyHeaders(db.key), 'Content-Type': 'application/json', Accept: 'application/json', ...(prefer ? { Prefer: prefer } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await r.text()
    let data: any = null; try { data = text ? JSON.parse(text) : null } catch { data = null }
    if (!r.ok) return { ok: false, status: r.status, data: null, error: String(data?.message || text || r.status).slice(0, 300), code: data?.code }
    return { ok: true, status: r.status, data }
  } catch (e) {
    return { ok: false, status: 0, data: null, error: (e as Error).name === 'AbortError' ? 'timeout' : (e as Error).message }
  } finally { clearTimeout(t) }
}

export const select = <T = any>(db: Db, table: string, query: string) => rest<T[]>(db, 'GET', `${table}?${query}`)
export const insert = <T = any>(db: Db, table: string, rows: unknown) => rest<T[]>(db, 'POST', table, rows, 'return=representation')
export const patch = <T = any>(db: Db, table: string, filter: string, values: unknown) => rest<T[]>(db, 'PATCH', `${table}?${filter}`, values, 'return=representation')
export const inList = (ids: (number | string)[]) => `in.(${ids.map((i) => encodeURIComponent(String(i))).join(',')})`
