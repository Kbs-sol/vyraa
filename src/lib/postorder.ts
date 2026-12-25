/**
 * Everything that happens AFTER a new order row is saved, in ONE Worker invocation (ctx.waitUntil), never blocking the shopper:
 *   1. stock + audit RPCs                         (apply_order_stock, log_order_event)
 *   2. instant WhatsApp order confirmation        (parallel with 3)
 *   3. iCarry shipment booking                    (lock RPC -> book -> update the order row)
 * The order is saved first with delivery_status 'Pending Sync'. It only changes when iCarry answers:
 *   Booked | Unassigned          booked / saved to iCarry (tracking_id, shipment_id, awb_code, courier_name, label_url set)
 *   Staging: shipment skipped    preview/staging without STAGING_ALLOW_FULFILMENT
 *   Sync Failed: <reason> (check iCarry)   timeout: iCarry may have created it, so nothing re-books automatically
 *   (unchanged 'Pending Sync')   any other failure -> the Vercel safety-net cron retries it
 * Every step is idempotent across runtimes (shipment_id guard + DB lock + message_queue dedupe_key), so the Vercel retry
 * sweep, a webhook retry or the redirect finalize can never double-book or double-message.
 */
import type { Bindings } from '../env'
import { bookShipment, icarryConfigured, liveFulfilmentAllowed } from './icarry'
import { sendOrderPlaced } from './waba'
import { patch, rest, select, type Db } from './supa'

type Row = Record<string, any>
const rpc = (db: Db, fn: string, args: Record<string, unknown>) => rest(db, 'POST', 'rpc/' + fn, args)
const logEvent = (db: Db, id: number, type: string, payload: Row = {}, source = 'edge') =>
  rpc(db, 'log_order_event', { p_order_id: Number(id), p_type: type, p_from: null, p_to: null, p_source: source, p_payload: payload }).catch(() => null)

export async function bookAndRecord(env: Bindings | undefined, db: Db, order: Row): Promise<string> {
  if (order.shipment_id) return 'skipped:already_synced'
  if (!icarryConfigured(env)) return 'skipped:icarry_not_configured'
  const live = await select<Row>(db, 'orders', `select=shipment_id&id=eq.${order.id}&limit=1`)
  if (live.data?.[0]?.shipment_id) return 'skipped:already_synced'
  if (!liveFulfilmentAllowed(env)) {
    await patch(db, 'orders', `id=eq.${order.id}`, { delivery_status: 'Staging: shipment skipped' })
    await logEvent(db, order.id, 'shipment_skipped_staging', {}, 'fulfilment')
    return 'skipped:staging'
  }
  const lock = await rpc(db, 'claim_shipment_booking', { p_order_id: Number(order.id), p_ttl_seconds: 90 })
  if (lock.ok && lock.data !== true) return 'skipped:locked' /* migration missing (lock.ok false) fails OPEN, like the admin */
  try {
    const r = await bookShipment(env, order)
    if (r.success) {
      await patch(db, 'orders', `id=eq.${order.id}`, { tracking_id: r.trackingId, shipment_id: r.shipment_id || null, awb_code: r.awb_code || null, courier_name: r.courier_name || null, label_url: r.label_url || null, delivery_status: r.delivery_status || 'Unassigned' })
      await logEvent(db, order.id, 'shipment_created', { shipment_id: r.shipment_id, awb: r.awb_code || null, courier: r.courier_name || null, assign_error: r.assign_error || null }, 'fulfilment')
      return 'booked:' + r.delivery_status
    }
    await logEvent(db, order.id, 'shipment_failed', { message: r.message, timedOut: !!r.timedOut }, 'fulfilment')
    if (r.timedOut) await patch(db, 'orders', `id=eq.${order.id}`, { delivery_status: `Sync Failed: ${r.message} (check iCarry before retrying)`.slice(0, 200) })
    return 'failed:' + r.message
  } finally { await rpc(db, 'release_shipment_booking', { p_order_id: Number(order.id) }).catch(() => null) }
}

/** Runs the whole post-order pipeline. Never throws. Returns per-step outcomes (used by tests + logs). */
export async function postOrder(env: Bindings | undefined, db: Db, order: Row, extra: { coupon?: () => Promise<void>; capi?: () => Promise<void> } = {}): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  const step = async (k: string, f: () => Promise<unknown>) => { try { const v = await f(); out[k] = typeof v === 'string' ? v : 'ok' } catch (e) { out[k] = 'error:' + (e as Error).message; console.warn(`[postorder] ${k}:`, (e as Error).message) } }
  await step('stock', async () => { await logEvent(db, order.id, 'payment_verified', { source: 'shiprocket', txn: order.txn_id }, 'shiprocket'); const r = await rpc(db, 'apply_order_stock', { p_order_id: Number(order.id) }); return r.ok ? 'ok' : 'rpc_unavailable:' + r.error })
  if (extra.coupon) await step('coupon', extra.coupon)
  await Promise.all([
    step('whatsapp', () => sendOrderPlaced(env, db, order)),
    step('capi', async () => { await extra.capi?.() }),
    step('icarry', () => bookAndRecord(env, db, order)),
  ])
  console.log('[postorder]', order.order_id, JSON.stringify(out))
  return out
}
