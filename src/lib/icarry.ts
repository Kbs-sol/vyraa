/**
 * iCarry courier client for the Cloudflare edge (port of the Vercel admin's utils/shipping.ts, same rules).
 *
 * Booking order: ask iCarry's estimate which couriers can serve the pincode, try the cheapest few with `courier_id`
 * (AWB comes back immediately), then ALWAYS fall back to `save_only=1` so the order reaches iCarry even when no courier
 * accepts it (an "Unassigned" order is one click for the admin; a missing order is invisible).
 * A timeout means "unknown whether iCarry created it": we stop and never retry blindly (no double booking).
 *
 * Secrets: ICARRY_USERNAME + ICARRY_KEY (Cloudflare Pages secrets). Nothing here is ever sent to the browser.
 */
import type { Bindings } from '../env'

export const ICARRY_STATE: Record<string, string> = {
  'andaman and nicobar islands': 'AN', 'andhra pradesh': 'AP', 'arunachal pradesh': 'AR', assam: 'AS', bihar: 'BI', chandigarh: 'CH',
  'dadra and nagar haveli': 'DA', 'daman and diu': 'DM', delhi: 'DE', goa: 'GO', gujarat: 'GU', haryana: 'HA', 'himachal pradesh': 'HP',
  'jammu and kashmir': 'JA', karnataka: 'KA', kerala: 'KE', 'lakshadweep islands': 'LI', 'madhya pradesh': 'MP', maharashtra: 'MA',
  manipur: 'MN', meghalaya: 'ME', mizoram: 'MI', nagaland: 'NA', odisha: 'OD', puducherry: 'PO', punjab: 'PU', rajasthan: 'RA',
  sikkim: 'SI', 'tamil nadu': 'TN', tripura: 'TR', 'uttar pradesh': 'UP', 'west bengal': 'WB', telangana: 'TS', jharkhand: 'JH',
  uttarakhand: 'UK', chattisgarh: 'CG', chhattisgarh: 'CG', ladakh: 'LA',
}

/** iCarry status codes (API v22, Appendix A) -> what the shopper sees. */
export const ICARRY_STATUS: Record<number, string> = {
  1: 'Pending Pickup', 2: 'Processing', 3: 'Shipped', 7: 'Cancelled', 12: 'Damaged', 13: 'Unassigned', 14: 'Lost', 16: 'Voided',
  21: 'Delivered', 22: 'In Transit', 23: 'RTO Delivered', 24: 'Manifested', 25: 'Pickup Scheduled', 26: 'Out For Delivery',
  27: 'Pending Return', 28: 'Ready To Ship', 29: 'Pending Cancellation',
}

const HEADERS = {
  'Content-Type': 'application/x-www-form-urlencoded',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
}
const BASE = 'https://www.icarry.in'
const BUDGET_MS = 24_000, SAVE_RESERVE_MS = 7_000, SHIP_MS = 10_000, EST_MS = 6_000, TOKEN_MS = 5_000
const COD_ADVANCE_DEFAULT = 100, COD_FEE = 50

export const icarryConfigured = (env?: Bindings) => !!(env?.ICARRY_USERNAME && env?.ICARRY_KEY)
/** Staging never books real couriers unless explicitly allowed (mirrors the admin's liveFulfilmentAllowed). */
export const liveFulfilmentAllowed = (env?: Bindings) => (env?.APP_ENV || '').trim().toLowerCase() === 'production' || /^(1|true|yes|on)$/i.test((env?.STAGING_ALLOW_FULFILMENT || '').trim())

const timed = async (url: string, init: RequestInit, ms: number) => {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms)
  try { return await fetch(url, { ...init, signal: ctl.signal }) } finally { clearTimeout(t) }
}
/** only the real iCarry host, or a localhost mock for tests: a mistyped/hostile var can never redirect credentials elsewhere */
const base = (env?: Bindings) => { const b = (env?.ICARRY_API_BASE || '').trim().replace(/\/+$/, ''); return /^(https:\/\/(www\.)?icarry\.in|http:\/\/(127\.0\.0\.1|localhost):\d+)$/.test(b) ? b : BASE }

let tokenCache: { token: string; exp: number } | null = null
export async function icarryToken(env?: Bindings): Promise<{ token: string | null; reason?: string }> {
  if (tokenCache && tokenCache.exp > Date.now()) return { token: tokenCache.token }
  if (!icarryConfigured(env)) return { token: null, reason: 'iCarry credentials missing' }
  for (let i = 0; i < 2; i++) {
    try {
      const r = await timed(`${base(env)}/api_login`, { method: 'POST', headers: HEADERS, body: new URLSearchParams({ username: env!.ICARRY_USERNAME!, Key: env!.ICARRY_KEY! }) }, TOKEN_MS)
      const text = await r.text()
      if (r.status >= 400 || /<!DOCTYPE|<html/i.test(text)) { if (i === 0) { await new Promise((s) => setTimeout(s, 800)); continue } return { token: null, reason: `iCarry login refused (${r.status})` } }
      let j: any; try { j = JSON.parse(text) } catch { return { token: null, reason: 'iCarry returned non-JSON' } }
      if (j.api_token) { tokenCache = { token: j.api_token, exp: Date.now() + 23 * 3600_000 }; return { token: j.api_token } }
      return { token: null, reason: String(j?.error || j?.message || 'iCarry response missing api_token') }
    } catch (e) { if (i === 1) return { token: null, reason: (e as Error).name === 'AbortError' ? 'iCarry login timed out' : 'iCarry login error: ' + (e as Error).message } }
  }
  return { token: null, reason: 'iCarry login failed' }
}

const digits = (s: unknown) => String(s ?? '').replace(/\D/g, '')
export const phone10 = (raw: unknown) => { const d = digits(raw); return d.length === 12 && d.startsWith('91') ? d.slice(2) : d.length === 11 && d.startsWith('0') ? d.slice(1) : d.slice(-10) }
const num = (v: any): number | null => { if (v === undefined || v === null || v === '') return null; const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[^\d.]/g, '')); return Number.isFinite(n) && n > 0 ? n : null }
const rateOf = (c: any): number | null => {
  for (const k of ['courier_cost', 'rate', 'total_charges', 'total_charge', 'total_amount', 'total', 'chargeable_amount', 'net_charges', 'final_charge', 'grand_total', 'price', 'amount', 'charges', 'cost']) { const n = num(c?.[k]); if (n) return n }
  const f = num(c?.freight_cost ?? c?.freight_charge); return f ? f + (num(c?.cod_cost ?? c?.cod_charge) ?? 0) : null
}
type Cand = { courierId: string; group: string; rate: number | null }
export function rankCouriers(est: any[], env?: Bindings): Cand[] {
  const usable = (est || []).filter((c) => c?.courier_id !== undefined && c?.courier_id !== null && String(c.courier_id) !== '')
  const seen = new Set<string>(), out: Cand[] = []
  const push = (c: any, rate: number | null) => { const id = String(c.courier_id); if (seen.has(id)) return; seen.add(id); out.push({ courierId: id, group: c.courier_group_name || c.courier_name || '', rate }) }
  if ((env?.ICARRY_SELECT_CHEAPEST || '') !== 'false') usable.map((c) => ({ c, r: rateOf(c) })).filter((x) => x.r !== null).sort((a, b) => a.r! - b.r!).forEach((x) => push(x.c, x.r))
  for (const pref of (env?.ICARRY_COURIER_PRIORITY || 'Xpressbees,Delhivery,Amazon Shipping').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))
    for (const c of usable) if (`${c.courier_group_name || ''} ${c.courier_name || ''}`.toLowerCase().includes(pref)) push(c, rateOf(c))
  return out
}

async function estimate(env: Bindings | undefined, token: string, a: { pin: string; type: 'P' | 'C'; value: number }, ms: number): Promise<any[]> {
  try {
    const body = new URLSearchParams({ length: '18', breadth: '13', height: '8', weight: '499', destination_pincode: a.pin, origin_pincode: digits(env?.ICARRY_ORIGIN_PINCODE || '504231').slice(0, 6), destination_country_code: 'IN', origin_country_code: 'IN', shipment_mode: 'S', shipment_type: a.type, shipment_value: String(a.value) })
    const r = await timed(`${base(env)}/api_get_estimate?api_token=${token}`, { method: 'POST', headers: HEADERS, body }, ms), t = await r.text()
    if (/<!DOCTYPE|<html/i.test(t)) return []
    const j = JSON.parse(t), l = j?.estimate || j?.data?.estimate || []
    return Array.isArray(l) ? l : []
  } catch { return [] }
}

type Attempt = { ok: true; shipmentId: string; awb: string; courier: string; label: string } | { ok: false; message: string; timedOut: boolean }
async function attempt(env: Bindings | undefined, token: string, body: URLSearchParams, ms: number): Promise<Attempt> {
  let r: Response
  try { r = await timed(`${base(env)}/api_add_shipment_surface?api_token=${token}`, { method: 'POST', headers: HEADERS, body }, ms) }
  catch (e) { const ab = (e as Error).name === 'AbortError'; return { ok: false, timedOut: ab, message: ab ? 'iCarry shipment call timed out' : 'iCarry shipment call failed: ' + (e as Error).message } }
  const text = await r.text(); let j: any
  try { j = JSON.parse(text) } catch { return { ok: false, timedOut: false, message: 'Invalid API response from shipping provider' } }
  const d = j?.data || j, id = d?.shipment_id || j?.shipment_id, err = typeof j?.error === 'string' ? j.error.trim() : (j?.error || '')
  if (!err && id) return { ok: true, shipmentId: String(id), awb: String(d?.awb || j?.awb || ''), courier: String(d?.courier_name_full || j?.courier_name_full || d?.courier_name || j?.courier_name || ''), label: String(d?.label_url || j?.label_url || '') }
  return { ok: false, timedOut: false, message: String(err || 'Shipment creation failed') }
}
const accountLevel = (m: string) => /balance|unbilled|top ?up|topup|recharge|wallet|insufficient|discrepancy|kyc|suspend/i.test(m)

export type Booked = { success: true; shipment_id: string; awb_code: string; courier_name: string; label_url: string; trackingId: string; delivery_status: string; assign_error?: string } | { success: false; message: string; timedOut?: boolean }

/** Books (or saves) one shipment for an order row. `order` = the orders row (id, shipping_data, payment_method, total_amount, transaction_price). */
export async function bookShipment(env: Bindings | undefined, order: Record<string, any>): Promise<Booked> {
  const deadline = Date.now() + BUDGET_MS, left = () => deadline - Date.now()
  const tk = await icarryToken(env); if (!tk.token) return { success: false, message: tk.reason || 'Shipping authentication failed' }
  const s = typeof order.shipping_data === 'string' ? (() => { try { return JSON.parse(order.shipping_data) } catch { return {} } })() : order.shipping_data || {}
  const phone = phone10(s.phone), pin = digits(s.pincode).slice(0, 6), name = String(s.fullName || '').trim(), city = String(s.city || '').trim()
  const address = [s.houseNumber, s.area, s.landmark].map((p) => String(p || '').trim()).filter(Boolean).join(', ') || city
  const missing = [!name && 'name', phone.length !== 10 && 'phone', !/^[6-9]/.test(phone) && 'phone (must start with 6-9)', pin.length !== 6 && 'pincode', !city && 'city', !address && 'address'].filter(Boolean)
  if (missing.length) return { success: false, message: 'Missing or invalid shipping details: ' + missing.join(', ') }
  const state = ICARRY_STATE[String(s.state || '').trim().toLowerCase()] || 'AP'
  const declared = Math.max(1, Number(order.total_amount) || 0), prepaid = order.payment_method !== 'cod'
  const paid = Number(order.transaction_price), advance = Number.isFinite(paid) && paid > 0 && paid < declared ? paid : COD_ADVANCE_DEFAULT
  const collect = prepaid ? declared : Math.max(1, declared - advance), invoice = prepaid ? declared : Math.max(1, declared - COD_FEE)

  let cands: Cand[] = []
  if ((env?.ICARRY_BOOK_ON_CREATE || '') !== 'false') {
    const budget = Math.min(EST_MS, left() - SAVE_RESERVE_MS - 2500)
    if (budget >= 1200) cands = rankCouriers(await estimate(env, tk.token, { pin, type: prepaid ? 'P' : 'C', value: collect }, budget), env)
  }
  const p = new URLSearchParams()
  p.append('pickup_address_id', env?.ICARRY_PICKUP_ADDRESS_ID || '1'); p.append('client_order_id', String(order.id))
  p.append('consignee[name]', name); p.append('consignee[mobile]', phone); p.append('consignee[address]', address); p.append('consignee[city]', city)
  p.append('consignee[pincode]', pin); p.append('consignee[state]', state); p.append('consignee[country_code]', 'IN')
  p.append('parcel[type]', prepaid ? 'Prepaid' : 'COD'); p.append('parcel[value]', String(collect)); p.append('parcel[invoice_value]', String(invoice))
  p.append('parcel[contents]', s.productTitle || 'Vyra Herbals Product')
  p.append('parcel[weight][weight]', '499'); p.append('parcel[weight][unit]', 'gm')
  p.append('parcel[dimensions][length]', '18'); p.append('parcel[dimensions][breadth]', '13'); p.append('parcel[dimensions][height]', '8'); p.append('parcel[dimensions][unit]', 'cm')
  const withP = (k: string, v: string) => { const q = new URLSearchParams(p); q.append(k, v); return q }
  const ok = (a: Extract<Attempt, { ok: true }>, group: string): Booked => ({ success: true, trackingId: a.awb || a.shipmentId, shipment_id: a.shipmentId, awb_code: a.awb, courier_name: a.courier || group, label_url: a.label, delivery_status: group ? 'Booked' : 'Unassigned' })

  const refusals: string[] = []; let timedOut = false, last = ''
  const max = Math.max(1, parseInt(env?.ICARRY_MAX_COURIER_ATTEMPTS || '5', 10) || 5)
  for (const c of cands.slice(0, max)) {
    const ms = Math.min(SHIP_MS, left() - SAVE_RESERVE_MS); if (ms < 2000) break
    const a = await attempt(env, tk.token, withP('courier_id', c.courierId), ms)
    if (a.ok) return ok(a, c.group)
    last = a.message; refusals.push(`${c.group || c.courierId}: ${a.message}`)
    if (a.timedOut) { timedOut = true; break }
    if (accountLevel(a.message)) { console.error('[icarry] account-level failure:', a.message); break }
  }
  if (timedOut) return { success: false, message: last, timedOut: true }
  const sv = await attempt(env, tk.token, withP('save_only', '1'), Math.min(SHIP_MS, Math.max(3000, left())))
  if (sv.ok) { const r = ok(sv, ''); if (r.success) r.assign_error = refusals.join(' | ') || (cands.length ? 'no time for courier booking' : 'no serviceable courier in estimate'); return r }
  return { success: false, message: last ? `${last} (save-only also failed: ${sv.message})` : sv.message, timedOut: sv.timedOut }
}

/* ---------------- tracking (read-only; shopper-facing) ---------------- */
export type Track = { status: string; courier: string | null; location: string | null; edd: string | null; trackingUrl: string | null; details: { status: string; location: string; time: string }[] }
const trackCache = new Map<string, { t: number; v: Track | null }>()
/** Public iCarry tracking page for a shipment (documented URL shape). */
export const trackingPage = (shipmentId: unknown, awb?: unknown, base = BASE) => shipmentId ? `${base}/track-shipment?shipment_id=${encodeURIComponent(String(shipmentId))}${awb ? '&awb=' + encodeURIComponent(String(awb)) : ''}` : null
/** Live status + scans from iCarry. Cached 60 s per isolate so a refresh-happy shopper cannot burn API calls. null on any failure. */
export async function trackShipment(env: Bindings | undefined, shipmentId: string, awb?: string): Promise<Track | null> {
  const hit = trackCache.get(shipmentId); if (hit && Date.now() - hit.t < 60_000) return hit.v
  const tk = await icarryToken(env); if (!tk.token) return null
  let v: Track | null = null
  try {
    const r = await timed(`${base(env)}/api_track_shipment?api_token=${tk.token}`, { method: 'POST', headers: HEADERS, body: new URLSearchParams({ shipment_id: String(shipmentId) }) }, 8000), t = await r.text()
    if (!/<!DOCTYPE|<html/i.test(t)) {
      const j = JSON.parse(t), s = j?.data && typeof j.data === 'object' ? j.data : j
      if (s?.status) v = {
        status: String(s.status), courier: s.courier_name ? String(s.courier_name) : null, location: s.location ? String(s.location) : null, edd: s.edd ? String(s.edd) : null,
        trackingUrl: s.tracking_url ? String(s.tracking_url) : trackingPage(shipmentId, awb, base(env)),
        details: (Array.isArray(s.details) ? s.details : []).slice(-15).reverse().map((d: any) => ({ status: String(d.notes || d.status || ''), location: String(d.location || ''), time: String(d.datetime || '') })),
      }
    }
  } catch { v = null }
  if (trackCache.size > 200) trackCache.clear()
  trackCache.set(shipmentId, { t: Date.now(), v }); return v
}
