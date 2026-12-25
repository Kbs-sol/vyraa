import { runtime } from '../env'
import { Layout, Icon, ProductCard, Crumbs, SectionHead, Marquee, RitualBanner, countIn } from '../components'
import {
  categories, concerns, families, ratingTotals, bestSellers, newLaunches, sortFamilies, searchFamilies, searchConcerns, searchCategories, beforeAfter, testimonials, reviews, site, familyOfSlug,
  type Family, type SortKey, type Category, type Concern, inr, productsIn,
} from '../lib/catalog'

const listLd = (name: string, path: string, crumbs: [string, string][], list: Family[]) => {
  const o = runtime().siteOrigin
  return [
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [['Home', '/'], ...crumbs].map(([n, u], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: o + u })) },
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name, url: o + path, mainEntity: { '@type': 'ItemList', numberOfItems: list.length, itemListElement: list.map((f, i) => ({ '@type': 'ListItem', position: i + 1, url: o + '/product/' + f.def.slug, name: f.title })) } },
  ]
}

const SEO_CAT: Record<string, [string, string]> = {"hair-oil": ["Herbal Hair Oil for Hair Fall & Growth", "Slow-infused herbal hair oil with nine botanicals in 100 ml, 200 ml and 500 ml, plus value packs. Handmade in Telangana. Free shipping across India."], "shampoo": ["Sulphate-Free Herbal Shampoo", "Sulphate-free, paraben-free herbal shampoo that cleanses the scalp gently without stripping moisture. 200 ml and 500 ml. Free shipping across India."], "combos": ["Hair Oil + Shampoo Combos", "Pair herbal hair oil with shampoo in the sizes you need and save versus buying separately. Handmade in Telangana. Free shipping across India."], "kits": ["Herbal Hair Care Kits & Routines", "Complete herbal hair care kits for hair fall, growth and scalp care: oil, shampoo, mask and tools in one pack. Follow the 12-week routine. Free shipping."], "herbs-masks": ["Herbal Hair Mask Powder & Rosemary", "Herbal hair mask powder and dried rosemary leaves for a weekly scalp and hair ritual. Natural, handmade, free shipping across India."], "combs-tools": ["Neem Wood Combs & Scalp Massager", "Neem wood combs and a silicone scalp massager to support your oiling and washing routine. Free shipping across India."]}
const SORTS: [SortKey, string][] = [['featured', 'Featured'], ['best', 'Best selling'], ['price-asc', 'Price: low to high'], ['price-desc', 'Price: high to low'], ['rating', 'Top rated']]
const Sort = ({ cur }: { cur: SortKey }) => (
  <select class="select" data-sort aria-label="Sort products">
    {SORTS.map(([k, l]) => (<option value={k} selected={k === cur}>{l}</option>))}
  </select>
)
const Chips = ({ cur, live }: { cur?: string; live?: boolean }) => (
  <div class="chips" data-filter={live ? '' : undefined} role="navigation" aria-label="Filter by category">
    <a class={`chip-btn${!cur ? ' is-on' : ''}`} href="/shop" data-cat="" aria-current={!cur ? 'true' : undefined}>All</a>
    {categories.map((c) => (<a class={`chip-btn${cur === c.slug ? ' is-on' : ''}`} href={live ? `/shop?cat=${c.slug}` : `/category/${c.slug}`} data-cat={c.slug} aria-current={cur === c.slug ? 'true' : undefined}>{c.name}</a>))}
  </div>
)
const Grid = ({ list }: { list: Family[] }) =>
  list.length ? <div class="grid-products">{list.map((f, i) => (<ProductCard f={f} eager={i < 4} />))}</div> : (
    <div class="empty"><p>No products found.</p><a class="btn btn--sm" href="/shop">Browse everything</a></div>
  )

export const Shop = ({ sort, cat }: { sort: SortKey; cat?: string }) => {
  const shown = cat ? families.filter((f) => f.category === cat).length : families.length
  return (
    <Layout title="Shop Herbal Hair Oil, Shampoo & Kits | Vyra Herbals" desc="Shop all Vyra Herbals hair care: herbal hair oil, shampoo, combos, kits, masks and scalp tools. Handmade in Telangana, India. Free shipping across India." active="shop" canonicalPath={cat ? `/category/${cat}` : '/shop'} ld={listLd('Shop all products', '/shop', [['Shop', '/shop']], families)}>
      <div class="wrap">
        <header class="page-head">
          <Crumbs items={[{ href: '/', label: 'Home' }, { label: 'Shop' }]} />
          <h1 class="h2">Shop the collection</h1>
          <p class="section__sub">{families.length} herbal products, hand-blended in Telangana, India. Free shipping across India.</p>
        </header>
        <Chips live cur={cat} />
        <div class="toolbar"><span data-count>{shown} {shown === 1 ? 'product' : 'products'}</span><Sort cur={sort} /></div>
        <h2 class="sr-only">Products</h2>
        <div class="grid-products" data-shop-grid>
          {sortFamilies(families, sort).map((f, i) => (<ProductCard f={f} eager={i < 4} hidden={!!cat && f.category !== cat} />))}
        </div>
        <div class="empty" data-empty hidden><p>No products in this category.</p><a class="btn btn--sm" href="/shop">Browse everything</a></div>
        <RitualBanner />
      </div>
    </Layout>
  )
}

export const CategoryPage = ({ c, sort }: { c: Category; sort: SortKey }) => {
  const list = families.filter((f) => f.category === c.slug)
  return (
    <Layout title={`${SEO_CAT[c.slug]?.[0] || c.name} | Vyra Herbals`} desc={SEO_CAT[c.slug]?.[1] || c.blurb} active="categories" canonicalPath={`/category/${c.slug}`} ld={listLd(c.name, `/category/${c.slug}`, [['Categories', '/categories'], [c.name, `/category/${c.slug}`]], list)}>
      <div class="wrap">
        <header class="page-head">
          <Crumbs items={[{ href: '/', label: 'Home' }, { href: '/categories', label: 'Categories' }, { label: c.name }]} />
          <h1 class="h2">{c.name}</h1>
          <p class="section__sub">{c.blurb}</p>
        </header>
        <Chips cur={c.slug} />
        <div class="toolbar"><span>{list.length} {list.length === 1 ? 'product' : 'products'}</span><Sort cur={sort} /></div>
        <h2 class="sr-only">{c.name} products</h2>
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
  <Layout title="Hair Care by Concern: Hair Fall, Growth, Dandruff | Vyra Herbals" desc="Find the right herbal routine for hair loss, hair growth, dandruff or dry and damaged hair. Each concern lists the products that fit and how to use them." active="categories" canonicalPath="/concerns" ld={listLd('Shop by concern', '/concerns', [['Concerns', '/concerns']], [])}>
    <div class="wrap">
      <header class="page-head"><Crumbs items={[{ href: '/', label: 'Home' }, { label: 'Concerns' }]} /><h1 class="h2">Shop by concern</h1></header>
      <div class="concerns__grid">{concerns.map((c) => <ConcernTile c={c} />)}</div>
    </div>
  </Layout>
)

const CONCERN_FAQ: Record<string, [string, string][]> = {
  'hair-fall': [
    ['What helps reduce hair fall naturally?', 'A steady scalp routine does most of the work: warm herbal oil massaged into the scalp for 5 to 10 minutes, left on for 1 to 2 hours, then washed with a sulphate-free shampoo, two to three times a week. Vyra Herbal Hair Oil is slow-infused with nine botanicals including rosemary, bhringraj, amla, curry leaves and fenugreek.'],
    ['How long does it take to see less hair fall?', 'Hair grows slowly, so give any routine 12 weeks (90 days) before judging it. Some customers notice less breakage on the comb earlier; results vary from person to person.'],
    ['Is herbal hair oil safe for daily use?', 'Most people use it 2 to 3 times a week. If your scalp itches, reddens or flakes more, stop and check with a dermatologist. This is general hair-care guidance, not medical advice.'],
    ['Which Vyra product should I start with for hair fall?', 'Start with the Herbal Hair Oil, or the Oil + Shampoo combo if you also need a gentle sulphate-free wash. The Healthy Hair Kit bundles the full weekly routine in one box.'],
  ],
  'hair-growth': [
    ['How do I support hair growth with herbs?', 'Scalp circulation and consistency matter most. Massage warm herbal oil into the scalp, use a scalp massager, and follow one weekly routine for 12 weeks (90 days).'],
    ['How fast does hair grow?', 'Hair grows about 1.25 cm a month on average. Visible thickness takes patience, which is why we recommend a 12-week routine.'],
  ],
  dandruff: [
    ['Can herbal oil help with dandruff?', 'Neem and aloe vera are traditionally used for scalp comfort, and a clean, well-massaged scalp helps. If flaking is severe or persistent, check with a dermatologist.'],
  ],
  'dry-damage': [
    ['How do I care for dry, damaged hair?', 'Oil before washing, wash with a mild sulphate-free shampoo, and detangle gently with a wide-tooth neem comb from the tips upward.'],
  ],
}
export const ConcernPage = ({ c, sort }: { c: Concern; sort: SortKey }) => {
  const list = c.families.map((id) => families.find((f) => f.id === id)!).filter(Boolean)
  const o = runtime().siteOrigin
  const faq = CONCERN_FAQ[c.slug] || []
  const faqLd = faq.length ? { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) } : null
  const base = listLd(c.name, `/concern/${c.slug}`, [['Concerns', '/concerns'], [c.name, `/concern/${c.slug}`]], list)
  const ld = faqLd ? [...(Array.isArray(base) ? base : [base]), faqLd] : base
  return (
    <Layout title={`Herbal Care for ${c.name}: Oil, Shampoo & Routine | Vyra Herbals`} desc={`${c.intro} ${list.length} products. Free shipping across India.`} active="categories" canonicalPath={`/concern/${c.slug}`} ld={ld}>
      <div class="wrap">
        <header class="page-head">
          <Crumbs items={[{ href: '/', label: 'Home' }, { href: '/concerns', label: 'Concerns' }, { label: c.name }]} />
          <h1 class="h2">Herbal care for {c.name}</h1>
          <p class="section__sub">{c.intro}</p>
        </header>
        <div class="tip"><b>How to use</b><span>{c.tip}</span></div>
        <div class="chips">
          {concerns.map((x) => (<a class={`chip-btn${x.slug === c.slug ? ' is-on' : ''}`} href={`/concern/${x.slug}`}>{x.name}</a>))}
        </div>
        <div class="toolbar"><span>{list.length} products</span><Sort cur={sort} /></div>
        <h2 class="sr-only">Products for {c.name.toLowerCase()}</h2>
        <Grid list={sortFamilies(list, sort)} />
        {faq.length > 0 && (
          <section class="section section--tight concern-faq" aria-labelledby="cfaq-title">
            <h2 class="h2" id="cfaq-title">{c.name}: common questions</h2>
            <div class="acc">
              {faq.map(([q, a], i) => (<details open={i === 0}><summary>{q}<Icon n="chev" /></summary><div class="acc__body"><p>{a}</p></div></details>))}
            </div>
            <p class="pdp__desc" style="margin-top:14px">Follow the <a href="/routine" style="text-decoration:underline">12-week routine</a> or read our <a href="/blogs" style="text-decoration:underline">hair-care guides</a>, such as <a href="/blogs/hair-oiling-how-when-how-often" style="text-decoration:underline">how, when and how often to oil your hair</a>.</p>
          </section>
        )}
      </div>
    </Layout>
  )
}

export const Search = ({ q }: { q: string }) => {
  const list = q ? searchFamilies(q) : []
  return (
    <Layout title={`Search${q ? `: ${q}` : ''} | Vyra Herbals`} desc="Search Vyra Herbals herbal hair oil, shampoo, kits and tools." active="shop" q={q} noindex>
      <div class="wrap">
        <header class="page-head"><h1 class="h2">{q ? `Results for \u201C${q}\u201D` : 'Search'}</h1><p class="section__sub">{q ? `${list.length} ${list.length === 1 ? 'product' : 'products'} found` : 'Type a product, ingredient or concern above.'}</p></header>
        {q && (() => {
          const rc = searchConcerns(q), rk = searchCategories(q)
          return (rc.length || rk.length) ? (
            <nav class="search-related" aria-label="Related concerns and categories">
              <span>Related:</span>
              {rc.map((c) => (<a class="chip-btn" href={`/concern/${c.slug}`}>{c.name} care</a>))}
              {rk.map((c) => (<a class="chip-btn" href={`/category/${c.slug}`}>{c.name}</a>))}
            </nav>
          ) : null
        })()}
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
  <Layout title="Best Selling Herbal Hair Care & New Launches | Vyra Herbals" desc="See what customers buy most: Vyra herbal hair oil, shampoo and kits, plus our newest launches. Rated by real customers. Free shipping across India." active="best" canonicalPath="/best-sellers" ld={listLd('Best sellers', '/best-sellers', [['Best sellers', '/best-sellers']], bestSellers().slice(0, 8))}>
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
  <Layout title="Track your order | Vyra Herbals" desc="Track your Vyra Herbals order with your order ID and the mobile number used for delivery. No login needed." active="track" noCanonical noindex>
    <div class="wrap" style="max-width:640px">
      <header class="page-head"><Crumbs items={[{ href: '/', label: 'Home' }, { label: 'Track order' }]} /><h1 class="h2">Track your order</h1><p class="section__sub">Enter the order ID from your confirmation (it looks like ORD-...) or your courier AWB, plus the mobile number you gave for delivery. No login needed.</p></header>
      <form class="card-panel" id="track-form">
        <div class="field"><label for="track-id">Order ID or AWB</label><input id="track-id" name="id" required placeholder="ORD-123456" autocomplete="off" /></div>
        <div class="field"><label for="track-phone">Delivery mobile number</label><input id="track-phone" name="phone" type="tel" inputmode="numeric" autocomplete="tel" required minlength="10" maxlength="14" placeholder="10-digit mobile number" /></div>
        <button class="btn btn--block" type="submit">Track order</button>
      </form>
      <div class="card-panel" id="track-out" hidden style="margin-top:14px" />
      <p class="section__sub" style="margin-top:18px">Need help? Call <a href={`tel:${site.phone.replace(/\s/g, '')}`} style="text-decoration:underline">{site.phone}</a> or write to {site.email}.</p>
    </div>
  </Layout>
)

export const WishlistPage = () => (
  <Layout title="Your wishlist | Vyra Herbals" desc="Products you saved on Vyra Herbals." active="" noCanonical noindex>
    <div class="wrap" style="max-width:860px">
      <header class="page-head"><Crumbs items={[{ href: '/', label: 'Home' }, { label: 'Wishlist' }]} /><h1 class="h2">Your wishlist</h1><p class="section__sub">Saved on this device only. Nothing is uploaded and you do not need an account.</p></header>
      <div id="wish-mount">
        <div id="wish-grid" class="wish-grid" />
        <div id="wish-empty" class="card-panel" hidden>
          <p>You have not saved anything yet. Tap the heart on any product to keep it here.</p>
          <a class="btn btn--sm" href="/shop">Browse the shop</a>
        </div>
      </div>
    </div>
  </Layout>
)

export const Simple = ({ title, body }: { title: string; body: string }) => (
  <Layout title={`${title} | Vyra Herbals`} active="">
    <div class="wrap" style="max-width:720px"><header class="page-head"><h1 class="h2">{title}</h1></header><div class="card-panel"><p>{body}</p><a class="btn btn--sm" href={`${site.legacyBase}`}>Open on vyraherbals.com</a></div></div>
  </Layout>
)
export { Marquee, SectionHead, inr }
