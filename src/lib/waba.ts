/**
 * Instant transactional WhatsApp (Meta WABA Cloud API) from the Cloudflare edge: ORDER_PLACED only.
 *
 * Shares the Vercel admin's tables and keys so the two runtimes can never double-send:
 *   message_queue.dedupe_key = 'ORDER_PLACED:<orders.id>' (UNIQUE)  -> whoever inserts first owns the send.
 * On a failed send the row is left as `failed_retry` with `next_retry_at`; the admin's retry cron re-sends it.
 * Everything is best-effort and never throws: a WhatsApp problem must never touch the order.
 */
import type { Bindings } from '../env'
import { insert, patch, select, type Db } from './supa'

const GRAPH = 'https://graph.facebook.com'
const clean = (v?: string) => (v || '').trim().replace(/^["']|["']$/g, '')
const tail10 = (v: unknown) => String(v ?? '').replace(/\D/g, '').slice(-10)

/** 10-digit Indian mobile -> '91XXXXXXXXXX' (WhatsApp format), or null when it is not plausible. */
export function waPhone(raw: unknown): string | null {
  const d = String(raw ?? '').replace(/\D/g, '')
  const t = d.length >= 10 ? d.slice(-10) : ''
  return /^[6-9]\d{9}$/.test(t) ? '91' + t : null
}
export const trackMode = (env?: Bindings): 'awb' | 'storefront' => (clean(env?.WHATSAPP_TRACK_BUTTON_MODE).toLowerCase() === 'storefront' ? 'storefront' : 'awb')
export const wabaEnabled = (env?: Bindings) => clean(env?.WHATSAPP_ENABLED).toLowerCase() === 'true' && !!clean(env?.WHATSAPP_PHONE_NUMBER_ID) && !!clean(env?.WHATSAPP_ACCESS_TOKEN)
/** staging may only message numbers in WHATSAPP_TEST_ALLOWLIST; production has no restriction. */
export function recipientAllowed(env: Bindings | undefined, phone: string) {
  if ((env?.APP_ENV || '').trim().toLowerCase() === 'production') return true
  const list = (env?.WHATSAPP_TEST_ALLOWLIST || '').split(',').map(tail10).filter(Boolean)
  return list.length > 0 && list.includes(tail10(phone))
}

type Sent = { ok: true; id: string; raw: unknown } | { ok: false; error: string; code?: number }
async function sendTemplate(env: Bindings, to: string, name: string, body: Array<string | number>, button: string[]): Promise<Sent> {
  const gb = /^http:\/\/(127\.0\.0\.1|localhost):\d+/.test(env.WHATSAPP_GRAPH_BASE || '') ? env.WHATSAPP_GRAPH_BASE!.replace(/\/$/, '') : GRAPH /* local mock only */
  const url = `${gb}/v19.0/${clean(env.WHATSAPP_PHONE_NUMBER_ID)}/messages`, token = clean(env.WHATSAPP_ACCESS_TOKEN).replace(/^Bearer\s+/i, '')
  const primary = clean(env.WHATSAPP_TEMPLATE_LANGUAGE) || 'en'
  const langs = [primary, ...['en', 'en_US', 'en_GB'].filter((l) => l !== primary)]
  const components: unknown[] = []
  if (body.length) components.push({ type: 'body', parameters: body.map((v) => ({ type: 'text', text: String(v ?? '').trim() || '-' })) })
  if (button.length) components.push({ type: 'button', sub_type: 'url', index: '0', parameters: button.map((v) => ({ type: 'text', text: String(v ?? '').trim() || '-' })) })
  let err = 'unknown WhatsApp error', code: number | undefined
  for (let i = 0; i < langs.length; i++) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 10_000)
    try {
      const r = await fetch(url, { method: 'POST', signal: ctl.signal, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'template', template: { name, language: { code: langs[i] }, components } }) })
      const j: any = await r.json().catch(() => ({}))
      if (r.ok && !j?.error && j?.messages?.[0]?.id) return { ok: true, id: String(j.messages[0].id), raw: j }
      err = String(j?.error?.message || `HTTP ${r.status}`); code = Number(j?.error?.code) || undefined
      if (code !== 132001) break /* only "template missing in this language" is worth another language */
    } catch (e) { err = (e as Error).name === 'AbortError' ? 'timeout' : (e as Error).message; break } finally { clearTimeout(t) }
  }
  return { ok: false, error: err.slice(0, 500), code }
}

const shipOf = (o: Record<string, any>): Record<string, any> => (typeof o.shipping_data === 'string' ? (() => { try { return JSON.parse(o.shipping_data) } catch { return {} } })() : o.shipping_data) || {}

/** Instant order confirmation. Returns a short outcome string for logs/tests. */
export async function sendOrderPlaced(env: Bindings | undefined, db: Db, order: Record<string, any>): Promise<string> {
  try {
    if (!env || !order?.id) return 'skipped:no_order'
    if (/^(0|false|no|off)$/i.test((env.WHATSAPP_SEND_ORDER_PLACED || '').trim())) return 'skipped:feature_off'
    if (!wabaEnabled(env)) return 'skipped:disabled'
    const s = shipOf(order), to = waPhone(s.phone ?? s.mobile)
    if (!to) return 'skipped:invalid_phone'
    if (!recipientAllowed(env, to)) return 'skipped:staging_allowlist'

    const dedupe = `ORDER_PLACED:${order.id}`
    const have = await select<any>(db, 'message_queue', `select=id,status&dedupe_key=eq.${encodeURIComponent(dedupe)}&limit=1`)
    if (have.ok && have.data?.[0]) return 'skipped:already_queued(' + have.data[0].status + ')'

    const name = String(s.fullName || s.name || '').trim() || to
    /* Only a REAL courier AWB counts. tracking_id can hold the iCarry shipment id for "save-only" parcels - never use that as an AWB. */
    const awb = String(order.awb_code || '').trim()
    const mode = trackMode(env), ref = String(order.order_id || `ORD-${order.id}`).trim()
    /* The approved template's URL button has a FIXED base URL (Meta). Two supported setups:
     *   awb        base = https://www.icarry.in/track-shipment?awb=   -> only valid with a real AWB, so we wait for one (never "?awb=Pending")
     *   storefront base = https://www.vyraherbals.com/track-order?id= -> suffix is the order id, valid immediately, AWB or not */
    if (mode === 'awb' && !awb) return 'deferred:no_awb'
    const template = clean(env.WHATSAPP_TEMPLATE_ORDER_PLACED) || 'order_placed'
    const params = [name, (Number(order.total_amount) || 0).toFixed(2), awb || 'Pending']
    const button = [mode === 'storefront' ? ref : awb]
    const now = new Date().toISOString()
    const message = { order_id: order.id, customer_phone: to, message_type: 'ORDER_PLACED', provider: 'whatsapp', template_name: template, parameters: params, button_parameters: button, dedupe_key: dedupe }
    const q = await insert<any>(db, 'message_queue', [{ order_id: order.id, customer_phone: to, message_type: 'ORDER_PLACED', status: 'pending', provider: 'whatsapp', template_name: template, parameters: params, attempts: 0, max_attempts: 7, scheduled_for: now, payload: message, dedupe_key: dedupe }])
    if (!q.ok) return /duplicate|unique|23505/i.test(`${q.code} ${q.error}`) ? 'skipped:raced' : 'failed:queue_insert ' + q.error
    const row = q.data?.[0]

    const r = await sendTemplate(env, to, template, params, button)
    if (r.ok) {
      if (row?.id) await patch(db, 'message_queue', `id=eq.${row.id}`, { status: 'sent', processed_at: new Date().toISOString() })
      await insert(db, 'whatsapp_messages', [{ order_id: order.id, customer_phone: to, message_type: 'ORDER_PLACED', message_id: r.id, status: 'sent', provider: 'whatsapp', template_name: template, parameters: params, attempts: 1, metadata: r.raw, sent_at: new Date().toISOString() }])
      return 'sent'
    }
    // the admin's retry cron picks failed_retry rows up (backoff 2 min)
    if (row?.id) await patch(db, 'message_queue', `id=eq.${row.id}`, { status: 'failed_retry', attempts: 1, next_retry_at: new Date(Date.now() + 120_000).toISOString(), last_error: r.error })
    await insert(db, 'whatsapp_messages', [{ order_id: order.id, customer_phone: to, message_type: 'ORDER_PLACED', status: 'failed_retry', provider: 'whatsapp', template_name: template, parameters: params, attempts: 1, last_error: r.error, last_error_at: new Date().toISOString() }])
    return 'failed:' + r.error
  } catch (e) { return 'failed:' + (e as Error).message }
}
