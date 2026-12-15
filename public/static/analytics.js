/* Vyra Herbals analytics: GA4 + Meta Pixel + Microsoft Clarity.
 * - Inert unless the server rendered #vyra-analytics (production host + IDs set).
 * - Vendor scripts load after the page is idle / first interaction, never blocking render.
 * - window.VyraTrack.track(name, data) is always safe to call (no-op when disabled).
 * - Meta Purchase / InitiateCheckout / AddPaymentInfo are owned by Shiprocket Fastrr; we send GA4 only for those. */
(function () {
  'use strict';
  var cfg = null;
  try { cfg = JSON.parse((document.getElementById('vyra-analytics') || {}).textContent || 'null'); } catch (e) {}
  var enabled = !!(cfg && (cfg.ga4 || cfg.meta || cfg.clarity));
  var queue = [], ready = false, loadedOnce = false;
  var uid = function (p) { return p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); };

  function loadScript(src) { var s = document.createElement('script'); s.async = true; s.src = src; document.head.appendChild(s); }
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
      window.fbq('init', cfg.meta);
      window.fbq('track', 'PageView', {}, { eventID: uid('pv') });
    }
    if (cfg.clarity) {
      (function (c, l, a, r, i, t, y) { c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); }; t = l.createElement(r); t.async = 1; t.src = 'https://www.clarity.ms/tag/' + i; y = l.getElementsByTagName(r)[0]; y.parentNode.insertBefore(t, y); })(window, document, 'clarity', 'script', cfg.clarity);
    }
    ready = true; queue.splice(0).forEach(send);
  }

  /* our event -> [GA4 name, Meta name|null] */
  var MAP = {
    view_item: ['view_item', 'ViewContent'], add_to_cart: ['add_to_cart', 'AddToCart'], view_cart: ['view_cart', null],
    begin_checkout: ['begin_checkout', null], search: ['search', 'Search'], purchase: ['purchase', null],
    select_item: ['select_item', null], generate_lead: ['generate_lead', 'Lead']
  };
  function send(ev) {
    var m = MAP[ev.name] || [ev.name, null], d = ev.data || {}, id = ev.id;
    if (cfg.ga4 && window.gtag) { try { window.gtag('event', m[0], d.ga || {}); } catch (e) {} }
    if (cfg.meta && m[1] && window.fbq) { try { window.fbq('track', m[1], d.meta || {}, { eventID: id }); } catch (e) {} }
    if (cfg.clarity && window.clarity && ev.name !== 'view_cart') { try { window.clarity('event', ev.name); } catch (e) {} }
  }
  function track(name, data) {
    if (!enabled) return;
    var ev = { name: name, data: data, id: uid(name.slice(0, 3)) };
    if (ready) send(ev); else queue.push(ev);
  }
  /* Build GA4 + Meta payloads from {id,name,price,qty,category} lines. */
  function items(lines) {
    return lines.map(function (l) { return { item_id: String(l.sku || l.id), item_name: l.name, item_brand: 'Vyra Herbals', item_variant: l.label || undefined, price: +l.price, quantity: +l.qty || 1 }; });
  }
  function payload(lines, extra) {
    var it = items(lines), value = it.reduce(function (a, i) { return a + i.price * i.quantity; }, 0);
    var ga = { currency: 'INR', value: value, items: it };
    var meta = { currency: 'INR', value: value, content_type: 'product', content_ids: it.map(function (i) { return i.item_id; }), contents: it.map(function (i) { return { id: i.item_id, quantity: i.quantity }; }), content_name: it[0] && it[0].item_name };
    if (extra) for (var k in extra) { ga[k] = extra[k]; }
    return { ga: ga, meta: meta };
  }
  window.VyraTrack = { enabled: enabled, track: track, payload: payload };
  if (!enabled) return;

  /* Load after the page is idle, or on first interaction, whichever is first (protects LCP/INP). */
  var fired = false;
  function go() { if (fired) return; fired = true; ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach(function (t) { removeEventListener(t, go); }); boot(); }
  ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach(function (t) { addEventListener(t, go, { passive: true, once: true }); });
  function schedule() { (window.requestIdleCallback || function (f) { return setTimeout(f, 2500); })(go, { timeout: 4000 }); }
  if (document.readyState === 'complete') schedule(); else addEventListener('load', schedule);
})();
