import { raw } from 'hono/html'
import ingredientsJson from '../data/ingredients.json'
import { runtime } from '../env'
import { Layout, Icon, ProductCard, Crumbs, Stars, Weekly } from '../components'
import { KitRoutine, relatedGuides } from './content'
import { productLd, clip } from '../lib/schema'
import { KIT_FAMILIES } from '../data/routine'
import {
  type Family, type Variant, categoryBySlug, inr, off, variantLabel, includesOf, noteLines, reviewsForFamily, families,
  isComboFamily, optionText, selectLabel, eyebrowOf, categories, concerns, site,
} from '../lib/catalog'

type Ing = { n: string; d: string; i: string }
const INGREDIENTS = ingredientsJson as unknown as Record<string, Ing[]>
const ingredientsFor = (f: Family): Ing[] => {
  for (const v of f.variants) { const L = INGREDIENTS[v.slug]; if (L?.length) return L }
  return []
}

const jsonSafe = (o: unknown) => raw(JSON.stringify(o).replace(/</g, '\\u003c'))

/** Sections whose scraped text starts with a heading line like "HAIR OIL:". */
const grouped = (lines: string[]) => {
  const out: { h?: string; items: string[] }[] = []
  for (const l of lines) {
    if (/:\s*$/.test(l) && l.length < 40) out.push({ h: l.replace(/:\s*$/, ''), items: [] })
    else {
      if (!out.length) out.push({ items: [] })
      out[out.length - 1].items.push(l)
    }
  }
  return out.filter((g) => g.items.length)
}
const Block = ({ lines, ordered }: { lines: string[]; ordered?: boolean }) => (
  <>
    {grouped(lines).map((g) => (
      <>
        {g.h && <h5>{g.h[0] + g.h.slice(1).toLowerCase()}</h5>}
        {ordered ? <ol>{g.items.map((i) => <li>{i}</li>)}</ol> : <ul>{g.items.map((i) => <li>{i}</li>)}</ul>}
      </>
    ))}
  </>
)

export const ProductPage = ({ f, v }: { f: Family; v: Variant }) => {
  const p = v.product
  const cat = categoryBySlug(f.category)
  const combo = isComboFamily(f)
  const reviews = reviewsForFamily(f)
  const related = families.filter((x) => x.id !== f.id && (x.category === f.category || x.category === 'hair-oil' || x.category === 'shampoo')).slice(0, 4)
  const concernsFor = concerns.filter((c) => c.families.includes(f.id))
  const eyebrow = eyebrowOf(f)
  const data = {
    title: f.title,
    current: v.slug,
    axes: f.axes.map((a) => ({ key: a.key, label: a.label })),
    variants: f.variants.map((x) => ({
      slug: x.slug, attrs: x.attrs, label: variantLabel(f, x),
      p: { n: x.product.name, d: x.product.desc, p: x.product.price, m: x.product.mrp || x.product.price, i: x.product.images, inc: includesOf(x.product) },
    })),
  }
  const inc = includesOf(p)
  const ings = ingredientsFor(f)
  const hasDetail = p.benefits.length || p.ingredients.length || p.directions.length
  const notes = noteLines(p)
  const site0 = runtime().siteOrigin
  const crumbItems = [{ n: 'Home', u: site0 + '/' }, { n: 'Shop', u: site0 + '/shop' }, ...(cat ? [{ n: cat.name, u: `${site0}/category/${cat.slug}` }] : []), { n: f.title, u: `${site0}/product/${p.slug}` }]
  const flat = p.desc.replace(/\s+/g, ' ').trim()
  const benefitLine = p.benefits.slice(0, 3).map((x, i) => (i ? x.charAt(0).toLowerCase() + x.slice(1) : x)).join(', ')
  const lead = `${p.name}: \u20B9${p.price}${p.mrp && p.mrp > p.price ? ` (MRP \u20B9${p.mrp})` : ''}. `
  /* meta description: price lead + a clean, complete sentence about benefits; never cut mid-word */
  const seoDesc = clip(lead + (benefitLine ? benefitLine + '. ' : '') + 'Handmade herbal care, free shipping across India.', 158)
  const ld = [
    productLd(site0, f, v, { category: cat?.name, description: flat, rating: { value: f.rating, count: f.reviewCount } }),
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: crumbItems.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.n, item: c.u })) },
  ]
  return (
    <Layout title={`${p.name} | Vyra Herbals`} desc={seoDesc} active="shop" buybar image={p.images[0]} imageAlt={`${p.name} by Vyra Herbals`} ogType="product" head={<><meta property="product:price:amount" content={String(p.price)} /><meta property="product:price:currency" content="INR" /><meta property="product:availability" content="in stock" /><meta property="product:brand" content="Vyra Herbals" /></>} ld={ld}>
      <div class="wrap">
        <Crumbs items={[{ href: '/', label: 'Home' }, { href: '/shop', label: 'Shop' }, ...(cat ? [{ href: `/category/${cat.slug}`, label: cat.name }] : []), { label: f.title }]} />
        <div class="pdp" id="pdp">
          <div class="gallery">
            <div class="gallery__stage">
              <div class="gallery__track" id="gallery-track">
                {p.images.map((s, i) => (
                  <div class="gallery__slide"><img src={s} alt={`${p.name} - image ${i + 1}`} width="800" height="800" loading={i ? 'lazy' : 'eager'} /></div>
                ))}
              </div>
              <span class="gallery__count" id="gallery-count">1 / {p.images.length}</span>
              {p.images.length > 1 && <span class="gallery__hint" id="gallery-hint" aria-hidden="true"><Icon n="arrow" /> Swipe</span>}
            </div>
            <div class="thumbs" id="thumbs">
              {p.images.map((s, i) => (
                <button type="button" data-th={i} class={i ? '' : 'is-on'} aria-label={`Image ${i + 1}`}><img src={s} alt="" width="68" height="68" /></button>
              ))}
            </div>
            <Weekly f={f} big />
          </div>

          <div class="pdp__info">
            {eyebrow && <p class="pdp__eyebrow">{eyebrow}</p>}
            <h1 class="pdp__title" id="pdp-title">{f.title}</h1>
            <p class="pdp__desc" id="pdp-sub" style="font-size:13px;color:var(--muted)">{p.name}</p>
            {f.reviewCount > 0 ? <Stars rating={f.rating} count={f.reviewCount} href="#reviews" size="lg" /> : <p class="pcard__norev">No reviews yet</p>}
            <div class="pdp__price">
              <span class="price" id="pdp-price">{inr(p.price)}</span>
              <span class="mrp" id="pdp-mrp" hidden={!(p.mrp && p.mrp > p.price)}>{p.mrp ? inr(p.mrp) : ''}</span>
              <span class="off" id="pdp-off" hidden={off(p) === 0}>{off(p)}% off</span>
            </div>
            <p class="pdp__tax">Inclusive of all taxes. Free shipping across India.</p>
            <p class="pdp__desc" id="pdp-desc">{p.desc}</p>

            {/* variation selectors */}
            {f.variants.length > 1 && combo && (
              <div class="opt vsel">
                <label class="vsel__label" for="pdp-select">{selectLabel(f)}</label>
                <select id="pdp-select" class="vsel__select" data-pdp-select>
                  {f.variants.map((x) => (<option value={x.slug} selected={x.slug === v.slug}>{optionText(f, x)}</option>))}
                </select>
              </div>
            )}
            {f.variants.length > 1 && !combo && f.axes.map((a) => (
              <div class="opt">
                <div class="opt__label">{a.label}: <b data-axis-value={a.key}>{v.attrs[a.key]}</b></div>
                <div class="pills" role="group" aria-label={a.label}>
                  {a.values.map((val) => (
                    <button type="button" class={`pill${v.attrs[a.key] === val ? ' is-on' : ''}`} aria-pressed={v.attrs[a.key] === val ? 'true' : 'false'} data-axis={a.key} data-val={val}>{val}</button>
                  ))}
                </div>
              </div>
            ))}

            <div class="pdp__buy" id="pdp-cta">
              <div class="qty" aria-label="Quantity">
                <button type="button" id="qty-minus" aria-label="Decrease quantity"><Icon n="minus" /></button>
                <output id="qty-val">1</output>
                <button type="button" id="qty-plus" aria-label="Increase quantity"><Icon n="plus" /></button>
              </div>
              <button type="button" class="btn btn--outline btn--bag" data-pdp-add style="margin:0"><Icon n="bag" />Add to cart</button>
              <button type="button" class="btn btn--block" data-pdp-buy>Buy now</button>
              <button type="button" class="btn btn--outline btn--block wish-pdp" data-pdp-wish aria-pressed="false"><Icon n="heart" /><span>Save to wishlist</span></button>
            </div>

            <div class="includes" id="pdp-includes" hidden={!inc.length}>
              <h4>What is in the box</h4>
              <ul>{inc.map((i) => (<li><Icon n="check" />{i}</li>))}</ul>
            </div>

            <div class="specs" aria-label="Product facts">
              <div><small>Made in</small><b>Telangana, India</b></div>
              <div><small>Method</small><b>Hand-blended, small batch</b></div>
              <div><small>Free of</small><b>Sulphates and parabens</b></div>
            </div>

            <div class="acc">
              {p.ingredients.length > 0 && (
                <details open><summary>The formula<Icon n="chev" /></summary><div class="acc__body"><Block lines={p.ingredients} /></div></details>
              )}
              {ings.length > 0 && (
                <details id="ingredients">
                  <summary>What is in it<Icon n="chev" /></summary>
                  <div class="acc__body">
                    <p class="ingr__sub">Every ingredient is chosen from nature, with a clear job to do. No harsh chemicals.</p>
                    <ul class="ingr__grid">
                      {ings.map((x) => (
                        <li class="ingr__card">
                          <img src={x.i} alt={`${x.n} used in Vyra Herbals`} width="160" height="160" loading="lazy" decoding="async" />
                          <div><h3>{x.n}</h3><p>{x.d}</p></div>
                        </li>
                      ))}
                    </ul>
                  </div>
                </details>
              )}
              {p.directions.length > 0 && (
                <details><summary>How to use it<Icon n="chev" /></summary><div class="acc__body"><Block lines={p.directions} ordered /></div></details>
              )}
              {p.benefits.length > 0 && (
                <details><summary>What it does<Icon n="chev" /></summary><div class="acc__body"><Block lines={p.benefits} /></div></details>
              )}
              {(notes.length > 0 || !hasDetail) && (
                <details open={!hasDetail}>
                  <summary>Notes and advice<Icon n="chev" /></summary>
                  <div class="acc__body">
                    {notes.length > 0 ? <ul>{notes.map((n) => <li>{n}</li>)}</ul> : <p>Each product ships with its own ingredient declaration and directions. Results vary from person to person; consistent use over 12 weeks is recommended.</p>}
                  </div>
                </details>
              )}
              <details>
                <summary>Delivery and returns<Icon n="chev" /></summary>
                <div class="acc__body"><p>Free shipping on all orders across India with Delhivery, Xpressbees, Ecom Express and DTDC. Questions? WhatsApp us on {'+91 9866082590'}.</p></div>
              </details>
            </div>
            {concernsFor.length > 0 && (
              <div class="chips" style="flex-wrap:wrap;overflow:visible;margin:0;padding:0">
                {concernsFor.map((c) => (<a class="chip-btn" href={`/concern/${c.slug}`}>{c.name}</a>))}
              </div>
            )}
          </div>
        </div>

        {KIT_FAMILIES.includes(f.id) && (
          <section class="section section--tight kit-routine" id="routine" aria-labelledby="kr-title">
            <h2 class="h2" id="kr-title">How to use this kit</h2>
            <p class="pdp__desc">A simple weekly routine. Follow it for 12 weeks (90 days). <a href="/routine" style="text-decoration:underline">See the full 12-week plan</a></p>
            <KitRoutine />
          </section>
        )}

        {reviews.length > 0 && f.reviewCount > 0 && (() => {
          const dist = [5, 4, 3, 2, 1].map((n) => ({ n, c: reviews.filter((r) => Math.round(r.rating) === n).length }))
          const total = reviews.length
          const avg = reviews.reduce((a, r) => a + r.rating, 0) / total
          const sorted = [...reviews].sort((x, y) => y.date.localeCompare(x.date))
          const fmt = (d: string) => { const t = new Date(d + 'T00:00:00Z'); return isNaN(+t) ? d : t.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) }
          return (
            <section class="section section--tight vrev" id="reviews" aria-labelledby="reviews-title">
              <div class="vrev__summary">
                <h2 class="vrev__title" id="reviews-title">Customer Reviews</h2>
                <span class="stars stars--lg" aria-hidden="true" style={`--pct:${Math.round((avg / 5) * 100)}%`} />
                <p class="vrev__avg"><b>{avg.toFixed(2)}</b> out of 5</p>
                <p class="vrev__based">Based on {total} review{total === 1 ? '' : 's'}</p>
                <ul class="vrev__bars">
                  {dist.map((d) => (
                    <li>
                      <span class="stars stars--sm" aria-hidden="true" style={`--pct:${d.n * 20}%`} />
                      <span class="vrev__bar" role="img" aria-label={`${d.c} of ${total} reviews are ${d.n} star`}><i style={`width:${Math.round((d.c / total) * 100)}%`} /></span>
                      <span class="vrev__n">{d.c} review{d.c === 1 ? '' : 's'}</span>
                    </li>
                  ))}
                </ul>
                <a class="vrev__write" href={`/contact?topic=review&product=${encodeURIComponent(f.title)}`}>Write a review</a>
              </div>
              <div class="vrev__head">
                <h3>Reviews ({total})</h3>
                <label class="vrev__sort"><span>Sort by:</span>
                  <select data-review-sort aria-label="Sort reviews">
                    <option value="recent">Most Recent</option>
                    <option value="high">Highest Rating</option>
                    <option value="low">Lowest Rating</option>
                  </select>
                </label>
              </div>
              <div class="vrev__list" data-review-list>
                {sorted.map((r, i) => (
                  <article class="vrev__card" data-rating={r.rating} data-date={r.date} data-i={i}>
                    <header>
                      <span class="vrev__av" aria-hidden="true">{r.name.charAt(0).toUpperCase()}</span>
                      <div>
                        <span class="stars stars--sm" role="img" aria-label={`${r.rating} out of 5 stars`} style={`--pct:${Math.round((r.rating / 5) * 100)}%`} />
                        <b>{r.name}</b>
                        <time datetime={r.date}>{fmt(r.date)}</time>
                      </div>
                    </header>
                    <p>{r.text}</p>
                  </article>
                ))}
              </div>
              <p class="vrev__note"><a href="/testimonials">Read all customer stories</a></p>
            </section>
          )
        })()}

        {(() => {
          const guides = relatedGuides(f.id)
          return (
            <section class="section section--tight pdp-guides" aria-labelledby="guides-title">
              <h2 class="h2" id="guides-title" style="margin-bottom:12px">Use it well</h2>
              <ul class="guide-links">
                <li><a href="/routine">The 12-week routine: weekly mask, oil and shampoo for 90 days</a></li>
                {guides.map((g) => (<li><a href={`/blogs/${g.slug}`}>{g.title}</a></li>))}
                {concernsFor.slice(0, 2).map((c) => (<li><a href={`/concern/${c.slug}`}>Herbal care for {c.name.toLowerCase()}</a></li>))}
              </ul>
            </section>
          )
        })()}

        <section class="section section--tight" aria-label="Alongside it">
          <h2 class="h2" style="margin-bottom:16px">Alongside it</h2>
          <div class="grid-products">{related.map((x) => (<ProductCard f={x} />))}</div>
        </section>
      </div>

      {/* sticky buy bar: price + Add to cart + Buy now */}
      <div class="buybar" id="buybar" role="region" aria-label="Quick purchase">
        <div class="buybar__in">
          <div class="buybar__price">
            <b id="buybar-price">{inr(p.price)}</b>
            <s id="buybar-mrp">{p.mrp && p.mrp > p.price ? inr(p.mrp) : ''}</s>
            <small id="buybar-label">{variantLabel(f, v)}</small>
          </div>
          <button type="button" class="btn btn--outline btn--bag" data-pdp-add style="margin:0"><Icon n="bag" />Add to cart</button>
          <button type="button" class="btn" data-pdp-buy>Buy now</button>
        </div>
      </div>
      <script id="pdp-data" type="application/json">{jsonSafe(data)}</script>
    </Layout>
  )
}

export const NotFound = () => (
  <Layout title="Page not found | Vyra Herbals" active="">
    <div class="wrap"><div class="empty"><h1 class="h2">We could not find that page</h1><p>The product or page may have moved.</p><a class="btn" href="/shop">Back to the shop</a></div></div>
  </Layout>
)
export { categories }
