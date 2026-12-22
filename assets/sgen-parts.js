/* sgen-parts.js - opens and closes the standard's parts: phone menu, age gate, popups and header dropdowns.
 *
 * It works on the standard's names alone, and does nothing on a page without them. A design with a script of its own
 * says what it needs to SGENParts.start({...}) (see designs/<name>/add.js); without that it starts by itself.
 * Nothing is fetched, sent or reported. */
(function () {
  'use strict';
  var doc = document, root = doc.documentElement;
  var STOPS = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';
  var how = { lock: 'sgs-lock', openClass: '', exit: {}, still: function () { return matchMedia('(prefers-reduced-motion: reduce)').matches; }, stack: [], changed: function () {}, gate: {} };
  var locks = 0, pad = '', popups = {}, started = false;

  function all(sel, at) { return Array.prototype.slice.call((at || doc).querySelectorAll(sel)); }
  function shown(el) { return el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'; }
  function stops(at) { return all(STOPS, at).filter(function (el) { return !el.closest('[hidden],[inert]') && shown(el); }); }
  function focus(el) { try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); } }
  function lock(on) {
    if (on) {
      if (locks++) return;
      var gap = innerWidth - root.clientWidth;
      pad = doc.body.style.paddingRight;
      root.classList.add(how.lock);
      if (gap > 0) doc.body.style.paddingRight = gap + 'px';
    } else if (--locks <= 0) { locks = 0; root.classList.remove(how.lock); doc.body.style.paddingRight = pad; }
  }

  /* one window over the page: the rest of the page is out of reach while it is open, and gets the keyboard back after */
  function windowOf(box, kind, strict) {
    var opener = null, asleep = [], timer = 0;
    var w = { box: box, kind: kind, isOpen: false, open: open, close: close, beforeOpen: null };
    function state(v) { all('[data-state]', box).forEach(function (el) { el.setAttribute('data-state', v); }); }
    function key(e) {
      if (how.stack[how.stack.length - 1] !== w) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!strict) close(); return; }
      if (e.key !== 'Tab') return;
      var list = stops(box), at = doc.activeElement;
      if (!list.length) { e.preventDefault(); return; }
      if (e.shiftKey && (at === list[0] || !box.contains(at))) { e.preventDefault(); list[list.length - 1].focus(); }
      else if (!e.shiftKey && (at === list[list.length - 1] || !box.contains(at))) { e.preventDefault(); list[0].focus(); }
    }
    function open(from, first) {
      if (w.isOpen) return w;
      w.isOpen = true; clearTimeout(timer);
      opener = from || doc.activeElement;
      if (w.beforeOpen) w.beforeOpen();
      Array.prototype.forEach.call(doc.body.children, function (el) {
        if (el === box || el.tagName === 'SCRIPT' || el.tagName === 'TEMPLATE' || el.inert) return;
        el.inert = true; asleep.push(el);
      });
      lock(true);
      box.hidden = false; state('open');
      box.getBoundingClientRect();
      if (how.openClass) box.classList.add(how.openClass);
      how.stack.push(w);
      doc.addEventListener('keydown', key, true);
      var to = first || stops(box)[0];
      if (to) focus(to);
      if (opener && opener.hasAttribute && opener.hasAttribute('aria-expanded')) { opener.setAttribute('aria-expanded', 'true'); if (opener.hasAttribute('data-state')) opener.setAttribute('data-state', 'open'); }
      how.changed(true, w);
      return w;
    }
    function close(quiet) {
      if (!w.isOpen) return;
      w.isOpen = false;
      doc.removeEventListener('keydown', key, true);
      how.stack.splice(how.stack.indexOf(w), 1);
      state('closed');
      if (how.openClass) box.classList.remove(how.openClass);
      asleep.forEach(function (el) { el.inert = false; }); asleep = [];
      lock(false);
      timer = setTimeout(function () { box.hidden = true; }, how.still() ? 0 : how.exit[kind] || 0);
      if (opener && opener.hasAttribute && opener.hasAttribute('aria-expanded')) { opener.setAttribute('aria-expanded', 'false'); if (opener.hasAttribute('data-state')) opener.setAttribute('data-state', 'closed'); }
      if (quiet !== true && opener && opener.focus && doc.contains(opener)) focus(opener);
      how.changed(how.stack.length > 0, w);
    }
    all('[data-part-cover]', box).forEach(function (el) { el.addEventListener('click', function () { if (!strict) close(); }); });
    all('[data-' + kind + '-close]', box).forEach(function (el) { el.addEventListener('click', function () { close(); }); });
    return w;
  }

  function phoneMenu() {
    var box = doc.querySelector('[data-drawer]'), button = doc.querySelector('[data-drawer-open]');
    if (!box || !button) return;
    var w = windowOf(box, 'drawer');
    button.addEventListener('click', function () { w.open(button); });
    all('a[href]', box).forEach(function (a) {
      a.addEventListener('click', function (e) {
        var here = a.origin === location.origin && a.pathname === location.pathname && a.hash;
        var to = here && doc.getElementById(decodeURIComponent(a.hash.slice(1)));
        if (here) e.preventDefault();
        w.close();
        if (to) setTimeout(function () { to.scrollIntoView({ behavior: how.still() ? 'auto' : 'smooth', block: 'start' }); }, 10);
      });
    });
    addEventListener('resize', function () { if (w.isOpen && !shown(button)) w.close(true); });
  }

  /* after "yes" the keyboard starts at the page's own content, not at the top of the browser */
  function toContent() {
    var m = doc.querySelector('main');
    if (!m) return;
    if (!m.hasAttribute('tabindex')) m.setAttribute('tabindex', '-1');
    m.style.outline = 'none';
    focus(m);
  }

  function ageGate() {
    var box = doc.querySelector('[data-gate]');
    if (!box) return;
    var g = how.gate, KEY = 'sgen-age-ok';
    var passed = g.passed || function () { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } };
    var remember = g.remember || function () { try { localStorage.setItem(KEY, '1'); } catch (e) { /* asked again next time */ } };
    if (passed()) return;
    var w = windowOf(box, 'gate', true), ask = box.querySelector('[data-gate-ask]'), denied = box.querySelector('[data-gate-denied]');
    all('[data-gate-yes]', box).forEach(function (b) { b.addEventListener('click', function () { remember(); w.close(); toContent(); if (g.after) g.after(); }); });
    all('[data-gate-no]', box).forEach(function (b) {
      var away = b.getAttribute('data-gate-no');           // an address: this "no" leaves the site
      b.addEventListener('click', function () { if (away) { location.href = away; return; } if (!denied) return; ask.hidden = true; denied.hidden = false; focus(denied); });
    });
    w.open(null, box.querySelector('[data-gate-yes]'));
  }

  function allPopups() {
    all('[data-popup]').forEach(function (box) { popups[box.getAttribute('data-popup')] = windowOf(box, 'popup'); });
    doc.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-popup-open]');
      var w = b && popups[b.getAttribute('data-popup-open')];
      if (w) { e.preventDefault(); w.open(b); }
    });
  }

  function dropdowns() {
    all('[data-nav-item]').forEach(function (item) {
      var button = item.querySelector('[data-mega-toggle]'), list = item.querySelector('[data-mega]'), timer = 0, finger = false;
      if (!button || !list) return;
      function set(on) { clearTimeout(timer); item.classList.toggle('is-open', on); if (on) item.classList.remove('is-shut'); button.setAttribute('aria-expanded', on ? 'true' : 'false'); }
      function shut() { set(false); item.classList.add('is-shut'); }
      item.addEventListener('mouseenter', function () { clearTimeout(timer); item.classList.remove('is-shut'); button.setAttribute('aria-expanded', 'true'); });
      item.addEventListener('mouseleave', function () { timer = setTimeout(function () { set(false); }, 120); });
      button.addEventListener('click', function (e) {
        // a pointer resting on the item has opened it already, so its click shuts it; a finger has not
        var on = finger ? !item.classList.contains('is-open') : !shown(list);
        if (on) set(true); else shut();
        if (on && e.detail === 0) { var first = list.querySelector('a[href]'); if (first) first.focus(); }
      });
      item.addEventListener('focusout', function (e) { if (e.relatedTarget && !item.contains(e.relatedTarget)) shut(); });
      doc.addEventListener('pointerdown', function (e) { finger = e.pointerType === 'touch'; if (!item.contains(e.target)) shut(); }, true);
      doc.addEventListener('keydown', function (e) { if (e.key === 'Escape' && shown(list)) { e.preventDefault(); shut(); button.focus(); } }, true);
    });
  }

  window.SGENParts = {
    start: function (o) {
      if (started) return;
      started = true;
      for (var k in o || {}) how[k] = o[k];
      phoneMenu(); dropdowns(); allPopups(); ageGate();
    },
    popup: function (name) { return popups[name] || null; }
  };
  setTimeout(function () { window.SGENParts.start(); }, 0);
}());

/* NY Tokes: the design's own script (site.js) drives every part. This only ties the copies in the phone menu to the header. */
(function () {
  'use strict';
  var d = document, root = d.documentElement;
  if (window.SGENParts) window.SGENParts.start = function () {};   // two scripts must not open the same menu and gate

  var drawer = d.querySelector('[data-drawer]'), burger = d.querySelector('[data-drawer-open]'), close = d.querySelector('[data-drawer-close]');
  if (drawer && burger && close) {
    drawer.hidden = false;                                         // closed by the design's own CSS from here on
    var head = d.querySelector('body > header'), strip = drawer.querySelector('.hdr');
    var solid = function () { strip.classList.toggle('is-solid', head.classList.contains('is-solid')); };
    new MutationObserver(solid).observe(head, { attributes: true, attributeFilter: ['class'] });
    solid();
    close.addEventListener('click', function () { burger.click(); });
    var chip = head.querySelector('.storechip'), copy = strip.querySelector('.storechip');
    if (chip && copy) copy.addEventListener('click', function () { chip.click(); });
    // the button under the finger is now the one in the menu, so the keyboard goes with it and comes back after
    var was = false;
    new MutationObserver(function () {
      var on = root.classList.contains('drawer-open');
      if (on === was) return;
      was = on;
      if (!on) { if (d.activeElement === close || d.activeElement === d.body) burger.focus({ preventScroll: true }); return; }
      // the menu fades in, and until it has begun to its button is hidden and takes no keyboard: ask again until it does
      var tries = 0;
      (function ask() {
        if (!was || (d.activeElement !== burger && d.activeElement !== d.body)) return;   // closed again, or the visitor has moved on
        close.focus({ preventScroll: true });
        if (d.activeElement !== close && (tries += 1) < 40) setTimeout(ask, 25);
      }());
    }).observe(root, { attributes: true, attributeFilter: ['class'] });
  }

  // after "No" the button that was pressed is gone: the keyboard goes to the words that took its place
  var no = d.querySelector('[data-gate-no]'), denied = d.querySelector('[data-gate-denied]');
  if (no && denied) no.addEventListener('click', function () { setTimeout(function () { denied.focus({ preventScroll: true }); }, 0); });

  // Chrome sometimes leaves a width written in `ch` as it was for the stand-in font when the real one arrives, and the
  // words under the page title wrap too early. The original has it too (4 of 72 loads, 22 Dec 2026). One restyle once the
  // fonts are in puts every such width right; nothing else changes.
  if (d.fonts) {
    var again = function () { var b = d.body; b.style.fontKerning = 'normal'; void b.offsetWidth; b.style.fontKerning = ''; if (!b.getAttribute('style')) b.removeAttribute('style'); };
    d.fonts.addEventListener('loadingdone', again);
    d.fonts.ready.then(again);
  }
}());
