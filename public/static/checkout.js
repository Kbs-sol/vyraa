/* Vyra Herbals - checkout hand-off (storefront side only; all business logic lives on the backend).
 * Primary : Shiprocket Fastrr headless checkout (guest friendly: OTP, saved addresses, UPI/cards/COD).
 * Fallback: WhatsApp ordering (server flow: address -> pay link / Rs100 advance COD -> Easebuzz).
 * The browser only ever sends {id, quantity}; prices are re-read from the database by the backend. */
(function () {
  'use strict';
  var DATA = {}; try { DATA = JSON.parse(document.getElementById('vyra-data').textContent); } catch (e) {}
  var API = (DATA.api || '').replace(/\/$/, '');
  var $ = function (s, r) { return (r || document).querySelector(s); };

  function toast(msg) {
    var t = $('#toast'); if (!t) return;
    t.innerHTML = '<span></span>'; t.firstChild.textContent = msg; t.classList.add('is-on');
    setTimeout(function () { t.classList.remove('is-on'); }, 3200);
  }
  function jfetch(path, opts, ms) {
    var ctrl = new AbortController(), timer = setTimeout(function () { ctrl.abort(); }, ms || 12000);
    opts = opts || {}; opts.signal = ctrl.signal;
    return fetch(API + path, opts).finally(function () { clearTimeout(timer); });
  }

  /* ---- status: once per page load; any failure = Fastrr unavailable ---- */
  var statusP;
  function status() {
    if (!statusP) statusP = jfetch('/api/shiprocket/status', {}, 4000)
      .then(function (r) { return r.ok ? r.json() : { enabled: false }; })
      .then(function (j) { return j && j.enabled && j.scriptUrl ? j : { enabled: false }; })
      .catch(function () { return { enabled: false }; });
    return statusP;
  }
  var scriptP;
  function loadScript(st) {
    if (window.HeadlessCheckout) return Promise.resolve();
    if (scriptP) return scriptP;
    scriptP = new Promise(function (resolve, reject) {
      if (st.styleUrl) { var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = st.styleUrl; document.head.appendChild(l); }
      var timer = setTimeout(function () { reject(new Error('script timeout')); }, 8000);
      var s = document.createElement('script'); s.src = st.scriptUrl; s.async = true;
      s.onload = function () { clearTimeout(timer); window.HeadlessCheckout ? resolve() : reject(new Error('HeadlessCheckout missing')); };
      s.onerror = function () { clearTimeout(timer); reject(new Error('script failed')); };
      document.head.appendChild(s);
    }).catch(function (e) { scriptP = null; throw e; });
    return scriptP;
  }

  /* ---- allow payment APIs inside Fastrr / gateway iframes (Samsung Internet + Chrome Android snapshot the policy at connect) ---- */
  function allowPayment(iframe) {
    var cur = (iframe.getAttribute('allow') || '').trim();
    if (/\bpayment\s+\*/.test(cur)) return;
    var parts = cur.split(';').map(function (x) { return x.trim(); }).filter(function (x) { return x && !/^payment\b/i.test(x); });
    parts.push('payment *'); iframe.setAttribute('allow', parts.join('; '));
  }
  function grant(nodes) {
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i]; if (!(n instanceof Element)) continue;
      if (n.tagName === 'IFRAME') allowPayment(n); else n.querySelectorAll('iframe').forEach(allowPayment);
    }
  }
  function installHooks() {
    var o = { prepend: Element.prototype.prepend, append: Element.prototype.append, ac: Node.prototype.appendChild, ib: Node.prototype.insertBefore, ce: document.createElement.bind(document), push: history.pushState.bind(history) };
    Element.prototype.prepend = function () { try { grant(arguments); } catch (e) {} return o.prepend.apply(this, arguments); };
    Element.prototype.append = function () { try { grant(arguments); } catch (e) {} return o.append.apply(this, arguments); };
    Node.prototype.appendChild = function (n) { try { grant([n]); } catch (e) {} return o.ac.call(this, n); };
    Node.prototype.insertBefore = function (n, c) { try { grant([n]); } catch (e) {} return o.ib.call(this, n, c); };
    document.createElement = function (t, op) { var el = o.ce(t, op); if (typeof t === 'string' && t.toLowerCase() === 'iframe') { try { allowPayment(el); } catch (e) {} } return el; };
    // Fastrr appends attributes[fastrr_redirect*] with pushState: keep the URL clean
    history.pushState = function (st, ti, url) {
      if (typeof url === 'string' && url.indexOf('fastrr_redirect') > -1) {
        try { var u = new URL(url, location.href); ['attributes[fastrr_redirect_uuid]', 'attributes[fastrr_redirect]', 'attributes[fastrr_redirect_time]'].forEach(function (k) { u.searchParams.delete(k); }); history.replaceState(st, ti, u.toString()); } catch (e) {}
        return;
      }
      return o.push(st, ti, url);
    };
    var mo = new MutationObserver(function () { document.querySelectorAll('iframe').forEach(allowPayment); });
    mo.observe(document.body, { childList: true, subtree: true });
    return function restore() {
      Element.prototype.prepend = o.prepend; Element.prototype.append = o.append;
      Node.prototype.appendChild = o.ac; Node.prototype.insertBefore = o.ib;
      document.createElement = o.ce; history.pushState = o.push; mo.disconnect();
    };
  }
  function closeDrawer() {
    ['headless-container', 'fastrr-main-container', 'fastrr-pre-loader'].forEach(function (id) { var e = document.getElementById(id); if (e) e.remove(); });
    document.body.style.overflow = ''; document.body.style.height = '';
  }

  /* ---- WhatsApp fallback (server-side flow; never marks an order paid from the browser) ---- */
  function whatsappFallback(lines, total, inr) {
    var rows = lines.map(function (l) { return l.qty + ' x ' + l.name + (l.label ? ' (' + l.label + ')' : '') + ' - ' + inr(l.price * l.qty); });
    var msg = 'Hi Vyra Herbals, I would like to order:\n' + rows.join('\n') + '\nTotal: ' + inr(total);
    window.open('https://wa.me/' + DATA.whatsapp + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
  }

  var busy = false;
  /**
   * lines: [{sku, id, qty, name, label, price}], opts: {couponCode, scope, inr, onBusy(bool)}
   */
  function start(lines, opts) {
    opts = opts || {};
    if (busy || !lines.length) return;
    var setBusy = function (b) { busy = b; if (opts.onBusy) opts.onBusy(b); };
    var apiLines = lines.map(function (l) { return { id: l.id, quantity: l.qty }; });
    if (apiLines.some(function (l) { return !(l.id > 0); })) { toast('This item is being updated. Please try again shortly.'); return; }
    setBusy(true);
    var total = lines.reduce(function (a, l) { return a + l.price * l.qty; }, 0);
    var fallback = function (why) {
      try { console.warn('[checkout] Fastrr unavailable:', why); } catch (e) {}
      setBusy(false);
      toast('Secure checkout is busy. Opening WhatsApp ordering...');
      setTimeout(function () { whatsappFallback(lines, total, opts.inr || String); }, 600);
    };
    status().then(function (st) {
      if (!st.enabled) throw new Error('disabled');
      return loadScript(st).then(function () { return st; });
    }).then(function () {
      return jfetch('/api/shiprocket/token', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: apiLines, scope: opts.scope || 'cart', couponCode: opts.couponCode || null }),
      });
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (j) {
        if (!res.ok || !j.token) throw new Error(j.error || ('token ' + res.status));
        return j;
      });
    }).then(function (j) {
      // Fastrr reads the whole cart from this global; the button attributes only carry the first line.
      window.__fastrr_cart = apiLines.map(function (l) { return { variant_id: String(l.id + 9000000000), quantity: l.quantity }; });
      var restore = installHooks();
      var failTimer;
      var done = function () { clearTimeout(failTimer); window.removeEventListener('message', onMsg, true); try { restore(); } catch (e) {} setBusy(false); };
      // If Shiprocket cannot start it asks the page to redirect to fallbackUrl (marker fastrr_redirect): intercept and use the WhatsApp fallback instead of a dead reload.
      var onMsg = function (ev) {
        try {
          if (!/(^|\.)(pickrr\.com|shiprocket\.(com|in))$/i.test(new URL(ev.origin).hostname)) return;
          var d = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data;
          if (!d || d.trigger !== 'headless-redirect' || !Array.isArray(d.actions)) return;
          var act = d.actions.filter(function (a) { return a && a.action === 'redirectTo'; })[0];
          var target = act && act.data && act.data.url;
          if (typeof target !== 'string' || target.indexOf('fastrr_redirect') < 0) return;
          ev.stopImmediatePropagation(); closeDrawer(); done(); fallback('shiprocket could not start');
        } catch (e) {}
      };
      if (document.getElementById('fastrr-main-container') || document.getElementById('headless-container')) closeDrawer();
      window.addEventListener('message', onMsg, true);
      failTimer = setTimeout(done, 10 * 60 * 1000);
      var fallbackUrl = location.origin + '/shop';
      if (typeof window.shiprocketCheckoutCustomHandler === 'function') window.shiprocketCheckoutCustomHandler({ token: j.token, fallbackUrl: fallbackUrl, callback: done });
      else window.HeadlessCheckout.addToCart(new Event('click'), j.token, { fallbackUrl: fallbackUrl }, done);
      setTimeout(function () { busy = false; if (opts.onBusy) opts.onBusy(false); }, 4000);
    }).catch(function (e) { fallback(e && e.message); });
  }

  /* ---- coupon preview (display only; backend re-validates when the Fastrr session is created) ---- */
  function validateCoupon(code, items) {
    return jfetch('/api/coupon/validate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: code, items: items }),
    }).then(function (r) { return r.json(); });
  }

  /* ---- return page + order pages ---- */
  function finalizeReturn(mount) {
    var sp = new URLSearchParams(location.search), oid = sp.get('oid') || '', ost = (sp.get('ost') || '').toUpperCase();
    var msg = $('#ret-msg', mount), sub = $('#ret-sub', mount);
    if (!oid || ost !== 'SUCCESS') {
      msg.textContent = ost && ost !== 'SUCCESS' ? 'Your payment was not completed.' : 'We could not find your order.';
      sub.innerHTML = 'No money has been taken for an incomplete payment. <a href="/shop" style="text-decoration:underline">Back to shop</a>';
      return;
    }
    var attempt = 0;
    (function go() {
      jfetch('/api/shiprocket/finalize', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ oid: oid }) }, 30000)
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { r: r, j: j }; }); })
        .then(function (x) {
          if (x.r.ok && x.j.order_id) {
            if (x.j.scope !== 'direct') { try { localStorage.removeItem('vyra_cart_v2'); } catch (e) {} }
            location.replace('/order-placed/' + encodeURIComponent(x.j.order_id) + (x.j.email && !x.j.signed_in_order ? '?email=' + encodeURIComponent(x.j.email) : ''));
            return;
          }
          if (x.r.status === 404 || ++attempt >= 5) {
            msg.textContent = 'Your order is being confirmed.';
            sub.textContent = 'You will receive a WhatsApp confirmation shortly. If you do not, contact support with this reference: ' + oid;
            return;
          }
          setTimeout(go, 2000 * attempt);
        })
        .catch(function () { if (++attempt >= 5) { msg.textContent = 'Your order is being confirmed.'; sub.textContent = 'You will receive a WhatsApp confirmation shortly. Reference: ' + oid; } else setTimeout(go, 2000 * attempt); });
    })();
  }

  function orderPlaced(mount) {
    var id = mount.dataset.orderId, email = new URLSearchParams(location.search).get('email') || '';
    var box = $('#op-body', mount);
    jfetch('/api/orders/info?order_id=' + encodeURIComponent(id) + (email ? '&email=' + encodeURIComponent(email) : ''), {}, 15000)
      .then(function (r) { return r.json().then(function (j) { return { r: r, j: j }; }); })
      .then(function (x) {
        if (!x.r.ok) { box.innerHTML = '<p>Your order is confirmed. We could not load the details here (they are protected). You will receive them on WhatsApp.</p>'; return; }
        var o = x.j.order || x.j, items = Array.isArray(o.items) ? o.items : [];
        var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
        box.innerHTML = '<p><b>Order ' + esc(o.order_id || ('ORD-' + o.id)) + '</b></p>' +
          (items.length ? '<ul class="op-list">' + items.map(function (i) { return '<li>' + esc(i.quantity) + ' x ' + esc(i.title || i.name) + '</li>'; }).join('') + '</ul>' : '') +
          (o.total_amount != null ? '<p>Total: <b>' + esc(o.total_amount) + '</b></p>' : '') +
          '<p><a class="btn btn--sm" href="/track-order?id=' + encodeURIComponent(o.order_id || o.id) + '">Track this order</a></p>';
      })
      .catch(function () { box.innerHTML = '<p>Your order is confirmed. Details will arrive on WhatsApp.</p>'; });
  }

  function trackForm(form) {
    var out = $('#track-out'), idEl = $('#track-id');
    var pre = new URLSearchParams(location.search).get('id'); if (pre && idEl) idEl.value = pre;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var v = idEl.value.trim(); if (!v) return;
      out.hidden = false; out.textContent = 'Checking...';
      jfetch('/api/shipping/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ order_id: v }) }, 20000)
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { r: r, j: j }; }); })
        .then(function (x) {
          var j = x.j || {}, t = j.tracking || j.data || j;
          var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
          if (!x.r.ok || (!t.status && !j.status)) { out.innerHTML = '<p>We could not find live tracking for <b>' + esc(v) + '</b> yet. Tracking appears once the courier has picked up your parcel.</p><p><a class="btn btn--outline btn--sm" target="_blank" rel="noopener" href="https://wa.me/' + DATA.whatsapp + '?text=' + encodeURIComponent('Hi, please share the status of order ' + v) + '">Ask on WhatsApp</a></p>'; return; }
          var ev = Array.isArray(t.details) ? t.details : [];
          out.innerHTML = '<p><b>' + esc(t.status || j.status) + '</b>' + (t.location ? ' - ' + esc(t.location) : '') + '</p>' + (t.edd ? '<p>Expected delivery: ' + esc(t.edd) + '</p>' : '') +
            (ev.length ? '<ol class="trk">' + ev.slice(0, 12).map(function (d) { return '<li><b>' + esc(d.status) + '</b><small>' + esc(d.location) + ' ' + esc(d.time) + '</small></li>'; }).join('') + '</ol>' : '');
        })
        .catch(function () { out.textContent = 'Tracking is temporarily unavailable. Please try again in a minute.'; });
    });
  }

  window.VyraCheckout = { start: start, validateCoupon: validateCoupon };
  document.addEventListener('DOMContentLoaded', function () {
    var r = $('#ret-mount'); if (r) finalizeReturn(r);
    var o = $('#op-mount'); if (o) orderPlaced(o);
    var t = $('#track-form'); if (t) trackForm(t);
    // warm the Fastrr script once the visitor shows intent (opening the bag)
    document.addEventListener('click', function w(e) { if (e.target.closest('[data-open="cart"],[data-checkout]')) { status().then(function (s) { if (s.enabled) loadScript(s).catch(function () {}); }); document.removeEventListener('click', w); } });
  });
})();
