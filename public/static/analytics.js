/* Vyra Herbals analytics: GA4 + Meta Pixel (+ Conversions API relay) + Microsoft Clarity.
 * - Inert unless the server rendered #vyra-analytics (production host + IDs set).
 * - Vendor scripts load after the page is idle / first interaction, never blocking render.
 * - window.VyraTrack.track(name, data) is always safe to call (no-op when disabled).
 * - Every Meta event carries one event_id. The browser Pixel and the server relay (/api/capi) send the SAME id,
 *   so Meta de-duplicates them. The relay still delivers when ad-blockers or cookie limits stop the browser Pixel.
 * - Purchase uses a deterministic id (pur_<orderId>) and a persistent once-per-order guard. */
(function () {
  'use strict';
  var cfg = null;
  try { cfg = JSON.parse((document.getElementById('vyra-analytics') || {}).textContent || 'null'); } catch (e) {}
  var enabled = !!(cfg && (cfg.ga4 || cfg.meta || cfg.clarity));
  var queue = [], ready = false, loadedOnce = false;
  var uid = function (p) { return p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); };

  /* ---- first-party identifiers for Meta matching (no PII, no third-party cookies) ---- */
  function cookie(n) { var m = document.cookie.match(new RegExp('(?:^|; )' + n + '=([^;]*)')); return m ? decodeURIComponent(m[1]) : ''; }
  function setCookie(n, v, days) { try { document.cookie = n + '=' + encodeURIComponent(v) + ';path=/;max-age=' + days * 86400 + ';SameSite=Lax' + (location.protocol === 'https:' ? ';Secure' : ''); } catch (e) {} }
  function fbc() {
    var c = cookie('_fbc'); if (c) return c;
    var id = new URLSearchParams(location.search).get('fbclid');
    if (id) { c = 'fb.1.' + Date.now() + '.' + id; setCookie('_fbc', c, 90); return c; }
    return '';
  }
  function xid() {
    try { var k = localStorage.getItem('vyra_xid'); if (!k) { k = 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12); localStorage.setItem('vyra_xid', k); } return k; } catch (e) { return ''; }
  }
  fbc(); /* capture fbclid from ad clicks immediately */

  function loadScript(src) { var s = document.createElement('script'); s.async = true; s.src = src; document.head.appendChild(s); }

  /* ---- server relay (Conversions API) ---- */
  function relay(metaName, id, data, user) {
    if (!cfg || !cfg.capi) return;
    var ud = { fbp: cookie('_fbp') || undefined, fbc: fbc() || undefined, external_id: xid() || undefined };
    if (user) for (var k in user) if (user[k]) ud[k] = user[k];
    var body = JSON.stringify({ events: [{ event_name: metaName, event_id: id, event_time: Math.floor(Date.now() / 1000), event_source_url: location.href, custom_data: data || {}, user_data: ud }] });
    try { fetch('/api/capi', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true, credentials: 'omit' }).catch(function () {}); } catch (e) {}
  }

  function boot() {
    if (loadedOnce) return; loadedOnce = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
    if (cfg.ga4) {
      window.gtag('js', new Date());
      window.gtag('config', cfg.ga4, { anonymize_ip: true });
      loadScript('https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(cfg.ga4));
    }
    if (cfg.meta) {
      (function (f, b, e, v, n, t, s) { if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); }; if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = []; t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s); })(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
      window.fbq('init', cfg.meta, { external_id: xid() || undefined });
      var pv = uid('pv');
      window.fbq('track', 'PageView', {}, { eventID: pv });
      relay('PageView', pv, {});
    }
    if (cfg.clarity) {
      (function (c, l, a, r, i, t, y) { c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); }; t = l.createElement(r); t.async = 1; t.src = 'https://www.clarity.ms/tag/' + i; y = l.getElementsByTagName(r)[0]; y.parentNode.insertBefore(t, y); })(window, document, 'clarity', 'script', cfg.clarity);
    }
    ready = true; queue.splice(0).forEach(send);
  }

  /* our event -> [GA4 name, Meta name|null].
   * Shiprocket Fastrr fires InitiateCheckout to the same Pixel inside its checkout panel, so by default (cfg.fastrr) we do NOT send
   * a second InitiateCheckout to Meta (GA4 begin_checkout is still sent). Purchase: ours is sent unless cfg.fastrrPurchase says Fastrr
   * already reports it. Funnel events Fastrr cannot see (PageView, ViewContent, AddToCart, Search) are always ours. */
  var MAP = {
    view_item: ['view_item', 'ViewContent'], add_to_cart: ['add_to_cart', 'AddToCart'], view_cart: ['view_cart', null],
    begin_checkout: ['begin_checkout', 'InitiateCheckout'], search: ['search', 'Search'], purchase: ['purchase', 'Purchase'],
    select_item: ['select_item', null], generate_lead: ['generate_lead', 'Lead'], add_to_wishlist: ['add_to_wishlist', 'AddToWishlist']
  };
  function send(ev) {
    var m = MAP[ev.name] || [ev.name, null], d = ev.data || {}, id = ev.id;
    var metaName = m[1];
    if (cfg.fastrr && metaName === 'InitiateCheckout') metaName = null;
    if (cfg.fastrrPurchase && metaName === 'Purchase') metaName = null;
    if (cfg.ga4 && window.gtag) { try { window.gtag('event', m[0], d.ga || {}); } catch (e) {} }
    if (cfg.meta && metaName) {
      var md = d.meta || {};
      if (window.fbq) { try { window.fbq('track', metaName, md, { eventID: id }); } catch (e) {} }
      relay(metaName, id, md, d.user);
    }
    if (cfg.clarity && window.clarity && ev.name !== 'view_cart') { try { window.clarity('event', ev.name); } catch (e) {} }
  }
  function track(name, data, opts) {
    if (!enabled) return;
    var ev = { name: name, data: data, id: (opts && opts.id) || uid(name.slice(0, 3)) };
    if (ready) send(ev); else queue.push(ev);
  }

  /* Build GA4 + Meta payloads from {sku,id,name,price,qty,label} lines. content_ids = store SKU slug = product feed id. */
  function items(lines) {
    return lines.map(function (l) { return { item_id: String(l.sku || l.id), item_name: l.name, item_brand: 'Vyra Herbals', item_variant: l.label || undefined, price: +l.price, quantity: +l.qty || 1 }; });
  }
  function payload(lines, extra) {
    var it = items(lines), value = it.reduce(function (a, i) { return a + i.price * i.quantity; }, 0);
    var qty = it.reduce(function (a, i) { return a + i.quantity; }, 0);
    var ga = { currency: 'INR', value: value, items: it };
    var meta = {
      currency: 'INR', value: value, content_type: 'product', num_items: qty,
      content_ids: it.map(function (i) { return i.item_id; }),
      contents: it.map(function (i) { return { id: i.item_id, quantity: i.quantity, item_price: i.price }; }),
      content_name: it.map(function (i) { return i.item_name; }).join(', ').slice(0, 120)
    };
    if (extra) for (var k in extra) { ga[k] = extra[k]; }
    return { ga: ga, meta: meta };
  }
  window.VyraTrack = { enabled: enabled, track: track, payload: payload, uid: uid };
  if (!enabled) return;

  /* Load after the page is idle, or on first interaction, whichever is first (protects LCP/INP). */
  var fired = false;
  function go() { if (fired) return; fired = true; ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach(function (t) { removeEventListener(t, go); }); boot(); }
  ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach(function (t) { addEventListener(t, go, { passive: true, once: true }); });
  function schedule() { (window.requestIdleCallback || function (f) { return setTimeout(f, 2500); })(go, { timeout: 4000 }); }
  if (document.readyState === 'complete') schedule(); else addEventListener('load', schedule);
})();
