import { Layout, Crumbs, SectionHead } from '../components'
import { site, categories, concerns } from '../lib/catalog'

export const CartPage = ({ checkoutIntent = false }: { checkoutIntent?: boolean }) => (
  <Layout title={checkoutIntent ? 'Checkout | Vyra Herbals' : 'Your bag | Vyra Herbals'} active="shop">
    <div class="wrap" style="max-width:860px">
      <header class="page-head">
        <Crumbs items={[{ href: '/', label: 'Home' }, { label: checkoutIntent ? 'Checkout' : 'Your bag' }]} />
        <h1 class="h2">{checkoutIntent ? 'Secure checkout' : 'Your bag'}</h1>
        <p class="section__sub">Your bag is saved on this device. Secure checkout options are shown by Shiprocket when available.</p>
      </header>
      <section class="card-panel cart-page" aria-label="Shopping bag">
        <div id="cart-page-body" />
        <div id="cart-page-foot" />
      </section>
      {checkoutIntent && <span id="checkout-intent" hidden />}
    </div>
  </Layout>
)

export const ShiprocketReturnPage = () => (
  <Layout title="Verifying your checkout | Vyra Herbals">
    <div class="wrap" style="max-width:680px">
      <section class="card-panel status-card" id="shiprocket-return" aria-live="polite" data-state="verifying">
        <span class="eyebrow">Secure checkout</span>
        <h1 class="h2">Verifying your checkout</h1>
        <p class="section__sub" id="return-message">Please keep this page open while we confirm your order. Do not retry payment while verification is in progress.</p>
        <div class="status-card__actions" id="return-actions" hidden>
          <button type="button" class="btn btn--outline" data-retry-finalize>Try verification again</button>
          <a class="btn" href="/checkout" data-return-checkout hidden>Return to checkout</a>
          <a class="btn btn--outline" href="/contact">Contact support</a>
        </div>
      </section>
    </div>
  </Layout>
)

export const OrderPlacedPage = ({ id }: { id: string }) => (
  <Layout title="Order confirmation | Vyra Herbals">
    <div class="wrap" style="max-width:680px">
      <Crumbs items={[{ href: '/', label: 'Home' }, { label: 'Order confirmation' }]} />
      <section class="card-panel status-card" id="order-confirmation" data-order-id={id} aria-live="polite">
        <span class="eyebrow">Vyra Herbals</span>
        <h1 class="h2">Your order</h1>
        <p class="section__sub">Order reference: <b id="confirmation-id">{id}</b></p>
        <div id="confirmation-details"><p>Loading the order summary…</p></div>
        <form id="order-lookup-form" class="order-lookup" hidden>
          <p>For privacy, enter the email address used at checkout to view this order.</p>
          <div class="field"><label for="order-email">Checkout email</label><input id="order-email" name="email" type="email" autocomplete="email" required maxlength={254} /></div>
          <button class="btn btn--block" type="submit">View order</button>
          <p class="form-error" id="order-lookup-error" hidden />
        </form>
        <p class="section__sub" style="margin-top:20px">Need help? <a href={`tel:${site.phone.replace(/\s/g, '')}`} style="text-decoration:underline">Call {site.phone}</a> or <a href="/track-order" style="text-decoration:underline">track your order</a>.</p>
        <a class="btn btn--outline" style="margin-top:18px" href="/shop">Continue shopping</a>
      </section>
    </div>
  </Layout>
)

export const PaymentFailedPage = () => (
  <Layout title="Payment not completed | Vyra Herbals">
    <div class="wrap" style="max-width:680px">
      <section class="card-panel status-card">
        <span class="eyebrow">Checkout status</span>
        <h1 class="h2">Payment not completed</h1>
        <p class="section__sub">No order confirmation is available yet. Your bag remains saved on this device. Reopen checkout to review the available payment options, or contact support if you see a payment debit.</p>
        <div class="status-card__actions"><a class="btn" href="/checkout">Return to checkout</a><a class="btn btn--outline" href="/contact">Contact support</a></div>
      </section>
    </div>
  </Layout>
)

export const TransactionPage = ({ status }: { status: string }) => (
  <Layout title="Transaction status | Vyra Herbals">
    <div class="wrap" style="max-width:680px">
      <section class="card-panel status-card">
        <span class="eyebrow">Checkout status</span>
        <h1 class="h2">Payment status</h1>
        <p class="section__sub">We could not confirm a completed order from this link. Check your order email or contact support before trying to pay again.</p>
        <div class="status-card__meta"><span>Reference</span><b>{status}</b></div>
        <div class="status-card__actions"><a class="btn" href="/track-order">Track an order</a><a class="btn btn--outline" href="/contact">Contact support</a></div>
      </section>
    </div>
  </Layout>
)

export const AccountHandoffPage = ({ path, host }: { path: string; host: string }) => {
  const isLiveHost = host === 'www.vyraherbals.com' || host === 'vyraherbals.com'
  return (
    <Layout title="Customer account | Vyra Herbals">
      <div class="wrap" style="max-width:680px">
        <section class="card-panel status-card">
          <span class="eyebrow">Customer account</span>
          <h1 class="h2">Your account stays with Vyra Herbals</h1>
          <p class="section__sub">Sign-in, saved addresses, wishlists and existing order history remain on the current account service while this preview is tested.</p>
          {!isLiveHost ? <a class="btn" href={`${site.legacyBase}${path}`}>Open your account on the current store</a> : <p class="form-error">The account service origin is not configured separately for this host. Do not cut over the production domain until it is.</p>}
        </section>
      </div>
    </Layout>
  )
}

export const AboutPage = () => (
  <Layout title="About Vyra Herbals | Herbal hair care from Mandamarri" desc="Learn about Vyra Herbals, a family-run herbal hair-care brand based in Mandamarri, Telangana." active="">
    <div class="wrap" style="max-width:860px">
      <header class="page-head"><Crumbs items={[{ href: '/', label: 'Home' }, { label: 'About Vyra' }]} /><h1 class="h2">Truth in Every Drop</h1><p class="section__sub">Herbal hair care, made in Mandamarri, Telangana.</p></header>
      <article class="card-panel prose">
        <p>Vyra Herbals makes herbal hair-care products in Mandamarri, Telangana. The range includes hair oil, shampoo, hair masks, herbs, tools and routines for different hair-care needs.</p>
        <p>The storefront's product pages list the available sizes, ingredients, directions and pack contents. Read those details before choosing a product, and follow the directions on the product label.</p>
        <h2>Find a routine that fits</h2>
        <p>Visitors can browse by product, by hair concern, or start with the hair oil that is featured in Vyra's hair-oiling guide.</p>
        <div class="status-card__actions"><a class="btn" href="/category/hair-oil">Shop hair oil</a><a class="btn btn--outline" href="/concerns">Browse by concern</a></div>
      </article>
    </div>
  </Layout>
)

const faqs = [
  ['How long does delivery take?', 'Orders take 7–12 working days to deliver across India.'],
  ['Does Vyra Herbals offer cash on delivery?', 'Partial COD is available with ₹100 paid upfront. The remaining amount can be paid on delivery. Prepaid orders do not incur the extra charge.'],
  ['Can I track my order?', 'Yes. Once the order ships, use the tracking number from your email or text message on the Track Order page.'],
  ['Do you offer international shipping?', 'No. Shipping is currently available only within India.'],
  ['Can the products be used by men and women?', 'Yes. Vyra Herbals products are formulated for use by men and women.'],
  ['How long does a product take to show results?', 'Results vary from person to person. The current FAQ says they may appear in about 4 weeks, while some people may need 4 to 6 months.'],
  ['How often should I apply the hair oil?', 'The current FAQ recommends using the oil 1–2 times a week. Follow the product label and adjust for your scalp and hair needs.'],
  ['Can I leave the oil overnight?', 'The current FAQ says overnight use is possible. Follow the product directions and stop use if irritation occurs.'],
  ['Can the oil colour or fragrance change?', 'The current FAQ says natural ingredients can cause colour or fragrance changes. Check the label and contact support if you have a product-quality concern.'],
  ['Is the shampoo free from SLS and parabens?', 'The current FAQ states that the shampoo is free from SLS, SLES, silicones and parabens. Check the product label for the latest ingredient declaration.'],
  ['Can I cancel or modify an order?', 'The current FAQ says orders cannot be cancelled or modified after placement. Contact support for assistance.'],
  ['What is the exchange, return and refund policy?', 'The current FAQ says exchanges and refunds are not offered. Review the current terms and contact support before ordering if you have a question.'],
  ['Do you offer wholesale pricing?', 'Wholesale enquiries are handled by the sales team. Contact us to discuss your requirements.'],
  ['How can I provide feedback?', 'Use the Contact Us page or Vyra Herbals social channels to share feedback.'],
]

export const FaqPage = () => (
  <Layout title="FAQs | Vyra Herbals" desc="Delivery, payment, tracking and product-use questions for Vyra Herbals." active="">
    <div class="wrap" style="max-width:860px">
      <header class="page-head"><Crumbs items={[{ href: '/', label: 'Home' }, { label: 'FAQs' }]} /><h1 class="h2">Frequently asked questions</h1></header>
      <div class="faq-list">{faqs.map(([q, a]) => <details class="card-panel faq-item"><summary>{q}</summary><p>{a}</p></details>)}</div>
      <p class="section__sub" style="margin-top:20px">Need more help? <a href="/contact" style="text-decoration:underline">Contact Vyra Herbals</a>.</p>
    </div>
  </Layout>
)

export const ContactPage = () => (
  <Layout title="Contact Vyra Herbals | Customer support" desc="Contact Vyra Herbals for product and order support." active="">
    <div class="wrap" style="max-width:760px">
      <header class="page-head"><Crumbs items={[{ href: '/', label: 'Home' }, { label: 'Contact' }]} /><h1 class="h2">We’re here to help</h1><p class="section__sub">For product questions, order support or feedback, contact the Vyra Herbals team.</p></header>
      <div class="grid-products contact-grid">
        <a class="card-panel contact-card" href={`tel:${site.phone.replace(/\s/g, '')}`}><b>Call us</b><span>{site.phone}</span></a>
        <a class="card-panel contact-card" href={`mailto:${site.email}`}><b>Email</b><span>{site.email}</span></a>
        <a class="card-panel contact-card" href={`https://wa.me/${site.whatsapp}`} target="_blank" rel="noopener"><b>WhatsApp</b><span>Message Vyra Herbals</span></a>
      </div>
      <p class="section__sub" style="margin-top:20px">{site.address[0]}, {site.address[1]}</p>
    </div>
  </Layout>
)

export const PrivacyPage = () => (
  <Layout title="Privacy policy | Vyra Herbals" desc="How Vyra Herbals handles information submitted through the storefront.">
    <div class="wrap" style="max-width:820px"><header class="page-head"><Crumbs items={[{ href: '/', label: 'Home' }, { label: 'Privacy policy' }]} /><h1 class="h2">Privacy policy</h1></header>
      <article class="card-panel prose"><p>Your privacy is important to Vyra Herbals. We use information submitted through the storefront to provide requested services, process and support orders, and respond to enquiries.</p>
        <p>The storefront's optional analytics are disabled until you choose to allow them. If you accept, the site sends product-view, cart, checkout, purchase and WhatsApp-handoff events to Google Analytics. Event payloads exclude names, email addresses, phone numbers, shipping addresses and free-text search queries.</p>
        <p>Checkout, payment and shipping details are handled by the commerce and payment services that complete an order. To ask about information connected with an order, contact <a href={`mailto:${site.email}`}>{site.email}</a>.</p>
        <p>The production privacy statement is brief and does not identify retention periods or every service provider. The business owner should review this text and publish the complete applicable policy before replacing the production site.</p>
      </article>
    </div>
  </Layout>
)

export const TermsPage = () => (
  <Layout title="Terms and conditions | Vyra Herbals" desc="Terms for using the Vyra Herbals storefront and placing an order.">
    <div class="wrap" style="max-width:820px"><header class="page-head"><Crumbs items={[{ href: '/', label: 'Home' }, { label: 'Terms and conditions' }]} /><h1 class="h2">Terms and conditions</h1></header>
      <article class="card-panel prose"><p>These terms apply to use of the Vyra Herbals storefront. Product descriptions, ingredients, pack contents and directions are shown on the relevant product page. Read the label before use.</p>
        <h2>Orders and delivery</h2><p>The current FAQ states that delivery is available within India and usually takes 7–12 working days. Partial COD requires ₹100 paid upfront, with the balance payable on delivery. Order placement and payment options are confirmed by the checkout service.</p>
        <h2>Cancellation, exchange and refund</h2><p>The current FAQ states that an order cannot be cancelled or modified after placement and that exchanges and refunds are not offered. Contact customer support if an order or payment issue occurs.</p>
        <h2>Storefront content</h2><p>Storefront content is provided for personal shopping and product information. Do not republish or resell site content without written permission.</p>
        <p>The current production terms page is brief. The business owner must review this draft for legal accuracy before a production-domain cutover.</p>
      </article>
    </div>
  </Layout>
)

export type BlogRecord = { id?: string | number; title: string; handle: string; excerpt?: string; author?: string; image_url?: string; content?: string; published_at?: string | null }
const safeHref = (value: string) => {
  if (value.startsWith('/') && !value.startsWith('//')) return true
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password
  } catch {
    return false
  }
}
const inline = (text: string) => {
  const parts: any[] = []
  const re = /\[([^\]]+)\]\(([^)]+)\)/g
  let last = 0; let match: RegExpExecArray | null
  while ((match = re.exec(text))) {
    if (match.index > last) parts.push(text.slice(last, match.index))
    if (safeHref(match[2])) parts.push(<a href={match[2]}>{match[1]}</a>)
    else parts.push(match[1])
    last = re.lastIndex
  }
  if (last < text.length) parts.push(text.slice(last))
  return parts
}
const ArticleText = ({ content = '' }: { content?: string }) => {
  const blocks = content.replace(/\r/g, '').split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean)
  return <div class="prose">{blocks.map((block) => {
    if (/^#{1,3}\s/.test(block)) {
      const level = Math.min(3, (block.match(/^#+/) || ['##'])[0].length)
      const text = block.replace(/^#{1,3}\s*/, '')
      return level === 1 ? <h2>{inline(text)}</h2> : <h3>{inline(text)}</h3>
    }
    const lines = block.split('\n').map((line) => line.trim()).filter(Boolean)
    if (lines.every((line) => /^[-*]\s+/.test(line))) return <ul>{lines.map((line) => <li>{inline(line.replace(/^[-*]\s+/, ''))}</li>)}</ul>
    if (lines.every((line) => /^\d+[.)]\s+/.test(line))) return <ol>{lines.map((line) => <li>{inline(line.replace(/^\d+[.)]\s+/, ''))}</li>)}</ol>
    return <p>{lines.map((line, i) => <>{i ? <br /> : null}{inline(line)}</>)}</p>
  })}</div>
}

export const BlogIndexPage = ({ posts }: { posts: BlogRecord[] }) => (
  <Layout title="Journal | Vyra Herbals" desc="Hair-oiling guides and herbal hair-care articles from Vyra Herbals.">
    <div class="wrap"><header class="page-head"><Crumbs items={[{ href: '/', label: 'Home' }, { label: 'Journal' }]} /><h1 class="h2">The Vyra Journal</h1><p class="section__sub">Practical notes on hair oiling and herbal hair care.</p></header>
      {posts.length ? <div class="grid-products blog-grid">{posts.map((post) => <article class="card-panel blog-card"><a href={`/blogs/${encodeURIComponent(post.handle)}`}>{post.image_url && <img src={post.image_url} alt="" loading="lazy" />}<h2>{post.title}</h2><p>{post.excerpt || ''}</p><span class="link-more">Read article →</span></a></article>)}</div> : <div class="empty"><p>The journal is temporarily unavailable.</p><a class="btn btn--outline" href="/contact">Contact support</a></div>}
    </div>
  </Layout>
)

export const BlogDetailPage = ({ post }: { post: BlogRecord }) => (
  <Layout title={`${post.title} | Vyra Herbals`} desc={post.excerpt || post.title} image={post.image_url}>
    <article class="wrap blog-detail"><header class="page-head"><Crumbs items={[{ href: '/', label: 'Home' }, { href: '/blogs', label: 'Journal' }, { label: post.title }]} /><p class="eyebrow">{post.author || 'Vyra Herbals Journal'}</p><h1 class="h2">{post.title}</h1>{post.excerpt && <p class="section__sub">{post.excerpt}</p>}{post.image_url && <img class="blog-hero" src={post.image_url} alt="" fetchpriority="high" />}</header>
      <div class="card-panel blog-content"><ArticleText content={post.content} /></div>
      <aside class="tip blog-cta"><h2>Looking for a hair-oiling routine?</h2><p>Explore Vyra Herbals hair oil and review the ingredients, size and directions before choosing.</p><a class="btn" href="/category/hair-oil">Shop hair oil</a></aside>
    </article>
  </Layout>
)

export const AccountLinks = () => <nav class="account-links" aria-label="Customer account">{['/login', '/signup', '/profile', '/orders', '/wishlist'].map((p) => <a href={p}>{p.slice(1)}</a>)}</nav>
export { SectionHead }
