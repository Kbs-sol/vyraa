import { Layout, Crumbs } from '../components'
import { site } from '../lib/catalog'

const Shell = ({ title, children }: { title: string; children: any }) => (
  <Layout title={`${title} | Vyra Herbals`} active="" noCanonical>
    <div class="wrap" style="max-width:640px">{children}</div>
  </Layout>
)

export const ReturnPage = () => (
  <Shell title="Confirming your order">
    <div class="card-panel" id="ret-mount" role="status" aria-live="polite" style="margin-top:24px;text-align:center">
      <h1 class="h2" id="ret-msg">Confirming your order...</h1>
      <p class="section__sub" id="ret-sub">Please do not close this page.</p>
    </div>
  </Shell>
)

export const OrderPlaced = ({ id }: { id: string }) => (
  <Shell title="Order confirmed">
    <header class="page-head"><Crumbs items={[{ href: '/', label: 'Home' }, { label: 'Order confirmed' }]} /><h1 class="h2">Thank you. Your order is confirmed.</h1></header>
    <div class="card-panel" id="op-mount" data-order-id={id}>
      <div id="op-body"><p>Loading your order details...</p></div>
      <p class="section__sub" style="margin-top:12px">You will receive order and shipping updates on WhatsApp. Need help? {site.phone} or {site.email}.</p>
    </div>
    <p style="margin-top:16px"><a class="btn btn--outline btn--sm" href="/shop">Continue shopping</a></p>
  </Shell>
)

export const PaymentFailed = () => (
  <Shell title="Payment not completed">
    <header class="page-head"><h1 class="h2">Your payment was not completed</h1></header>
    <div class="card-panel">
      <p>No order was placed and no money is held for an unsuccessful payment. If an amount was debited it is refunded automatically by your bank within a few working days.</p>
      <p style="margin-top:12px;display:flex;gap:10px;flex-wrap:wrap"><a class="btn btn--sm" href="/shop">Back to shop</a><a class="btn btn--outline btn--sm" href={`https://wa.me/${site.whatsapp}`} rel="noopener">Order on WhatsApp</a></p>
    </div>
  </Shell>
)
