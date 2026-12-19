import { Layout, Crumbs, Icon } from '../components'
import { site } from '../lib/catalog'

const Shell = ({ title, children }: { title: string; children: any }) => (
  <Layout title={`${title} | Vyra Herbals`} active="" noCanonical>
    <div class="wrap result">{children}</div>
  </Layout>
)
const wa = (text: string) => `https://wa.me/${site.whatsapp}?text=${encodeURIComponent(text)}`

/** Landing page after Shiprocket / the payment gateway. Verifies server-side, then redirects. */
export const ReturnPage = () => (
  <Shell title="Confirming your order">
    <div class="result-card result-card--wait" id="ret-mount" role="status" aria-live="polite">
      <span class="spinner" aria-hidden="true" />
      <h1 class="h2" id="ret-msg">Confirming your order...</h1>
      <p class="section__sub" id="ret-sub">We are verifying your payment with the bank. This takes a few seconds, please do not close this page.</p>
      <div class="result-actions" id="ret-actions" hidden />
    </div>
  </Shell>
)

export const OrderPlaced = ({ id }: { id: string }) => (
  <Shell title="Order confirmed">
    <div class="result-card result-card--ok" id="op-mount" data-order-id={id} data-wa={site.whatsapp}>
      <span class="result-icon result-icon--ok" aria-hidden="true"><Icon n="check" /></span>
      <h1 class="h2">Thank you, your order is confirmed</h1>
      <p class="section__sub">We have received your order and payment. A confirmation is on its way to you on WhatsApp, SMS and email.</p>
      <dl class="result-facts">
        <div><dt>Order ID</dt><dd id="op-id">{id}</dd></div>
        <div><dt>Estimated delivery</dt><dd id="op-eta">7 to 12 working days</dd></div>
      </dl>
      <div class="result-actions">
        <a class="btn" id="op-track" href={`/track-order?id=${encodeURIComponent(id)}`}><Icon n="truck" /> Track order</a>
        <a class="btn btn--outline" id="op-wa" href={wa(`Hi Vyra Herbals, I need help with my order ${id}.`)} rel="noopener"><Icon n="chat" /> WhatsApp support</a>
      </div>
      <div id="op-body" class="result-summary" aria-live="polite" />
      <p class="result-note">Your tracking link is sent as soon as the courier generates it. You can also check progress any time on the Track order page.</p>
      <p><a class="link-more" href="/shop">Continue shopping <Icon n="arrow" /></a></p>
    </div>
  </Shell>
)

export const PaymentFailed = () => (
  <Shell title="Payment not completed">
    <div class="result-card result-card--fail" id="pf-mount" data-wa={site.whatsapp}>
      <span class="result-icon result-icon--fail" aria-hidden="true"><Icon n="x" /></span>
      <h1 class="h2">Your payment did not go through</h1>
      <p class="section__sub">No order has been placed and you have not been charged for this attempt. If an amount was debited, your bank reverses it automatically, usually within 5 to 7 working days.</p>
      <p class="result-reassure"><Icon n="shield" /> Your cart is saved. You can try again with the same items.</p>
      <div class="result-actions">
        <button type="button" class="btn" id="pf-retry"><Icon n="lock" /> Retry payment</button>
        <a class="btn btn--outline" id="pf-support" href={wa('Hi Vyra Herbals, my payment failed while ordering. Can you help me complete my order?')} rel="noopener"><Icon n="headset" /> Contact support</a>
      </div>
      <p class="result-note" id="pf-note" hidden />
      <p class="result-note">Tip: if UPI keeps failing, try another UPI app, a card, or choose partial Cash on Delivery at checkout. Questions? <a href={`tel:${site.phone.replace(/\s/g, '')}`}>{site.phone}</a></p>
      <p><a class="link-more" href="/shop">Back to shop <Icon n="arrow" /></a></p>
    </div>
  </Shell>
)
void Crumbs
