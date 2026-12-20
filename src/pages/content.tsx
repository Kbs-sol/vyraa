import { raw } from 'hono/html'
import { Layout, Icon, Crumbs, SectionHead, ProductCard } from '../components'
import { site, bestSellers, productBySlug, inr } from '../lib/catalog'
import { runtime } from '../env'
import blogsJson from '../data/blogs.json'
import { KIT_ROUTINE, WEEKS } from '../data/routine'
import { clip } from '../lib/schema'

/* ------------------------------------------------------------------ shared */
export type Blog = {
  slug: string; title: string; excerpt: string; author: string; date: string; category: string
  image: string; imageSmall: string; minutes: number; support: boolean; html: string
}
export const blogs = blogsJson as Blog[]
/** Articles shown in the journal (the account-deletion help article stays reachable but is not a journal post). */
export const journal = blogs.filter((b) => !b.support)
export const blogBySlug = (s: string) => blogs.find((b) => b.slug === s)

/** Excerpts scraped from the CMS can end mid-word. Use a clean, complete, citable description everywhere. */
export const blogDesc = (b: Blog, max = 158) => {
  const first = b.html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim()
  const ex = (b.excerpt || '').replace(/\s+/g, ' ').trim()
  const complete = /[.!?\u2026]$/.test(ex) && ex.length >= 60
  return clip(complete ? ex : first, max)
}
/** Contextual internal links injected into article bodies (first occurrence only, never inside an existing link/heading). */
const INLINE_LINKS: [RegExp, string][] = [
  [/\b(herbal hair oil|natural or herbal hair oil)\b/i, '/product/VYRA-OIL-100'],
  [/\b(scalp massager|silicone scalp massager)\b/i, '/product/MASSAGER'],
  [/\b(hair fall|hair loss|thinning)\b/i, '/concern/hair-fall'],
  [/\b(12 weeks|consistent(?:ly)? (?:care|routine|use))\b/i, '/routine'],
]
export const linkify = (html: string): string => {
  /* split into tags and text; only touch text nodes that sit outside <a>, <h1-6>, <strong> */
  const parts = html.split(/(<[^>]+>)/g)
  const used = new Set<number>()
  let depthBlock = 0
  for (let i = 0; i < parts.length; i++) {
    const t = parts[i]
    if (t.startsWith('<')) {
      if (/^<(a|h[1-6]|strong|em|blockquote)\b/i.test(t)) depthBlock++
      else if (/^<\/(a|h[1-6]|strong|em|blockquote)>/i.test(t)) depthBlock = Math.max(0, depthBlock - 1)
      continue
    }
    if (depthBlock || !t.trim()) continue
    INLINE_LINKS.forEach(([re, href], k) => {
      if (used.has(k) || html.includes(`href="${href}"`)) return
      const m = parts[i].match(re)
      if (m && m.index !== undefined) { parts[i] = parts[i].slice(0, m.index) + `<a href="${href}">${m[0]}</a>` + parts[i].slice(m.index + m[0].length); used.add(k) }
    })
  }
  return parts.join('')
}
/** Guides most relevant to a product family (for PDP "Read before you buy" links). */
export const relatedGuides = (familyId: string): Blog[] => {
  const want: Record<string, string[]> = {
    'hair-oil': ['hair-oiling-how-when-how-often', 'slow-infused-herbal-hair-oil-severe-hair-fall-guide', 'rosemary-leaves-for-hair-growth-a-powerful-herb-for-scalp-hair-health'],
    shampoo: ['vyra-herbal-shampoo-a-gentle-cleanser-for-all-hair-types', 'hair-oiling-how-when-how-often'],
    'scalp-massager': ['scalp-massager-with-silicone-bristles-gentle-care-for-a-healthier-scalp', 'hair-oiling-how-when-how-often'],
    'neem-combs': ['neem-combs-a-natural-way-to-care-for-your-hair-and-scalp'],
    rosemary: ['rosemary-leaves-for-hair-growth-a-powerful-herb-for-scalp-hair-health'],
    'mask-powder': ['herbal-hair-mask-powder-the-best-natural-solution-for-hair-fall-hair-growth'],
  }
  const slugs = want[familyId] || ['hair-oiling-how-when-how-often', 'slow-infused-herbal-hair-oil-severe-hair-fall-guide']
  return slugs.map((x) => journal.find((b) => b.slug === x)).filter(Boolean) as Blog[]
}

export const LEGAL_UPDATED = '15 December 2026'
const fmt = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })
const tel = site.phone.replace(/\s/g, '')

type Section = { h: string; body: (string | string[])[] }
const Sections = ({ items }: { items: Section[] }) => (
  <>
    {items.map((s) => (
      <section>
        <h2>{s.h}</h2>
        {s.body.map((b) => (Array.isArray(b) ? <ul>{b.map((li) => (<li>{raw(li)}</li>))}</ul> : <p>{raw(b)}</p>))}
      </section>
    ))}
  </>
)

const SupportStrip = () => (
  <aside class="doc-help card-panel" aria-label="Need help?">
    <div>
      <b>Still have a question?</b>
      <span>Our team replies on WhatsApp and email, Monday to Saturday.</span>
    </div>
    <div class="doc-help__btns">
      <a class="btn btn--sm" href={`https://wa.me/${site.whatsapp}?text=${encodeURIComponent('Hi Vyra Herbals, I need help with my order.')}`} rel="noopener">WhatsApp us</a>
      <a class="btn btn--sm btn--outline" href={`mailto:${site.email}`}>Email support</a>
    </div>
  </aside>
)

const Doc = (p: { title: string; h1?: string; desc: string; path: string; intro?: string; updated?: boolean; ld?: unknown; active?: any; children: any }) => {
  const o = runtime().siteOrigin
  const crumbLd = {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: o + '/' }, { '@type': 'ListItem', position: 2, name: p.h1 || p.title, item: o + p.path }],
  }
  return (
    <Layout title={`${p.title} | Vyra Herbals`} desc={p.desc} active={p.active || ''} canonicalPath={p.path} ld={p.ld ? [crumbLd, p.ld] : crumbLd}>
      <div class="wrap doc">
        <header class="page-head">
          <Crumbs items={[{ href: '/', label: 'Home' }, { label: p.h1 || p.title }]} />
          <h1 class="h2">{p.h1 || p.title}</h1>
          {p.intro && <p class="section__sub">{p.intro}</p>}
          {p.updated && <p class="doc__meta">Last updated: {LEGAL_UPDATED}</p>}
        </header>
        <article class="prose">{p.children}</article>
        <SupportStrip />
      </div>
    </Layout>
  )
}

/* ------------------------------------------------------------------ legal */
export const PrivacyPolicy = () => (
  <Doc title="Privacy Policy" desc="How Vyra Herbals collects, uses and protects your personal information when you shop on vyraherbals.com, order on WhatsApp or use our app." path="/privacy-policy" updated
    intro="We collect only what we need to deliver your order and look after you as a customer. This page explains what that is and what you can ask us to do with it.">
    <Sections items={[
      { h: 'Who we are', body: [`Vyra Herbals (&ldquo;we&rdquo;, &ldquo;us&rdquo;) is a herbal hair care brand based at ${site.address.join(' ')}. This policy covers vyraherbals.com, our WhatsApp ordering service and the Vyra Herbals app.`] },
      { h: 'What we collect', body: [
        'When you place an order or contact us we collect:',
        ['<strong>Contact details:</strong> your name, phone number and email address.', '<strong>Delivery details:</strong> your shipping address and pincode.', '<strong>Order details:</strong> the products you bought, coupons used, payment status and delivery status.', '<strong>Messages:</strong> what you send us on WhatsApp, email or the contact form so we can help you.', '<strong>Usage data:</strong> pages viewed, device and browser type, and approximate location, collected through cookies and similar technologies.'],
        'We do not see or store your card, UPI PIN or net-banking credentials. Payments are processed by our payment partners (Shiprocket Checkout and Easebuzz) on their own secure pages.',
      ] },
      { h: 'How we use it', body: [
        ['To process, ship and deliver your order and send order, payment and tracking updates by SMS, email or WhatsApp.', 'To provide customer support and handle any issue with an order.', 'To prevent fraud, duplicate orders and misuse of coupons.', 'To understand which pages and products are useful so we can improve the website, and to measure our advertising.', 'To meet legal, tax and accounting obligations.'],
        'We send promotional messages only if you have agreed to receive them, and you can opt out at any time by replying STOP or telling us.',
      ] },
      { h: 'Who we share it with', body: [
        'We share the minimum necessary information with partners who help us serve you:',
        ['<strong>Courier and logistics partners</strong> (such as iCarry and the couriers it works with) receive your name, phone, address and order value to deliver your parcel.', '<strong>Payment and checkout providers</strong> (Shiprocket Checkout, Easebuzz) process your payment.', '<strong>Messaging providers</strong> (Meta WhatsApp Business Platform) deliver order and support messages.', '<strong>Analytics and advertising providers</strong> (Google Analytics, Meta Pixel, Microsoft Clarity) receive usage data as described under Cookies.', '<strong>Infrastructure providers</strong> (Cloudflare, Supabase, Vercel) host our systems and database.'],
        'We do not sell your personal information. We may disclose information if the law or a government authority requires it.',
      ] },
      { h: 'Cookies and tracking', body: [
        'We use cookies and similar technologies to keep your cart, remember preferences, measure traffic and measure advertising:',
        ['<strong>Essential:</strong> keep your cart and checkout working.', '<strong>Analytics:</strong> Google Analytics and Microsoft Clarity help us see how the site is used, including anonymised session recordings. Clarity masks sensitive form fields.', '<strong>Advertising:</strong> Meta Pixel helps us measure the results of our Facebook and Instagram ads.'],
        'You can block or delete cookies in your browser settings. The site still works, but your cart may not be remembered.',
      ] },
      { h: 'How long we keep it', body: ['We keep order and invoice records for as long as tax and accounting law requires. Support messages and marketing preferences are kept while your relationship with us is active and deleted or anonymised when no longer needed.'] },
      { h: 'Security', body: ['Our website and APIs are served over HTTPS. Access to customer data is restricted to authorised team members and protected by authentication. No online system is perfectly secure, but we work to protect your information and fix problems promptly.'] },
      { h: 'Your rights', body: [
        'Under India&rsquo;s Digital Personal Data Protection Act, 2023 you can ask us to:',
        ['tell you what personal data we hold about you,', 'correct inaccurate or incomplete data,', 'delete your data (except records we must keep by law),', 'stop marketing messages, or withdraw consent you have given.'],
        `Write to <a href="mailto:${site.email}">${site.email}</a> from the email or phone number linked to your order. We verify your identity first and normally respond within 7 to 14 business days. To delete a Vyra Herbals app account, follow <a href="/blogs/how-to-use-delete-your-account-and-data">these steps</a>.`,
      ] },
      { h: 'Children', body: ['Our website is meant for adults. We do not knowingly collect personal data from children under 18.'] },
      { h: 'Changes to this policy', body: ['If we change this policy we will update the date at the top of this page. Significant changes will also be highlighted on the website.'] },
      { h: 'Contact', body: [`Questions about privacy? Email <a href="mailto:${site.email}">${site.email}</a> or call <a href="tel:${tel}">${site.phone}</a>. Postal address: ${site.address.join(' ')}`] },
    ]} />
  </Doc>
)

export const Terms = () => (
  <Doc title="Terms and Conditions" h1="Terms &amp; Conditions" desc="The terms for using the Vyra Herbals website and buying our products: orders, pricing, payment, delivery, returns, intellectual property and liability." path="/terms-conditions" updated
    intro="By using vyraherbals.com or placing an order you agree to these terms. Please read them with our Privacy, Shipping and Refund policies.">
    <Sections items={[
      { h: 'About these terms', body: [`These terms apply to your use of vyraherbals.com and to orders placed through the website, WhatsApp or our app. The business is operated by Vyra Herbals, ${site.address.join(' ')}`] },
      { h: 'Products and information', body: ['We describe and photograph our products as accurately as we can. Our products are natural and handmade in small batches, so colour, fragrance and texture can vary slightly between batches without affecting quality.', 'Our products are cosmetic hair care products. They are not medicines and are not intended to diagnose, treat or cure any disease. Results vary from person to person and depend on consistent use, hair condition and lifestyle.', 'Please read the ingredients and do a patch test before first use. Stop using a product and consult a doctor if you experience irritation.'] },
      { h: 'Orders and acceptance', body: ['Placing an order is an offer to buy. We accept it when your payment is verified (or, for partial Cash on Delivery, when the advance is received) and we send you an order confirmation. We may decline or cancel an order, for example if an item is out of stock, a pincode is not serviceable, we suspect fraud, or a pricing error occurred. If we cancel a paid order you receive a full refund.'] },
      { h: 'Prices and payment', body: ['All prices are in Indian Rupees (INR) and include applicable taxes unless stated otherwise. Prices and offers can change without notice, but the price you see when you pay is the price you are charged.', 'Payments are processed securely by Shiprocket Checkout and Easebuzz using UPI, cards, net banking and wallets. Partial Cash on Delivery is offered on eligible pincodes: you pay a small advance online and the balance to the courier on delivery. The amounts are shown before you pay.', 'Coupons are subject to their own conditions (minimum order value, validity, product eligibility, usage limit) and cannot be exchanged for cash.'] },
      { h: 'Delivery', body: ['We ship across India. Delivery timelines, charges and tracking are described in our <a href="/shipping-policy">Shipping Policy</a>.'] },
      { h: 'Cancellations, returns and refunds', body: ['Please see our <a href="/refund-policy">Refund &amp; Return Policy</a>. In short: orders cannot be modified once placed, and we do not accept change-of-mind returns, but we will replace or refund items that arrive damaged, defective or incorrect.'] },
      { h: 'Your account and conduct', body: ['You agree to give accurate order and contact details and not to misuse the website, for example by attempting to access systems you are not authorised to use, scraping, interfering with checkout, abusing coupons or placing fraudulent orders. We may block access or cancel orders that break these rules.'] },
      { h: 'Intellectual property', body: ['All content on this website, including text, photographs, videos, logos, product names and designs, belongs to Vyra Herbals or its licensors. You may view and share pages for personal, non-commercial use. You must not copy, republish, sell, rent, sub-license or redistribute our content without written permission.'] },
      { h: 'Customer content', body: ['If you send us photos, reviews or testimonials you give us a non-exclusive, royalty-free permission to display them on our website and social channels. We will not publish your phone number or address.'] },
      { h: 'Limitation of liability', body: ['To the extent permitted by law, Vyra Herbals is not liable for indirect or consequential loss arising from use of the website or products. Our total liability for any claim relating to an order is limited to the amount you paid for that order. Nothing in these terms limits your statutory rights as a consumer.'] },
      { h: 'Links to other sites', body: ['The website may link to third-party sites such as Instagram, YouTube or courier tracking pages. We do not control them and are not responsible for their content or practices.'] },
      { h: 'Governing law and disputes', body: ['These terms are governed by the laws of India. Courts at Mancherial, Telangana have jurisdiction, subject to any rights you have as a consumer under the Consumer Protection Act, 2019. Please contact us first at ' + site.email + ' so we can try to resolve the issue quickly.'] },
      { h: 'Changes', body: ['We may update these terms from time to time. The version published on this page, with the date above, applies to orders placed after that date.'] },
    ]} />
  </Doc>
)

export const ShippingPolicy = () => (
  <Doc title="Shipping Policy" desc="Free shipping across India, delivery in 7 to 12 working days, order tracking, partial Cash on Delivery and what to do if your parcel is delayed." path="/shipping-policy" updated
    intro="Free shipping across India. Here is how delivery works and how to follow your parcel.">
    <Sections items={[
      { h: 'Where we deliver', body: ['We deliver to most pincodes across India. We do not ship outside India at the moment. Enter your pincode at checkout to confirm that we can deliver to you.'] },
      { h: 'Delivery time', body: ['Most orders arrive within <strong>7 to 12 working days</strong> across India. Remote and hilly areas, festivals, weather and courier delays can add a few days. Delivery times are estimates, not guarantees.'] },
      { h: 'Shipping charges', body: ['Shipping is <strong>free</strong> on our products. Prepaid orders have no extra charge. If you choose partial Cash on Delivery on an eligible pincode, a small COD handling charge may apply; it is shown at checkout before you pay.'] },
      { h: 'Payment options', body: ['You can pay online with UPI, cards, net banking and wallets. On eligible pincodes you can choose <strong>partial Cash on Delivery</strong>: pay a small amount online to confirm the order, and the balance in cash or UPI to the courier when the parcel arrives.'] },
      { h: 'Courier partners', body: ['We ship through iCarry and its courier network, which includes partners such as Delhivery, Xpressbees, Ecom Express and DTDC. The courier is assigned automatically based on your pincode.'] },
      { h: 'Order processing and tracking', body: [
        'Once your payment is confirmed we pack your order and book it with the courier. You will receive:',
        ['an order confirmation by SMS, email or WhatsApp,', 'a tracking message as soon as the courier generates the tracking link (this can take a short while after the order is confirmed),', 'status updates as the parcel moves.'],
        'You can also follow your parcel any time on our <a href="/track-order">Track Order</a> page using your order ID.',
      ] },
      { h: 'Delivery attempts', body: ['The courier will try to deliver and will call the phone number on the order. Please keep your phone reachable and the address complete with a landmark. If delivery fails repeatedly the parcel is returned to us; for Cash on Delivery orders this may affect your ability to use COD in future.'] },
      { h: 'Wrong address or pincode', body: [`Please check your address before paying. If you notice a mistake, contact us on WhatsApp (<a href="tel:${tel}">${site.phone}</a>) immediately. We can only correct it if the parcel has not yet been handed to the courier.`] },
      { h: 'Delayed or lost parcels', body: [`If your parcel has not arrived within 12 working days, or tracking has not updated for 5 days, message us with your order ID at <a href="mailto:${site.email}">${site.email}</a> or WhatsApp and we will chase the courier. If a parcel is confirmed lost we will send a replacement or refund you in full.`] },
      { h: 'Damaged on arrival', body: ['Please record a short unboxing video when you open the parcel. If something is damaged or wrong, follow the steps in our <a href="/refund-policy">Refund &amp; Return Policy</a>.'] },
    ]} />
  </Doc>
)

export const RefundPolicy = () => (
  <Doc title="Refund and Return Policy" h1="Refund &amp; Return Policy" desc="Vyra Herbals refund and return policy: how we handle cancellations, damaged, defective or wrong items, and how and when refunds are issued." path="/refund-policy" updated
    intro="Our products are personal-care items, so we do not accept change-of-mind returns. If anything arrives damaged, defective or incorrect, we will make it right.">
    <Sections items={[
      { h: 'Our policy in short', body: [['We do not offer exchanges or refunds for change of mind, opened or used products.', 'We <strong>will replace or refund</strong> any item that arrives damaged, leaking, defective or different from what you ordered.', 'Orders cannot be modified once placed. You can ask us to cancel before the parcel is handed to the courier.']] },
      { h: 'Damaged, defective or wrong items', body: [
        'To report a problem:',
        [`Contact us within <strong>48 hours of delivery</strong> on WhatsApp (<a href="tel:${tel}">${site.phone}</a>) or at <a href="mailto:${site.email}">${site.email}</a>.`, 'Share your order ID, clear photos of the product and outer packaging, and the unboxing video if you have one.', 'We review your request and, once verified, send a replacement at no cost. If the item is unavailable we refund the amount paid for it.'],
      ] },
      { h: 'Cancelling an order', body: ['If the order has not yet been handed to the courier we can cancel it and refund you in full. Once it is shipped it can no longer be cancelled; please refuse nothing without contacting us first, because returned Cash on Delivery parcels cannot be refunded the advance in all cases.'] },
      { h: 'Failed payments and double charges', body: ['If money was deducted but you did not receive an order confirmation, do not worry. Failed or duplicate payments are reversed automatically by the payment provider, usually within 5 to 7 working days. If it takes longer, email us your payment reference and we will follow up.'] },
      { h: 'How refunds are paid', body: ['Approved refunds go back to the original payment method (UPI, card, net banking or wallet). They are initiated within 3 to 5 working days of approval and reach your account in 5 to 10 working days depending on your bank.'] },
      { h: 'Product reactions', body: ['Our products are herbal but everyone is different. Do a patch test before first use. If you have a reaction, stop using the product, see a doctor if needed, and contact us so we can help.'] },
    ]} />
  </Doc>
)

/* ------------------------------------------------------------------ FAQ */
export const FAQS: { group: string; items: [string, string][] }[] = [
  { group: 'Orders and delivery', items: [
    ['How long does delivery take?', 'Most orders arrive within 7 to 12 working days across India. Remote areas can take a little longer.'],
    ['Do you offer Cash on Delivery?', 'Yes, partial Cash on Delivery is available on eligible pincodes. You pay a small advance online to confirm the order and the balance to the courier on delivery. The exact amounts are shown before you pay. Prepaid orders have no extra charge.'],
    ['How can I track my order?', 'Once your order is shipped you receive a tracking link by SMS, email or WhatsApp. You can also enter your order ID on our Track Order page at any time.'],
    ['Do you ship internationally?', 'Not yet. We currently deliver only within India.'],
    ['Can I cancel or change my order after placing it?', 'Orders cannot be modified once placed. If your parcel has not been handed to the courier, contact us and we will cancel it for you.'],
    ['What is your exchange, return and refund policy?', 'We do not accept exchanges or refunds for change of mind. If your order arrives damaged, defective or incorrect, contact us within 48 hours of delivery and we will replace it or refund you. Full details are in our Refund and Return Policy.'],
  ] },
  { group: 'Using our products', items: [
    ['How long do the products take to show results?', 'Some customers notice less hair fall in as little as 4 weeks. Complete results can take 4 to 6 months because our products are natural and work differently for each person. Consistent use matters most.'],
    ['How often should I apply the hair oil?', 'Use it 1 to 2 times a week. The oil is thick and rich, so a small amount is enough.'],
    ['Can I leave the oil on overnight?', 'Yes. We recommend applying it before bed and leaving it overnight. It is non-sticky and non-greasy, so you can use it every day if you like.'],
    ['Will the colour or fragrance of the oil change?', 'It can. The oil is made with natural ingredients, so its colour and fragrance may vary slightly from batch to batch without affecting how well it works.'],
    ['Does the shampoo contain harmful chemicals?', 'No. Vyra Herbal Shampoo is free from SLS, SLES, silicones and parabens.'],
    ['Can men and women both use Vyra products?', 'Yes. All Vyra Herbals products are formulated for both men and women.'],
  ] },
  { group: 'Trust and support', items: [
    ['How can I trust Vyra Herbals?', 'We are open about our ingredients, we are ISO 9001:2015 and GMP certified, we share real customer results and reviews, and our support team answers every message. If something is not right, we fix it.'],
    ['Do you offer wholesale pricing for bulk orders?', 'Yes. Please contact us with the products and quantities you need and we will share wholesale pricing.'],
    ['How can I give feedback?', 'Use the Contact Us page, message us on WhatsApp, or tag us on Instagram and YouTube. We read every message.'],
  ] },
]

export const Faqs = () => {
  const all = FAQS.flatMap((g) => g.items)
  const ld = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: all.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }
  return (
    <Doc title="Frequently Asked Questions" h1="Frequently asked questions" desc="Answers about Vyra Herbals delivery, Cash on Delivery, order tracking, refunds, and how to use our herbal hair oil and shampoo for best results." path="/faqs" ld={ld}
      intro="Quick answers about ordering, delivery and using our products.">
      {FAQS.map((g) => (
        <section class="faq-group">
          <h2>{g.group}</h2>
          <div class="acc">
            {g.items.map(([q, a]) => (
              <details><summary>{q}<Icon n="chev" /></summary><div class="acc__body"><p>{a}</p></div></details>
            ))}
          </div>
        </section>
      ))}
    </Doc>
  )
}

/* ------------------------------------------------------------------ About */
export const About = () => {
  const o = runtime().siteOrigin
  const ld = { '@context': 'https://schema.org', '@type': 'AboutPage', name: 'About Vyra Herbals', url: o + '/about', mainEntity: { '@type': 'Organization', name: 'Vyra Herbals', url: o, founder: { '@type': 'Person', name: 'Sahera Banu' } } }
  return (
    <Doc title="About Us" h1="About Vyra Herbals" desc="Vyra Herbals makes 100% natural, handmade herbal hair care in Telangana, India. Meet founder Sahera Banu and learn why we say Truth in Every Drop." path="/about" ld={ld} active="about"
      intro="Truth in every drop. Herbal hair care, handmade in small batches and made to be honest.">
      <div class="about-hero">
        <img src="/static/img/brand/founder.webp" alt="Sahera Banu, founder of Vyra Herbals" width="420" height="460" loading="eager" />
        <div>
          <p>At Vyra Herbals we believe in the power of nature to nurture your hair. We craft hair care using only natural plant extracts, herbs and botanicals, with no sulphates, no parabens and no harsh chemicals.</p>
          <p>Our mission is simple: safe, effective hair care that you can trust, whether you want to nourish dry or frizzy hair, reduce hair fall or support healthy growth.</p>
          <div class="about-hero__btns"><a class="btn btn--sm" href="/shop">Shop the range</a><a class="btn btn--sm btn--outline" href="/testimonials">Read customer stories</a></div>
        </div>
      </div>

      <h2>Why choose Vyra Herbals?</h2>
      <ul class="about-points">
        <li><Icon n="leaf" /><div><b>Natural ingredients</b><span>Plant extracts, herbs and botanicals to nourish hair and scalp.</span></div></li>
        <li><Icon n="shield" /><div><b>Chemical-free</b><span>Free from sulphates, parabens and other harsh chemicals that can damage hair.</span></div></li>
        <li><Icon n="drop" /><div><b>Real, honest results</b><span>Formulated for visible results over weeks of regular use, and we say so plainly.</span></div></li>
        <li><Icon n="check" /><div><b>Certified</b><span>ISO 9001:2015 and GMP certified, MSME registered.</span></div></li>
      </ul>

      <h2>Our products</h2>
      <div class="about-prods">
        <a href="/category/hair-oil"><b>Herbal Hair Oil</b><span>Made with nine botanicals to reduce hair fall, promote growth, strengthen strands and add shine.</span></a>
        <a href="/category/shampoo"><b>Herbal Shampoo</b><span>Cleanses the scalp gently while giving moisture and nourishment for healthy hair.</span></a>
        <a href="/category/combs-tools"><b>Neem Combs</b><span>Neem is naturally antibacterial and antifungal. Helps scalp health and dandruff.</span></a>
        <a href="/category/combs-tools"><b>Scalp Massager</b><span>Soft bristles clean and massage the scalp, improving circulation and easing stress.</span></a>
      </div>

      <h2 id="story">Our story: from personal struggle to shared success</h2>
      <p>At Vyra Herbals every bottle tells a story, and it begins with the founder. I am Sahera Banu. I did not start this journey as a businesswoman, but as someone struggling with hair problems, just like you. I dealt with thinning hair, excessive breakage and a lack of shine. After trying countless products with no results, it was one of the toughest periods of my life, and I felt hopeless and frustrated.</p>
      <p>There were moments when I wanted to give up entirely. But then something shifted. I decided to take matters into my own hands and started experimenting with natural ingredients at home. It was a journey of trial, but slowly I began to see a difference. Over time my hair became noticeably stronger, glossier and healthier with each application.</p>
      <p>Seeing my own success, I began sharing my homemade solutions with friends who were facing similar issues. They too saw remarkable improvements. One friend remarked, &ldquo;My hair hasn&rsquo;t felt this healthy in years,&rdquo; while another said, &ldquo;I&rsquo;ve finally found a solution that works for me.&rdquo; These consistent results were incredibly encouraging.</p>
      <p>That is how Vyra Herbals was born, from a desire to find a solution, a love for natural ingredients and a passion for helping others reach their hair goals. Vyra Herbals is more than a brand; it is a community of people who believe in the power of nature to nurture and beautify.</p>
      <p>So if you are reading this and struggling with your hair, you are not alone, and there is hope. We understand your frustration because we have been there. Join us in embracing natural, healthy hair.</p>
      <p class="about-sig"><b>Sahera Banu</b> Founder, Vyra Herbals</p>

      <div class="about-certs">
        {['iso', 'gmp', 'msme', 'sulphate-free'].map((c) => (<img src={`/static/img/certs/${c}.webp`} alt={`${c.toUpperCase()} certification`} width="96" height="96" loading="lazy" />))}
      </div>
    </Doc>
  )
}

/* ------------------------------------------------------------------ Contact */
export const Contact = () => {
  const o = runtime().siteOrigin
  const ld = { '@context': 'https://schema.org', '@type': 'ContactPage', url: o + '/contact', mainEntity: { '@type': 'Organization', name: 'Vyra Herbals', email: site.email, telephone: site.phone, address: { '@type': 'PostalAddress', streetAddress: site.address[0].replace(/,$/, ''), addressLocality: 'Mancherial', addressRegion: 'Telangana', postalCode: '504231', addressCountry: 'IN' } } }
  return (
    <Doc title="Contact Us" h1="Contact us" desc="Contact Vyra Herbals by WhatsApp, phone or email for help with orders, products and wholesale enquiries." path="/contact" ld={ld} active="contact"
      intro="Questions about an order or which product is right for you? We are happy to help.">
      <div class="contact-grid">
        <div class="contact-cards">
          <a class="contact-card" href={`https://wa.me/${site.whatsapp}`} rel="noopener"><Icon n="chat" /><div><b>WhatsApp</b><span>{site.phone}</span></div></a>
          <a class="contact-card" href={`tel:${tel}`}><Icon n="headset" /><div><b>Call us</b><span>{site.phone}</span></div></a>
          <a class="contact-card" href={`mailto:${site.email}`}><Icon n="chat" /><div><b>Email</b><span>{site.email}</span></div></a>
          <div class="contact-card"><Icon n="pin" /><div><b>Address</b><span>{site.address[0]} {site.address[1]}</span></div></div>
          <div class="contact-card"><Icon n="check" /><div><b>Hours</b><span>Monday to Saturday</span></div></div>
          <div class="contact-social"><a href={site.instagram} rel="noopener" aria-label="Instagram"><Icon n="insta" /></a><a href={site.youtube} rel="noopener" aria-label="YouTube"><Icon n="play" /></a></div>
        </div>
        <form class="card-panel contact-form" id="contact-form" data-wa={site.whatsapp} data-mail={site.email}>
          <h2>Send us a message</h2>
          <div class="field"><label for="cf-name">Your name</label><input id="cf-name" name="name" required autocomplete="name" /></div>
          <div class="field"><label for="cf-phone">Phone (optional)</label><input id="cf-phone" name="phone" inputmode="tel" autocomplete="tel" /></div>
          <div class="field"><label for="cf-msg">How can we help?</label><textarea id="cf-msg" name="msg" rows={4} required placeholder="Order ID, product question, wholesale enquiry..." /></div>
          <div class="contact-form__btns">
            <button class="btn" type="submit" data-via="wa">Send on WhatsApp</button>
            <button class="btn btn--outline" type="submit" data-via="mail">Send by email</button>
          </div>
          <p class="doc__meta">This opens WhatsApp or your email app with your message ready to send. Nothing is stored on this page.</p>
        </form>
      </div>
    </Doc>
  )
}

/* ------------------------------------------------------------------ Journal */
const BlogCard = ({ b, eager }: { b: Blog; eager?: boolean }) => (
  <article class="blog-card">
    <a class="blog-card__img" href={`/blogs/${b.slug}`} aria-label={b.title}>
      <img src={b.imageSmall || b.image} alt={`${b.title}: ${b.category} guide from Vyra Herbals`} width="640" height="400" loading={eager ? 'eager' : 'lazy'} decoding="async" />
    </a>
    <div class="blog-card__body">
      <div class="blog-card__meta"><span>{b.category}</span><span>{b.minutes} min read</span></div>
      <h3><a href={`/blogs/${b.slug}`}>{b.title}</a></h3>
      <p>{blogDesc(b, 170)}</p>
      <a class="link-more" href={`/blogs/${b.slug}`}>Read article <Icon n="arrow" /></a>
    </div>
  </article>
)

export const BlogList = () => {
  const o = runtime().siteOrigin
  const ld = { '@context': 'https://schema.org', '@type': 'Blog', name: 'Vyra Herbals Journal', url: o + '/blogs', blogPost: journal.map((b) => ({ '@type': 'BlogPosting', headline: b.title, url: `${o}/blogs/${b.slug}`, datePublished: b.date })) }
  return (
    <Layout title="Herbal Hair Care Journal: Tips & Guides | Vyra Herbals" desc="Practical guides on herbal hair oiling, hair fall, scalp care and natural ingredients like rosemary and neem, from the Vyra Herbals team." active="blog" canonicalPath="/blogs" ld={ld}>
      <div class="wrap">
        <header class="page-head">
          <Crumbs items={[{ href: '/', label: 'Home' }, { label: 'Journal' }]} />
          <h1 class="h2">The Vyra journal</h1>
          <p class="section__sub">Herbal hair care guides, routines and ingredient deep-dives.</p>
        </header>
        <h2 class="sr-only">Latest articles</h2>
        <div class="blog-grid">{journal.map((b, i) => (<BlogCard b={b} eager={i < 2} />))}</div>
      </div>
    </Layout>
  )
}

export const BlogPost = ({ b }: { b: Blog }) => {
  const o = runtime().siteOrigin
  const url = `${o}/blogs/${b.slug}`
  const img = b.image ? o + b.image : undefined
  const ld = [
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: o + '/' }, { '@type': 'ListItem', position: 2, name: 'Journal', item: o + '/blogs' }, { '@type': 'ListItem', position: 3, name: b.title, item: url }] },
    { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: b.title.slice(0, 110), description: blogDesc(b, 200), image: img ? [img] : undefined, datePublished: b.date, dateModified: b.date, mainEntityOfPage: { '@type': 'WebPage', '@id': url },
      articleSection: b.category, inLanguage: 'en-IN', wordCount: b.html.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length,
      about: [{ '@type': 'Thing', name: 'Hair care' }, { '@type': 'Thing', name: b.category }], isPartOf: { '@type': 'Blog', name: 'Vyra Herbals Journal', url: o + '/blogs' },
      author: { '@type': 'Person', name: b.author.replace(/\s*\(.*\)$/, ''), ...(b.author.startsWith('Sahera') ? { jobTitle: 'Founder, Vyra Herbals', url: o + '/about' } : {}) }, publisher: { '@type': 'Organization', name: 'Vyra Herbals', url: o + '/', logo: { '@type': 'ImageObject', url: o + '/static/img/brand/logo.webp' } } },
  ]
  const more = journal.filter((x) => x.slug !== b.slug).slice(0, 3)
  const picks = bestSellers().slice(0, 4)
  return (
    <Layout title={`${b.title} | Vyra Herbals`} desc={blogDesc(b)} active="blog" canonicalPath={`/blogs/${b.slug}`} image={b.image || undefined} ogType="article" ld={ld}>
      <div class="wrap article-wrap">
        <header class="page-head">
          <Crumbs items={[{ href: '/', label: 'Home' }, { href: '/blogs', label: 'Journal' }, { label: b.title }]} />
          <h1 class="h2 article__title">{b.title}</h1>
          <p class="doc__meta">By {b.author} &middot; <time datetime={b.date.slice(0, 10)}>{fmt(b.date)}</time> &middot; {b.minutes} min read</p>
        </header>
        {b.image && <img class="article__hero" src={b.image} alt={`${b.title} - illustration`} width="1200" height="675" fetchpriority="high" />}
        <article class="prose article">{raw(b.support ? b.html : linkify(b.html))}</article>
        {b.support ? null : (
          <section class="article__shop" aria-label="Shop the range">
            <SectionHead eyebrow="From the article" title="Try the herbal range" more={{ href: '/shop', label: 'Shop all' }} />
            <div class="grid-products">{picks.map((f) => (<ProductCard f={f} />))}</div>
          </section>
        )}
        {more.length > 0 && !b.support && (
          <section class="article__more" aria-label="More articles">
            <SectionHead title="Keep reading" more={{ href: '/blogs', label: 'All articles' }} />
            <div class="blog-grid">{more.map((x) => (<BlogCard b={x} />))}</div>
          </section>
        )}
        <SupportStrip />
      </div>
    </Layout>
  )
}


/* ------------------------------------------------------------------ 12-week routine */
export const KitRoutine = () => (
  <>
    <ul class="routine-need" aria-label="What you need">{KIT_ROUTINE.needs.map((n) => <li>{n}</li>)}</ul>
    <ol class="routine-steps">{KIT_ROUTINE.steps.map((x) => (<li><h3>{x.h}</h3><p>{x.p}</p></li>))}</ol>
    <p class="routine-note"><b>Tip:</b> {KIT_ROUTINE.tip}</p>
  </>
)

export const RoutinePage = () => {
  const o = runtime().siteOrigin
  const kit = productBySlug('vyra-healthy-hair-kit') || productBySlug('vyra-all-in-one-hair-growth-kit')
  const oil = productBySlug('VYRA-OIL-100')
  const ld = {
    '@context': 'https://schema.org', '@type': 'HowTo', name: 'Vyra 12-week herbal hair routine',
    description: 'A weekly mask, oil and shampoo routine, followed for 12 weeks (90 days).',
    totalTime: 'P84D', supply: KIT_ROUTINE.needs.map((n) => ({ '@type': 'HowToSupply', name: n })),
    step: KIT_ROUTINE.steps.map((x, i) => ({ '@type': 'HowToStep', position: i + 1, name: x.h, text: x.p, url: o + '/routine#step-' + (i + 1) })),
  }
  return (
    <Doc title="12-Week Hair Routine" h1="The 12-week routine" path="/routine" active="routine" ld={ld}
      desc="Vyra's 12-week herbal hair routine: weekly hair mask, scalp oil and mild shampoo. Simple steps, 90 days, consistent results."
      intro="Hair grows slowly. Give any routine 12 weeks (90 days) before you judge it. Here is exactly what to do each week.">
      <h2>What 12 weeks looks like</h2>
      <div class="routine-weeks">{WEEKS.map((w) => (<div><h3>{w.h}</h3><p>{w.p}</p></div>))}</div>
      <h2>Your weekly routine</h2>
      <KitRoutine />
      <h2>Start your 12 weeks</h2>
      <p>The kit has everything in one box. If you would rather start small, begin with the hair oil and add the rest as you go.</p>
      <p style="display:flex;flex-wrap:wrap;gap:10px">
        {kit && <a class="btn" href={`/product/${kit.slug}`}>See the kit {kit.price ? `- ${inr(kit.price)}` : ''}</a>}
        {oil && <a class="btn btn--outline" href="/product/VYRA-OIL-100">Start with Hair Oil - {inr(oil.price)}</a>}
      </p>
      <p class="doc__meta">Results vary from person to person. This is general hair care guidance, not medical advice.</p>
    </Doc>
  )
}
