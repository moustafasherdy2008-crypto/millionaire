/* المتجر والكوبونات: كل إجابة صحيحة = 5 كوبونات، تُحفظ على الجهاز */
(function () {
  'use strict';

  var KEY = 'msw-millionaire-coupons-v1';
  var EARN_PER_CORRECT = 5;

  /* النمط الافتراضي مجاني، والستة الأخرى في المتجر بين 100 و500 */
  var STYLES = [
    { id: 'classic', name: 'كحلي كلاسيكي', price: 0, sw: ['#101a3a', '#e8bf5c', '#3a63c8'] },
    { id: 'emerald', name: 'زمردي', price: 100, sw: ['#0b2a23', '#54d6a6', '#1f7a5c'] },
    { id: 'ruby', name: 'ياقوتي', price: 150, sw: ['#2a0b16', '#ff8b9c', '#8f1f3a'] },
    { id: 'royal', name: 'بنفسجي ملكي', price: 200, sw: ['#1d0f3d', '#c9a3ff', '#6b3fc4'] },
    { id: 'turquoise', name: 'فيروزي', price: 300, sw: ['#062a33', '#6fe3ff', '#0e7f96'] },
    { id: 'gold', name: 'ذهبي كامل', price: 400, sw: ['#2a1f06', '#ffd66b', '#a8802a'] },
    { id: 'midnight', name: 'ليلي', price: 500, sw: ['#050507', '#d9d9e6', '#5a5a7a'] }
  ];

  var wallet = { balance: 0, owned: ['classic'], active: 'classic' };
  var gameEarned = 0;
  var cameFrom = 'screen-start';

  function $(id) { return document.getElementById(id); }
  function money(n) { return Number(n).toLocaleString('en-US'); }
  function styleById(id) {
    for (var i = 0; i < STYLES.length; i++) if (STYLES[i].id === id) return STYLES[i];
    return STYLES[0];
  }

  function read() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var v = JSON.parse(raw);
        wallet.balance = Math.max(0, Number(v.balance) || 0);
        wallet.owned = Array.isArray(v.owned) && v.owned.length ? v.owned : ['classic'];
        wallet.active = v.active || 'classic';
      }
    } catch (e) {}
    if (wallet.owned.indexOf('classic') < 0) wallet.owned.push('classic');
    if (wallet.owned.indexOf(wallet.active) < 0) wallet.active = 'classic';
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        balance: wallet.balance,
        owned: wallet.owned,
        active: wallet.active
      }));
    } catch (e) {}
  }

  function applyStyle() {
    document.documentElement.setAttribute('data-style', wallet.active);
  }

  function paint() {
    var b = money(wallet.balance);
    if ($('couponBalance')) $('couponBalance').textContent = b;
    if ($('shopBalance')) $('shopBalance').textContent = b;
    if ($('gameCoupons')) $('gameCoupons').textContent = b;
    renderShop();
  }

  /* ---------- كسب الكوبونات ---------- */
  function award(n, silent) {
    wallet.balance += n;
    gameEarned += n;
    save();
    paint();
    if (!silent) {
      floatCoupon(n);
      tone(1040, 0.1, 'triangle', 0.03);
    }
  }

  function floatCoupon(n) {
    var host = document.querySelector('.play-body') || document.body;
    var el = document.createElement('span');
    el.className = 'coupon-float';
    el.textContent = '+' + n + ' كوبون · رصيدك ' + money(wallet.balance);
    host.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 1200);
  }

  var actx = null;
  function tone(freq, dur, type, vol) {
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      var o = actx.createOscillator(), g = actx.createGain();
      o.type = type || 'sine';
      o.frequency.value = freq;
      g.gain.value = vol || 0.03;
      o.connect(g); g.connect(actx.destination);
      var now = actx.currentTime;
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      o.start(now); o.stop(now + dur + 0.02);
    } catch (e) {}
  }

  /* ---------- المتجر ---------- */
  function renderShop() {
    var grid = $('shopGrid');
    if (!grid) return;
    grid.innerHTML = '';
    STYLES.forEach(function (st) {
      var owned = wallet.owned.indexOf(st.id) > -1;
      var active = wallet.active === st.id;
      var free = st.price === 0;

      var card = document.createElement('article');
      card.className = 'style-card' + (active ? ' is-active' : '') + (owned ? ' is-owned' : '');
      card.setAttribute('data-style-id', st.id);

      var btn;
      if (active) {
        btn = '<button class="style-btn is-current" type="button" disabled>مُستخدم الآن</button>';
      } else if (owned) {
        btn = '<button class="style-btn" type="button" data-use="' + st.id + '">استخدام</button>';
      } else if (wallet.balance >= st.price) {
        btn = '<button class="style-btn is-buy" type="button" data-buy="' + st.id + '">شراء</button>';
      } else {
        btn = '<button class="style-btn is-locked" type="button" disabled>تحتاج ' + money(st.price - wallet.balance) + '</button>';
      }

      card.innerHTML =
        '<div class="style-preview" style="background:linear-gradient(150deg,' + st.sw[0] + ' 0%,' + st.sw[2] + ' 100%)">' +
        '<span class="sw" style="background:' + st.sw[1] + '"></span>' +
        '<span class="sw" style="background:' + st.sw[2] + '"></span>' +
        '<span class="sw" style="background:' + st.sw[0] + '"></span>' +
        '</div>' +
        '<div class="style-meta">' +
        '<h3 class="style-name">' + st.name + '</h3>' +
        '<p class="style-price">' + (free ? 'مجاني' : money(st.price) + ' كوبون') + '</p>' +
        '</div>' + btn;

      grid.appendChild(card);
    });
  }

  function buy(id) {
    var st = styleById(id);
    if (wallet.owned.indexOf(id) > -1) return use(id);
    if (wallet.balance < st.price) { toast('لا تكفي كوبوناتك لهذا النمط'); return; }
    wallet.balance -= st.price;
    wallet.owned.push(id);
    wallet.active = id;
    save();
    applyStyle();
    paint();
    toast('تم شراء نمط «' + st.name + '» وتفعيله');
    tone(880, 0.14, 'sine', 0.04);
  }

  function use(id) {
    if (wallet.owned.indexOf(id) < 0) return;
    wallet.active = id;
    save();
    applyStyle();
    paint();
    toast('تم تفعيل نمط «' + styleById(id).name + '»');
  }

  var toastTimer = null;
  function toast(msg) {
    var el = $('shopToast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-visible'); }, 2200);
  }

  /* ---------- الشاشات ---------- */
  function showShop() {
    var current = document.querySelector('.screen.is-active');
    cameFrom = current ? current.id : 'screen-start';
    ['screen-start', 'screen-game', 'screen-result', 'screen-shop'].forEach(function (id) {
      var el = $(id);
      if (el) el.classList.toggle('is-active', id === 'screen-shop');
    });
    renderShop();
    window.scrollTo(0, 0);
  }

  function closeShop() {
    ['screen-start', 'screen-game', 'screen-result', 'screen-shop'].forEach(function (id) {
      var el = $(id);
      if (el) el.classList.toggle('is-active', id === cameFrom);
    });
    if (cameFrom === 'screen-start' && window.__millionaire && window.__millionaire.paintBest) {
      window.__millionaire.paintBest();
    }
    window.scrollTo(0, 0);
  }

  /* ---------- التهيئة ---------- */
  function init() {
    read();
    applyStyle();
    paint();

    if ($('btnShop')) $('btnShop').addEventListener('click', showShop);
    if ($('btnShop2')) $('btnShop2').addEventListener('click', showShop);
    if ($('shopBack')) $('shopBack').addEventListener('click', closeShop);

    var grid = $('shopGrid');
    if (grid) {
      grid.addEventListener('click', function (e) {
        var t = e.target.closest ? e.target.closest('button') : null;
        if (!t) return;
        if (t.getAttribute('data-buy')) buy(t.getAttribute('data-buy'));
        else if (t.getAttribute('data-use')) use(t.getAttribute('data-use'));
      });
    }
  }

  window.SHOP = {
    init: init,
    award: award,
    paint: paint,
    open: showShop,
    earned: function () { return gameEarned; },
    resetGame: function () { gameEarned = 0; },
    balance: function () { return wallet.balance; },
    wallet: function () { return wallet; },
    styles: STYLES,
    perCorrect: EARN_PER_CORRECT
  };
})();
