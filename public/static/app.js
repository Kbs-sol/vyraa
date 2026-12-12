/* Vyra Herbals storefront interactions. No customer PII is written to analytics or URLs. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var DATA = { items: {}, families: [], whatsapp: '', analyticsId: '' };
  try { DATA = JSON.parse($('#vyra-data').textContent); } catch (e) {}
  var inr = function (n) {
    n = Math.round(Number(n) || 0); var s = String(n);
    if (s.length <= 3) return '\u20B9' + s;
    return '\u20B9' + s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + s.slice(-3);
  };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  /* ------------------------------------------------------------ consent-gated GA4 */
  var CONSENT_KEY = 'vyra_analytics_consent_v1';
  var consent = '';
  try { consent = localStorage.getItem(CONSENT_KEY) || ''; } catch (e) {}
  function loadAnalytics() {
    if (consent !== 'accepted' || !/^G-[A-Z0-9]+$/.test(DATA.analyticsId || '') || window.__vyraGaLoaded) return;
    window.__vyraGaLoaded = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
    window.gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
    window.gtag('js', new Date());
    window.gtag('config', DATA.analyticsId, { anonymize_ip: true, allow_google_signals: false });
    var s = document.createElement('script'); s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(DATA.analyticsId);
    document.head.appendChild(s);
  }
  function track(name, params) {
    if (consent !== 'accepted') return;
    loadAnalytics();
    if (typeof window.gtag === 'function') window.gtag('event', name, params || {});
  }
  function acceptConsent(allow) {
    consent = allow ? 'accepted' : 'rejected';
    try { localStorage.setItem(CONSENT_KEY, consent); } catch (e) {}
    var box = $('#analytics-consent'); if (box) box.hidden = true;
    if (allow) { loadAnalytics(); trackPurchaseFromStoredReceipt(); }
  }
  function initConsent() {
    var box = $('#analytics-consent');
    if (!consent && box) box.hidden = false;
    if (consent === 'accepted') loadAnalytics();
  }

  /* ------------------------------------------------------------ local cart */
  var KEY = 'vyra_cart_v2';
  var cart = [];
  function validCartLine(line) {
    var item = line && DATA.items[line.sku];
    return item && Number.isSafeInteger(Number(item.id)) && Number(item.id) > 0;
  }
  function load() {
    try {
      cart = JSON.parse(localStorage.getItem(KEY) || '[]').filter(validCartLine).map(function (line) {
        return { sku: line.sku, qty: Math.min(10, Math.max(1, Number(line.qty) || 1)) };
      });
    } catch (e) { cart = []; }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch (e) {} }
  function count() { return cart.reduce(function (a, l) { return a + l.qty; }, 0); }
  function total() { return cart.reduce(function (a, l) { return a + Number(DATA.items[l.sku].p || 0) * l.qty; }, 0); }
  function eventItems(lines) {
    return (lines || []).map(function (line) {
      var item = DATA.items[line.sku] || {};
      return { item_id: String(item.sku || line.sku), item_name: item.n || String(line.sku), item_category: item.f || undefined, quantity: Number(line.qty || 1) };
    });
  }
  function add(sku, qty) {
    if (!validCartLine({ sku: sku })) { toast('This item cannot be checked out right now. Please contact support.'); return; }
    var l = cart.filter(function (x) { return x.sku === sku; })[0];
    if (l) l.qty = Math.min(10, l.qty + (qty || 1)); else cart.push({ sku: sku, qty: Math.min(10, qty || 1) });
    save(); render(); bump();
    track('add_to_cart', { currency: 'INR', items: eventItems([{ sku: sku, qty: qty || 1 }]) });
  }
  function setQty(sku, q) {
    var line = cart.filter(function (x) { return x.sku === sku; })[0];
    if (!line) return;
    var item = DATA.items[sku] || {};
    if (q <= 0) track('remove_from_cart', { currency: 'INR', items: eventItems([{ sku: sku, qty: line.qty }]) });
    else if (q > line.qty) track('add_to_cart', { currency: 'INR', items: eventItems([{ sku: sku, qty: q - line.qty }]) });
    cart = cart.map(function (x) { return x.sku === sku ? { sku: sku, qty: Math.min(10, Math.max(0, Number(q) || 0)) } : x; }).filter(function (x) { return x.qty > 0; });
    save(); render();
  }
  function bump() { var b = $('#cart-count'); if (b) { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); } }
  function itemMarkup(line) {
    var it = DATA.items[line.sku];
    return '<div class="citem"><a href="' + esc(it.u) + '"><img src="' + esc(it.i) + '" alt="" width="76" height="76"></a><div>' +
      '<b>' + esc(it.n) + '</b>' + (it.l ? '<small>' + esc(it.l) + '</small>' : '') +
      '<div class="citem__row"><div class="qty"><button type="button" data-q="-1" data-sku="' + esc(line.sku) + '" aria-label="Decrease quantity">&minus;</button><output>' + line.qty + '</output><button type="button" data-q="1" data-sku="' + esc(line.sku) + '" aria-label="Increase quantity">+</button></div>' +
      '<strong>' + inr(it.p * line.qty) + '</strong></div>' +
      '<button type="button" class="citem__rm" data-rm="' + esc(line.sku) + '">Remove</button></div></div>';
  }
  function renderCartParts(body, foot) {
    if (!body || !foot) return;
    if (!cart.length) {
      body.innerHTML = '<div class="drawer__empty"><p>Your bag is empty.</p><a class="btn btn--sm" href="/shop">Start shopping</a></div>';
      foot.innerHTML = ''; return;
    }
    body.innerHTML = cart.map(itemMarkup).join('');
    var amount = total(), savings = cart.reduce(function (a, line) { var it = DATA.items[line.sku]; return a + Math.max(0, Number(it.m || 0) - Number(it.p || 0)) * line.qty; }, 0);
    foot.innerHTML = '<div class="freebar">Shipping options are shown at checkout</div>' +
      (savings ? '<div class="drawer__row"><span>You save</span><span style="color:var(--leaf);font-weight:700">' + inr(savings) + '</span></div>' : '') +
      '<div class="drawer__row"><span>Subtotal shown</span><b>' + inr(amount) + '</b></div>' +
      '<p class="drawer__note">Final prices and available payment methods are confirmed by secure checkout.</p>' +
      '<button type="button" class="btn btn--block" data-checkout>Continue to secure checkout</button>';
  }
  function render() {
    var badge = $('#cart-count');
    if (badge) { badge.textContent = count(); badge.classList.toggle('is-on', count() > 0); }
    renderCartParts($('#cart-body'), $('#cart-foot'));
    renderCartParts($('#cart-page-body'), $('#cart-page-foot'));
  }

  /* ------------------------------------------------------------ overlays */
  var overlay = $('#overlay');
  function openPanel(id) {
    var el = document.getElementById(id); if (!el) return;
    closeAll(true); el.classList.add('is-open'); overlay && overlay.classList.add('is-open'); document.body.classList.add('is-locked');
  }
  function closeAll(keep) {
    $$('.drawer.is-open,.sheet.is-open').forEach(function (e) { e.classList.remove('is-open'); });
    overlay && overlay.classList.remove('is-open');
    if (!keep) document.body.classList.remove('is-locked');
  }
  var toastT;
  function toast(msg, withBag) {
    var t = $('#toast'); if (!t) return;
    t.innerHTML = '<span>' + esc(msg) + '</span>' + (withBag ? '<button type="button" data-open="cart">View bag</button>' : '');
    t.classList.add('is-on'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('is-on'); }, 4200);
  }
  function openModal(html) { var m = $('#modal'); if (!m) return; $('#modal-body').innerHTML = html; m.classList.add('is-open'); document.body.classList.add('is-locked'); }
  function closeModal() { var m = $('#modal'); if (!m) return; m.classList.remove('is-open'); $('#modal-body').innerHTML = ''; document.body.classList.remove('is-locked'); }

  /* ------------------------------------------------------------ Shiprocket / Fastrr */
  var statusPromise = null, scriptPromise = null;
  function loadShiprocketStatus() {
    if (!statusPromise) statusPromise = fetch('/api/shiprocket/status', { headers: { accept: 'application/json' }, cache: 'no-store' })
      .then(function (res) { return res.json().then(function (data) { if (!res.ok) throw new Error(data.error || 'Checkout unavailable'); return data; }); })
      .catch(function () { return { enabled: false }; });
    return statusPromise;
  }
  function allowedAsset(value) {
    try {
      var url = new URL(value);
      return url.protocol === 'https:' && ['checkout-ui.shiprocket.com', 'sr-cdn.shiprocket.in', 'fastrr-boost-ui.pickrr.com', 'customcheckoutfastrr.netlify.app'].indexOf(url.hostname) >= 0 ? url.href : '';
    } catch (e) { return ''; }
  }
  function loadShiprocket(scriptUrl, styleUrl) {
    var script = allowedAsset(scriptUrl), style = allowedAsset(styleUrl || '');
    if (!script) return Promise.reject(new Error('Checkout script host is not allowed'));
    if (style && !document.querySelector('link[data-sr-style]')) {
      var link = document.createElement('link'); link.rel = 'stylesheet'; link.href = style; link.dataset.srStyle = '1'; document.head.appendChild(link);
    }
    if (window.shiprocketCheckoutCustomHandler || (window.HeadlessCheckout && window.HeadlessCheckout.addToCart)) return Promise.resolve();
    if (scriptPromise) return scriptPromise;
    scriptPromise = new Promise(function (resolve, reject) {
      var tag = document.createElement('script'), timer = setTimeout(function () { reject(new Error('Checkout script timed out')); }, 10000);
      tag.src = script; tag.async = true;
      tag.onload = function () { clearTimeout(timer); (window.shiprocketCheckoutCustomHandler || (window.HeadlessCheckout && window.HeadlessCheckout.addToCart)) ? resolve() : reject(new Error('Checkout handler unavailable')); };
      tag.onerror = function () { clearTimeout(timer); reject(new Error('Checkout script failed')); };
      document.head.appendChild(tag);
    }).catch(function (e) { scriptPromise = null; throw e; });
    return scriptPromise;
  }
  function startCheckout(event, directLine) {
    var isDirect = !!directLine;
    var lines = isDirect ? [directLine] : cart.map(function (line) { return { sku: line.sku, qty: line.qty, id: Number(DATA.items[line.sku].id) }; });
    if (!lines.length || lines.some(function (line) { return !Number.isSafeInteger(Number(line.id)) || Number(line.id) < 1 || !Number.isInteger(Number(line.qty)) || Number(line.qty) < 1 || Number(line.qty) > 10; })) {
      toast('Your bag could not be verified. Please refresh the page and try again.', true); return;
    }
    if (startCheckout.busy) return;
    startCheckout.busy = true;
    var button = event && event.target && event.target.closest ? event.target.closest('button') : null;
    if (button) button.setAttribute('aria-busy', 'true');
    track('begin_checkout', { currency: 'INR', items: eventItems(lines.map(function (line) { return { sku: line.sku, qty: line.qty }; })) });
    loadShiprocketStatus().then(function (status) {
      var placement = isDirect ? status.buyNow !== false : status.cart !== false;
      if (!status.enabled || !placement || !status.scriptUrl) throw new Error('Secure checkout is not available right now. Your bag is saved. Please retry later or contact support.');
      return loadShiprocket(status.scriptUrl, status.styleUrl).then(function () { return status; });
    }).then(function (status) {
      var apiLines = lines.map(function (line) { return { id: Number(line.id), quantity: Number(line.qty) }; });
      return fetch('/api/shiprocket/token', {
        method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, cache: 'no-store',
        body: JSON.stringify({ items: apiLines, scope: isDirect ? 'direct' : 'cart' }),
      }).then(function (response) { return response.json().then(function (data) { if (!response.ok || !data.token) throw new Error(data.error || 'Secure checkout could not start. Your bag is unchanged.'); return { status: status, token: data.token }; }); });
    }).then(function (checkout) {
      window.__fastrr_cart = lines.map(function (line) { return { variant_id: String(Number(line.id) + 9000000000), quantity: Number(line.qty) }; });
      var fallbackPath = location.pathname || (isDirect ? '/product/' + encodeURIComponent(directLine.sku) : '/checkout');
      var fallbackUrl = location.origin + fallbackPath + '?checkoutError=1';
      var restorePush = window.history.pushState.bind(window.history);
      var restoreTimer = setTimeout(function () { window.history.pushState = restorePush; }, 15000);
      window.history.pushState = function (state, title, url) {
        if (typeof url === 'string' && url.indexOf('fastrr_redirect') >= 0) {
          try {
            var clean = new URL(url, location.href);
            ['attributes[fastrr_redirect_uuid]', 'attributes[fastrr_redirect]', 'attributes[fastrr_redirect_time]'].forEach(function (key) { clean.searchParams.delete(key); });
            window.history.replaceState(state, title, clean.pathname + clean.search + clean.hash);
          } catch (e) {}
          return;
        }
        restorePush(state, title, url);
      };
      var onDone = function () { clearTimeout(restoreTimer); window.history.pushState = restorePush; window.removeEventListener('message', onFailure, true); startCheckout.busy = false; };
      var onFailure = function (message) {
        try {
          if (!/(^|\.)(pickrr\.com|shiprocket\.(com|in))$/i.test(new URL(message.origin).hostname)) return;
          var data = typeof message.data === 'string' ? JSON.parse(message.data) : message.data;
          if (data && data.trigger === 'headless-redirect' && Array.isArray(data.actions)) {
            var action = data.actions.filter(function (x) { return x && x.action === 'redirectTo'; })[0];
            if (action && typeof action.data.url === 'string' && action.data.url.indexOf('fastrr_redirect') >= 0) {
              message.stopImmediatePropagation();
              onDone();
              toast('Secure checkout could not open. Your bag is saved; retry or contact support.', true);
            }
          }
        } catch (e) {}
      };
      window.addEventListener('message', onFailure, true);
      var guardTimeout = setTimeout(function () { window.removeEventListener('message', onFailure, true); }, 10 * 60 * 1000);
      var observer = new MutationObserver(function () {
        $$('iframe').forEach(function (frame) {
          if (!/(shiprocket|pickrr|fastrr)/i.test(frame.src || '')) return;
          var allow = frame.getAttribute('allow') || '';
          if (!/payment/i.test(allow)) frame.setAttribute('allow', (allow ? allow + '; ' : '') + 'payment *');
        });
      });
      observer.observe(document.documentElement, { childList: true, subtree: true });
      setTimeout(function () { observer.disconnect(); }, 10 * 60 * 1000);
      var callback = function () { clearTimeout(guardTimeout); observer.disconnect(); onDone(); };
      if (typeof window.shiprocketCheckoutCustomHandler === 'function') {
        window.shiprocketCheckoutCustomHandler({ token: checkout.token, fallbackUrl: fallbackUrl, callback: callback });
      } else if (window.HeadlessCheckout && typeof window.HeadlessCheckout.addToCart === 'function') {
        window.HeadlessCheckout.addToCart(event || new Event('click'), checkout.token, { fallbackUrl: fallbackUrl }, callback);
      } else {
        clearTimeout(guardTimeout); observer.disconnect(); onDone(); throw new Error('Shiprocket checkout handler unavailable');
      }
      setTimeout(function () { if (startCheckout.busy) startCheckout.busy = false; }, 4000);
    }).catch(function (error) {
      startCheckout.busy = false;
      if (button) button.removeAttribute('aria-busy');
      toast(error && error.message ? error.message : 'Secure checkout is temporarily unavailable. Your bag has been saved.', true);
    });
  }
  startCheckout.busy = false;

  /* ------------------------------------------------------------ card variant switching */
  function applyVariant(card, data, sku) {
    var price = $('[data-role=price]', card), mrp = $('[data-role=mrp]', card), img = $('[data-role=img]', card), size = $('[data-role=size]', card);
    if (price) price.textContent = inr(+data.price);
    if (mrp) { if (data.mrp && +data.mrp > +data.price) { mrp.textContent = inr(+data.mrp); mrp.hidden = false; } else mrp.hidden = true; }
    if (img && data.img) img.src = data.img;
    if (size && data.size != null) size.textContent = data.size;
    $$('[data-role=link]', card).forEach(function (a) { a.href = data.href; });
    var addButton = $('[data-role=add]', card); if (addButton) addButton.setAttribute('data-add', sku);
  }

  /* ------------------------------------------------------------ search suggestions */
  function initSearch() {
    var input = $('#q'), box = $('#suggest'); if (!input || !box) return;
    function show() {
      var value = input.value.trim().toLowerCase();
      if (!value) { box.classList.remove('is-open'); box.innerHTML = ''; return; }
      var terms = value.split(/\s+/);
      var hits = DATA.families.filter(function (family) { var text = (family.t + ' ' + family.tag + ' ' + family.k).toLowerCase(); return terms.every(function (term) { return text.indexOf(term) >= 0; }); }).slice(0, 5);
      box.innerHTML = hits.map(function (family) {
        return '<a href="/product/' + encodeURIComponent(family.s) + '" role="option"><img src="' + esc(family.i) + '" alt="" width="44" height="44"><span><b>' + esc(family.t) + '</b><small>From ' + inr(family.p) + '</small></span></a>';
      }).join('') + '<a class="suggest__all" href="/search?q=' + encodeURIComponent(value) + '">See all matching products</a>';
      box.classList.add('is-open');
    }
    input.addEventListener('input', show); input.addEventListener('focus', show);
    document.addEventListener('click', function (event) { if (!event.target.closest('.searchbar')) box.classList.remove('is-open'); });
  }

  /* ------------------------------------------------------------ PDP */
  function initPdp() {
    var root = $('#pdp'), dataElement = $('#pdp-data'); if (!root || !dataElement) return;
    var D = JSON.parse(dataElement.textContent), cur = D.variants.filter(function (v) { return v.slug === D.current; })[0] || D.variants[0];
    var qty = 1, title = $('#pdp-title'), price = $('#pdp-price'), mrp = $('#pdp-mrp'), offEl = $('#pdp-off'), size = $('#pdp-sub');
    var trackEl = $('#gallery-track'), thumbs = $('#thumbs'), countEl = $('#gallery-count'), bar = $('#buybar'), cta = $('#pdp-cta');
    function findVariant(attrs) { return D.variants.filter(function (v) { return D.axes.every(function (axis) { return v.attrs[axis.key] === attrs[axis.key]; }); })[0]; }
    function fmtOff(p, m) { return m > p ? Math.round((m - p) / m * 100) + '% off' : ''; }
    function setGallery(images) {
      trackEl.innerHTML = images.map(function (src, i) { return '<div class="gallery__slide"><img src="' + esc(src) + '" alt="' + esc(D.title) + ' - image ' + (i + 1) + '" width="800" height="800"' + (i ? ' loading="lazy"' : '') + '></div>'; }).join('');
      thumbs.innerHTML = images.map(function (src, i) { return '<button type="button" data-th="' + i + '" class="' + (i ? '' : 'is-on') + '" aria-label="Image ' + (i + 1) + '"><img src="' + esc(src) + '" alt="" width="68" height="68"></button>'; }).join('');
      countEl.textContent = '1 / ' + images.length; trackEl.scrollLeft = 0;
    }
    function sync(first) {
      var product = cur.p;
      price.textContent = inr(product.p);
      if (product.m > product.p) { mrp.textContent = inr(product.m); mrp.hidden = false; offEl.textContent = fmtOff(product.p, product.m); offEl.hidden = false; } else { mrp.hidden = true; offEl.hidden = true; }
      if (title) title.textContent = D.title;
      if (size) size.textContent = product.n;
      $$('.pill[data-axis]').forEach(function (button) { var on = cur.attrs[button.dataset.axis] === button.dataset.val; button.classList.toggle('is-on', on); button.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      $$('[data-axis-value]').forEach(function (el) { el.textContent = cur.attrs[el.dataset.axisValue] || ''; });
      $$('select[data-pdp-select]').forEach(function (select) { select.value = cur.slug; });
      D.axes.forEach(function (axis) { $$('.pill[data-axis="' + axis.key + '"]').forEach(function (button) { var probe = {}; D.axes.forEach(function (other) { probe[other.key] = cur.attrs[other.key]; }); probe[axis.key] = button.dataset.val; button.classList.toggle('is-na', !findVariant(probe) && D.axes.length > 1); }); });
      var inc = $('#pdp-includes'); if (inc) { inc.hidden = !product.inc.length; var ul = $('ul', inc); if (ul) ul.innerHTML = product.inc.map(function (item) { return '<li><svg class="icon" viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>' + esc(item) + '</li>'; }).join(''); }
      var desc = $('#pdp-desc'); if (desc) desc.textContent = product.d;
      var buyPrice = $('#buybar-price'), buyMrp = $('#buybar-mrp'), buyLabel = $('#buybar-label');
      if (buyPrice) buyPrice.textContent = inr(product.p); if (buyMrp) buyMrp.textContent = product.m > product.p ? inr(product.m) : ''; if (buyLabel) buyLabel.textContent = cur.label;
      if (!first) setGallery(product.i);
      document.title = D.title + (cur.label ? ' - ' + cur.label : '') + ' | Vyra Herbals';
      try {
        var attribution = new URLSearchParams();
        new URLSearchParams(location.search).forEach(function (value, key) {
          if (/^utm_[a-z0-9_]+$/i.test(key) || ['gclid', 'fbclid'].indexOf(key.toLowerCase()) >= 0) attribution.set(key, value);
        });
        var suffix = attribution.toString();
        history.replaceState(null, '', '/product/' + encodeURIComponent(cur.slug) + (suffix ? '?' + suffix : '') + location.hash);
      } catch (e) {}
    }
    root.addEventListener('click', function (event) {
      var pill = event.target.closest('.pill[data-axis]');
      if (pill) { var attrs = {}; D.axes.forEach(function (axis) { attrs[axis.key] = cur.attrs[axis.key]; }); attrs[pill.dataset.axis] = pill.dataset.val; var variant = findVariant(attrs) || D.variants.filter(function (item) { return item.attrs[pill.dataset.axis] === pill.dataset.val; })[0]; if (variant) { cur = variant; sync(); } return; }
      var thumb = event.target.closest('[data-th]'); if (thumb) trackEl.scrollTo({ left: trackEl.clientWidth * (+thumb.dataset.th), behavior: 'smooth' });
      if (event.target.closest('#qty-minus')) { qty = Math.max(1, qty - 1); $('#qty-val').textContent = qty; }
      if (event.target.closest('#qty-plus')) { qty = Math.min(10, qty + 1); $('#qty-val').textContent = qty; }
    });
    root.addEventListener('change', function (event) { var select = event.target.closest('select[data-pdp-select]'); if (select) { var variant = D.variants.filter(function (item) { return item.slug === select.value; })[0]; if (variant) { cur = variant; sync(); } } });
    trackEl.addEventListener('scroll', function () { var i = Math.round(trackEl.scrollLeft / Math.max(1, trackEl.clientWidth)), n = trackEl.children.length; countEl.textContent = (i + 1) + ' / ' + n; $$('button', thumbs).forEach(function (button, k) { button.classList.toggle('is-on', k === i); }); }, { passive: true });
    document.addEventListener('click', function (event) {
      var addButton = event.target.closest('[data-pdp-add]'), buyButton = event.target.closest('[data-pdp-buy]');
      if (addButton) { add(cur.slug, qty); toast('Added to your bag', true); }
      if (buyButton) startCheckout(event, { sku: cur.slug, qty: qty, id: Number(cur.p.id) });
    });
    if (bar && cta && 'IntersectionObserver' in window) { var io = new IntersectionObserver(function (entries) { bar.classList.toggle('is-on', !entries[0].isIntersecting); }, { threshold: 0 }); io.observe(cta); var desktop = matchMedia('(min-width: 980px)'); var fn = function () { if (desktop.matches) bar.classList.add('is-on'); }; fn(); desktop.addEventListener && desktop.addEventListener('change', fn); }
    else if (bar) bar.classList.add('is-on');
    sync(true);
    track('view_item', { currency: 'INR', items: eventItems([{ sku: cur.slug, qty: 1 }]) });
  }

  /* ------------------------------------------------------------ utilities */
  function initDots() {
    $$('[data-dots]').forEach(function (dots) {
      var rail = document.getElementById(dots.dataset.dots); if (!rail) return; var items = rail.children;
      dots.innerHTML = Array.prototype.map.call(items, function (_, i) { return '<i class="' + (i ? '' : 'is-on') + '"></i>'; }).join('');
      rail.addEventListener('scroll', function () { if (!items[0]) return; var width = items[0].getBoundingClientRect().width + 12, i = Math.round(rail.scrollLeft / width); $$('i', dots).forEach(function (node, k) { node.classList.toggle('is-on', k === i); }); }, { passive: true });
    });
  }
  function initReveal() {
    var els = $$('.reveal'); if (!els.length) return;
    if (!('IntersectionObserver' in window)) { els.forEach(function (el) { el.classList.add('is-in'); }); return; }
    var io = new IntersectionObserver(function (entries) { entries.forEach(function (entry) { if (entry.isIntersecting) { entry.target.classList.add('is-in'); io.unobserve(entry.target); } }); }, { rootMargin: '0px 0px -8% 0px' }); els.forEach(function (el) { io.observe(el); });
  }
  function initTabs() {
    $$('[data-tabs]').forEach(function (wrap) { wrap.addEventListener('click', function (event) { var button = event.target.closest('[data-tab]'); if (!button) return; $$('[data-tab]', wrap).forEach(function (el) { el.classList.toggle('is-on', el === button); }); $$('[data-panel]').forEach(function (panel) { panel.hidden = panel.dataset.panel !== button.dataset.tab; }); }); });
  }
  function initTrack() {
    var form = $('#track-form'); if (!form) return;
    form.addEventListener('submit', function (event) {
      event.preventDefault(); var value = $('#track-id').value.trim(); if (!value) return;
      var out = $('#track-out'); out.hidden = false; out.setAttribute('aria-busy', 'true'); out.innerHTML = '<p>Looking up tracking information…</p>';
      fetch('/api/shipping/track', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, cache: 'no-store', body: JSON.stringify({ tracking_id: value }) })
        .then(function (response) { return response.json().then(function (data) { if (!response.ok || !data.success) throw new Error(data.message || 'We could not find that tracking number.'); return data; }); })
        .then(function (data) {
          var events = Array.isArray(data.details) ? data.details : [];
          out.innerHTML = '<h2>' + esc(data.status || 'Tracking update') + '</h2>' + (data.location ? '<p>Current location: ' + esc(data.location) + '</p>' : '') + (data.courier_name ? '<p>Courier: ' + esc(data.courier_name) + '</p>' : '') + (data.awb_code ? '<p>Tracking number: ' + esc(data.awb_code) + '</p>' : '') + (data.edd ? '<p>Estimated delivery: ' + esc(data.edd) + '</p>' : '') +
            (events.length ? '<ol class="tracking-timeline">' + events.map(function (item) { return '<li><b>' + esc(item.status) + '</b>' + (item.location ? '<span>' + esc(item.location) + '</span>' : '') + (item.time ? '<small>' + esc(item.time) + '</small>' : '') + '</li>'; }).join('') + '</ol>' : '<p>Courier scan details will appear here when available.</p>');
        })
        .catch(function (error) { out.innerHTML = '<p>' + esc(error.message || 'Tracking is temporarily unavailable.') + '</p><p>Please check the number or try again later.</p>'; })
        .finally(function () { out.removeAttribute('aria-busy'); });
    });
  }

  /* ------------------------------------------------------------ order receipt and analytics */
  function receiptKey(id) { return 'vyra_receipt_' + String(id); }
  function readReceipt(id) { try { return JSON.parse(sessionStorage.getItem(receiptKey(id)) || 'null'); } catch (e) { return null; } }
  function storeReceipt(id, receipt) { try { sessionStorage.setItem(receiptKey(id), JSON.stringify(receipt)); } catch (e) {} }
  function trackPurchase(order, orderId) {
    if (!order || !Number(order.total) || !Array.isArray(order.products)) return;
    var transactionId = String(order.transaction_id || order.order_id || orderId || '');
    if (!transactionId) return;
    var key = 'vyra_purchase_' + transactionId;
    if (consent !== 'accepted') return;
    try { if (localStorage.getItem(key)) return; localStorage.setItem(key, '1'); } catch (e) {}
    var items = order.products.map(function (item) { return { item_id: String(item.sku || item.id || ''), item_name: item.name || 'Vyra Herbals product', price: Number(item.price) || 0, quantity: Number(item.quantity) || 1 }; });
    track('purchase', { transaction_id: transactionId, event_id: 'order_' + transactionId, value: Number(order.total), currency: 'INR', items: items });
  }
  function trackPurchaseFromStoredReceipt() {
    var root = $('#order-confirmation'); if (!root) return;
    var id = root.dataset.orderId, receipt = readReceipt(id); if (receipt) trackPurchase(receipt, id);
  }
  function renderReceipt(root, order, orderId) {
    var details = $('#confirmation-details', root); if (!details) return;
    var items = Array.isArray(order.products) ? order.products : [];
    details.innerHTML = '<div class="order-summary">' + (order.status ? '<p><b>Order status:</b> ' + esc(order.status) + '</p>' : '') + (order.delivery_status ? '<p><b>Delivery:</b> ' + esc(order.delivery_status) + '</p>' : '') +
      (items.length ? '<h2>Items</h2><ul>' + items.map(function (item) { return '<li><span>' + esc(item.name || item.sku || 'Product') + ' × ' + (Number(item.quantity) || 1) + '</span><b>' + inr((Number(item.price) || 0) * (Number(item.quantity) || 1)) + '</b></li>'; }).join('') + '</ul>' : '') +
      (Number(order.total) ? '<p class="order-total"><b>Order total</b><strong>' + inr(order.total) + '</strong></p>' : '') +
      (order.awb_code ? '<p><b>Tracking number:</b> ' + esc(order.awb_code) + '</p>' : '') +
      '<a class="btn btn--outline btn--sm" href="/track-order">Track this order</a></div>';
    var form = $('#order-lookup-form', root); if (form) form.hidden = true;
    trackPurchase(order, orderId);
  }
  function initOrderPage() {
    var root = $('#order-confirmation'); if (!root) return;
    var id = root.dataset.orderId, stored = readReceipt(id), form = $('#order-lookup-form', root), details = $('#confirmation-details', root);
    if (stored) { renderReceipt(root, stored, id); return; }
    if (details) details.innerHTML = '<p>Your order reference is ready. Enter the checkout email to retrieve the order summary.</p>';
    if (form) form.hidden = false;
    if (!form) return;
    form.addEventListener('submit', function (event) {
      event.preventDefault(); var email = $('#order-email', form).value.trim(), error = $('#order-lookup-error', form);
      if (error) { error.hidden = true; error.textContent = ''; }
      fetch('/api/orders/info', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, cache: 'no-store', body: JSON.stringify({ order_id: id, email: email }) })
        .then(function (response) { return response.json().then(function (data) { if (!response.ok || data.status !== 'success' || !data.data) throw new Error(data.message || 'Order details could not be loaded.'); return data.data; }); })
        .then(function (order) { renderReceipt(root, order, id); })
        .catch(function (e) { if (error) { error.textContent = e.message || 'Order details could not be loaded.'; error.hidden = false; } });
    });
  }
  function initShiprocketReturn() {
    var root = $('#shiprocket-return'); if (!root) return;
    var url = new URL(location.href), oid = url.searchParams.get('oid'), returnStatus = url.searchParams.get('ost'), message = $('#return-message', root), actions = $('#return-actions', root);
    // Shiprocket may return non-PII identifiers in the query. Scrub every query value immediately.
    history.replaceState(null, '', location.pathname);
    if (returnStatus !== 'SUCCESS') {
      root.dataset.state = 'not-successful';
      if (message) message.textContent = 'This checkout did not return a successful payment status. No order-finalization request was sent. If you were charged, do not pay again; contact support.';
      var retryButton = $('[data-retry-finalize]', root), checkoutLink = $('[data-return-checkout]', root);
      if (retryButton) retryButton.hidden = true;
      if (checkoutLink) checkoutLink.hidden = false;
      if (actions) actions.hidden = false;
      return;
    }
    if (oid) { try { sessionStorage.setItem('vyra_pending_checkout_oid', oid); } catch (e) {} }
    else { try { oid = sessionStorage.getItem('vyra_pending_checkout_oid') || ''; } catch (e) {} }
    var busy = false;
    function finalize() {
      if (!oid || busy) { if (!oid && message) message.textContent = 'This checkout return has no verification reference. Use the order ID from your email or contact support.'; return; }
      busy = true; root.dataset.state = 'verifying'; if (actions) actions.hidden = true;
      if (message) message.textContent = 'Please keep this page open while we confirm your order. Do not retry payment while verification is in progress.';
      fetch('/api/shiprocket/finalize', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, cache: 'no-store', body: JSON.stringify({ oid: oid }) })
        .then(function (response) { return response.json().then(function (data) { if (!response.ok || !data.order_id) throw new Error(data.error || 'We could not verify the checkout yet.'); return data; }); })
        .then(function (result) {
          var id = String(result.order_id); if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(id)) throw new Error('The order reference could not be verified.');
          if (result.order && typeof result.order === 'object') { storeReceipt(id, result.order); trackPurchase(result.order, id); }
          if (result.scope !== 'direct') { cart = []; save(); render(); }
          try { sessionStorage.removeItem('vyra_pending_checkout_oid'); } catch (e) {}
          location.replace('/order-placed/' + encodeURIComponent(id));
        })
        .catch(function (error) {
          busy = false; root.dataset.state = 'error';
          if (message) message.textContent = (error && error.message ? error.message : 'Order verification is temporarily unavailable.') + ' Your checkout reference is saved in this tab so you can retry verification without paying again.';
          if (actions) actions.hidden = false;
        });
    }
    var retry = $('[data-retry-finalize]', root); if (retry) retry.addEventListener('click', finalize);
    finalize();
  }

  /* ------------------------------------------------------------ page startup and global events */
  document.addEventListener('click', function (event) {
    var target = event.target;
    var consentButton = target.closest('[data-consent]'); if (consentButton) { acceptConsent(consentButton.dataset.consent === 'accept'); return; }
    if (target.closest('a[href^="https://wa.me/"]')) track('whatsapp_click', { method: 'whatsapp' });
    var open = target.closest('[data-open]'); if (open) { event.preventDefault(); var toastNode = $('#toast'); if (toastNode) toastNode.classList.remove('is-on'); openPanel(open.dataset.open); if (open.dataset.open === 'cart') track('view_cart', { currency: 'INR', items: eventItems(cart) }); return; }
    if (target.closest('[data-close]')) { closeAll(); return; }
    var addButton = target.closest('[data-add]'); if (addButton) { add(addButton.getAttribute('data-add')); toast('Added to your bag', true); return; }
    var quantityButton = target.closest('[data-q]'); if (quantityButton) { var line = cart.filter(function (item) { return item.sku === quantityButton.dataset.sku; })[0]; if (line) setQty(line.sku, line.qty + Number(quantityButton.dataset.q)); return; }
    var removeButton = target.closest('[data-rm]'); if (removeButton) { setQty(removeButton.dataset.rm, 0); return; }
    if (target.closest('[data-checkout]')) { startCheckout(event, null); return; }
    var pill = target.closest('.pcard .pill[data-sku]');
    if (pill) { var card = pill.closest('.pcard'); $$('.pill', card).forEach(function (button) { button.classList.toggle('is-on', button === pill); button.setAttribute('aria-pressed', button === pill ? 'true' : 'false'); }); applyVariant(card, pill.dataset, pill.dataset.sku); return; }
    var zoom = target.closest('[data-zoom]'); if (zoom) { openModal('<img src="' + esc(zoom.getAttribute('data-zoom')) + '" alt="">'); return; }
    var video = target.closest('[data-video]');
    if (video) { var ytId = video.getAttribute('data-youtube'), driveId = video.getAttribute('data-video'); var src = ytId ? 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(ytId) + '?autoplay=1&rel=0&playsinline=1' : 'https://drive.google.com/file/d/' + encodeURIComponent(driveId) + '/preview'; openModal('<iframe src="' + src + '" allow="autoplay; fullscreen" allowfullscreen></iframe>'); return; }
    var making = target.closest('[data-play-making]');
    if (making) { var frame = making.closest('.making__frame'), source = making.getAttribute('data-play-making'); frame.classList.add('is-playing'); var match = source.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/); frame.innerHTML = match ? '<iframe src="https://www.youtube-nocookie.com/embed/' + match[1] + '?autoplay=1&rel=0&playsinline=1" allow="autoplay; fullscreen" allowfullscreen></iframe>' : /drive\.google/.test(source) ? '<iframe src="' + esc(source) + '" allow="autoplay; fullscreen" allowfullscreen></iframe>' : '<video src="' + esc(source) + '" controls autoplay playsinline></video>'; return; }
    if (target.closest('[data-close-modal]') || target.id === 'modal') closeModal();
  });
  document.addEventListener('change', function (event) {
    var select = event.target.closest('select[data-vselect]');
    if (select) { var card = select.closest('.pcard'), option = select.options[select.selectedIndex]; applyVariant(card, option.dataset, select.value); return; }
    var sort = event.target.closest('select[data-sort]'); if (sort) { var url = new URL(location.href); url.searchParams.set('sort', sort.value); location.href = url.toString(); }
  });
  document.addEventListener('keydown', function (event) { if (event.key === 'Escape') { closeAll(); closeModal(); } });
  window.addEventListener('storage', function (event) { if (event.key === KEY) { load(); render(); } });

  load(); render(); initConsent(); initSearch(); initPdp(); initDots(); initReveal(); initTabs(); initTrack(); initOrderPage(); initShiprocketReturn();
  if ($('#cart-page-body')) track('view_cart', { currency: 'INR', items: eventItems(cart) });
  if (new URL(location.href).searchParams.get('checkoutError') === '1') {
    history.replaceState(null, '', location.pathname);
    toast('Secure checkout could not open. Your bag is saved; retry when ready or contact support.', true);
  }
})();
