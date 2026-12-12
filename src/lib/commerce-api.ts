import type { Context } from 'hono'

export type Bindings = {
  /** HTTPS origin for the existing production commerce API; set as a Cloudflare Pages variable. */
  VYRA_COMMERCE_API_ORIGIN?: string
}
export type AppEnv = { Bindings: Bindings }

const JSON_HEADERS = { accept: 'application/json', 'content-type': 'application/json' }

/**
 * Resolve an operator-configured origin, never a URL supplied by a browser.
 * Localhost is permitted only to support an explicit local mock API in tests.
 */
export function commerceApiOrigin(c: Context<AppEnv>): string {
  const value = c.env?.VYRA_COMMERCE_API_ORIGIN
  if (!value) throw new Error('Commerce API origin is not configured.')
  const url = new URL(value)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if ((!local && url.protocol !== 'https:') || (local && !['http:', 'https:'].includes(url.protocol))) {
    throw new Error('Commerce API origin must use HTTPS')
  }
  if (url.username || url.password || url.search || url.hash || (url.pathname !== '/' && url.pathname !== '')) {
    throw new Error('Commerce API origin must be a bare origin')
  }
  return url.origin
}

async function readJson(c: Context<AppEnv>, maxBytes = 16_384): Promise<Record<string, any> | null> {
  const length = Number(c.req.header('content-length') || 0)
  if (length > maxBytes) return null
  const text = await c.req.text()
  if (new TextEncoder().encode(text).byteLength > maxBytes) return null
  try {
    const value = JSON.parse(text)
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null
  } catch {
    return null
  }
}

function responseJson(c: Context<AppEnv>, body: unknown, status = 200) {
  c.header('Cache-Control', 'no-store, max-age=0')
  c.header('X-Robots-Tag', 'noindex, nofollow')
  return c.json(body, status as any)
}

async function upstreamJson(c: Context<AppEnv>, path: string, method: 'GET' | 'POST', body?: unknown) {
  const url = new URL(path, commerceApiOrigin(c))
  const headers = new Headers(JSON_HEADERS)
  const authorization = c.req.header('authorization')
  if (authorization && /^Bearer\s+[\w.-]{1,4096}$/i.test(authorization)) headers.set('authorization', authorization)
  const init: RequestInit = { method, headers, redirect: 'manual', cache: 'no-store' }
  if (method === 'POST') init.body = JSON.stringify(body ?? {})
  const response = await fetch(url, init)
  const contentType = response.headers.get('content-type') || ''
  if (!contentType.toLowerCase().includes('application/json')) {
    return { status: response.status, json: { error: 'Commerce service returned an invalid response.' } as any }
  }
  try {
    return { status: response.status, json: await response.json() as any }
  } catch {
    return { status: 502, json: { error: 'Commerce service returned an invalid response.' } as any }
  }
}

function safeText(value: unknown, max = 180): string | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined
  return String(value).replace(/[\u0000-\u001f\u007f]/g, '').slice(0, max)
}

function safeOrder(payload: any) {
  const order = payload?.data
  if (!order || typeof order !== 'object') return {
    status: safeText(payload?.status, 32) || 'error',
    message: safeText(payload?.message, 200) || 'Order information is unavailable.',
  }
  let products: any = order.products || order.items || []
  if (typeof products === 'string') {
    try { products = JSON.parse(products) } catch { products = [] }
  }
  const items = Array.isArray(products) ? products.slice(0, 40).map((item: any) => ({
    id: safeText(item?.id ?? item?.product_id, 80),
    name: safeText(item?.name ?? item?.product_name ?? item?.title, 160),
    sku: safeText(item?.sku, 80),
    quantity: Math.max(0, Math.min(99, Number(item?.quantity ?? item?.qty) || 0)),
    price: Math.max(0, Number(item?.price ?? item?.unit_price) || 0),
  })) : []
  return {
    status: payload.status || 'success',
    data: {
      id: safeText(order.id, 80),
      order_id: safeText(order.order_id ?? order.id, 80),
      transaction_id: safeText(order.txn_id ?? order.transaction_id, 100),
      created_at: safeText(order.created_at, 40),
      status: safeText(order.status, 80),
      delivery_status: safeText(order.delivery_status, 80),
      payment_status: safeText(order.payment_status, 80),
      total: Math.max(0, Number(order.total_amount ?? order.total ?? order.amount) || 0),
      currency: 'INR',
      products: items,
      awb_code: safeText(order.awb_code, 80),
      courier_name: safeText(order.courier_name, 100),
    },
  }
}

function safeTracking(payload: any) {
  const root = payload && typeof payload === 'object' ? payload : {}
  const details = Array.isArray(root.details) ? root.details.slice(0, 50).map((item: any) => ({
    status: safeText(item?.status, 180),
    location: safeText(item?.location, 100),
    time: safeText(item?.time, 60),
  })) : []
  return {
    success: root.success ? 1 : 0,
    message: safeText(root.message, 200),
    status: safeText(root.status, 100),
    location: safeText(root.location, 100),
    edd: safeText(root.edd, 60),
    awb_code: safeText(root.awb_code, 80),
    courier_name: safeText(root.courier_name, 100),
    details,
  }
}

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/
const EMAIL = /^[^\s@]{1,64}@[^\s@.]{1,63}(?:\.[^\s@.]{1,63})+$/

export async function shiprocketStatus(c: Context<AppEnv>) {
  try {
    const r = await upstreamJson(c, '/api/shiprocket/status', 'GET')
    const source = r.json && typeof r.json === 'object' ? r.json : {}
    const data = {
      enabled: source.enabled === true,
      environment: safeText(source.environment, 40),
      scriptUrl: safeText(source.scriptUrl, 500),
      styleUrl: safeText(source.styleUrl, 500),
      cart: source.cart !== false,
      buyNow: source.buyNow !== false,
    }
    return responseJson(c, data, r.status)
  } catch {
    return responseJson(c, { enabled: false, reason: 'Commerce service is unavailable.' }, 503)
  }
}

export async function shiprocketToken(c: Context<AppEnv>) {
  const body = await readJson(c, 12_000)
  if (!body || !Array.isArray(body.items) || body.items.length < 1 || body.items.length > 40) {
    return responseJson(c, { error: 'Please review the items in your bag and try again.' }, 400)
  }
  const items = body.items.map((item: any) => ({ id: Number(item?.id), quantity: Number(item?.quantity) }))
  if (items.some((item) => !Number.isSafeInteger(item.id) || item.id < 1 || !Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 10)) {
    return responseJson(c, { error: 'One or more items could not be verified.' }, 400)
  }
  const request = {
    items,
    scope: body.scope === 'direct' ? 'direct' : 'cart',
    ...(typeof body.couponCode === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(body.couponCode)
      ? { couponCode: body.couponCode }
      : {}),
  }
  try {
    const r = await upstreamJson(c, '/api/shiprocket/token', 'POST', request)
    if (r.status < 200 || r.status >= 300) return responseJson(c, { error: 'Secure checkout could not start. Your bag is unchanged; please retry or contact support.' }, r.status)
    const token = typeof r.json?.token === 'string' && r.json.token.length <= 4096 ? r.json.token : ''
    if (!token) return responseJson(c, { error: 'Secure checkout returned an invalid session. Please retry or contact support.' }, 502)
    return responseJson(c, { token, expires_at: safeText(r.json?.expires_at, 80) }, r.status)
  } catch {
    return responseJson(c, { error: 'Secure checkout could not be reached. Your bag is unchanged; please retry or contact support.' }, 503)
  }
}

/** This endpoint performs real order finalization at the commerce service. */
export async function shiprocketFinalize(c: Context<AppEnv>) {
  const body = await readJson(c, 4_096)
  const oid = typeof body?.oid === 'string' ? body.oid.trim() : ''
  if (!SAFE_ID.test(oid)) return responseJson(c, { error: 'The checkout return could not be verified.' }, 400)
  try {
    const r = await upstreamJson(c, '/api/shiprocket/finalize', 'POST', { oid })
    if (r.status < 200 || r.status >= 300) return responseJson(c, r.json, r.status)
    const orderId = safeText(r.json?.order_id, 80)
    const email = typeof r.json?.email === 'string' ? r.json.email : ''
    let receipt: any = null
    if (orderId && EMAIL.test(email) && email.length <= 254) {
      const url = new URL('/api/orders/info', commerceApiOrigin(c))
      url.searchParams.set('order_id', orderId)
      url.searchParams.set('email', email)
      const headers = new Headers(JSON_HEADERS)
      const authorization = c.req.header('authorization')
      if (authorization && /^Bearer\s+[\w.-]{1,4096}$/i.test(authorization)) headers.set('authorization', authorization)
      const orderResponse = await fetch(url, { method: 'GET', headers, redirect: 'manual', cache: 'no-store' })
      if (orderResponse.ok) {
        const orderPayload = await orderResponse.json().catch(() => null)
        receipt = safeOrder(orderPayload)?.data || null
      }
    }
    // The production finalize response includes guest email. Keep it server-side and return only a safe receipt.
    return responseJson(c, {
      order_id: orderId,
      signed_in_order: Boolean(r.json?.signed_in_order),
      scope: r.json?.scope === 'direct' ? 'direct' : 'cart',
      order: receipt,
    }, r.status)
  } catch {
    return responseJson(c, { error: 'We could not verify the checkout yet. Please retry.' }, 503)
  }
}

export async function trackOrder(c: Context<AppEnv>) {
  const body = await readJson(c, 4_096)
  const raw = body?.shipment_id ?? body?.order_id ?? body?.tracking_id
  const identifier = typeof raw === 'string' || typeof raw === 'number' ? String(raw).trim() : ''
  if (!identifier || !/^[A-Za-z0-9_-]{1,80}$/.test(identifier)) {
    return responseJson(c, { success: 0, message: 'Enter a valid order or tracking number.' }, 400)
  }
  try {
    const r = await upstreamJson(c, '/api/shipping/track', 'POST', { shipment_id: identifier })
    return responseJson(c, safeTracking(r.json), r.status)
  } catch {
    return responseJson(c, { success: 0, message: 'Tracking is temporarily unavailable. Please try again shortly.' }, 503)
  }
}

/** Order email is accepted in a POST body and never appears in the browser URL or HTML. */
export async function orderInfo(c: Context<AppEnv>) {
  const body = await readJson(c, 4_096)
  const orderId = typeof body?.order_id === 'string' ? body.order_id.trim() : ''
  const email = typeof body?.email === 'string' ? body.email.trim() : ''
  if (!SAFE_ID.test(orderId) || !EMAIL.test(email) || email.length > 254) {
    return responseJson(c, { status: 'error', message: 'Enter the order ID and the email used at checkout.' }, 400)
  }
  try {
    const origin = commerceApiOrigin(c)
    const url = new URL('/api/orders/info', origin)
    url.searchParams.set('order_id', orderId)
    url.searchParams.set('email', email)
    const headers = new Headers(JSON_HEADERS)
    const authorization = c.req.header('authorization')
    if (authorization && /^Bearer\s+[\w.-]{1,4096}$/i.test(authorization)) headers.set('authorization', authorization)
    const response = await fetch(url, { method: 'GET', headers, redirect: 'manual', cache: 'no-store' })
    const payload = await response.json().catch(() => ({ status: 'error', message: 'Order information is unavailable.' }))
    if (!response.ok) return responseJson(c, { status: 'error', message: response.status === 403 ? 'The order ID and email do not match.' : 'Order information is unavailable.' }, response.status)
    return responseJson(c, safeOrder(payload), response.status)
  } catch {
    return responseJson(c, { status: 'error', message: 'Order information is temporarily unavailable.' }, 503)
  }
}

export async function blogs(c: Context<AppEnv>) {
  const upstream = new URL('/api/blogs', commerceApiOrigin(c))
  const allowed = ['slug', 'page', 'limit', 'category', 'sortBy', 'sortOrder']
  for (const key of allowed) {
    const value = c.req.query(key)
    if (value && value.length <= 100) upstream.searchParams.set(key, value)
  }
  try {
    const response = await fetch(upstream, { headers: { accept: 'application/json' }, redirect: 'manual', cache: 'no-store' })
    const data = await response.json().catch(() => null)
    if (!data || typeof data !== 'object') return responseJson(c, { success: false, message: 'Journal is temporarily unavailable.' }, 502)
    return responseJson(c, data, response.status)
  } catch {
    return responseJson(c, { success: false, message: 'Journal is temporarily unavailable.' }, 503)
  }
}
