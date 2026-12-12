import { Hono } from 'hono'
import { Home } from './pages/home'
import { ProductPage, NotFound } from './pages/product'
import { Shop, CategoryPage, CategoriesPage, ConcernsPage, ConcernPage, Search, BestSellers, ReviewsPage, TrackOrder } from './pages/lists'
import { CartPage, ShiprocketReturnPage, OrderPlacedPage, PaymentFailedPage, TransactionPage, AccountHandoffPage, AboutPage, FaqPage, ContactPage, PrivacyPage, TermsPage, BlogIndexPage, BlogDetailPage, type BlogRecord } from './pages/commerce'
import { AppEnv, blogs as blogsProxy, commerceApiOrigin, orderInfo, shiprocketFinalize, shiprocketStatus, shiprocketToken, trackOrder as trackOrderProxy } from './lib/commerce-api'
import { familyOfSlug, productBySlug, products, categoryBySlug, concernBySlug, site, categories, type SortKey } from './lib/catalog'
import blogSnapshot from './data/blogs.json'

const app = new Hono<AppEnv>()
const CANONICAL_HOST = 'www.vyraherbals.com'
const CANONICAL_ORIGIN = `https://${CANONICAL_HOST}`
const posts = blogSnapshot as BlogRecord[]

const sortOf = (v?: string): SortKey => (['best', 'price-asc', 'price-desc', 'rating'].includes(v || '') ? (v as SortKey) : 'featured')
const xmlEscape = (value: string) => value.replace(/[<>&"']/g, (ch) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[ch]!)
const isLocalHost = (host: string) => /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host)
const privatePrefixes = ['/cart', '/checkout', '/shiprocket/return', '/order-placed', '/payment-failed', '/transaction', '/login', '/signup', '/profile', '/orders', '/wishlist', '/track-order', '/search']
const shouldNoindex = (path: string, hasQuery: boolean) => hasQuery || privatePrefixes.some((prefix) => path === prefix || path.startsWith(prefix + '/'))
const csp = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'self'",
  "form-action 'self' https://pay.easebuzz.in https://testpay.easebuzz.in https://*.razorpay.com https://*.cashfree.com https://*.billdesk.com",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://checkout-ui.shiprocket.com https://sr-cdn.shiprocket.in https://fastrr-boost-ui.pickrr.com https://www.googletagmanager.com https://www.google-analytics.com https://*.google-analytics.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://fonts.gstatic.com https://checkout-ui.shiprocket.com https://fastrr-boost-ui.pickrr.com https://customcheckoutfastrr.netlify.app",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https://fonts.gstatic.com",
  "connect-src 'self' https://www.vyraherbals.com https://*.supabase.co https://checkout-api.shiprocket.com https://fastrr-boost-ui.pickrr.com https://events.pickrr.com https://uptime2.fastrr.com https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://stats.g.doubleclick.net",
  "frame-src 'self' https://*.shiprocket.com https://*.shiprocket.in https://*.pickrr.com https://pay.easebuzz.in https://testpay.easebuzz.in https://*.razorpay.com https://*.cashfree.com https://*.billdesk.com https://customcheckoutfastrr.netlify.app https://www.youtube-nocookie.com https://drive.google.com",
  "worker-src 'self' blob:",
  'upgrade-insecure-requests',
].join('; ')

// HTML SEO tags and response security policy are derived from the incoming host.
// Only the canonical www host is indexable; Pages previews and local builds stay noindex.
app.use('*', async (c, next) => {
  const url = new URL(c.req.url)
  const host = (c.req.header('host') || url.host).toLowerCase().split(':')[0]
  if (host === 'vyraherbals.com') return c.redirect(`https://${CANONICAL_HOST}${url.pathname}${url.search}`, 301)

  await next()
  const original = c.res
  const headers = new Headers(original.headers)
  headers.set('X-Content-Type-Options', 'nosniff')
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  headers.set('X-Frame-Options', 'SAMEORIGIN')
  headers.set('Permissions-Policy', 'payment=*, camera=(), microphone=(), geolocation=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()')
  headers.set('Content-Security-Policy', csp)
  if (host === CANONICAL_HOST) headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')

  const preview = host.endsWith('.pages.dev') || isLocalHost(host) || host !== CANONICAL_HOST
  const privatePage = shouldNoindex(url.pathname, url.search.length > 0)
  const noindex = preview || privatePage || original.status >= 400
  const robots = noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large'
  headers.set('X-Robots-Tag', noindex ? 'noindex, nofollow' : 'index, follow')

  if ((headers.get('content-type') || '').includes('text/html')) {
    const canonical = `${CANONICAL_ORIGIN}${url.pathname}`
    const safeCanonical = canonical.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
    let body = await original.text()
    body = body.replace('__VYRA_ROBOTS__', robots).replaceAll('__VYRA_CANONICAL__', safeCanonical)
    c.res = new Response(body, { status: original.status, statusText: original.statusText, headers })
  } else {
    c.res = new Response(original.body, { status: original.status, statusText: original.statusText, headers })
  }
})

/* Same-origin commerce API proxy. Exact paths/methods are allowlisted. */
app.get('/api/shiprocket/status', shiprocketStatus)
app.post('/api/shiprocket/token', shiprocketToken)
app.post('/api/shiprocket/finalize', shiprocketFinalize)
app.post('/api/shipping/track', trackOrderProxy)
app.post('/api/orders/info', orderInfo)
app.get('/api/blogs', blogsProxy)

app.get('/robots.txt', (c) => {
  const host = (c.req.header('host') || '').toLowerCase().split(':')[0]
  c.header('Content-Type', 'text/plain; charset=utf-8')
  c.header('Cache-Control', 'public, max-age=300')
  if (host !== CANONICAL_HOST) return c.text('User-agent: *\nDisallow: /\n')
  return c.text(`User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /cart\nDisallow: /checkout\nDisallow: /login\nDisallow: /signup\nDisallow: /profile\nDisallow: /orders\nDisallow: /wishlist\nDisallow: /track-order\nDisallow: /shiprocket/return\nDisallow: /order-placed\nDisallow: /payment-failed\nDisallow: /transaction\nDisallow: /search\nSitemap: ${CANONICAL_ORIGIN}/sitemap.xml\n`)
})

app.get('/sitemap.xml', (c) => {
  const host = (c.req.header('host') || '').toLowerCase().split(':')[0]
  c.header('Content-Type', 'application/xml; charset=utf-8')
  c.header('Cache-Control', 'public, max-age=900, stale-while-revalidate=3600')
  const origin = CANONICAL_ORIGIN
  const paths = new Set<string>([
    '/', '/shop', '/categories', '/concerns', '/best-sellers', '/reviews', '/about', '/blogs', '/faqs', '/contact', '/privacy-policy', '/terms-conditions',
    ...categories.map((item) => `/category/${item.slug}`),
    ...products.map((item) => `/product/${item.slug}`),
    ...posts.map((post) => `/blogs/${encodeURIComponent(post.handle)}`),
  ])
  const urls = host === CANONICAL_HOST ? Array.from(paths).map((path) => `  <url><loc>${xmlEscape(origin + path)}</loc></url>`).join('\n') : ''
  return c.text(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`, 200, { 'Content-Type': 'application/xml; charset=utf-8' })
})

app.get('/', (c) => c.html(<Home />))
app.get('/shop', (c) => c.html(<Shop sort={sortOf(c.req.query('sort'))} />))
app.get('/categories', (c) => c.html(<CategoriesPage />))
app.get('/concerns', (c) => c.html(<ConcernsPage />))
app.get('/hair-oil', (c) => c.redirect('/category/hair-oil', 301))
app.get('/category/:slug', (c) => {
  const requested = c.req.param('slug')
  const cat = categoryBySlug(requested)
  if (!cat) return c.html(<NotFound />, 404)
  if (requested.toLowerCase() !== cat.slug) return c.redirect(`/category/${cat.slug}`, 301)
  return c.html(<CategoryPage c={cat} sort={sortOf(c.req.query('sort'))} />)
})
app.get('/concern/:slug', (c) => {
  const requested = c.req.param('slug')
  const k = concernBySlug(requested)
  if (!k) return c.html(<NotFound />, 404)
  if (requested.toLowerCase() !== k.slug) return c.redirect(`/concern/${k.slug}`, 301)
  return c.html(<ConcernPage c={k} sort={sortOf(c.req.query('sort'))} />)
})
app.get('/product/:slug', (c) => {
  const slug = c.req.param('slug')
  const legacyProducts: Record<string, string> = {
    'vyra-100-natural-handmade-hair-oil-100ml': 'VYRA-OIL-100',
    'vyra-chemical-free-herbal-shampoo-200ml': 'VYRA-SHAMPOO-200',
    'vyra-pure-neem-wood-wide-tooth-comb': 'NEEM-FULL',
  }
  const replacement = legacyProducts[slug.toLowerCase()]
  if (replacement) return c.redirect(`/product/${replacement}`, 301)
  const prod = productBySlug(slug)
  const f = prod && familyOfSlug(prod.slug)
  if (!prod || !f) return c.html(<NotFound />, 404)
  const v = f.variants.find((x) => x.slug.toLowerCase() === prod.slug.toLowerCase())!
  return c.html(<ProductPage f={f} v={v} />)
})
app.get('/product.html', (c) => c.redirect('/shop', 301))
app.get('/search', (c) => c.html(<Search q={(c.req.query('q') || c.req.query('searchtext') || '').trim().slice(0, 80)} />))
app.get('/best-sellers', (c) => c.html(<BestSellers tab={c.req.query('tab') === 'new' ? 'new' : 'best'} />))
app.get('/new-launches', (c) => c.redirect('/best-sellers?tab=new', 301))
app.get('/reviews', (c) => c.html(<ReviewsPage tab={c.req.query('tab') === 'ba' ? 'ba' : 'stories'} />))
app.get('/testimonials', (c) => c.redirect('/reviews', 301))
app.get('/track-order', (c) => c.html(<TrackOrder />))
app.get('/cart', (c) => c.html(<CartPage />))
app.get('/checkout', (c) => c.html(<CartPage checkoutIntent />))
app.get('/shiprocket/return', (c) => c.html(<ShiprocketReturnPage />))
app.get('/order-placed/:id', (c) => {
  const id = c.req.param('id')
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(id)) return c.html(<NotFound />, 404)
  return c.html(<OrderPlacedPage id={id} />)
})
app.get('/payment-failed', (c) => c.html(<PaymentFailedPage />))
app.get('/transaction/:status', (c) => c.html(<TransactionPage status={c.req.param('status').slice(0, 60)} />))
for (const path of ['/login', '/signup', '/profile', '/orders', '/wishlist']) {
  app.get(path, (c) => c.html(<AccountHandoffPage path={path} host={(c.req.header('host') || '').toLowerCase().split(':')[0]} />))
}

app.get('/about', (c) => c.html(<AboutPage />))
app.get('/faqs', (c) => c.html(<FaqPage />))
app.get('/contact', (c) => c.html(<ContactPage />))
app.get('/privacy-policy', (c) => c.html(<PrivacyPage />))
app.get('/terms-conditions', (c) => c.html(<TermsPage />))
app.get('/blogs', (c) => c.html(<BlogIndexPage posts={posts} />))
app.get('/blogs/:slug', (c) => {
  const slug = c.req.param('slug').toLowerCase()
  const post = posts.find((item) => item.handle.toLowerCase() === slug)
  return post ? c.html(<BlogDetailPage post={post} />) : c.html(<NotFound />, 404)
})

/* Permanent legacy mappings preserve known production entry paths. */
app.get('/collections/:slug', (c) => c.redirect(`/category/${encodeURIComponent(c.req.param('slug').toLowerCase())}`, 301))
app.get('/blog/:slug', (c) => c.redirect(`/blogs/${encodeURIComponent(c.req.param('slug'))}`, 301))
app.get('/store', (c) => c.redirect('/shop', 301))
app.get('/shop-all', (c) => c.redirect('/shop', 301))
app.get('/new-arrivals', (c) => c.redirect('/best-sellers?tab=new', 301))

app.notFound((c) => c.html(<NotFound />, 404))
export default app
