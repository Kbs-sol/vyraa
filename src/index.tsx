import { Hono } from 'hono'
import { setRuntime, runtime, type Bindings } from './env'
import { robotsTxt, sitemapXml, feedXml } from './seo'
import { ReturnPage, OrderPlaced, PaymentFailed } from './pages/checkout'
import { Home } from './pages/home'
import { ProductPage, NotFound } from './pages/product'
import { Shop, CategoryPage, CategoriesPage, ConcernsPage, ConcernPage, Search, BestSellers, ReviewsPage, TrackOrder } from './pages/lists'
import { familyOfSlug, productBySlug, categoryBySlug, concernBySlug, site, type SortKey } from './lib/catalog'

const app = new Hono<{ Bindings: Bindings }>()

/* Per-request runtime config + environment safety headers */
app.use('*', async (c, next) => {
  const rt = setRuntime(c.env, new URL(c.req.url))
  await next()
  if (!rt.indexable) c.header('X-Robots-Tag', 'noindex, nofollow')
  const ct = c.res.headers.get('content-type') || ''
  if (ct.includes('text/html') && !c.res.headers.has('Cache-Control')) {
    // Server-rendered pages come from static data: cache at the edge to stay inside the free-plan CPU budget.
    const priv = /^\/(shiprocket|order-placed|payment-failed|track-order)/.test(rt.path)
    c.header('Cache-Control', priv ? 'no-store' : 'public, max-age=60, s-maxage=600, stale-while-revalidate=86400')
  }
})

/* Legacy URLs -> canonical (301), carried over from the live site's next.config.ts */
const LEGACY: Record<string, string> = {
  '/category/tools': '/category/combs-tools',
  '/product/hair-oil-500ml': '/product/hVYRA-OIL-500',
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
  if (to) return c.redirect(to, 301)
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
app.get('/shop', (c) => c.html(<Shop sort={sortOf(c.req.query('sort'))} />))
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
app.get('/reviews', (c) => c.html(<ReviewsPage tab={c.req.query('tab') === 'ba' ? 'ba' : 'stories'} />))
app.get('/testimonials', (c) => c.redirect('/reviews'))
app.get('/track-order', (c) => c.html(<TrackOrder />))

/* Content pages that stay on the live site until integration */
for (const path of ['/about', '/blogs', '/blogs/:slug', '/faqs', '/contact', '/privacy-policy', '/terms-conditions']) {
  app.get(path, (c) => {
    const rt = runtime()
    const origin = rt.legacyOrigin || site.legacyBase
    // Loop guard: once this storefront owns the legacy hostname, a redirect to it would loop forever.
    if (new URL(origin).host === rt.host) return c.html(<NotFound />, 404)
    return c.redirect(origin + c.req.path, 302)
  })
}

app.notFound((c) => c.html(<NotFound />, 404))
export default app
