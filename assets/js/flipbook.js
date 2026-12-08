/* 2026 Year in Review flipbook.
   Plain JavaScript, no libraries, so it runs on GitHub Pages as-is. */
(function () {
  'use strict';

  var D = window.YIR;
  var N = D.pages.length;
  var RATIO = 8.5 / 11;

  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  var src = function (n, size) { return 'assets/pages/p' + pad(n) + '-' + size + '.webp'; };

  var app = $('#app'), stage = $('#stage'), wrap = $('#bookWrap'), book = $('#book');
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  var S = {
    mode: null,      // 'spread' or 'single'
    leaves: [],
    bases: {},
    k: 0,            // number of turned leaves
    pw: 0, ph: 0,
    anim: null,      // running page turn
    drag: null,
    peek: null,
    playing: null,
    loaded: {}
  };

  /* ---------- Storage (optional, never required) ---------- */
  function store(key, val) {
    try {
      if (val === undefined) return window.localStorage.getItem(key);
      window.localStorage.setItem(key, val);
    } catch (e) { return null; }
  }

  /* ---------- Page model ---------- */
  function maxK() { return S.mode === 'spread' ? S.leaves.length : S.leaves.length - 1; }
  function visiblePages(k) {
    if (k === undefined) k = S.k;
    if (S.mode === 'single') return [k + 1];
    var out = [];
    if (k > 0) out.push(2 * k);
    if (k < S.leaves.length) out.push(2 * k + 1);
    return out;
  }
  function kForPage(n) { return S.mode === 'spread' ? Math.floor(n / 2) : n - 1; }
  function firstPage() { return visiblePages()[0]; }

  /* ---------- Layout ---------- */
  function measure() {
    var r = stage.getBoundingClientRect();
    var W = r.width, H = r.height;
    var padX = W < 760 ? 10 : (W < 1100 ? 76 : 96);
    var padY = H < 520 ? 8 : 26;
    var aw = Math.max(100, W - padX * 2), ah = Math.max(100, H - padY * 2);
    var spreadH = Math.min(ah, aw / (2 * RATIO));
    var singleH = Math.min(ah, aw / RATIO);
    var mode = (spreadH >= singleH * 0.8 && W >= 560) ? 'spread' : 'single';
    var ph = mode === 'spread' ? spreadH : singleH;
    var card = false;
    if (mode === 'single' && ah - ph > 130) {
      card = true;
      ph = Math.min(ah - 96, aw / RATIO);
    }
    ph = Math.floor(ph);
    return { mode: mode, ph: ph, pw: Math.floor(ph * RATIO), card: card, W: W, H: H, padY: padY };
  }

  function layout(force) {
    var m = measure();
    var keepPage = S.mode ? firstPage() : null;
    var modeChanged = m.mode !== S.mode;
    S.pw = m.pw; S.ph = m.ph;
    var bw = m.mode === 'spread' ? m.pw * 2 : m.pw;
    wrap.style.width = bw + 'px';
    wrap.style.height = m.ph + 'px';
    book.style.perspective = Math.round(m.pw * (m.mode === 'spread' ? 7.5 : 5.5)) + 'px';

    var card = $('#pageCard');
    if (m.card) {
      var top = m.padY + (m.H - m.padY * 2 - 96 - m.ph) / 2;
      wrap.style.top = Math.round(top + m.ph / 2) + 'px';
      card.style.top = Math.round(top + m.ph + 16) + 'px';
      card.classList.add('on');
    } else {
      wrap.style.top = '50%';
      card.classList.remove('on');
    }

    if (modeChanged || force) {
      S.mode = m.mode;
      build();
      if (keepPage) S.k = clamp(kForPage(keepPage), 0, maxK());
    }
    $$('.face img').forEach(function (im) { im.sizes = S.pw + 'px'; });
    finishAnim();
    applyStatic();
  }

  /* ---------- Build pages ---------- */
  function el(tag, cls) { var e = document.createElement(tag); if (cls) e.className = cls; return e; }

  function face(n, side) {
    var f = el('div', 'face ' + side);
    if (!n) { f.classList.add('paper'); f.appendChild(el('div', 'shade')); return f; }
    f.dataset.page = n;
    var im = el('img');
    im.alt = 'Page ' + n + ': ' + D.pages[n - 1].title;
    im.decoding = 'async';
    im.draggable = false;
    im.dataset.page = n;
    im.addEventListener('load', function () { im.classList.add('ready'); });
    f.appendChild(im);
    (D.hotspots[n] || []).forEach(function (h) {
      var a = el('a', 'hot');
      a.style.left = (h.x * 100) + '%'; a.style.top = (h.y * 100) + '%';
      a.style.width = (h.w * 100) + '%'; a.style.height = (h.h * 100) + '%';
      a.setAttribute('aria-label', h.label);
      if (h.href) { a.href = h.href; a.target = '_blank'; a.rel = 'noopener'; }
      else { a.href = '#page=' + h.to; a.dataset.goto = h.to; }
      f.appendChild(a);
    });
    f.appendChild(el('div', 'spine'));
    f.appendChild(el('div', 'shade'));
    return f;
  }

  function build() {
    book.innerHTML = '';
    book.className = 'book ' + S.mode;
    S.leaves = [];
    S.bases = {};
    var pw = 'calc(' + (S.mode === 'spread' ? '50%' : '100%') + ')';
    if (S.mode === 'spread') {
      S.bases.l = el('div', 'base'); S.bases.l.style.left = '0'; S.bases.l.style.width = '50%';
      S.bases.r = el('div', 'base'); S.bases.r.style.left = '50%'; S.bases.r.style.width = '50%';
      book.appendChild(S.bases.l); book.appendChild(S.bases.r);
      for (var i = 0; i < N / 2; i++) S.leaves.push({ front: 2 * i + 1, back: 2 * i + 2 });
    } else {
      S.bases.r = el('div', 'base'); S.bases.r.style.left = '0'; S.bases.r.style.width = '100%';
      book.appendChild(S.bases.r);
      for (var j = 0; j < N; j++) S.leaves.push({ front: j + 1, back: null });
    }
    S.leaves.forEach(function (L, idx) {
      var e = el('div', 'leaf');
      e.style.left = S.mode === 'spread' ? '50%' : '0';
      e.style.width = pw;
      L.el = e; L.idx = idx; L.angle = 0;
      L.f = face(L.front, 'front');
      L.b = face(L.back, 'back');
      L.fs = L.f.querySelector('.shade'); L.bs = L.b.querySelector('.shade');
      e.appendChild(L.f); e.appendChild(L.b);
      book.appendChild(e);
    });
    $$('.face img').forEach(function (im) { S.loaded[im.dataset.page] = false; });
  }

  /* ---------- Images ---------- */
  function loadPage(n) {
    $$('.face img[data-page="' + n + '"]').forEach(function (im) {
      if (im.dataset.set) return;
      im.dataset.set = '1';
      im.sizes = S.pw + 'px';
      im.srcset = src(n, 'md') + ' 1100w, ' + src(n, 'lg') + ' 2200w';
      im.src = src(n, 'md');
      if (im.complete && im.naturalWidth) im.classList.add('ready');
    });
  }
  function ensureImages() {
    var p = firstPage();
    for (var n = p - 3; n <= p + 4; n++) if (n >= 1 && n <= N) loadPage(n);
  }
  function loadAllLater() {
    var n = 1;
    var next = function () {
      if (n > N) return;
      loadPage(n++);
      (window.requestIdleCallback || function (f) { setTimeout(f, 120); })(next);
    };
    setTimeout(next, 1200);
  }

  /* ---------- Drawing ---------- */
  function setAngle(L, a) {
    L.angle = a;
    L.el.style.transform = 'rotateY(' + a + 'deg)';
    var t = -a / 180;
    L.fs.style.opacity = t < 0.5 ? Math.min(1, t * 2.2) : 1;
    L.bs.style.opacity = t > 0.5 ? Math.min(1, (1 - t) * 2.2) : 1;
  }

  function stackShadow(count, dir) {
    var layers = [];
    var m = Math.min(5, Math.ceil(count / 2));
    for (var i = 1; i <= m; i++) {
      layers.push((dir * i * 1.5) + 'px ' + (i * 0.6) + 'px 0 ' + (i % 2 ? '#D0D0D0' : '#FAFAFA'));
    }
    layers.push('0 22px 50px rgba(0,0,0,.5)');
    layers.push('0 4px 12px rgba(0,0,0,.25)');
    return layers.join(',');
  }

  function shiftFor(k) {
    if (S.mode !== 'spread') return 0;
    if (k === 0) return -S.pw / 2;
    if (k === S.leaves.length) return S.pw / 2;
    return 0;
  }

  function zFor(i, k) { return i < k ? i + 1 : S.leaves.length * 2 - i; }

  function applyStatic(moving) {
    var k = S.k;
    S.leaves.forEach(function (L, i) {
      if (L === moving) return;
      var turned = i < k;
      setAngle(L, turned ? -180 : 0);
      L.el.style.zIndex = zFor(i, k);
      var show = S.mode === 'spread' ? (i >= k - 2 && i <= k + 1) : (i >= k && i <= k + 1);
      L.el.style.visibility = show ? 'visible' : 'hidden';
    });
    if (!moving) drawBases(k, k);
    book.style.transform = 'translateX(' + shiftFor(k) + 'px)';
    updateUI();
  }

  function drawBases(kA, kB) {
    var n = S.leaves.length;
    if (S.mode === 'spread') {
      var leftOn = kA > 0 && kB > 0, rightOn = kA < n && kB < n;
      S.bases.l.style.visibility = leftOn ? 'visible' : 'hidden';
      S.bases.r.style.visibility = rightOn ? 'visible' : 'hidden';
      S.bases.l.style.boxShadow = stackShadow(Math.min(kA, kB), -1);
      S.bases.r.style.boxShadow = stackShadow(n - Math.max(kA, kB), 1);
    } else {
      S.bases.r.style.boxShadow = stackShadow(n - 1 - Math.max(kA, kB), 1);
    }
  }

  /* ---------- Turning pages ---------- */
  var easeInOut = function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  var easeOut = function (t) { return 1 - Math.pow(1 - t, 3); };

  function tween(L, from, to, dur, ease, done) {
    finishAnim();
    var t0 = performance.now(), raf;
    var stop = function () { cancelAnimationFrame(raf); setAngle(L, to); S.anim = null; done(); };
    S.anim = { finish: stop };
    if (dur <= 0) { stop(); return; }
    var step = function (now) {
      var p = Math.min(1, (now - t0) / dur);
      setAngle(L, from + (to - from) * ease(p));
      if (p < 1) raf = requestAnimationFrame(step); else stop();
    };
    raf = requestAnimationFrame(step);
  }
  function finishAnim() { if (S.anim) S.anim.finish(); }

  function prepareTurn(L, kOld, kNew) {
    var lo = Math.min(kOld, kNew), hi = Math.max(kOld, kNew);
    S.leaves.forEach(function (M, i) {
      var show = S.mode === 'spread' ? (i >= lo - 2 && i <= hi + 1) : (i >= lo && i <= hi + 1);
      M.el.style.visibility = show ? 'visible' : 'hidden';
      if (M !== L) M.el.style.zIndex = zFor(i, kNew);
    });
    L.el.style.visibility = 'visible';
    L.el.style.zIndex = 500;
    drawBases(kOld, kNew);
  }

  function turn(dir, opts) {
    opts = opts || {};
    if (S.peek) endPeek(true);
    finishAnim();
    hideHint();
    var kNew = S.k + dir;
    if (kNew < 0 || kNew > maxK()) return false;
    var i = dir > 0 ? S.k : S.k - 1;
    var L = S.leaves[i];
    var kOld = S.k;
    S.k = kNew;
    ensureImages();
    prepareTurn(L, kOld, kNew);
    book.style.transform = 'translateX(' + shiftFor(kNew) + 'px)';
    updateUI();
    var from = opts.from !== undefined ? opts.from : (dir > 0 ? 0 : -180);
    var to = dir > 0 ? -180 : 0;
    var dur = reduceMotion.matches ? 0 : (opts.dur || (S.mode === 'spread' ? 900 : 700));
    tween(L, from, to, dur, opts.ease || easeInOut, function () { applyStatic(); });
    return true;
  }

  function next() { if (!turn(1) && S.k === maxK()) goTo(1); }
  function prev() { turn(-1); }

  function goTo(n, instant) {
    n = clamp(n | 0, 1, N);
    var kNew = clamp(kForPage(n), 0, maxK());
    if (kNew === S.k) return;
    if (Math.abs(kNew - S.k) === 1 && !instant) { turn(kNew - S.k); return; }
    finishAnim();
    if (instant || reduceMotion.matches) { S.k = kNew; ensureImages(); applyStatic(); return; }
    book.classList.add('jump-out');
    setTimeout(function () {
      S.k = kNew;
      ensureImages();
      applyStatic();
      requestAnimationFrame(function () { book.classList.remove('jump-out'); });
    }, 170);
  }

  /* Small corner lift when the pointer rests near a page edge */
  function startPeek(dir) {
    if (S.anim || S.drag || reduceMotion.matches) return;
    if (S.peek && S.peek.dir === dir) return;
    if (S.peek) endPeek(true);
    var i = dir > 0 ? S.k : S.k - 1;
    if (i < 0 || i >= S.leaves.length || (dir > 0 && S.k >= maxK())) return;
    var L = S.leaves[i];
    S.peek = { dir: dir, L: L };
    L.el.style.zIndex = 400;
    var base = dir > 0 ? 0 : -180, target = dir > 0 ? -16 : -164;
    peekTween(L, L.angle, target);
    void base;
  }
  function endPeek(instant) {
    if (!S.peek) return;
    var L = S.peek.L, dir = S.peek.dir;
    S.peek = null;
    var home = dir > 0 ? 0 : -180;
    if (instant) { cancelAnimationFrame(L.praf); setAngle(L, home); L.el.style.zIndex = zFor(L.idx, S.k); return; }
    peekTween(L, L.angle, home, function () { L.el.style.zIndex = zFor(L.idx, S.k); });
  }
  function peekTween(L, from, to, done) {
    cancelAnimationFrame(L.praf);
    var t0 = performance.now();
    var step = function (now) {
      var p = Math.min(1, (now - t0) / 260);
      setAngle(L, from + (to - from) * easeOut(p));
      if (p < 1) L.praf = requestAnimationFrame(step); else if (done) done();
    };
    L.praf = requestAnimationFrame(step);
  }

  /* ---------- Pointer: drag, swipe, tap ---------- */
  function spineX() {
    var r = book.getBoundingClientRect();
    return S.mode === 'spread' ? r.left + S.pw : r.left;
  }
  function edgeZone(x) {
    var r = book.getBoundingClientRect();
    if (S.mode === 'spread') {
      var sx = r.left + S.pw;
      if (x > sx + S.pw * 0.72 && x < sx + S.pw + 30 && S.k < maxK()) return 1;
      if (x < sx - S.pw * 0.72 && x > sx - S.pw - 30 && S.k > 0) return -1;
      return 0;
    }
    if (x > r.left + S.pw * 0.7 && S.k < maxK()) return 1;
    if (x < r.left + S.pw * 0.3 && S.k > 0) return -1;
    return 0;
  }

  var lastTap = { t: 0, x: 0, y: 0 };

  stage.addEventListener('pointerdown', function (e) {
    if (e.button !== 0 || e.target.closest('a, button, .page-card, .hint')) return;
    stopPlay();
    S.drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), active: false, last: [] };
  });

  stage.addEventListener('pointermove', function (e) {
    var d = S.drag;
    if (!d) {
      if (e.pointerType === 'mouse') {
        var z = edgeZone(e.clientX);
        var r = book.getBoundingClientRect();
        var inY = e.clientY > r.top && e.clientY < r.bottom;
        stage.classList.toggle('edge-next', z === 1 && inY);
        stage.classList.toggle('edge-prev', z === -1 && inY);
        var near = z !== 0 && inY && (z > 0 ? e.clientX > r.right - 70 : e.clientX < r.left + 70);
        if (near) startPeek(z); else if (S.peek) endPeek();
      }
      return;
    }
    if (e.pointerId !== d.id) return;
    var dx = e.clientX - d.x0, dy = e.clientY - d.y0;
    d.last.push({ x: e.clientX, t: performance.now() });
    if (d.last.length > 6) d.last.shift();
    if (!d.active) {
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return;
      var sx = spineX();
      var dir;
      if (S.mode === 'spread') dir = (d.x0 >= sx && dx < 0) ? 1 : (d.x0 < sx && dx > 0) ? -1 : 0;
      else dir = dx < 0 ? 1 : -1;
      if (!dir || S.k + dir < 0 || S.k + dir > maxK()) { S.drag = null; return; }
      if (S.peek) endPeek(true);
      finishAnim();
      var i = dir > 0 ? S.k : S.k - 1;
      d.L = S.leaves[i]; d.dir = dir; d.active = true;
      var dist = dir > 0 ? (d.x0 - sx) : (sx - d.x0);
      d.span = S.mode === 'spread' ? Math.max(S.pw * 0.5, dist) + S.pw * 0.55 : Math.max(S.pw * 0.55, dist + S.pw * 0.3);
      ensureImages();
      prepareTurn(d.L, S.k, S.k + dir);
      try { stage.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      stage.classList.add('dragging');
      hideHint();
    }
    var p = clamp(d.dir > 0 ? -dx / d.span : dx / d.span, 0, 1);
    d.p = p;
    setAngle(d.L, d.dir > 0 ? -180 * p : -180 * (1 - p));
  });

  function endDrag(e) {
    var d = S.drag;
    if (!d || e.pointerId !== d.id) return;
    S.drag = null;
    stage.classList.remove('dragging');
    if (!d.active) {
      if (e.type === 'pointerup') handleTap(e, d);
      return;
    }
    var v = 0;
    if (d.last.length > 1) {
      var a = d.last[0], b = d.last[d.last.length - 1];
      v = (b.x - a.x) / Math.max(1, b.t - a.t);
    }
    var fling = d.dir > 0 ? v < -0.35 : v > 0.35;
    var complete = e.type === 'pointerup' && ((d.p || 0) > 0.42 || (fling && (d.p || 0) > 0.04));
    var L = d.L;
    if (complete) {
      var kOld = S.k;
      S.k = S.k + d.dir;
      book.style.transform = 'translateX(' + shiftFor(S.k) + 'px)';
      updateUI();
      var rest = 1 - (d.p || 0);
      tween(L, L.angle, d.dir > 0 ? -180 : 0, 160 + 520 * rest, easeOut, function () { applyStatic(); });
      void kOld;
    } else {
      var back = (d.p || 0);
      tween(L, L.angle, d.dir > 0 ? 0 : -180, 140 + 380 * back, easeOut, function () { applyStatic(); });
    }
  }
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  stage.addEventListener('pointerleave', function (e) {
    if (e.pointerType === 'mouse' && !S.drag) { stage.classList.remove('edge-next', 'edge-prev'); endPeek(); }
  });

  function pageAt(x, y) {
    var hit = document.elementFromPoint(x, y);
    var f = hit && hit.closest ? hit.closest('.face[data-page]') : null;
    return f ? +f.dataset.page : null;
  }

  function handleTap(e, d) {
    var now = performance.now();
    if (now - d.t0 > 500) return;
    var dbl = now - lastTap.t < 320 && Math.abs(e.clientX - lastTap.x) < 30 && Math.abs(e.clientY - lastTap.y) < 30;
    lastTap = { t: dbl ? 0 : now, x: e.clientX, y: e.clientY };
    var r = book.getBoundingClientRect();
    var onBook = e.clientY >= r.top && e.clientY <= r.bottom;
    if (dbl && onBook) {
      clearTimeout(S.tapTimer);
      var p = pageAt(e.clientX, e.clientY);
      if (p) openZoom(p);
      return;
    }
    var z = edgeZone(e.clientX);
    if (!onBook || !z) return;
    if (e.pointerType === 'mouse') { lastTap.t = 0; if (z > 0) turn(1); else turn(-1); return; }
    // On touch, wait briefly so a double tap can zoom instead
    clearTimeout(S.tapTimer);
    S.tapTimer = setTimeout(function () { if (z > 0) turn(1); else turn(-1); }, 230);
  }


  stage.addEventListener('wheel', function (e) {
    if (e.ctrlKey) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 30 && !S.anim) {
      e.preventDefault();
      if (S.wheelLock) return;
      S.wheelLock = true;
      setTimeout(function () { S.wheelLock = false; }, 650);
      turn(e.deltaX > 0 ? 1 : -1);
    }
  }, { passive: false });

  book.addEventListener('click', function (e) {
    var a = e.target.closest('a.hot');
    if (!a) return;
    if (a.dataset.goto) { e.preventDefault(); goTo(+a.dataset.goto); }
  });

  /* ---------- UI state ---------- */
  var lastAnnounced = '';
  function updateUI() {
    var pages = visiblePages();
    var first = pages[0];
    var label = pages.length > 1 ? pages[0] + '–' + pages[1] : String(first);
    $('#counter').textContent = label + ' / ' + N;
    $('#counter').setAttribute('aria-label', 'Page ' + label + ' of ' + N + '. Open contents');
    var titles = pages.map(function (p) { return D.pages[p - 1].title; });
    var uniq = titles.filter(function (t, i) { return titles.indexOf(t) === i; });
    $('#sectionName').textContent = uniq.join('  ·  ');
    $('#cardNum').textContent = 'Page ' + first + ' of ' + N;
    $('#cardTitle').textContent = D.pages[first - 1].title;
    var scrub = $('#scrub');
    scrub.value = first;
    scrub.style.setProperty('--fill', ((first - 1) / (N - 1) * 100) + '%');
    var lastPage = pages[pages.length - 1];
    $('#progressBar').style.width = (lastPage / N * 100) + '%';
    var atStart = S.k === 0, atEnd = S.k === maxK();
    $$('[data-action="prev"]').forEach(function (b) { b.disabled = atStart; });
    $$('.arrow.next').forEach(function (b) { b.disabled = atEnd; });
    app.classList.toggle('at-end', atEnd);
    $('#btnNext').setAttribute('aria-label', atEnd ? 'Back to the cover' : 'Next page');
    $$('.toc button').forEach(function (b) { b.setAttribute('aria-current', pages.indexOf(+b.dataset.page) > -1 ? 'true' : 'false'); });
    var hash = '#page=' + first;
    if (location.hash !== hash && !(first === 1 && !location.hash)) {
      try { history.replaceState(null, '', hash); } catch (e) { /* file:// */ }
    }
    var say = 'Page ' + label + ' of ' + N + ', ' + uniq.join(' and ');
    if (say !== lastAnnounced) { lastAnnounced = say; $('#announcer').textContent = say; }
    if (pages.indexOf(16) > -1) pulseLinks(16);
  }

  var pulsed = {};
  function pulseLinks(n) {
    if (pulsed[n]) return;
    pulsed[n] = true;
    setTimeout(function () {
      $$('.face[data-page="' + n + '"]').forEach(function (f) { f.classList.add('pulse'); });
    }, 900);
  }

  /* ---------- Scrubber ---------- */
  var scrub = $('#scrub'), prevBox = $('#scrubPreview');
  function showPreview(n, x) {
    $('#scrubImg').src = src(n, 'th');
    $('#scrubLabel').textContent = n + '. ' + D.pages[n - 1].title;
    var r = scrub.getBoundingClientRect();
    prevBox.style.left = clamp(x - r.left, 60, r.width - 60) + 'px';
    prevBox.classList.add('on');
  }
  function valueAt(x) {
    var r = scrub.getBoundingClientRect();
    return clamp(Math.round((x - r.left - 10) / (r.width - 20) * (N - 1)) + 1, 1, N);
  }
  scrub.addEventListener('pointermove', function (e) { showPreview(valueAt(e.clientX), e.clientX); });
  scrub.addEventListener('pointerleave', function () { prevBox.classList.remove('on'); });
  scrub.addEventListener('input', function () {
    var v = +scrub.value;
    var r = scrub.getBoundingClientRect();
    showPreview(v, r.left + 10 + (v - 1) / (N - 1) * (r.width - 20));
    scrub.style.setProperty('--fill', ((v - 1) / (N - 1) * 100) + '%');
  });
  scrub.addEventListener('change', function () { stopPlay(); goTo(+scrub.value); prevBox.classList.remove('on'); });

  /* ---------- Contents ---------- */
  var openPanel = null, lastFocus = null;
  function buildToc() {
    var ol = $('#toc');
    D.pages.forEach(function (p, i) {
      var n = i + 1;
      var li = el('li');
      var b = el('button');
      b.type = 'button';
      b.dataset.page = n;
      b.innerHTML = '<img loading="lazy" alt="" src="' + src(n, 'th') + '"><span class="t"><span class="n">Page ' + n + '</span><span class="h"></span><span class="b"></span></span>';
      b.querySelector('.h').textContent = p.title;
      b.querySelector('.b').textContent = p.blurb;
      b.addEventListener('click', function () { closePanel(); goTo(n); });
      li.appendChild(b);
      ol.appendChild(li);
    });
  }
  function showPanel(id) {
    closePanel(true);
    lastFocus = document.activeElement;
    var p = document.getElementById(id);
    p.hidden = false;
    if (id === 'contents') $('#scrim').hidden = false;
    openPanel = p;
    var focusTarget = p.querySelector('[aria-current="true"]') || p.querySelector('button, a');
    if (focusTarget) setTimeout(function () { focusTarget.focus({ preventScroll: id !== 'contents' }); }, 30);
  }
  function closePanel(silent) {
    if (!openPanel) return;
    var p = openPanel;
    openPanel = null;
    if (p.id === 'reader') onReaderClose();
    if (p.id === 'zoom') onZoomClose();
    p.hidden = true;
    $('#scrim').hidden = true;
    if (!silent && lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }
  $('#scrim').addEventListener('click', function () { closePanel(); });

  /* ---------- Text version ---------- */
  var readerObs = null, readerPage = 1;
  function buildReader() {
    var body = $('#readerBody');
    var intro = el('header', 'r-page r-intro');
    intro.innerHTML = '<p class="r-kicker">Text version</p><h2>2026 Year in Review</h2><p class="r-muted">The full report as easy-to-read text. Tap a page tag to see that page in the flipbook.</p>';
    body.appendChild(intro);
    D.pages.forEach(function (p, i) {
      var n = i + 1;
      var s = el('section', 'r-page');
      s.id = 'read-p' + n;
      s.dataset.page = n;
      s.setAttribute('aria-label', 'Page ' + n + ': ' + p.title);
      var tag = el('div', 'r-tag');
      var b = el('button');
      b.type = 'button';
      b.innerHTML = '<img alt="" loading="lazy" src="' + src(n, 'th') + '"><span>Page ' + n + ' · See it in the flipbook</span>';
      b.addEventListener('click', function () { readerPage = n; closePanel(); });
      tag.appendChild(b);
      s.appendChild(tag);
      var c = el('div', 'r-content');
      c.innerHTML = p.html;
      s.appendChild(c);
      body.appendChild(s);
    });
  }
  function openReader(n) {
    showPanel('reader');
    readerPage = n || firstPage();
    var sc = $('#readerScroll');
    var target = document.getElementById('read-p' + readerPage);
    sc.style.scrollBehavior = 'auto';
    sc.scrollTop = readerPage === 1 ? 0 : target.offsetTop - 4;
    sc.style.scrollBehavior = '';
    $('#readerWhere').textContent = 'Page ' + readerPage + ' of ' + N;
    if (!readerObs && 'IntersectionObserver' in window) {
      readerObs = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          var sec = en.target;
          if (sec.dataset.page) {
            readerPage = +sec.dataset.page;
            $('#readerWhere').textContent = 'Page ' + readerPage + ' of ' + N;
          }
          if (!sec.classList.contains('r-anim')) { sec.classList.add('r-anim'); countUp(sec); }
        });
      }, { root: sc, rootMargin: '-35% 0px -60% 0px' });
      $$('.r-page').forEach(function (s) { readerObs.observe(s); });
    }
  }
  function onReaderClose() { goTo(readerPage, true); }

  function countUp(sec) {
    if (reduceMotion.matches) return;
    sec.querySelectorAll('[data-count]').forEach(function (b) {
      var end = +b.dataset.count, pre = b.dataset.prefix || '', suf = b.dataset.suffix || '';
      var t0 = performance.now(), dur = 1100;
      var step = function (now) {
        var p = Math.min(1, (now - t0) / dur);
        b.textContent = pre + Math.round(end * easeOut(p)).toLocaleString('en-US') + suf;
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }

  /* ---------- Zoom ---------- */
  var Z = { n: 1, s: 1, fit: 1, x: 0, y: 0, w: 1100, h: 1424, pts: {} };
  var zc = $('#zoomCanvas'), zimg = $('#zoomImg');
  function openZoom(n) {
    stopPlay();
    showPanel('zoom');
    zoomTo(n || firstPage());
  }
  function zoomTo(n) {
    Z.n = clamp(n, 1, N);
    zimg.src = src(Z.n, 'md');
    var hi = new Image();
    hi.onload = function () { if (Z.n === n) zimg.src = hi.src; };
    hi.src = src(Z.n, 'lg');
    zimg.alt = 'Page ' + Z.n + ': ' + D.pages[Z.n - 1].title;
    zimg.style.width = Z.w + 'px';
    zimg.style.height = Z.h + 'px';
    $('#zoomLabel').textContent = Z.n + ' / ' + N;
    zFit();
  }
  function zFit() {
    var r = zc.getBoundingClientRect();
    var bar = 84;
    Z.fit = Math.min((r.width - 24) / Z.w, (r.height - bar - 24) / Z.h);
    Z.s = r.width < 700 ? Math.max(Z.fit, (r.width - 16) / Z.w) : Z.fit;
    Z.x = (r.width - Z.w * Z.s) / 2;
    Z.y = Z.s > Z.fit ? 12 : (r.height - bar - Z.h * Z.s) / 2 + 4;
    zApply();
  }
  function zClamp() {
    var r = zc.getBoundingClientRect();
    var w = Z.w * Z.s, h = Z.h * Z.s;
    if (w <= r.width) Z.x = (r.width - w) / 2; else Z.x = clamp(Z.x, r.width - w - 12, 12);
    if (h <= r.height - 84) Z.y = (r.height - 84 - h) / 2 + 4; else Z.y = clamp(Z.y, r.height - h - 96, 12);
  }
  function zApply() { zClamp(); zimg.style.transform = 'translate(' + Z.x + 'px,' + Z.y + 'px) scale(' + Z.s + ')'; }
  function zScale(f, cx, cy) {
    var r = zc.getBoundingClientRect();
    if (cx === undefined) { cx = r.width / 2; cy = r.height / 2; }
    var s2 = clamp(Z.s * f, Z.fit, Z.fit * 6);
    Z.x = cx - (cx - Z.x) * (s2 / Z.s);
    Z.y = cy - (cy - Z.y) * (s2 / Z.s);
    Z.s = s2;
    zApply();
  }
  zc.addEventListener('wheel', function (e) {
    e.preventDefault();
    var r = zc.getBoundingClientRect();
    if (e.ctrlKey || Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      if (e.ctrlKey) zScale(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
      else if (Z.s > Z.fit * 1.01) { Z.y -= e.deltaY; zApply(); }
      else zScale(Math.exp(-e.deltaY * 0.0022), e.clientX - r.left, e.clientY - r.top);
    } else { Z.x -= e.deltaX; zApply(); }
  }, { passive: false });
  var ztap = 0;
  zc.addEventListener('pointerdown', function (e) {
    zc.setPointerCapture(e.pointerId);
    Z.pts[e.pointerId] = { x: e.clientX, y: e.clientY };
    Z.moved = 0;
    zc.classList.add('panning');
  });
  zc.addEventListener('pointermove', function (e) {
    var p = Z.pts[e.pointerId];
    if (!p) return;
    var ids = Object.keys(Z.pts);
    var r = zc.getBoundingClientRect();
    if (ids.length === 2) {
      var o = Z.pts[ids[0] == e.pointerId ? ids[1] : ids[0]];
      var d0 = Math.hypot(p.x - o.x, p.y - o.y);
      var d1 = Math.hypot(e.clientX - o.x, e.clientY - o.y);
      if (d0 > 0) zScale(d1 / d0, (e.clientX + o.x) / 2 - r.left, (e.clientY + o.y) / 2 - r.top);
      Z.moved += 20;
    } else {
      Z.x += e.clientX - p.x; Z.y += e.clientY - p.y;
      Z.moved += Math.abs(e.clientX - p.x) + Math.abs(e.clientY - p.y);
      zApply();
    }
    p.x = e.clientX; p.y = e.clientY;
  });
  function zUp(e) {
    delete Z.pts[e.pointerId];
    if (Object.keys(Z.pts).length === 0) zc.classList.remove('panning');
    if (e.type !== 'pointerup' || Z.moved > 10) return;
    var now = performance.now();
    var r = zc.getBoundingClientRect();
    if (now - ztap < 320) {
      ztap = 0;
      if (Z.s > Z.fit * 1.3) zFit(); else zScale(2.5 * Z.fit / Z.s, e.clientX - r.left, e.clientY - r.top);
    } else ztap = now;
  }
  zc.addEventListener('pointerup', zUp);
  zc.addEventListener('pointercancel', zUp);
  function onZoomClose() { goTo(Z.n, true); }

  /* ---------- Share, fullscreen, toast ---------- */
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { t.classList.remove('on'); }, 2400);
  }
  function share() {
    var url = location.href.split('#')[0] + '#page=' + firstPage();
    var data = { title: D.title + ' | ' + D.org, text: 'Take a look at the 2026 Year in Review from the ' + D.org + '.', url: url };
    if (navigator.share) { navigator.share(data).catch(function () {}); return; }
    var done = function () { toast('Link copied. It opens on this page.'); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).then(done, function () { fallbackCopy(url); done(); });
    else { fallbackCopy(url); done(); }
  }
  function fallbackCopy(text) {
    var ta = el('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) { /* ignore */ }
    ta.remove();
  }
  var fsEl = document.documentElement;
  var canFS = !!(fsEl.requestFullscreen || fsEl.webkitRequestFullscreen);
  if (!canFS) $('#btnFull').hidden = true;
  function toggleFS() {
    var on = document.fullscreenElement || document.webkitFullscreenElement;
    if (on) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else (fsEl.requestFullscreen || fsEl.webkitRequestFullscreen).call(fsEl);
  }
  ['fullscreenchange', 'webkitfullscreenchange'].forEach(function (ev) {
    document.addEventListener(ev, function () {
      app.classList.toggle('is-fullscreen', !!(document.fullscreenElement || document.webkitFullscreenElement));
    });
  });

  /* ---------- Auto-play ---------- */
  function togglePlay() {
    if (S.playing) { stopPlay(); return; }
    if (S.k === maxK()) goTo(1, true);
    app.classList.add('playing');
    $('#btnPlay').setAttribute('aria-label', 'Pause');
    toast('Auto-play on. Pages turn every 5 seconds.');
    S.playing = setInterval(function () {
      if (openPanel) return;
      if (!turn(1)) stopPlay();
    }, 5000);
  }
  function stopPlay() {
    if (!S.playing) return;
    clearInterval(S.playing);
    S.playing = null;
    app.classList.remove('playing');
    $('#btnPlay').setAttribute('aria-label', 'Play through the pages');
  }

  /* ---------- Hint ---------- */
  function showHint() {
    if (store('yir-hint-seen') || S.interacted) return;
    var touch = window.matchMedia('(hover: none)').matches;
    $('#hintText').textContent = touch
      ? 'Swipe to turn pages. Double-tap a page to zoom in.'
      : 'Drag a page corner or use the arrow keys to turn pages. Double-click to zoom.';
    $('#hint').hidden = false;
    S.hintTimer = setTimeout(hideHint, 9000);
  }
  function hideHint() {
    S.interacted = true;
    clearTimeout(S.hintTimer);
    if ($('#hint').hidden) return;
    $('#hint').hidden = true;
    store('yir-hint-seen', '1');
  }

  /* ---------- Actions ---------- */
  var actions = {
    prev: function () { stopPlay(); prev(); },
    next: function () { stopPlay(); next(); },
    contents: function () { stopPlay(); showPanel('contents'); },
    read: function () { stopPlay(); openReader(); },
    'read-here': function () { stopPlay(); openReader(firstPage()); },
    share: share,
    fullscreen: toggleFS,
    zoom: function () { openZoom(); },
    play: togglePlay,
    close: function () { closePanel(); },
    'hint-close': hideHint,
    zprev: function () { zoomTo(Z.n - 1); },
    znext: function () { zoomTo(Z.n + 1); },
    zin: function () { zScale(1.4); },
    zout: function () { zScale(1 / 1.4); }
  };
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-action]');
    if (!t) return;
    var a = actions[t.dataset.action];
    if (!a) return;
    e.preventDefault();
    a();
    if (t.dataset.action !== 'hint-close' && t.closest('.controls, .arrow')) hideHint();
  });

  document.addEventListener('keydown', function (e) {
    if (e.target.matches('input, textarea') && e.target.type !== 'range') return;
    if (e.target.type === 'range' && /Arrow/.test(e.key)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var k = e.key;
    if (openPanel) {
      if (k === 'Escape') { e.preventDefault(); closePanel(); return; }
      if (openPanel.id === 'zoom') {
        if (k === 'ArrowRight' && Z.s <= Z.fit * 1.01) { zoomTo(Z.n + 1); e.preventDefault(); }
        else if (k === 'ArrowLeft' && Z.s <= Z.fit * 1.01) { zoomTo(Z.n - 1); e.preventDefault(); }
        else if (k === '+' || k === '=') zScale(1.4);
        else if (k === '-') zScale(1 / 1.4);
        else if (k === '0') zFit();
      }
      if (openPanel && openPanel.getAttribute('aria-modal') === 'true' && k === 'Tab') trapFocus(e, openPanel);
      return;
    }
    var map = {
      ArrowRight: actions.next, ArrowLeft: actions.prev, PageDown: actions.next, PageUp: actions.prev,
      ' ': actions.next, Home: function () { goTo(1); }, End: function () { goTo(N); },
      z: actions.zoom, Z: actions.zoom, r: actions.read, R: actions.read, c: actions.contents, C: actions.contents,
      f: function () { if (canFS) toggleFS(); }, F: function () { if (canFS) toggleFS(); }
    };
    if (k === ' ' && e.target.closest('button, a')) return;
    if (map[k]) { e.preventDefault(); stopPlay(); hideHint(); map[k](); }
  });

  function trapFocus(e, root) {
    var f = Array.prototype.filter.call(root.querySelectorAll('button, a[href], input, [tabindex]:not([tabindex="-1"])'), function (x) { return x.offsetParent !== null && !x.disabled; });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  /* ---------- Resize ---------- */
  var rt;
  function onResize() {
    clearTimeout(rt);
    rt = setTimeout(function () {
      layout();
      if (openPanel && openPanel.id === 'zoom') zFit();
    }, 110);
  }
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onResize);

  window.addEventListener('hashchange', function () {
    var m = /page=(\d+)/.exec(location.hash);
    if (m && +m[1] !== firstPage()) goTo(+m[1]);
  });

  /* ---------- Start ---------- */
  function start() {
    buildToc();
    buildReader();
    var m = /page=(\d+)/.exec(location.hash);
    S.mode = measure().mode;
    build();
    if (m) S.k = clamp(kForPage(+m[1]), 0, maxK());
    layout();
    ensureImages();

    var first = visiblePages().slice();
    var need = first.concat([first[first.length - 1] + 1, first[first.length - 1] + 2]).filter(function (n) { return n >= 1 && n <= N; });
    var got = 0, total = need.length, finished = false;
    var bar = $('#loaderBar');
    var finish = function () {
      if (finished) return;
      finished = true;
      bar.style.width = '100%';
      setTimeout(function () {
        $('#loader').classList.add('done');
        setTimeout(introPeek, 650);
        setTimeout(showHint, 1500);
      }, 220);
      loadAllLater();
    };
    need.forEach(function (n) {
      var im = new Image();
      im.onload = im.onerror = function () {
        got++;
        bar.style.width = (8 + got / total * 92) + '%';
        if (got === total) finish();
      };
      im.src = src(n, 'md');
    });
    setTimeout(finish, 6000);
  }

  function introPeek() {
    if (reduceMotion.matches || S.k !== 0 || S.anim || S.drag) return;
    var L = S.leaves[0];
    L.el.style.zIndex = 400;
    peekTween(L, 0, -24, function () {
      setTimeout(function () { peekTween(L, L.angle, 0, function () { L.el.style.zIndex = zFor(0, S.k); }); }, 180);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
