/* من سيربح الكوبون — منطق اللعبة */
(function () {
  'use strict';

  var PRIZES = [5, 10, 15, 20, 25, 35, 45, 55, 70, 90, 120, 160, 210, 300, 425];
  var COUPON_PER_ANSWER = 5;
  var TIERS = ['easy', 'easy', 'easy', 'easy', 'easy', 'medium', 'medium', 'medium', 'medium', 'medium', 'hard', 'hard', 'hard', 'hard', 'hard'];
  var TOTAL = PRIZES.length;
  var TIME_LIMIT = 45;
  var LETTERS = ['أ', 'ب', 'ج', 'د'];
  var STORE_KEY = 'msw-millionaire-best-v2';
  var SAFE_AT = [5, 10]; /* نقطتا الأمان: بعد السؤال 5 وبعد السؤال 10 */
  /* سلم الكوبونات: القمة 425، ومعها 75 من خمسة عشر إجابة صحيحة = 500 كوبون لجولة كاملة */

  function $(id) { return document.getElementById(id); }

  function shuffle(list) {
    for (var i = list.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = list[i]; list[i] = list[j]; list[j] = t;
    }
    return list;
  }

  function money(n) { return n.toLocaleString('en-US'); }

  /* ---------- بنك الأسئلة ---------- */
  var DIFFS = { easy: 1, medium: 1, hard: 1 };

  function loadBank() {
    var raw = window.QUESTION_BANK || [];
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      var q = raw[i];
      if (!q || typeof q.q !== 'string' || !Array.isArray(q.o) || q.o.length !== 4) continue;
      if (!DIFFS[q.d]) continue;
      if (typeof q.a !== 'number' || q.a < 0 || q.a > 3) continue;
      var opts = q.o.slice(0, 4);
      var correct = opts[q.a];
      shuffle(opts);
      out.push({ c: q.c, d: q.d, q: q.q, o: opts, a: opts.indexOf(correct) });
    }
    return out;
  }

  var BANK = loadBank();

  /* ---------- أفضل نتيجة ---------- */
  function readBest() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return { amount: 0, level: 0 };
      var v = JSON.parse(raw);
      return { amount: Number(v.amount) || 0, level: Number(v.level) || 0 };
    } catch (e) { return { amount: 0, level: 0 }; }
  }

  function writeBest(best) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(best)); } catch (e) {}
  }

  function paintBest() {
    var best = readBest();
    $('bestValue').textContent = money(best.amount);
    $('bestSub').textContent = best.amount > 0
      ? 'وصلت إلى السؤال ' + best.level + ' من ' + TOTAL
      : 'لم تلعب بعد';
  }

  /* ---------- الصوت ---------- */
  var actx = null;
  function tone(freq, dur, type, vol) {
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      var o = actx.createOscillator();
      var g = actx.createGain();
      o.type = type || 'sine';
      o.frequency.value = freq;
      g.gain.value = vol || 0.05;
      o.connect(g); g.connect(actx.destination);
      var now = actx.currentTime;
      g.gain.setValueAtTime(g.gain.value, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      o.start(now); o.stop(now + dur + 0.02);
    } catch (e) {}
  }

  /* ---------- الحالة ---------- */
  var state = null;
  var answerEls = [];
  var timerId = null;

  function newGame() {
    var pools = { easy: [], medium: [], hard: [] };
    BANK.forEach(function (q) { pools[q.d].push(q); });
    shuffle(pools.easy); shuffle(pools.medium); shuffle(pools.hard);

    var order = [];
    var perCat = {};
    var lastCat = null;

    for (var i = 0; i < TOTAL; i++) {
      var tier = TIERS[i];
      var pool = pools[tier];
      var pick = -1;
      for (var k = 0; k < pool.length; k++) {
        var q = pool[k];
        if (q.c === lastCat) continue;
        if ((perCat[q.c] || 0) >= 3) continue;
        pick = k; break;
      }
      if (pick < 0) {
        for (var k2 = 0; k2 < pool.length; k2++) {
          if (pool[k2].c !== lastCat) { pick = k2; break; }
        }
      }
      if (pick < 0 && pool.length) pick = 0;
      if (pick < 0) continue;
      var chosen = pool.splice(pick, 1)[0];
      order.push(chosen);
      perCat[chosen.c] = (perCat[chosen.c] || 0) + 1;
      lastCat = chosen.c;
    }

    if (window.SHOP) window.SHOP.resetGame();

    state = {
      order: order,
      pools: pools,
      index: 0,
      current: null,
      busy: false,
      resolved: false,
      used: { fifty: false, phone: false, audience: false, switch: false },
      answerCoupons: 0,
      deadline: 0,
      left: TIME_LIMIT
    };
  }

  /* ---------- الشاشات ---------- */
  function show(id) {
    ['screen-start', 'screen-game', 'screen-result', 'screen-shop'].forEach(function (s) {
      $(s).classList.toggle('is-active', s === id);
    });
    window.scrollTo(0, 0);
  }

  /* ---------- السلم ---------- */
  function buildLadder() {
    var list = $('ladderList');
    list.innerHTML = '';
    PRIZES.forEach(function (prize, i) {
      var li = document.createElement('li');
      li.className = 'ladder-item';
      if (SAFE_AT.indexOf(i + 1) > -1) li.classList.add('is-safe');
      li.innerHTML = '<span class="num">' + (i + 1) + '</span><span class="amt">' + money(prize) + '</span>';
      list.appendChild(li);
    });
  }

  function paintLadder() {
    var items = $('ladderList').children;
    for (var i = 0; i < items.length; i++) {
      items[i].classList.toggle('is-done', i < state.index);
      items[i].classList.toggle('is-current', i === state.index);
    }
  }

  function openLadder(open) {
    $('ladder').classList.toggle('is-open', open);
    $('backdrop').hidden = !open;
    $('ladderToggle').setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  /* ---------- المؤقت ---------- */
  var CIRC = 119.4;

  function paintTimer(secondsLeft, ratio) {
    $('timerNum').textContent = Math.max(0, Math.ceil(secondsLeft));
    $('timerBar').style.strokeDashoffset = String(CIRC * (1 - ratio));
    $('timer').classList.toggle('is-low', secondsLeft <= 10);
  }

  function stopTimer() {
    if (timerId) { clearInterval(timerId); timerId = null; }
  }

  function startTimer() {
    stopTimer();
    state.deadline = Date.now() + TIME_LIMIT * 1000;
    paintTimer(TIME_LIMIT, 1);
    timerId = setInterval(function () {
      var leftMs = state.deadline - Date.now();
      if (leftMs <= 0) {
        stopTimer();
        paintTimer(0, 0);
        timeUp();
        return;
      }
      paintTimer(leftMs / 1000, leftMs / (TIME_LIMIT * 1000));
    }, 200);
  }

  /* ---------- عرض السؤال ---------- */
  function renderQuestion() {
    var q = state.order[state.index];
    state.current = q;
    state.resolved = false;
    state.busy = false;

    $('qNumber').textContent = state.index + 1;
    $('qCat').textContent = q.c;
    $('qText').textContent = q.q;
    $('qStake').textContent = '◆ ' + money(PRIZES[state.index]);
    $('chipPrize').textContent = '◆ ' + money(PRIZES[state.index]);

    answerEls.forEach(function (btn, i) {
      btn.className = 'answer';
      btn.disabled = false;
      btn.querySelector('.answer-text').textContent = q.o[i];
    });

    paintLadder();
    hidePanel();
    startTimer();
  }

  /* ---------- الإجابة ---------- */
  function choose(index) {
    if (!state || state.resolved || state.busy) return;
    var q = state.current;
    state.busy = true;
    stopTimer();

    var picked = answerEls[index];
    picked.classList.add('is-picked');

    var correct = index === q.a;
    var passedBefore = state.index;

    setTimeout(function () {
      answerEls[q.a].classList.add('is-correct');
      answerEls.forEach(function (b) { b.classList.add('is-locked'); });

      if (!correct) {
        picked.classList.remove('is-picked');
        picked.classList.add('is-wrong');
        tone(180, 0.5, 'sawtooth', 0.06);
        state.resolved = true;
        setTimeout(function () {
          endGame({ reason: 'wrong', passed: passedBefore, correctText: q.o[q.a], pickedText: q.o[index], level: passedBefore + 1 });
        }, 1500);
        return;
      }

      state.answerCoupons += COUPON_PER_ANSWER;
      if (window.SHOP) window.SHOP.award(COUPON_PER_ANSWER);
      tone(880, 0.16, 'sine', 0.05);
      state.resolved = true;
      setTimeout(function () {
        state.index += 1;
        if (state.index >= TOTAL) {
          endGame({ reason: 'win', passed: TOTAL, level: TOTAL });
        } else {
          renderQuestion();
        }
      }, 1100);
    }, 380);
  }

  function timeUp() {
    if (!state || state.resolved) return;
    var q = state.current;
    state.resolved = true;
    state.busy = true;
    answerEls.forEach(function (b) { b.classList.add('is-locked'); });
    answerEls[q.a].classList.add('is-correct');
    tone(180, 0.5, 'sawtooth', 0.06);
    setTimeout(function () {
      endGame({ reason: 'timeout', passed: state.index, correctText: q.o[q.a], level: state.index + 1 });
    }, 1500);
  }

  /* ---------- النهاية ---------- */
  function amountFor(passed) {
    if (passed >= TOTAL) return PRIZES[TOTAL - 1];
    if (passed >= 10) return PRIZES[9];
    if (passed >= 5) return PRIZES[4];
    return 0;
  }

  function endGame(info) {
    stopTimer();
    hidePanel();

    var ladderCoupons = amountFor(info.passed);
    var fromAnswers = state.answerCoupons || 0;
    var won = ladderCoupons + fromAnswers;
    if (ladderCoupons > 0 && window.SHOP) window.SHOP.award(ladderCoupons, true);

    var screen = $('screen-result');
    screen.classList.toggle('is-win', info.reason === 'win');

    $('resultBadge').textContent = info.reason === 'win' ? '★' : '✕';
    $('resultTitle').textContent = info.reason === 'win'
      ? 'مبروك! ربحت ' + money(won) + ' كوبون'
      : 'انتهت اللعبة';
    $('resultAmount').textContent = money(won);

    var line = '';
    if (info.reason === 'win') {
      line = 'أجبت على خمسة عشر سؤالًا بلا خطأ واحد.';
    } else if (info.reason === 'timeout') {
      line = 'انتهى الوقت في السؤال ' + info.level + '.';
    } else {
      line = 'الإجابة الصحيحة كانت: ' + info.correctText;
    }
    $('resultLine').textContent = line;

    var detail = '';
    if (info.reason === 'win') {
      detail = money(ladderCoupons) + ' كوبون من سلم الكوبونات + ' + money(fromAnswers) + ' من ' + TOTAL + ' إجابة صحيحة.';
    } else if (info.passed >= 10) {
      detail = 'تجاوزت نقطة الأمان الثانية، فاحتفظت بـ ' + money(ladderCoupons) + ' كوبون من السلم ومعها ' + money(fromAnswers) + ' من إجاباتك الصحيحة.';
    } else if (info.passed >= 5) {
      detail = 'تجاوزت نقطة الأمان الأولى، فاحتفظت بـ ' + money(ladderCoupons) + ' كوبون من السلم ومعها ' + money(fromAnswers) + ' من إجاباتك الصحيحة.';
    } else if (fromAnswers > 0) {
      detail = 'لم تتجاوز نقطة الأمان الأولى، فبقيت معك ' + money(fromAnswers) + ' كوبون من إجاباتك الصحيحة.';
    } else {
      detail = 'لم تتجاوز نقطة الأمان الأولى ولم تجب بشكل صحيح، فلم تربح كوبونات هذه الجولة.';
    }
    $('resultDetail').textContent = detail;

    var best = readBest();
    var record = won > best.amount;
    if (record) {
      writeBest({ amount: won, level: info.passed });
    } else if (info.passed > best.level) {
      writeBest({ amount: best.amount, level: info.passed });
    }
    $('resultRecord').hidden = !record;
    paintBest();

    var couponsEl = $('resultCoupons');
    if (couponsEl) {
      if (won > 0 && window.SHOP) {
        couponsEl.textContent = 'أُضيفت إلى رصيدك · رصيدك الآن ' + money(window.SHOP.balance()) + ' كوبون';
        couponsEl.hidden = false;
      } else {
        couponsEl.hidden = true;
      }
    }

    if (info.reason === 'win') {
      tone(660, 0.2, 'sine', 0.05);
      setTimeout(function () { tone(880, 0.24, 'sine', 0.05); }, 180);
      setTimeout(function () { tone(1180, 0.4, 'sine', 0.05); }, 380);
      confetti();
    } else {
      $('confetti').innerHTML = '';
    }

    show('screen-result');
  }

  function confetti() {
    var box = $('confetti');
    box.innerHTML = '';
    var colors = ['#e8bf5c', '#ffe6a3', '#3a63c8', '#35d07f', '#ff4d5e', '#ffffff'];
    for (var i = 0; i < 46; i++) {
      var piece = document.createElement('i');
      piece.style.left = Math.random() * 100 + '%';
      piece.style.background = colors[i % colors.length];
      piece.style.animationDuration = (2.4 + Math.random() * 2.2) + 's';
      piece.style.animationDelay = (Math.random() * 1.4) + 's';
      piece.style.width = (5 + Math.random() * 6) + 'px';
      piece.style.height = (9 + Math.random() * 10) + 'px';
      piece.style.opacity = String(0.65 + Math.random() * 0.35);
      box.appendChild(piece);
    }
  }

  /* ---------- الوسائل المساعدة ---------- */
  function hidePanel() {
    $('helperPanel').hidden = true;
    $('panelBody').innerHTML = '';
  }

  function showPanel(html) {
    $('panelBody').innerHTML = html;
    $('helperPanel').hidden = false;
  }

  function disableLifeline(name) {
    state.used[name] = true;
    var btn = document.querySelector('.lifeline[data-lifeline="' + name + '"]');
    if (btn) btn.classList.add('is-used');
  }

  function wrongIndexes() {
    var out = [];
    state.current.o.forEach(function (_, i) { if (i !== state.current.a) out.push(i); });
    return out;
  }

  function fiftyFifty() {
    var wrongs = shuffle(wrongIndexes());
    var kill = wrongs.slice(0, 2);
    kill.forEach(function (i) { answerEls[i].classList.add('is-removed'); });
    disableLifeline('fifty');
    tone(520, 0.12, 'triangle', 0.04);
  }

  function phoneFriend() {
    var q = state.current;
    var accuracy = q.d === 'easy' ? 0.92 : q.d === 'medium' ? 0.78 : 0.62;
    var sure = Math.random() < accuracy;
    var pick = sure ? q.a : shuffle(wrongIndexes())[0];
    var confidence = sure
      ? (q.d === 'easy' ? 'واثق جدًا من إجابته' : 'شبه متأكد')
      : 'غير متأكد تمامًا';

    showPanel(
      '<p class="panel-title">صديقك على الهاتف</p>' +
      '<p>«أهلًا، سؤال صعب فعلًا… أعتقد أن الإجابة هي:</p>' +
      '<p class="panel-answer">' + LETTERS[pick] + ') ' + escapeHtml(q.o[pick]) + '</p>' +
      '<p class="panel-note">' + confidence + '. القرار يبقى لك.</p>'
    );
    disableLifeline('phone');
    tone(440, 0.14, 'triangle', 0.04);
  }

  function askAudience() {
    var q = state.current;
    var removed = {};
    answerEls.forEach(function (b, i) { if (b.classList.contains('is-removed')) removed[i] = true; });
    var live = [];
    q.o.forEach(function (_, i) { if (!removed[i]) live.push(i); });

    var base = q.d === 'easy' ? 58 : q.d === 'medium' ? 45 : 34;
    var correctShare = base + Math.random() * 14;
    if (correctShare > 82) correctShare = 82;

    var others = live.filter(function (i) { return i !== q.a; });
    var rest = 100 - correctShare;
    var weights = others.map(function () { return 0.35 + Math.random(); });
    var sum = weights.reduce(function (a, b) { return a + b; }, 0) || 1;
    var pct = {};
    pct[q.a] = Math.round(correctShare);
    others.forEach(function (i, k) {
      pct[i] = Math.round((rest * weights[k]) / sum);
    });

    var html = '<p class="panel-title">تصويت الجمهور</p><div class="aud-bars">';
    q.o.forEach(function (text, i) {
      var v = removed[i] ? 0 : (pct[i] || 0);
      html += '<div class="aud-row">' +
        '<span class="aud-letter">' + LETTERS[i] + '</span>' +
        '<span class="aud-track"><span class="aud-fill" data-w="' + v + '"></span></span>' +
        '<span class="aud-val">' + v + '%</span>' +
        '</div>';
    });
    html += '</div><p class="panel-note">نسبة تصويت الحاضرين في الاستوديو.</p>';
    showPanel(html);

    var fills = $('panelBody').querySelectorAll('.aud-fill');
    setTimeout(function () {
      for (var i = 0; i < fills.length; i++) {
        fills[i].style.width = fills[i].getAttribute('data-w') + '%';
      }
    }, 40);

    disableLifeline('audience');
    tone(600, 0.12, 'triangle', 0.04);
  }

  function switchQuestion() {
    var tier = TIERS[state.index];
    var pool = state.pools[tier];
    if (!pool.length) {
      pool = state.pools.easy.concat(state.pools.medium, state.pools.hard);
    }
    if (!pool.length) return;

    var pickIdx = 0;
    for (var i = 0; i < pool.length; i++) {
      if (pool[i].c !== state.current.c) { pickIdx = i; break; }
    }
    var replacement = pool.splice(pickIdx, 1)[0];
    state.order[state.index] = replacement;
    disableLifeline('switch');
    tone(700, 0.12, 'triangle', 0.04);
    renderQuestion();
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function useLifeline(name) {
    if (!state || state.resolved || state.busy) return;
    if (state.used[name]) return;
    if (name === 'fifty') fiftyFifty();
    else if (name === 'phone') phoneFriend();
    else if (name === 'audience') askAudience();
    else if (name === 'switch') switchQuestion();
  }

  /* ---------- ربط الأحداث ---------- */
  function bind() {
    answerEls = Array.prototype.slice.call(document.querySelectorAll('.answer'));
    answerEls.forEach(function (btn) {
      btn.addEventListener('click', function () { choose(Number(btn.getAttribute('data-index'))); });
    });

    document.querySelectorAll('.lifeline').forEach(function (btn) {
      btn.addEventListener('click', function () { useLifeline(btn.getAttribute('data-lifeline')); });
    });

    $('btnStart').addEventListener('click', startGame);
    $('btnRestart').addEventListener('click', startGame);
    $('btnHome').addEventListener('click', function () {
      show('screen-start');
      paintBest();
    });

    $('ladderToggle').addEventListener('click', function () {
      openLadder(!$('ladder').classList.contains('is-open'));
    });
    $('ladderClose').addEventListener('click', function () { openLadder(false); });
    $('backdrop').addEventListener('click', function () { openLadder(false); });
    $('panelClose').addEventListener('click', hidePanel);

    document.addEventListener('keydown', function (e) {
      if (!$('screen-game').classList.contains('is-active')) return;
      var n = parseInt(e.key, 10);
      if (n >= 1 && n <= 4) choose(n - 1);
    });
  }

  function startGame() {
    newGame();
    if (!state.order.length) return;
    show('screen-game');
    openLadder(false);
    document.querySelectorAll('.lifeline').forEach(function (b) { b.classList.remove('is-used'); });
    renderQuestion();
  }

  /* ---------- الشعار (اختياري) ---------- */
  function hookBrandLogo() {
    var img = $('brandLogo');
    if (!img) return;
    function reveal() {
      if (img.naturalWidth > 1) {
        img.hidden = false;
        var badge = $('logoBadge');
        if (badge) badge.classList.add('has-logo');
      }
    }
    img.addEventListener('load', reveal);
    img.addEventListener('error', function () { img.hidden = true; });
    if (img.complete && img.naturalWidth > 1) reveal();
  }

  /* ---------- التشغيل ---------- */
  function init() {
    buildLadder();
    paintBest();
    hookBrandLogo();
    bind();
    if (window.SHOP) window.SHOP.init();

    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('./sw.js').catch(function () {});
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.__millionaire = {
    state: function () { return state; },
    bank: BANK,
    startGame: startGame,
    choose: choose,
    paintBest: paintBest
  };
})();
