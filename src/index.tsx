import { Hono } from 'hono'
import { setRuntime, runtime, type Bindings } from './env'
import { withSettings } from './lib/settings'
import { loadSocial } from './lib/social'
import { loadRatings } from './lib/ratings'
import { api } from './api'
import { llmsTxt } from './lib/llms'
import aiTxt from './data/ai.txt?raw'
import { robotsTxt, sitemapXml, feedXml } from './seo'
import { ReturnPage, OrderPlaced, PaymentFailed } from './pages/checkout'
import { Home } from './pages/home'
import { ProductPage, NotFound } from './pages/product'
import { Shop, CategoryPage, CategoriesPage, ConcernsPage, ConcernPage, Search, BestSellers, ReviewsPage, TrackOrder, WishlistPage } from './pages/lists'
import { PrivacyPolicy, Terms, ShippingPolicy, RefundPolicy, Faqs, RoutinePage, About, Contact, BlogList, BlogPost, blogBySlug } from './pages/content'
import { familyOfSlug, productBySlug, categoryBySlug, concernBySlug, site, type SortKey } from './lib/catalog'

const app = new Hono<{ Bindings: Bindings }>()

/* Per-request runtime config + environment safety headers */
app.use('*', async (c, next) => {
  if (!/^\/static\//.test(new URL(c.req.url).pathname)) { const eff = await withSettings(c.env, new URL(c.req.url).origin); if (eff && eff !== c.env) c.env = eff }
  const rt = setRuntime(c.env, new URL(c.req.url))
  if (c.req.method === 'GET' && !/^\/static\//.test(rt.path) && !/\.[a-z0-9]+$/i.test(rt.path)) { const o = new URL(c.req.url).origin; await Promise.all([loadSocial(c.env as any, o), loadRatings(c.env as any, o)]) }
  await next()
  if (!rt.indexable) c.header('X-Robots-Tag', 'noindex, nofollow')
  const ct = c.res.headers.get('content-type') || ''
  if (ct.includes('text/html') && !c.res.headers.has('Cache-Control')) {
    // Server-rendered pages come from static data: cache at the edge to stay inside the free-plan CPU budget.
    const priv = /^\/(shiprocket|order-placed|payment-failed|track-order|wishlist)/.test(rt.path)
    c.header('Cache-Control', priv ? 'no-store' : 'public, max-age=60, s-maxage=600, stale-while-revalidate=86400')
  }
})

/* Cloudflare-native commerce API (read/validate layer, no secrets) */
app.route('/api', api)

/* Legacy URLs -> canonical (301), carried over from the live site's next.config.ts */
const LEGACY: Record<string, string> = {
  '/category/tools': '/category/combs-tools',
  '/product/hair-oil-500ml': '/product/VYRA-OIL-500',
  '/product/hvyra-oil-500': '/product/VYRA-OIL-500',
  '/journal': '/blogs',
  '/signup': '/',
  '/product/hair-oil-200ml': '/product/VYRA-OIL-200',
  '/product/herbal-hair-oil': '/product/VYRA-OIL-200',
  '/product/hair-oil-200ml-combo-2': '/product/VYRA-OIL-200-COMBO',
  '/product/herbal-shampoo-200ml': '/product/VYRA-SHAMPOO-200-COMBO',
  '/product/herbal-shampoo': '/product/VYRA-SHAMPOO-500',
  '/product/neem-combs-combo': '/product/NEEM-FULL-HALF',
  '/product/standard-haircare-kit': '/product/vyra-healthy-hair-kit',
  '/product/herbal-face-hair-removal-powder': '/',
}
app.use('*', async (c, next) => {
  const to = LEGACY[c.req.path.toLowerCase().replace(/\/+$/, '')]
  if (to) {
    /* keep campaign parameters (utm_*, fbclid, gclid) so ad attribution survives the 301 */
    const q = new URL(c.req.url).search
    return c.redirect(to + (to.includes('?') ? '' : q), 301)
  }
  await next()
})

/* Machine-readable endpoints (edge cached; never empty on failure) */
app.get('/robots.txt', (c) => c.text(robotsTxt(runtime()), 200, { 'Cache-Control': 'public, max-age=300, s-maxage=3600' }))
app.get('/sitemap.xml', (c) => {
  const rt = runtime()
  if (!rt.indexable) return c.text('Not available outside production', 404)
  return c.body(sitemapXml(rt), 200, { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=900, s-maxage=3600' })
})
app.get('/feed.xml', (c) => {
  const rt = runtime()
  if (!rt.indexable) return c.text('Product feed is only published on the production site', 404)
  return c.body(feedXml(rt), 200, { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=900, s-maxage=3600' })
})

/* Checkout return / confirmation pages (data is fetched client-side from the backend) */
app.get('/shiprocket/return', (c) => c.html(<ReturnPage />))
app.get('/order-placed/:id', (c) => c.html(<OrderPlaced id={c.req.param('id')} />))
app.get('/payment-failed', (c) => c.html(<PaymentFailed />))

const sortOf = (v?: string): SortKey => (['best', 'price-asc', 'price-desc', 'rating'].includes(v || '') ? (v as SortKey) : 'featured')

app.get('/', (c) => c.html(<Home />))
app.get('/shop', (c) => { const cat = c.req.query('cat'); return c.html(<Shop sort={sortOf(c.req.query('sort'))} cat={cat && categoryBySlug(cat) ? cat : undefined} />) })
app.get('/categories', (c) => c.html(<CategoriesPage />))
app.get('/concerns', (c) => c.html(<ConcernsPage />))
app.get('/category/:slug', (c) => {
  const cat = categoryBySlug(c.req.param('slug'))
  if (!cat) return c.html(<NotFound />, 404)
  return c.html(<CategoryPage c={cat} sort={sortOf(c.req.query('sort'))} />)
})
app.get('/concern/:slug', (c) => {
  const k = concernBySlug(c.req.param('slug'))
  if (!k) return c.html(<NotFound />, 404)
  return c.html(<ConcernPage c={k} sort={sortOf(c.req.query('sort'))} />)
})
app.get('/product/:slug', (c) => {
  const slug = c.req.param('slug')
  const prod = productBySlug(slug)
  const f = prod && familyOfSlug(prod.slug)
  if (!prod || !f) return c.html(<NotFound />, 404)
  const v = f.variants.find((x) => x.slug.toLowerCase() === prod.slug.toLowerCase())!
  return c.html(<ProductPage f={f} v={v} />)
})
app.get('/search', (c) => c.html(<Search q={(c.req.query('q') || c.req.query('searchtext') || '').trim().slice(0, 80)} />))
app.get('/best-sellers', (c) => c.html(<BestSellers tab={c.req.query('tab') === 'new' ? 'new' : 'best'} />))
app.get('/new-launches', (c) => c.redirect('/best-sellers?tab=new'))
/* /testimonials is the canonical URL (the live site and its sitemap already use it, so rankings carry over); /reviews 301s to it. */
app.get('/testimonials', (c) => c.html(<ReviewsPage tab={c.req.query('tab') === 'ba' ? 'ba' : c.req.query('tab') === 'reviews' ? 'reviews' : 'stories'} />))
app.get('/reviews', (c) => { const q = new URL(c.req.url).search; return c.redirect('/testimonials' + q, 301) })
app.get('/llms.txt', (c) => c.text(llmsTxt(runtime().siteOrigin), 200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600, s-maxage=86400' }))
app.get('/ai.txt', (c) => c.text(aiTxt, 200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600, s-maxage=86400' }))
app.get('/track-order', (c) => c.html(<TrackOrder />))
app.get('/wishlist', (c) => c.html(<WishlistPage />))

/* Content + legal pages (server-rendered, static data, edge cached) */
app.get('/about', (c) => c.html(<About />))
app.get('/routine', (c) => c.html(<RoutinePage />))
app.get('/faqs', (c) => c.html(<Faqs />))
app.get('/faq', (c) => c.redirect('/faqs', 301))
app.get('/contact', (c) => c.html(<Contact />))
app.get('/contact-us', (c) => c.redirect('/contact', 301))
app.get('/privacy-policy', (c) => c.html(<PrivacyPolicy />))
app.get('/terms-conditions', (c) => c.html(<Terms />))
app.get('/terms-and-conditions', (c) => c.redirect('/terms-conditions', 301))
app.get('/shipping-policy', (c) => c.html(<ShippingPolicy />))
app.get('/refund-policy', (c) => c.html(<RefundPolicy />))
app.get('/return-policy', (c) => c.redirect('/refund-policy', 301))
app.get('/blogs', (c) => c.html(<BlogList />))
app.get('/blog', (c) => c.redirect('/blogs', 301))
app.get('/blogs/:slug', (c) => {
  const b = blogBySlug(c.req.param('slug'))
  return b ? c.html(<BlogPost b={b} />) : c.html(<NotFound />, 404)
})

app.notFound((c) => c.html(<NotFound />, 404))
export default app
