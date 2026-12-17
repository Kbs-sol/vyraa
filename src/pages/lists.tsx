import { runtime } from '../env'
import { Layout, Icon, ProductCard, Crumbs, SectionHead, Marquee, RitualBanner, countIn } from '../components'
import {
  categories, concerns, families, ratingTotals, bestSellers, newLaunches, sortFamilies, searchFamilies, beforeAfter, testimonials, reviews, site, familyOfSlug,
  type Family, type SortKey, type Category, type Concern, inr, productsIn,
} from '../lib/catalog'

const listLd = (name: string, path: string, crumbs: [string, string][], list: Family[]) => {
  const o = runtime().siteOrigin
  return [
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [['Home', '/'], ...crumbs].map(([n, u], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: o + u })) },
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name, url: o + path, mainEntity: { '@type': 'ItemList', numberOfItems: list.length, itemListElement: list.map((f, i) => ({ '@type': 'ListItem', position: i + 1, url: o + '/product/' + f.def.slug, name: f.title })) } },
  ]
}

const SORTS: [SortKey, string][] = [['featured', 'Featured'], ['best', 'Best selling'], ['price-asc', 'Price: low to high'], ['price-desc', 'Price: high to low'], ['rating', 'Top rated']]
const Sort = ({ cur }: { cur: SortKey }) => (
  <select class="select" data-sort aria-label="Sort products">
    {SORTS.map(([k, l]) => (<option value={k} selected={k === cur}>{l}</option>))}
  </select>
)
const Chips = ({ cur }: { cur?: string }) => (
  <div class="chips">
    <a class={`chip-btn${!cur ? ' is-on' : ''}`} href="/shop">All</a>
    {categories.map((c) => (<a class={`chip-btn${cur === c.slug ? ' is-on' : ''}`} href={`/category/${c.slug}`}>{c.name}</a>))}
  </div>
)
const Grid = ({ list }: { list: Family[] }) =>
  list.length ? <div class="grid-products">{list.map((f, i) => (<ProductCard f={f} eager={i < 4} />))}</div> : (
    <div class="empty"><p>No products found.</p><a class="btn btn--sm" href="/shop">Browse everything</a></div>
  )

export const Shop = ({ sort }: { sort: SortKey }) => (
  <Layout title="Shop the collection | Vyra Herbals" active="shop">
    <div class="wrap">
      <header class="page-head">
        <Crumbs items={[{ href: '/', label: 'Home' }, { label: 'Shop' }]} />
        <h1 class="h2">Shop the collection</h1>
        <p class="section__sub">{families.length} herbal products, hand-blended in Telangana, India. Free shipping across India.</p>
      </header>
      <Chips />
      <div class="toolbar"><span>{families.length} products</span><Sort cur={sort} /></div>
      <Grid list={sortFamilies(families, sort)} />
      <RitualBanner />
    </div>
  </Layout>
)

export const CategoryPage = ({ c, sort }: { c: Category; sort: SortKey }) => {
  const list = families.filter((f) => f.category === c.slug)
  return (
    <Layout title={`${c.name} | Vyra Herbals`} desc={c.blurb} active="categories" canonicalPath={`/category/${c.slug}`} ld={listLd(c.name, `/category/${c.slug}`, [['Categories', '/categories'], [c.name, `/category/${c.slug}`]], list)}>
      <div class="wrap">
        <header class="page-head">
          <Crumbs items={[{ href: '/', label: 'Home' }, { href: '/categories', label: 'Categories' }, { label: c.name }]} />
          <h1 class="h2">{c.name}</h1>
          <p class="section__sub">{c.blurb}</p>
        </header>
        <Chips cur={c.slug} />
        <div class="toolbar"><span>{list.length} {list.length === 1 ? 'product' : 'products'}</span><Sort cur={sort} /></div>
        <Grid list={sortFamilies(list, sort)} />
        <RitualBanner />
      </div>
    </Layout>
  )
}

export const CategoriesPage = () => (
  <Layout title="Shop by Category | Vyra Herbals" desc="Browse Vyra Herbals by category: hair oil, shampoo, combos, kits, masks and herbs, combs and tools. Prices, sizes and what each one is for." active="categories" canonicalPath="/categories" ld={listLd('Shop by category', '/categories', [['Categories', '/categories']], [])}>
    <div class="wrap">
      <header class="page-head">
        <Crumbs items={[{ href: '/', label: 'Home' }, { label: 'Categories' }]} />
        <h1 class="h2">Shop by category</h1>
        <p class="section__sub">Six ways to build your routine. Pick a category to see every size and pack.</p>
      </header>
      <div class="catgrid">
        {categories.map((c) => {
          const list = productsIn(c.slug)
          const min = Math.min(...list.map((f) => f.minPrice))
          return (
            <a class="catcard" href={`/category/${c.slug}`}>
              <img class="catcard__img" src={c.image} alt={`${c.name} by Vyra Herbals`} loading="lazy" width="400" height="300" />
              <span class="catcard__body">
                <h2>{c.name}</h2>
                <p>{c.blurb}</p>
                <span class="catcard__meta"><span>{list.length} {list.length === 1 ? 'product' : 'products'} &middot; from {inr(min)}</span><Icon n="arrow" /></span>
              </span>
            </a>
          )
        })}
      </div>
    </div>
  </Layout>
)

const EMOJI: Record<string, string> = { 'hair-fall': '\u{1F33F}', 'hair-growth': '\u2728', dandruff: '\u2744\uFE0F', 'dry-damage': '\u{1F4A7}' }
const ConcernTile = ({ c }: { c: Concern }) => (
  <a class="concern" href={`/concern/${c.slug}`}>
    <img src={c.image} alt="" width="360" height="400" loading="lazy" />
    <span class="concern__emoji" aria-hidden="true">{EMOJI[c.slug]}</span>
    <span class="concern__foot"><span class="concern__name">{c.lines[0]}{c.lines[1] ? <><br />{c.lines[1]}</> : null}</span><span class="concern__go"><Icon n="arrow" /></span></span>
  </a>
)

export const ConcernsPage = () => (
  <Layout title="Shop by concern | Vyra Herbals" active="categories">
    <div class="wrap">
      <header class="page-head"><Crumbs items={[{ href: '/', label: 'Home' }, { label: 'Concerns' }]} /><h1 class="h2">Shop by concern</h1></header>
      <div class="concerns__grid">{concerns.map((c) => <ConcernTile c={c} />)}</div>
    </div>
  </Layout>
)

export const ConcernPage = ({ c, sort }: { c: Concern; sort: SortKey }) => {
  const list = c.families.map((id) => families.find((f) => f.id === id)!).filter(Boolean)
  return (
    <Layout title={`${c.name} care | Vyra Herbals`} desc={c.intro} active="categories" canonicalPath={`/concern/${c.slug}`} ld={listLd(c.name, `/concern/${c.slug}`, [['Concerns', '/concerns'], [c.name, `/concern/${c.slug}`]], list)}>
      <div class="wrap">
        <header class="page-head">
          <Crumbs items={[{ href: '/', label: 'Home' }, { href: '/concerns', label: 'Concerns' }, { label: c.name }]} />
          <h1 class="h2">{c.name}</h1>
          <p class="section__sub">{c.intro}</p>
        </header>
        <div class="tip"><b>How to use</b><span>{c.tip}</span></div>
        <div class="chips">
          {concerns.map((x) => (<a class={`chip-btn${x.slug === c.slug ? ' is-on' : ''}`} href={`/concern/${x.slug}`}>{x.name}</a>))}
        </div>
        <div class="toolbar"><span>{list.length} products</span><Sort cur={sort} /></div>
        <Grid list={sortFamilies(list, sort)} />
      </div>
    </Layout>
  )
}

export const Search = ({ q }: { q: string }) => {
  const list = q ? searchFamilies(q) : []
  return (
    <Layout title={`Search${q ? `: ${q}` : ''} | Vyra Herbals`} active="shop" q={q}>
      <div class="wrap">
        <header class="page-head"><h1 class="h2">{q ? `Results for \u201C${q}\u201D` : 'Search'}</h1><p class="section__sub">{q ? `${list.length} ${list.length === 1 ? 'product' : 'products'} found` : 'Type a product, ingredient or concern above.'}</p></header>
        {q && <Grid list={list} />}
        {(!q || !list.length) && (
          <>
            <h2 class="h2" style="margin:24px 0 14px">Popular right now</h2>
            <Grid list={bestSellers().slice(0, 4)} />
          </>
        )}
      </div>
    </Layout>
  )
}

export const BestSellers = ({ tab }: { tab: 'best' | 'new' }) => (
  <Layout title="Best sellers and new launches | Vyra Herbals" active="best">
    <div class="wrap">
      <header class="page-head"><Crumbs items={[{ href: '/', label: 'Home' }, { label: 'Best sellers' }]} /><h1 class="h2">Best sellers and new launches</h1></header>
      <div class="tabs" data-tabs style="margin:10px 0 18px">
        <button type="button" class={tab === 'best' ? 'is-on' : ''} data-tab="best">Best sellers</button>
        <button type="button" class={tab === 'new' ? 'is-on' : ''} data-tab="new">New launches</button>
      </div>
      <div data-panel="best" hidden={tab !== 'best'}><Grid list={bestSellers().slice(0, 8)} /></div>
      <div data-panel="new" hidden={tab !== 'new'}><Grid list={newLaunches()} /></div>
    </div>
  </Layout>
)

export const ReviewsPage = ({ tab }: { tab: 'stories' | 'ba' | 'reviews' }) => {
  const tot = ratingTotals(), avg = tot.avg
  const famOf = (slug: string) => familyOfSlug(slug)
  const withFam = [...reviews]
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .map((r) => ({ r, f: famOf(r.slug) }))
  const famList = families.filter((f) => withFam.some((x) => x.f?.id === f.id))
  return (
    <Layout
      title="Customer Reviews & Testimonials | Vyra Herbals"
      desc={`Read ${tot.count} verified product reviews and ${testimonials.length} customer testimonials for Vyra Herbals herbal hair care, plus real before and after photos.`}
      active="reviews"
      canonicalPath="/testimonials"
    >
      <div class="wrap">
        <header class="page-head"><Crumbs items={[{ href: '/', label: 'Home' }, { label: 'Customer reviews' }]} /><h1 class="h2">Customer reviews &amp; testimonials</h1><p class="section__sub">{avg > 0 && <>Rated <b>{avg.toFixed(1)}/5</b> across {tot.count} product reviews. </>}Plus {testimonials.length} testimonials from customers across India.</p></header>
        <div class="tabs" data-tabs style="margin:10px 0 18px">
          <button type="button" class={tab === 'stories' ? 'is-on' : ''} data-tab="stories">Testimonials</button>
          <button type="button" class={tab === 'reviews' ? 'is-on' : ''} data-tab="reviews">Product reviews</button>
          <button type="button" class={tab === 'ba' ? 'is-on' : ''} data-tab="ba">Before &amp; after</button>
        </div>
        <div data-panel="stories" hidden={tab !== 'stories'}>
          {site.testimonialShots.length > 0 && (<div class="tstack">{site.testimonialShots.map((s: string) => (<figure class="shot" data-zoom={s}><img src={s} alt="Customer testimonial" loading="lazy" /></figure>))}</div>)}
          <div class="reviews-page-grid">
            {testimonials.map((t) => (
              <article class="tcard"><span class="rating"><Icon n="star" />{t.rating.toFixed(1)}</span><p style="-webkit-line-clamp:unset">{t.text}</p><footer><span class="tcard__av">{t.name.charAt(0)}</span><span>{t.name}<small>Verified customer</small></span></footer></article>
            ))}
          </div>
        </div>
        <div data-panel="reviews" hidden={tab !== 'reviews'} id="product-reviews">
          <div class="rfilter" data-rfilter>
            <button type="button" class="chip-btn is-on" data-rstar="0">All ratings</button>
            <button type="button" class="chip-btn" data-rstar="5">5 star</button>
            <button type="button" class="chip-btn" data-rstar="4">4 star</button>
            <button type="button" class="chip-btn" data-rstar="3">3 and below</button>
            <label class="sr-only" for="rfilter-product">Filter by product</label>
            <select id="rfilter-product" data-rprod>
              <option value="">All products</option>
              {famList.map((f) => (<option value={f.id}>{f.title}</option>))}
            </select>
            <span class="rfilter__count" aria-live="polite" data-rcount>{withFam.length} reviews</span>
          </div>
          <div class="reviews-page-grid">
            {withFam.map(({ r, f }) => (
              <article class="rev" data-rating={String(r.rating)} data-fam={f?.id || ''}>
                <span class="rating"><Icon n="star" />{r.rating.toFixed(1)}</span>
                <p>{r.text}</p>
                <b>{r.name}</b>
                <small>{r.date}</small>
                {f && <a class="rev__for" href={`/product/${f.def.slug}#reviews`}>on {f.title}</a>}
              </article>
            ))}
          </div>
          <p class="rfilter__none section__sub" data-rnone hidden>No reviews match these filters. Try a different rating or product.</p>
        </div>
        <div data-panel="ba" hidden={tab !== 'ba'}>
          <div class="grid-products">
            {beforeAfter.map((s, i) => (<figure class="ba__item" style="width:auto" data-zoom={s}><img src={s} alt={`Before and after ${i + 1}`} loading="lazy" width="400" height="400" /></figure>))}
          </div>
        </div>
      </div>
    </Layout>
  )
}

export const TrackOrder = () => (
  <Layout title="Track your order | Vyra Herbals" active="track" noCanonical>
    <div class="wrap" style="max-width:640px">
      <header class="page-head"><Crumbs items={[{ href: '/', label: 'Home' }, { label: 'Track order' }]} /><h1 class="h2">Track your order</h1><p class="section__sub">Enter the order ID from your confirmation (it looks like ORD-...) or your courier AWB number.</p></header>
      <form class="card-panel" id="track-form">
        <div class="field"><label for="track-id">Order ID or AWB</label><input id="track-id" name="id" required placeholder="ORD-123456" autocomplete="off" /></div>
        <button class="btn btn--block" type="submit">Track order</button>
      </form>
      <div class="card-panel" id="track-out" hidden style="margin-top:14px" />
      <p class="section__sub" style="margin-top:18px">Need help? Call <a href={`tel:${site.phone.replace(/\s/g, '')}`} style="text-decoration:underline">{site.phone}</a> or write to {site.email}.</p>
    </div>
  </Layout>
)

export const Simple = ({ title, body }: { title: string; body: string }) => (
  <Layout title={`${title} | Vyra Herbals`} active="">
    <div class="wrap" style="max-width:720px"><header class="page-head"><h1 class="h2">{title}</h1></header><div class="card-panel"><p>{body}</p><a class="btn btn--sm" href={`${site.legacyBase}`}>Open on vyraherbals.com</a></div></div>
  </Layout>
)
export { Marquee, SectionHead, inr }
