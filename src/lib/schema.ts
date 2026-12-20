/**
 * Structured-data builders. Every commercial fact (price, MRP, shipping, returns, validity window)
 * comes from the catalog snapshot (synced from Supabase) or src/data/site.json `policy`, never hard-coded in markup.
 * When the DB sync or the policy block changes, every PDP's JSON-LD follows.
 */
import { site, off, variantLabel, type Family, type Variant } from './catalog'

type Policy = {
  shipping: { free: boolean; handlingDaysMin: number; handlingDaysMax: number; transitDaysMin: number; transitDaysMax: number; country: string }
  returns: { days: number; method: string; fees: string; category: string }
  priceValidDays: number
}
const policy = (site as unknown as { policy: Policy }).policy

/** Rolling validity window: today + N days (ISO date). Evaluated per request, so it never goes stale. */
export const priceValidUntil = (now = new Date()) => {
  const d = new Date(now.getTime() + (policy.priceValidDays || 90) * 86400000)
  return d.toISOString().slice(0, 10)
}

export const shippingDetails = () => ({
  '@type': 'OfferShippingDetails',
  shippingRate: { '@type': 'MonetaryAmount', value: policy.shipping.free ? 0 : undefined, currency: 'INR' },
  shippingDestination: { '@type': 'DefinedRegion', addressCountry: policy.shipping.country },
  deliveryTime: {
    '@type': 'ShippingDeliveryTime',
    handlingTime: { '@type': 'QuantitativeValue', minValue: policy.shipping.handlingDaysMin, maxValue: policy.shipping.handlingDaysMax, unitCode: 'DAY' },
    transitTime: { '@type': 'QuantitativeValue', minValue: policy.shipping.transitDaysMin, maxValue: policy.shipping.transitDaysMax, unitCode: 'DAY' },
  },
})

export const returnPolicy = () => ({
  '@type': 'MerchantReturnPolicy',
  applicableCountry: policy.shipping.country,
  returnPolicyCategory: policy.returns.category,
  merchantReturnDays: policy.returns.days,
  returnMethod: policy.returns.method,
  returnFees: policy.returns.fees,
})

export const offerFor = (o: string, v: Variant) => ({
  '@type': 'Offer', url: `${o}/product/${v.slug}`, priceCurrency: 'INR', price: v.product.price,
  priceValidUntil: priceValidUntil(), availability: 'https://schema.org/InStock', itemCondition: 'https://schema.org/NewCondition',
  seller: { '@type': 'Organization', name: 'Vyra Herbals' },
  shippingDetails: shippingDetails(), hasMerchantReturnPolicy: returnPolicy(),
})

export const absUrl = (o: string, u: string) => (u.startsWith('http') ? u : o + u)

/** Product JSON-LD for one variant. Multi-variant families are modelled as a ProductGroup with one Product per variant. */
export function productLd(o: string, f: Family, v: Variant, extra: { category?: string; description: string; rating?: { value: number; count: number } }) {
  const p = v.product
  const base = (x: Variant) => ({
    '@type': 'Product', name: x.product.name, url: `${o}/product/${x.slug}`, image: x.product.images.map((i) => absUrl(o, i)),
    description: extra.description, sku: x.product.sku?.trim() || x.slug, mpn: x.product.sku?.trim() || x.slug, category: extra.category,
    brand: { '@type': 'Brand', name: 'Vyra Herbals' },
    offers: offerFor(o, x),
  })
  const rating = extra.rating && extra.rating.count > 0
    ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: extra.rating.value, bestRating: 5, worstRating: 1, reviewCount: extra.rating.count } }
    : {}
  if (f.variants.length < 2) return { '@context': 'https://schema.org', ...base(v), ...rating }
  const prices = f.variants.map((x) => x.product.price)
  return {
    '@context': 'https://schema.org', '@type': 'ProductGroup', name: f.title, url: `${o}/product/${v.slug}`, productGroupID: f.id,
    description: extra.description, brand: { '@type': 'Brand', name: 'Vyra Herbals' }, category: extra.category,
    image: p.images.map((i) => absUrl(o, i)),
    variesBy: f.axes.map((a) => 'https://schema.org/' + (a.key === 'size' ? 'size' : 'model')),
    hasVariant: f.variants.map((x) => ({ ...base(x), name: `${f.title} - ${variantLabel(f, x)}`, ...(off(x.product) ? {} : {}) })),
    offers: { '@type': 'AggregateOffer', priceCurrency: 'INR', lowPrice: Math.min(...prices), highPrice: Math.max(...prices), offerCount: prices.length, availability: 'https://schema.org/InStock' },
    ...rating,
  }
}

/** Clip to whole sentences that fit; fall back to a word boundary. Never cuts mid-word, never leaves a dangling fragment. */
export function clip(text: string, max = 158): string {
  const t = text.replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t
  const sentences = t.match(/[^.!?]+[.!?]+(?=\s|$)/g) || []
  let out = ''
  for (const sn of sentences) { const next = (out + ' ' + sn.trim()).trim(); if (next.length > max) break; out = next }
  if (out.length >= 40) return out
  const cut = t.slice(0, max + 1)
  return cut.slice(0, cut.lastIndexOf(' ', max)).replace(/[\s,;:|\u2013\u2014-]+$/, '') + '\u2026'
}
