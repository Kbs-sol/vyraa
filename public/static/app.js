/* Vyra Herbals - front-end behaviour (no dependencies) */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var DATA = { items: {}, families: [], whatsapp: '', checkoutUrl: '' };
  try { DATA = JSON.parse($('#vyra-data').textContent); } catch (e) {}
  var inr = function (n) {
    n = Math.round(n); var s = String(n);
    if (s.length <= 3) return '\u20B9' + s;
    return '\u20B9' + s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + s.slice(-3);
  };
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  /* ------------------------------------------------------------ analytics helper (no-op when disabled) */
  function vtrack(name, lines, extra) {
    var T = window.VyraTrack; if (!T || !T.enabled) return;
    try { T.track(name, T.payload(lines, extra)); } catch (e) {}
  }
  function lineOf(sku, qty) { var it = DATA.items[sku]; return it ? { sku: sku, id: it.d, qty: qty || 1, name: it.n, label: it.l, price: it.p } : null; }

  /* ------------------------------------------------------------ cart */
  var KEY = 'vyra_cart_v2';
  var cart = [];
  function load() { try { var al = DATA.alias || {}; cart = JSON.parse(localStorage.getItem(KEY) || '[]').map(function (l) { if (al[l.sku]) l.sku = al[l.sku]; return l; }).filter(function (l) { return DATA.items[l.sku]; }); } catch (e) { cart = []; } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch (e) {} }
  function count() { return cart.reduce(function (a, l) { return a + l.qty; }, 0); }
  function total() { return cart.reduce(function (a, l) { return a + DATA.items[l.sku].p * l.qty; }, 0); }
  function add(sku, qty) {
    if (!DATA.items[sku]) return;
    var l = cart.filter(function (x) { return x.sku === sku; })[0];
    if (l) l.qty = Math.min(20, l.qty + (qty || 1)); else cart.push({ sku: sku, qty: qty || 1 });
    save(); render(); bump(); recheckCoupon();
    var ln = lineOf(sku, qty || 1); if (ln) vtrack('add_to_cart', [ln]);
  }
  function setQty(sku, q) {
    cart = cart.map(function (l) { return l.sku === sku ? { sku: sku, qty: q } : l; }).filter(function (l) { return l.qty > 0; });
    save(); render(); recheckCoupon();
  }
  function bump() { var b = $('#cart-count'); if (b) { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); } }
  /* ---- coupon state (preview only; the backend re-validates at checkout) ---- */
  var CKEY = 'vyra_coupon', coupon = null, cmsg = null, cbusy = false, cseq = 0;
  try { coupon = JSON.parse(sessionStorage.getItem(CKEY) || 'null'); } catch (e) { coupon = null; }
  function saveCoupon() { try { if (coupon) sessionStorage.setItem(CKEY, JSON.stringify(coupon)); else sessionStorage.removeItem(CKEY); } catch (e) {} }
  var REASONS = [
    [/expired/i, 'This coupon has expired.'],
    [/not active yet/i, 'This coupon is not active yet. Please check the start date.'],
    [/not active/i, 'This coupon is no longer active.'],
    [/already used/i, 'You have already used this coupon.'],
    [/usage limit/i, 'This coupon has reached its usage limit.'],
    [/minimum order/i, null],
    [/does not apply/i, 'This coupon does not apply to the products in your cart.'],
    [/invalid/i, 'That code is not valid. Please check the spelling and try again.'],
    [/empty/i, 'Add a product to your cart first.']
  ];
  function humanReason(r) {
    r = String(r || '');
    for (var i = 0; i < REASONS.length; i++) if (REASONS[i][0].test(r)) return REASONS[i][1] || r.replace(/^Minimum order amount of ./, 'Add items worth \u20B9').replace(/ required$/, ' or more to use this coupon.').replace('Add items worth \u20B9\u20B9', 'Add items worth \u20B9');
    return 'We could not apply this coupon right now. You can still check out and try again there.';
  }
  function couponItems() { return cart.map(function (l) { var it = DATA.items[l.sku]; return { id: it.d, price: it.p, quantity: l.qty }; }); }
  function applyCoupon(code) {
    code = String(code || '').trim().toUpperCase();
    if (!code) { cmsg = { t: 'err', m: 'Enter a coupon code.' }; render(); return; }
    if (!window.VyraCheckout || !window.VyraCheckout.validateCoupon) { cmsg = { t: 'err', m: 'Coupons are unavailable right now. Please try again in a moment.' }; render(); return; }
    var seq = ++cseq; cbusy = true; cmsg = null; render();
    window.VyraCheckout.validateCoupon(code, couponItems()).then(function (j) {
      if (seq !== cseq) return; cbusy = false;
      if (j && j.ok) {
        coupon = { code: (j.coupon && j.coupon.code) || code, discount: +j.discount || 0, desc: (j.coupon && j.coupon.description) || '', total: +j.itemsTotal || total() };
        saveCoupon(); cmsg = { t: 'ok', m: 'Coupon ' + coupon.code + ' applied. You save ' + inr(coupon.discount) + '.' };
      } else { coupon = null; saveCoupon(); cmsg = { t: 'err', m: humanReason(j && j.reason) }; }
      render();
    }).catch(function () { if (seq !== cseq) return; cbusy = false; cmsg = { t: 'err', m: 'Could not reach the coupon service. Check your connection and try again.' }; render(); });
  }
  function removeCoupon() { coupon = null; cmsg = null; cseq++; saveCoupon(); render(); }
  var recheckT;
  function recheckCoupon() {
    if (!coupon || !cart.length) { if (coupon && !cart.length) removeCoupon(); return; }
    clearTimeout(recheckT);
    recheckT = setTimeout(function () {
      if (!coupon || !window.VyraCheckout) return;
      var code = coupon.code, seq = ++cseq;
      window.VyraCheckout.validateCoupon(code, couponItems()).then(function (j) {
        if (seq !== cseq) return;
        if (j && j.ok) { coupon.discount = +j.discount || 0; coupon.total = +j.itemsTotal || total(); saveCoupon(); cmsg = { t: 'ok', m: 'Coupon ' + coupon.code + ' applied. You save ' + inr(coupon.discount) + '.' }; }
        else { coupon = null; saveCoupon(); cmsg = { t: 'err', m: humanReason(j && j.reason) }; }
        render();
      }).catch(function () {});
    }, 500);
  }
  function suggestions() {
    return DATA.families.slice().sort(function (a, b) { return (b.o || 0) - (a.o || 0); }).slice(0, 3).map(function (f) {
      return '<div class="sugg"><a href="/product/' + f.s + '"><img src="' + f.i + '" alt="' + esc(f.t) + '" width="56" height="56" loading="lazy"></a><div><b>' + esc(f.t) + '</b><small>From ' + inr(f.p) + '</small></div><button type="button" class="btn btn--sm btn--outline" data-add="' + f.s + '" style="margin:0">Add</button></div>';
    }).join('');
  }
  function render() {
    var n = count(), b = $('#cart-count');
    if (b) { b.textContent = n; b.classList.toggle('is-on', n > 0); }
    var nb = $('#nav-cart-count'); if (nb) { nb.textContent = n; nb.classList.toggle('is-on', n > 0); }
    var body = $('#cart-body'), foot = $('#cart-foot');
    if (!body) return;
    if (!cart.length) {
      body.innerHTML = '<div class="drawer__empty"><p><b>Your cart is empty</b></p><p style="font-size:13px">Start with a customer favourite.</p><div class="sugglist">' + suggestions() + '</div><a class="btn btn--sm" href="/shop">Browse all products</a></div>';
      foot.innerHTML = ''; return;
    }
    body.innerHTML = cart.map(function (l) {
      var it = DATA.items[l.sku];
      return '<div class="citem"><a href="' + it.u + '"><img src="' + it.i + '" alt="' + esc(it.n || 'Cart item') + '" width="76" height="76"></a><div>' +
        '<b>' + esc(it.n) + '</b>' + (it.l ? '<small>' + esc(it.l) + '</small>' : '') +
        '<div class="citem__row"><div class="qty"><button type="button" data-q="-1" data-sku="' + l.sku + '" aria-label="Decrease">&minus;</button><output>' + l.qty + '</output><button type="button" data-q="1" data-sku="' + l.sku + '" aria-label="Increase">+</button></div>' +
        '<strong>' + inr(it.p * l.qty) + '</strong></div>' +
        '<button type="button" class="citem__rm" data-rm="' + l.sku + '">Remove</button></div></div>';
    }).join('');
    var t = total(), savings = cart.reduce(function (a, l) { var it = DATA.items[l.sku]; return a + Math.max(0, it.m - it.p) * l.qty; }, 0);
    var disc = coupon ? Math.min(coupon.discount || 0, t) : 0, pay = Math.max(0, t - disc);
    var cbox = coupon
      ? '<div class="coupon coupon--on"><span><b>' + esc(coupon.code) + '</b> applied</span><button type="button" class="linkbtn" data-coupon-remove>Remove</button></div>'
      : '<form class="coupon" data-coupon-form novalidate><label class="sr-only" for="coupon-input">Coupon code</label><input id="coupon-input" type="text" inputmode="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Coupon code" maxlength="40"' + (cbusy ? ' disabled' : '') + '><button type="submit" class="btn btn--sm btn--outline" style="margin:0"' + (cbusy ? ' disabled' : '') + '>' + (cbusy ? 'Checking...' : 'Apply') + '</button></form>';
    var saveAll = savings + disc;
    /* scrollable extras live under the items so the footer stays tiny */
    body.insertAdjacentHTML('beforeend',
      '<div class="cextras"><div class="freebar"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.5"/><circle cx="17" cy="17.5" r="1.5"/></svg>Free shipping &middot; COD available</div>' +
      cbox + '<p class="coupon__msg' + (cmsg ? ' is-' + cmsg.t : '') + '" role="status" aria-live="polite">' + (cmsg ? esc(cmsg.m) : '') + '</p>' +
      '<p class="drawer__note">UPI, cards, wallets and Cash on Delivery. Final price is confirmed at secure checkout.</p>' +
      '<button type="button" class="linkbtn drawer__wa" data-wa-order>Prefer to order on WhatsApp?</button></div>');
    foot.innerHTML =
      '<div class="foot__sums"><div class="drawer__row"><span>Subtotal</span><b>' + inr(pay) + '</b></div>' +
      (saveAll ? '<div class="drawer__row foot__save"><span>You save</span><span>' + inr(saveAll) + '</span></div>' : '') + '</div>' +
      '<button type="button" class="btn btn--block" data-checkout>Checkout securely</button>';
  }
  function waOrder() {
    if (!cart.length) return;
    var rows = cart.map(function (l) { var it = DATA.items[l.sku]; return l.qty + ' x ' + it.n + (it.l ? ' (' + it.l + ')' : '') + ' - ' + inr(it.p * l.qty); });
    window.open('https://wa.me/' + DATA.whatsapp + '?text=' + encodeURIComponent('Hi Vyra Herbals, I would like to order:\n' + rows.join('\n') + '\nTotal: ' + inr(total()) + (coupon ? '\nCoupon: ' + coupon.code : '')), '_blank', 'noopener');
  }
  function checkout() {
    if (!cart.length) return;
    var lines = cart.map(function (l) {
      var it = DATA.items[l.sku];
      return { sku: l.sku, id: it.d, qty: l.qty, name: it.n, label: it.l, price: it.p };
    });
    vtrack('begin_checkout', lines, coupon ? { coupon: coupon.code } : null);
    if (window.VyraCheckout) {
      window.VyraCheckout.start(lines, {
        scope: 'cart', inr: inr, couponCode: coupon ? coupon.code : null,
        onBusy: function (b) { var btn = $('[data-checkout]'); if (btn) { btn.disabled = b; btn.textContent = b ? 'Opening secure checkout...' : 'Checkout securely'; } }
      });
      return;
    }
    var rows = lines.map(function (l) { return l.qty + ' x ' + l.name + (l.label ? ' (' + l.label + ')' : '') + ' - ' + inr(l.price * l.qty); });
    window.open('https://wa.me/' + DATA.whatsapp + '?text=' + encodeURIComponent('Hi Vyra Herbals, I would like to order:\n' + rows.join('\n') + '\nTotal: ' + inr(total()) + (coupon ? '\nCoupon: ' + coupon.code : '')), '_blank', 'noopener');
  }

  /* ------------------------------------------------------------ overlays */
  var overlay = $('#overlay');
  function openPanel(id) {
    var el = document.getElementById(id); if (!el) return;
    if (id === 'cart' && cart.length) vtrack('view_cart', cart.map(function (l) { return lineOf(l.sku, l.qty); }).filter(Boolean));
    closeAll(true); el.classList.add('is-open'); overlay && overlay.classList.add('is-open'); document.body.classList.add('is-locked');
  }
  function closeAll(keep) {
    $$('.drawer.is-open,.sheet.is-open').forEach(function (e) { e.classList.remove('is-open'); e.style.transform = ''; });
    overlay && overlay.classList.remove('is-open');
    if (!keep) document.body.classList.remove('is-locked');
  }
  var toastT;
  function toast(msg, withBag) {
    var t = $('#toast'); if (!t) return;
    t.innerHTML = '<span>' + esc(msg) + '</span>' + (withBag ? '<button type="button" data-open="cart">View cart</button>' : '');
    t.classList.add('is-on'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('is-on'); }, 3200);
  }
  function openModal(html) { var m = $('#modal'); $('#modal-body').innerHTML = html; m.classList.add('is-open'); document.body.classList.add('is-locked'); }
  function closeModal() { var m = $('#modal'); m.classList.remove('is-open'); $('#modal-body').innerHTML = ''; document.body.classList.remove('is-locked'); }

  /* ------------------------------------------------------------ wishlist (localStorage only; AddToWishlist to Pixel + CAPI on add) */
  var WKEY = 'vyra_wish_v1', wish = [], pdpSku = null;
  function wishLoad() {
    try { var al = DATA.alias || {}, seen = {}; wish = JSON.parse(localStorage.getItem(WKEY) || '[]').map(function (s) { return al[s] || s; }).filter(function (s) { if (typeof s !== 'string' || !DATA.items[s] || seen[s]) return false; seen[s] = 1; return true; }); } catch (e) { wish = []; }
  }
  function wishSave() { try { localStorage.setItem(WKEY, JSON.stringify(wish)); } catch (e) {} }
  function wishHas(sku) { return wish.indexOf(sku) > -1; }
  function wishSync() {
    $$('[data-wish]').forEach(function (b) { var on = wishHas(b.getAttribute('data-wish')); b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.setAttribute('aria-label', on ? 'Remove from wishlist' : 'Save to wishlist'); });
    $$('[data-pdp-wish]').forEach(function (b) { var on = !!pdpSku && wishHas(pdpSku), s = $('span', b); b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); if (s) s.textContent = on ? 'Saved to wishlist' : 'Save to wishlist'; });
    var c = $('#wish-count'); if (c) { c.textContent = wish.length > 99 ? '99+' : String(wish.length); c.hidden = !wish.length; c.classList.toggle('is-on', !!wish.length); }
    var m = $('#wish-mount'); if (m) wishRender(m);
  }
  function wishToggle(sku) {
    if (!sku || !DATA.items[sku]) return;
    if (wishHas(sku)) { wish = wish.filter(function (s) { return s !== sku; }); wishSave(); wishSync(); toast('Removed from your wishlist'); return; }
    wish.unshift(sku); wishSave(); wishSync(); toast('Saved to your wishlist');
    var l = lineOf(sku, 1);
    /* one shared event_id: browser Pixel + server relay deduplicate. Not sent when removing. */
    if (l && window.VyraTrack && window.VyraTrack.enabled) { try { var pl = window.VyraTrack.payload([l]); window.VyraTrack.track('add_to_wishlist', pl); } catch (e) {} }
  }
  function wishRender(m) {
    var empty = $('#wish-empty'), grid = $('#wish-grid');
    if (!wish.length) { if (grid) grid.innerHTML = ''; if (empty) empty.hidden = false; return; }
    if (empty) empty.hidden = true;
    grid.innerHTML = wish.map(function (s) {
      var it = DATA.items[s];
      return '<article class="wish-item"><a class="wish-item__img" href="' + it.u + '"><img src="' + it.i + '" alt="' + esc(it.n) + '" width="120" height="120" loading="lazy"></a>' +
        '<div class="wish-item__body"><h3><a href="' + it.u + '">' + esc(it.n) + '</a></h3>' + (it.l ? '<small>' + esc(it.l) + '</small>' : '') +
        '<p class="wish-item__price"><b>' + inr(it.p) + '</b>' + (it.m > it.p ? ' <s>' + inr(it.m) + '</s>' : '') + '</p>' +
        '<div class="wish-item__act"><button type="button" class="btn btn--sm" data-add="' + s + '">Add to cart</button>' +
        '<button type="button" class="btn btn--sm btn--outline" data-wish="' + s + '" aria-label="Remove ' + esc(it.n) + ' from wishlist">Remove</button></div></div></article>';
    }).join('');
  }
  function initWishlist() { wishLoad(); wishSync(); window.addEventListener('storage', function (e) { if (e.key === WKEY) { wishLoad(); wishSync(); } }); }

  /* ------------------------------------------------------------ card variant switching */
  function applyVariant(card, d, sku) {
    var price = $('[data-role=price]', card), mrp = $('[data-role=mrp]', card), img = $('[data-role=img]', card), size = $('[data-role=size]', card), off = $('[data-role=pill][data-kind=off]', card);
    var p = +d.price, m = +d.mrp || 0;
    if (price) price.textContent = inr(p);
    if (mrp) { if (m > p) { mrp.textContent = inr(m); mrp.hidden = false; } else mrp.hidden = true; }
    if (off) { var pc = m > p ? Math.round((m - p) / m * 100) : 0; off.textContent = pc + '% OFF'; off.hidden = !pc; }
    if (img && d.img) img.src = d.img;
    if (size && d.size != null) size.textContent = d.size;
    $$('[data-role=link]', card).forEach(function (a) { a.href = d.href; });
    var addBtn = $('[data-role=add]', card); if (addBtn) addBtn.setAttribute('data-add', sku);
    var wb = $('[data-role=wish]', card); if (wb) { wb.setAttribute('data-wish', sku); wishSync(); }
  }

  /* ------------------------------------------------------------ shop filters: keep state, keep chip in view */
  function centerChip(row) {
    var on = $('.chip-btn.is-on', row); if (!on) return;
    row.scrollLeft = Math.max(0, on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2);
  }
  function initFilters() {
    var rows = $$('.chips[data-filter]');
    $$('.chips').forEach(centerChip);
    var grid = $('[data-shop-grid]'); if (!grid || !rows.length) return;
    var row = rows[0], count = $('[data-count]'), cards = $$('.pcard', grid);
    function apply(cat, push) {
      var n = 0;
      cards.forEach(function (c) { var show = !cat || c.dataset.cat === cat; c.hidden = !show; if (show) n++; });
      $$('.chip-btn', row).forEach(function (b) { var on = (b.dataset.cat || '') === (cat || ''); b.classList.toggle('is-on', on); if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
      if (count) count.textContent = n + (n === 1 ? ' product' : ' products');
      var empty = $('[data-empty]'); if (empty) empty.hidden = n > 0;
      var u = new URL(location.href); if (cat) u.searchParams.set('cat', cat); else u.searchParams.delete('cat');
      if (push !== false) history.replaceState(null, '', u.pathname + u.search);
      centerChip(row);
    }
    row.addEventListener('click', function (e) {
      var b = e.target.closest('.chip-btn[data-cat]'); if (!b || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault(); apply(b.dataset.cat || '');
    });
  }

  /* ------------------------------------------------------------ sheet: swipe down from the top (grab + title) to close */
  function initSheetDrag() {
    var sheet = $('#cat-sheet'), top = sheet && sheet.querySelector('[data-sheet-drag]'); if (!top) return;
    var y0 = null, dy = 0, t0 = 0;
    top.addEventListener('touchstart', function (e) { if (e.target.closest('button')) return; y0 = e.touches[0].clientY; dy = 0; t0 = Date.now(); sheet.classList.add('is-dragging'); }, { passive: true });
    top.addEventListener('touchmove', function (e) { if (y0 === null) return; dy = Math.max(0, e.touches[0].clientY - y0); sheet.style.transform = 'translateY(' + dy + 'px)'; }, { passive: true });
    function end() {
      if (y0 === null) return; var fast = dy / Math.max(1, Date.now() - t0) > 0.5; y0 = null; sheet.classList.remove('is-dragging');
      if (dy > 80 || (fast && dy > 30)) closeAll(); else sheet.style.transform = '';
    }
    top.addEventListener('touchend', end); top.addEventListener('touchcancel', end);
  }

  /* ------------------------------------------------------------ search suggestions */
  function trackSearchPage() {
    var q = new URLSearchParams(location.search).get('q') || new URLSearchParams(location.search).get('searchtext');
    if (q && location.pathname === '/search' && window.VyraTrack && window.VyraTrack.enabled) { try { window.VyraTrack.track('search', { ga: { search_term: q }, meta: { search_string: q, content_type: 'product', currency: 'INR' } }); } catch (e) {} }
  }
  function initSearch() {
    trackSearchPage();
    var q = $('#q'), box = $('#suggest'); if (!q || !box) return;
    var KEY = 'vyra_recent_q';
    function recent() { try { return JSON.parse(localStorage.getItem(KEY) || '[]').slice(0, 5); } catch (e) { return []; } }
    function remember(v) { v = (v || '').trim(); if (v.length < 2) return; try { var r = recent().filter(function (x) { return x !== v; }); r.unshift(v); localStorage.setItem(KEY, JSON.stringify(r.slice(0, 5))); } catch (e) {} }
    function chip(t) { return '<a href="/search?q=' + encodeURIComponent(t) + '">' + esc(t) + '</a>'; }
    function idle() {
      var r = recent(), pop = ['Hair oil', 'Shampoo', 'Hair fall', 'Dandruff', 'Hair growth kit'];
      box.innerHTML = (r.length ? '<div class="suggest__h">Recent searches<button type="button" data-clear-recent>Clear</button></div><div class="suggest__chips">' + r.map(chip).join('') + '</div>' : '')
        + '<div class="suggest__h">Popular searches</div><div class="suggest__chips">' + pop.map(chip).join('') + '</div>';
      box.classList.add('is-open');
    }
    function lev(a, b) {
      if (a === b) return 0; if (Math.abs(a.length - b.length) > 2) return 3;
      var d = [], i, j, prev, t; for (i = 0; i <= b.length; i++) d.push(i);
      for (i = 1; i <= a.length; i++) { prev = d[0]; d[0] = i; for (j = 1; j <= b.length; j++) { t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; } }
      return d[b.length];
    }
    function hit(hay, words, t) {
      if (hay.indexOf(t) > -1) return true; if (t.length < 4) return false;
      var m = t.length >= 7 ? 2 : 1;
      return words.some(function (w) { return Math.abs(w.length - t.length) <= m && lev(w, t) <= m; });
    }
    function all(hay, terms) { var words = hay.split(/[^a-z0-9]+/).filter(Boolean); return terms.every(function (t) { return hit(hay, words, t); }); }
    function syncClear() { var c = $('[data-search-clear]'); if (c) c.hidden = !q.value; }
    function show() {
      syncClear();
      var v = q.value.trim().toLowerCase();
      if (!v) { idle(); return; }
      var terms = v.replace(/[^a-z0-9\s&-]/g, ' ').split(/\s+/).filter(Boolean);
      var hits = DATA.families.filter(function (f) { return all((f.t + ' ' + f.tag + ' ' + f.k).toLowerCase(), terms); });
      var cons = (DATA.concerns || []).filter(function (c) { return all(c.k, terms); });
      var cats = (DATA.cats || []).filter(function (c) { return all(c.k, terms); });
      var seen = {}; hits.forEach(function (f) { seen[f.id] = 1; });
      cons.forEach(function (c) { c.f.forEach(function (id) { if (!seen[id]) { var f = DATA.families.filter(function (x) { return x.id === id; })[0]; if (f) { seen[id] = 1; hits.push(f); } } }); });
      cats.forEach(function (c) { DATA.families.forEach(function (f) { if (f.c === c.s && !seen[f.id]) { seen[f.id] = 1; hits.push(f); } }); });
      hits = hits.slice(0, 5);
      var rel = cons.map(function (c) { return '<a href="/concern/' + c.s + '" role="option"><span class="suggest__tag">Concern</span><span><b>' + esc(c.n) + ' care</b><small>Products and routine for ' + esc(c.n.toLowerCase()) + '</small></span></a>'; }).join('')
        + cats.map(function (c) { return '<a href="/category/' + c.s + '" role="option"><span class="suggest__tag">Category</span><span><b>' + esc(c.n) + '</b><small>Browse all ' + esc(c.n.toLowerCase()) + '</small></span></a>'; }).join('');
      if (!hits.length && !rel) {
        box.innerHTML = '<p class="suggest__empty">No products match <b>' + esc(v) + '</b>. Try a simpler word like <i>oil</i>, <i>shampoo</i> or <i>kit</i>.</p><div class="suggest__chips">' + ['Hair oil', 'Shampoo', 'Hair fall'].map(chip).join('') + '</div>';
        box.classList.add('is-open'); return;
      }
      box.innerHTML = rel + hits.map(function (f) {
        return '<a href="/product/' + f.s + '" role="option"><img src="' + f.i + '" alt="' + esc(f.t) + '" width="44" height="44"><span><b>' + esc(f.t) + '</b><small>From ' + inr(f.p) + (f.n ? ' &middot; ' + f.r.toFixed(1) + ' &#9733; (' + f.n + ')' : '') + '</small></span></a>';
      }).join('') + '<a class="suggest__all" href="/search?q=' + encodeURIComponent(v) + '">See all results for "' + esc(v) + '"</a>';
      box.classList.add('is-open');
    }
    var clr = $('[data-search-clear]');
    if (clr) clr.addEventListener('click', function () { q.value = ''; syncClear(); q.focus(); idle(); });
    q.addEventListener('input', show);
    q.addEventListener('focus', show);
    var form = q.closest('form'); if (form) form.addEventListener('submit', function () { remember(q.value); });
    box.addEventListener('click', function (e) {
      if (e.target.closest('[data-clear-recent]')) { try { localStorage.removeItem(KEY); } catch (x) {} idle(); return; }
      var a = e.target.closest('.suggest__chips a'); if (a) remember(decodeURIComponent((a.getAttribute('href').split('q=')[1] || '')));
    });
    document.addEventListener('click', function (e) { if (!e.target.closest('.searchbar')) box.classList.remove('is-open'); });
    if (location.pathname === '/search') remember(q.value);
  }

  /* ------------------------------------------------------------ rail fade (header behaviour is pure CSS: no scroll listener) */
  function initChrome() {
    $$('.cats-mini__rail').forEach(function (r) {
      function chk() { r.classList.toggle('is-end', r.scrollLeft + r.clientWidth >= r.scrollWidth - 4); }
      r.addEventListener('scroll', chk, { passive: true }); chk();
    });
  }

  /* ------------------------------------------------------------ PDP */
  function initPdp() {
    var root = $('#pdp'), dEl = $('#pdp-data'); if (!root || !dEl) return;
    var D = JSON.parse(dEl.textContent), cur = D.variants.filter(function (v) { return v.slug === D.current; })[0] || D.variants[0];
    var qty = 1;
    var title = $('#pdp-title'), price = $('#pdp-price'), mrp = $('#pdp-mrp'), offEl = $('#pdp-off'), size = $('#pdp-sub');
    var track = $('#gallery-track'), thumbs = $('#thumbs'), count = $('#gallery-count');
    var bar = $('#buybar'), cta = $('#pdp-cta');

    function findVariant(attrs) {
      return D.variants.filter(function (v) { return D.axes.every(function (a) { return v.attrs[a.key] === attrs[a.key]; }); })[0];
    }
    function fmtOff(p, m) { return m > p ? Math.round((m - p) / m * 100) + '% off' : ''; }
    function setGallery(imgs) {
      track.innerHTML = imgs.map(function (s, i) { return '<div class="gallery__slide"><img src="' + s + '" alt="' + esc((document.querySelector('h1') || {}).textContent || 'Vyra product') + ' - photo ' + (i + 1) + '" width="800" height="800"' + (i ? ' loading="lazy"' : '') + '></div>'; }).join('');
      thumbs.innerHTML = imgs.map(function (s, i) { return '<button type="button" data-th="' + i + '" class="' + (i ? '' : 'is-on') + '" aria-label="Image ' + (i + 1) + '"><img src="' + s + '" alt="" width="68" height="68"></button>'; }).join('');
      count.textContent = '1 / ' + imgs.length; track.scrollLeft = 0;
    }
    function sync(first) {
      var p = cur.p;
      price.textContent = inr(p.p);
      if (p.m > p.p) { mrp.textContent = inr(p.m); mrp.hidden = false; offEl.textContent = fmtOff(p.p, p.m); offEl.hidden = false; } else { mrp.hidden = true; offEl.hidden = true; }
      if (title) title.textContent = D.title;
      if (size) size.textContent = p.n;
      $$('.pill[data-axis]').forEach(function (b) { var on = cur.attrs[b.dataset.axis] === b.dataset.val; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      $$('[data-axis-value]').forEach(function (el) { el.textContent = cur.attrs[el.dataset.axisValue] || ''; });
      $$('select[data-pdp-select]').forEach(function (s) { s.value = cur.slug; });
      /* disable combos that do not exist */
      D.axes.forEach(function (a, ai) {
        $$('.pill[data-axis="' + a.key + '"]').forEach(function (b) {
          var probe = {}; D.axes.forEach(function (x) { probe[x.key] = cur.attrs[x.key]; }); probe[a.key] = b.dataset.val;
          b.classList.toggle('is-na', !findVariant(probe) && D.axes.length > 1);
        });
      });
      var inc = $('#pdp-includes'); if (inc) { inc.hidden = !p.inc.length; var ul = $('ul', inc); if (ul) ul.innerHTML = p.inc.map(function (i) { return '<li><svg class="icon" viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>' + esc(i) + '</li>'; }).join(''); }
      var pd = $('#pdp-desc'); if (pd) pd.textContent = p.d;
      var bp = $('#buybar-price'), bm = $('#buybar-mrp'), bl = $('#buybar-label');
      if (bp) bp.textContent = inr(p.p); if (bm) { bm.textContent = p.m > p.p ? inr(p.m) : ''; } if (bl) bl.textContent = cur.label;
      if (!first) { setGallery(p.i); }
      document.title = (p.n || D.title) + ' | Vyra Herbals';
      pdpSku = cur.slug; wishSync();
      try { history.replaceState(null, '', '/product/' + cur.slug); } catch (e) {}
    }
    root.addEventListener('click', function (e) {
      var pill = e.target.closest('.pill[data-axis]');
      if (pill) {
        var attrs = {}; D.axes.forEach(function (a) { attrs[a.key] = cur.attrs[a.key]; }); attrs[pill.dataset.axis] = pill.dataset.val;
        var v = findVariant(attrs);
        if (!v) { /* pick the first variant that has this value */ v = D.variants.filter(function (x) { return x.attrs[pill.dataset.axis] === pill.dataset.val; })[0]; }
        if (v) { cur = v; sync(); }
        return;
      }
      var th = e.target.closest('[data-th]');
      if (th) { var i = +th.dataset.th; track.scrollTo({ left: track.clientWidth * i, behavior: 'smooth' }); }
      if (e.target.closest('#qty-minus')) { qty = Math.max(1, qty - 1); $('#qty-val').textContent = qty; }
      if (e.target.closest('#qty-plus')) { qty = Math.min(20, qty + 1); $('#qty-val').textContent = qty; }
    });
    root.addEventListener('change', function (e) {
      var s = e.target.closest('select[data-pdp-select]');
      if (s) { var v = D.variants.filter(function (x) { return x.slug === s.value; })[0]; if (v) { cur = v; sync(); } }
    });
    var gh = $('#gallery-hint');
    track.addEventListener('scroll', function () {
      if (gh && track.scrollLeft > 8) gh.classList.add('is-gone');
      var i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth)), n = track.children.length;
      count.textContent = (i + 1) + ' / ' + n;
      $$('button', thumbs).forEach(function (b, k) { b.classList.toggle('is-on', k === i); });
    }, { passive: true });
    document.addEventListener('click', function (e) {
      var a = e.target.closest('[data-pdp-add]'), b = e.target.closest('[data-pdp-buy]'), w = e.target.closest('[data-pdp-wish]');
      if (w) { wishToggle(cur.slug); return; }
      if (a) { add(cur.slug, qty); toast('Added to your cart', true); }
      if (b) { add(cur.slug, qty); openPanel('cart'); }
    });
    /* sticky bar: always visible on desktop, appears once in-page CTAs scroll away on mobile */
    if (bar && cta && 'IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (en) { bar.classList.toggle('is-on', !en[0].isIntersecting); }, { threshold: 0 });
      io.observe(cta);
      var desk = matchMedia('(min-width: 980px)');
      var fn = function () { if (desk.matches) bar.classList.add('is-on'); };
      fn(); desk.addEventListener && desk.addEventListener('change', fn);
    } else if (bar) bar.classList.add('is-on');
    sync(true);
    var vl = lineOf(cur.slug, 1); if (vl) vtrack('view_item', [vl]);
  }

  /* ------------------------------------------------------------ misc */
  function initDots() {
    $$('[data-dots]').forEach(function (d) {
      var rail = document.getElementById(d.dataset.dots); if (!rail) return;
      var items = rail.children;
      d.innerHTML = Array.prototype.map.call(items, function (_, i) { return '<i class="' + (i ? '' : 'is-on') + '"></i>'; }).join('');
      rail.addEventListener('scroll', function () {
        var w = items[0].getBoundingClientRect().width + 12, i = Math.round(rail.scrollLeft / w);
        $$('i', d).forEach(function (n, k) { n.classList.toggle('is-on', k === i); });
      }, { passive: true });
    });
  }
  function initRailArrows() {
    $$('[data-rail-wrap]').forEach(function (w) {
      var rail = $('.rail', w), prev = $('[data-rail-prev]', w), next = $('[data-rail-next]', w); if (!rail || !prev || !next) return;
      function step() { var c = rail.firstElementChild; return c ? c.getBoundingClientRect().width + 12 : 260; }
      function chk() { prev.disabled = rail.scrollLeft < 4; next.disabled = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 4; }
      prev.addEventListener('click', function () { rail.scrollBy({ left: -step() * 2, behavior: 'smooth' }); });
      next.addEventListener('click', function () { rail.scrollBy({ left: step() * 2, behavior: 'smooth' }); });
      rail.addEventListener('scroll', chk, { passive: true }); window.addEventListener('resize', chk); chk();
    });
  }
  /* slow, smooth auto-scroll for the customer growth gallery (pauses on touch/hover/focus, offscreen, hidden tab, reduced motion) */
  function initAutoScroll() {
    var rail = document.getElementById('ba-rail'); if (!rail || rail.children.length < 2) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var SPEED = 22; /* px per second: slow enough to read each photo */
    var paused = false, visible = false, last = 0, pos = 0, resumeT = 0, raf = 0, dir = 1;
    function stop(ms) { paused = true; clearTimeout(resumeT); resumeT = setTimeout(function () { pos = rail.scrollLeft; paused = false; }, ms || 3500); }
    function tick(t) {
      raf = requestAnimationFrame(tick);
      if (!last) last = t; var dt = Math.min(64, t - last); last = t;
      if (paused || !visible || document.hidden) return;
      var max = rail.scrollWidth - rail.clientWidth; if (max <= 0) return;
      pos += dir * SPEED * dt / 1000;
      if (pos >= max) { pos = max; dir = -1; stop(1800); } else if (pos <= 0) { pos = 0; dir = 1; stop(1800); }
      rail.scrollLeft = pos;
    }
    rail.classList.add('is-auto');
    ['touchstart', 'pointerdown', 'wheel', 'focusin'].forEach(function (ev) { rail.addEventListener(ev, function () { stop(4500); }, { passive: true }); });
    rail.addEventListener('mouseenter', function () { paused = true; clearTimeout(resumeT); });
    rail.addEventListener('mouseleave', function () { pos = rail.scrollLeft; paused = false; });
    rail.addEventListener('scroll', function () { if (paused) pos = rail.scrollLeft; }, { passive: true });
    if ('IntersectionObserver' in window) { new IntersectionObserver(function (en) { visible = en[0].isIntersecting; if (visible) pos = rail.scrollLeft; }, { threshold: 0.25 }).observe(rail); } else visible = true;
    raf = requestAnimationFrame(tick);
  }
  function initReveal() {
    var els = $$('.reveal'); if (!els.length) return;
    if (!('IntersectionObserver' in window)) { els.forEach(function (e) { e.classList.add('is-in'); }); return; }
    var io = new IntersectionObserver(function (en) { en.forEach(function (x) { if (x.isIntersecting) { x.target.classList.add('is-in'); io.unobserve(x.target); } }); }, { rootMargin: '0px 0px -8% 0px' });
    els.forEach(function (e) { io.observe(e); });
  }
  function initTabs() {
    $$('[data-tabs]').forEach(function (wrap) {
      wrap.addEventListener('click', function (e) {
        var b = e.target.closest('[data-tab]'); if (!b) return;
        $$('[data-tab]', wrap).forEach(function (x) { x.classList.toggle('is-on', x === b); });
        $$('[data-panel]').forEach(function (p) { p.hidden = p.dataset.panel !== b.dataset.tab; });
      });
    });
  }
  function initReviewFilter() {
    var w = $('[data-rfilter]'); if (!w) return;
    var star = 0, fam = '', list = $$('#product-reviews .rev'), cnt = $('[data-rcount]'), none = $('[data-rnone]');
    function apply() {
      var n = 0;
      list.forEach(function (a) {
        var r = +a.dataset.rating, okS = !star || (star === 3 ? r <= 3 : r === star), okF = !fam || a.dataset.fam === fam;
        var ok = okS && okF; a.hidden = !ok; if (ok) n++;
      });
      if (cnt) cnt.textContent = n + (n === 1 ? ' review' : ' reviews');
      if (none) none.hidden = n > 0;
    }
    w.addEventListener('click', function (e) {
      var b = e.target.closest('[data-rstar]'); if (!b) return;
      star = +b.dataset.rstar; $$('[data-rstar]', w).forEach(function (x) { x.classList.toggle('is-on', x === b); }); apply();
    });
    var sel = $('[data-rprod]', w); if (sel) sel.addEventListener('change', function () { fam = sel.value; apply(); });
  }
  function initReviewSort() {
    var sel = $('[data-review-sort]'), list = $('[data-review-list]'); if (!sel || !list) return;
    sel.addEventListener('change', function () {
      var cards = $$('.vrev__card', list), m = sel.value;
      cards.sort(function (a, b) {
        if (m === 'high') return (+b.dataset.rating - +a.dataset.rating) || (a.dataset.date < b.dataset.date ? 1 : -1);
        if (m === 'low') return (+a.dataset.rating - +b.dataset.rating) || (a.dataset.date < b.dataset.date ? 1 : -1);
        return a.dataset.date < b.dataset.date ? 1 : a.dataset.date > b.dataset.date ? -1 : (+a.dataset.i - +b.dataset.i);
      }).forEach(function (c) { list.appendChild(c); });
    });
  }
  /* ------------------------------------------------------------ global events */
  document.addEventListener('submit', function (e) {
    var f = e.target.closest && e.target.closest('[data-coupon-form]'); if (!f) return;
    e.preventDefault(); var inp = f.querySelector('input'); applyCoupon(inp ? inp.value : '');
  });
  document.addEventListener('click', function (e) {
    var t = e.target;
    var open = t.closest('[data-open]'); if (open) { e.preventDefault(); var tt = $('#toast'); if (tt) tt.classList.remove('is-on'); openPanel(open.dataset.open); return; }
    if (t.closest('[data-close]')) { closeAll(); return; }
    var wB = t.closest('[data-wish]');
    if (wB) { e.preventDefault(); wishToggle(wB.getAttribute('data-wish')); return; }
    var addB = t.closest('[data-add]');
    if (addB) { add(addB.getAttribute('data-add')); toast('Added to your cart', true); return; }
    var q = t.closest('[data-q]');
    if (q) { var l = cart.filter(function (x) { return x.sku === q.dataset.sku; })[0]; if (l) setQty(l.sku, l.qty + (+q.dataset.q)); return; }
    var rm = t.closest('[data-rm]'); if (rm) { setQty(rm.dataset.rm, 0); return; }
    if (t.closest('[data-checkout]')) { checkout(); return; }
    if (t.closest('[data-wa-order]')) { waOrder(); return; }
    if (t.closest('[data-coupon-remove]')) { removeCoupon(); return; }
    var pill = t.closest('.pcard .pill[data-sku]');
    if (pill) {
      var card = pill.closest('.pcard');
      $$('.pill', card).forEach(function (p) { p.classList.toggle('is-on', p === pill); p.setAttribute('aria-pressed', p === pill ? 'true' : 'false'); });
      applyVariant(card, pill.dataset, pill.dataset.sku); return;
    }
    var zoom = t.closest('[data-zoom]'); if (zoom) { openModal('<img src="' + zoom.getAttribute('data-zoom') + '" alt="' + esc((zoom.querySelector('img') || {}).alt || 'Customer photo') + '">'); return; }
    var vid = t.closest('[data-video]');
    if (vid) {
      var ytId = vid.getAttribute('data-youtube');
      var driveId = vid.getAttribute('data-video');
      var iframeSrc = ytId
        ? 'https://www.youtube-nocookie.com/embed/' + ytId + '?autoplay=1&rel=0&playsinline=1'
        : 'https://drive.google.com/file/d/' + driveId + '/preview';
      openModal('<iframe src="' + iframeSrc + '" allow="autoplay; fullscreen" allowfullscreen></iframe>');
      return;
    }
    var mk = t.closest('[data-play-making]');
    if (mk) {
      var frame = mk.closest('.making__frame'), src = mk.getAttribute('data-play-making');
      frame.classList.add('is-playing');
      var ytMatch = src.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
      frame.innerHTML = ytMatch
        ? '<iframe src="https://www.youtube-nocookie.com/embed/' + ytMatch[1] + '?autoplay=1&rel=0&playsinline=1" allow="autoplay; fullscreen" allowfullscreen></iframe>'
        : /drive\.google/.test(src)
          ? '<iframe src="' + src + '" allow="autoplay; fullscreen" allowfullscreen></iframe>'
          : '<video src="' + src + '" controls autoplay playsinline></video>';
      return;
    }
    if (t.closest('[data-close-modal]') || t.id === 'modal') { closeModal(); }
  });
  document.addEventListener('change', function (e) {
    var vs = e.target.closest('select[data-vselect]');
    if (vs) {
      var card = vs.closest('.pcard'), o = vs.options[vs.selectedIndex];
      applyVariant(card, o.dataset, vs.value); return;
    }
    var sort = e.target.closest('select[data-sort]');
    if (sort) { var u = new URL(location.href); u.searchParams.set('sort', sort.value); location.href = u.toString(); }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeAll(); closeModal(); } });
  window.addEventListener('storage', function (e) { if (e.key === KEY) { load(); render(); } });

  
  /* ------------------------------------------------------------ dense hero auto-switch */
  function initDenseHero() {
    var s0 = document.getElementById("d-slide-0");
    var s1 = document.getElementById("d-slide-1");
    var p0 = document.getElementById("pip-0");
    var p1 = document.getElementById("pip-1");
    if (!s0 || !s1) return;

    var cur = 0;
    var slides = [s0, s1];
    var pips = [p0, p1];

    window.switchDenseHero = function(idx) {
      if (idx === cur) return;
      slides[cur].classList.remove("is-active");
      if (pips[cur]) pips[cur].classList.remove("is-active");
      cur = idx;
      slides[cur].classList.add("is-active");
      if (pips[cur]) pips[cur].classList.add("is-active");
    };

    if (p0) p0.addEventListener("click", function() { window.switchDenseHero(0); });
    if (p1) p1.addEventListener("click", function() { window.switchDenseHero(1); });

    setInterval(function() {
      var next = (cur + 1) % 2;
      window.switchDenseHero(next);
    }, 4000);
  }

  /* contact form: hand the message to WhatsApp or the mail app (nothing is stored on the page) */
  function initContact() {
    var f = document.getElementById("contact-form"); if (!f) return;
    var via = "wa";
    try { var qp = new URLSearchParams(location.search), ta = f.querySelector('textarea[name=msg]'); if (ta && !ta.value && qp.get('topic') === 'review') ta.value = 'I would like to write a review for ' + (qp.get('product') || 'my Vyra product') + ':\n'; } catch (e) {}
    f.querySelectorAll("button[data-via]").forEach(function (b) { b.addEventListener("click", function () { via = b.getAttribute("data-via"); }); });
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var d = new FormData(f);
      var text = "Hi Vyra Herbals, I am " + (d.get("name") || "") + (d.get("phone") ? " (" + d.get("phone") + ")" : "") + ".\n\n" + (d.get("msg") || "");
      if (via === "mail") location.href = "mailto:" + f.getAttribute("data-mail") + "?subject=" + encodeURIComponent("Enquiry from vyraherbals.com") + "&body=" + encodeURIComponent(text);
      else window.open("https://wa.me/" + f.getAttribute("data-wa") + "?text=" + encodeURIComponent(text), "_blank", "noopener");
    });
  }

  load(); render(); initSearch(); initChrome(); initFilters(); initReviewFilter(); initReviewSort(); initPdp(); initWishlist(); initDots(); initRailArrows(); initAutoScroll(); initSheetDrag(); initReveal(); initTabs(); initDenseHero(); initContact();
})();
