/* 터잡이 화면 (app.js)
 * 한 번에 한 화면씩 보여 준다: 입력 → (분석 연출) → 기본 사주 풀이 → (분석 연출) → 집터 풀이.
 * 분석 연출에 나오는 글자와 숫자는 모두 방금 계산한 실제 값이다.
 */
(function () {
  'use strict';

  var A = window.TJ_ANALYSIS, C = window.TJ_CONTENT, E = window.SajuEngine, R = window.TJ_REGIONS;
  var $ = function (id) { return document.getElementById(id); };
  var HAN_NUM = ['一', '二', '三', '四', '五'];
  var EL_HEX = ['#3d7a63', '#c2402e', '#d0a443', '#e4e1d8', '#27375a'];
  var EL_INK = ['#ffffff', '#ffffff', '#2a2110', '#2a2620', '#ffffff'];
  var STEPS = ['start', 'saju', 'home'];
  var TABS = [['sum', '요약'], ['dir', '방위'], ['town', '동네'], ['house', '집'], ['time', '시기']];
  var STORE_KEY = 'tj-input-v2';
  var state = { step: 'start', tab: 'sum', input: null, reading: null, homeReady: false };
  var lastSubmit = 0;
  /* 다른 화면 안에 끼워져 열리면 파일 저장과 공유가 막힌다. 그때는 버튼 대신 그림으로 보여 준다. */
  var FRAMED = (function () { try { return window.self !== window.top; } catch (e) { return true; } })();
  var REDUCE = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  /* 움직임을 줄이도록 설정한 기기에서는 연출과 등장 효과를 모두 끈다. */
  var ANIM = !REDUCE && ('IntersectionObserver' in window);
  if (ANIM) document.documentElement.classList.add('anim');

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function each(list, fn) { Array.prototype.forEach.call(list, fn); }
  function merge(a, b) { var o = {}, k; for (k in a) o[k] = a[k]; for (k in b) o[k] = b[k]; return o; }
  function opt(value, label, selected) { return '<option value="' + esc(value) + '"' + (selected ? ' selected' : '') + '>' + esc(label) + '</option>'; }
  function elName(e) { return A.EL_K[e] + '(' + A.EL_H[e] + ')'; }
  function elChip(e) { return '<span class="chip-el"><i class="dot el-' + e + '"></i>' + elName(e) + '</span>'; }
  function roleClass(role) { return role === '용신' ? ' r-yong' : (role === '희신' || role === '조후용신') ? ' r-hee' : role === '기신' ? ' r-gi' : ''; }
  function head(seal, title, sub) {
    return '<div class="sec-head"><span class="seal" aria-hidden="true">' + seal + '</span><h2>' + esc(title) + (sub ? '<span class="sub">' + esc(sub) + '</span>' : '') + '</h2></div>';
  }
  function checked(name) { var n = document.querySelector('input[name="' + name + '"]:checked'); return n ? n.value : null; }
  function fmtAt(at) {
    var m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(at || '');
    return m ? (+m[2]) + '월 ' + (+m[3]) + '일 ' + m[4] + ':' + m[5] : '';
  }
  function monthName(m, tm) { return (m.start.y !== tm.year ? '이듬해 ' : '') + m.start.m + '월'; }
  function bestDirNames(rd) {
    return rd.directions.filter(function (d) { return d.el === rd.decision.primaryEl; }).map(function (d) { return d.name + '쪽'; });
  }

  /* ---------- 입력 준비 ---------- */
  function initForm() {
    var now = new Date(), y;
    var minY = (E && E.range && E.range.birthMin) || 1920;
    var maxY = Math.min((E && E.range && E.range.birthMax) || 2050, now.getFullYear());
    var ys = '';
    for (y = maxY; y >= minY; y--) ys += opt(y, y + '년', y === 1990);
    $('f-year').innerHTML = ys;
    var ms = '';
    for (var m = 1; m <= 12; m++) ms += opt(m, m + '월', m === 5);
    $('f-month').innerHTML = ms;
    fillDays(15);
    var hs = '';
    for (var h = 0; h < 24; h++) hs += opt(h, pad2(h) + '시', h === 14);
    $('f-hour').innerHTML = hs;
    var mins = '';
    for (var mi = 0; mi < 60; mi++) mins += opt(mi, pad2(mi) + '분', mi === 30);
    $('f-minute').innerHTML = mins;

    var homes = opt('', '선택 안 함 (서울 도심 기준으로 봄)', true);
    if (R && R.list) {
      ['서울', '경기', '인천'].forEach(function (sido) {
        var items = R.list.filter(function (r) { return r.sido === sido; }).sort(function (a, b) { return a.name < b.name ? -1 : 1; });
        if (!items.length) return;
        homes += '<optgroup label="' + sido + '">' + items.map(function (r) { return opt(r.id, r.name, false); }).join('') + '</optgroup>';
      });
      $('n-regions').textContent = R.list.length;
    }
    $('f-home').innerHTML = homes;

    var base = now.getFullYear(), def = now.getMonth() >= 9 ? base + 1 : base, mv = '';
    for (y = base; y <= base + 2; y++) mv += opt(y, y + '년', y === def);
    $('f-move-year').innerHTML = mv;
    fillBudget();

    each(document.querySelectorAll('input[name="calendar"]'), function (el) {
      el.addEventListener('change', function () {
        var lunar = checked('calendar') === 'lunar';
        $('leap-wrap').hidden = !lunar;
        if (!lunar) $('f-leap').checked = false;
        fillDays(+$('f-day').value);
      });
    });
    $('f-year').addEventListener('change', function () { fillDays(+$('f-day').value); });
    $('f-month').addEventListener('change', function () { fillDays(+$('f-day').value); });
    $('f-unknown').addEventListener('change', syncUnknown);
    each(document.querySelectorAll('input[name="mode"]'), function (el) { el.addEventListener('change', fillBudget); });

    /* 폼 제출이 막힌 화면(끼워 넣은 화면)에서도 움직이도록 버튼 누름을 직접 받는다. */
    $('tj-form').addEventListener('submit', onBirthSubmit);
    $('f-go').addEventListener('click', onBirthSubmit);
    $('tj-home-form').addEventListener('submit', onHomeSubmit);
    $('h-go').addEventListener('click', onHomeSubmit);
    $('brand').addEventListener('click', function (ev) { ev.preventDefault(); go('start'); });
    $('scan-skip').addEventListener('click', function () { endScan(true); });
    $('tabs').addEventListener('keydown', onTabKey);
    document.addEventListener('click', onAct);
    window.addEventListener('popstate', onPop);
    window.addEventListener('beforeprint', function () { each(document.querySelectorAll('.paper'), function (p) { p.classList.add('seen'); }); });
  }
  function fillDays(keep) {
    var lunar = checked('calendar') === 'lunar';
    var y = +$('f-year').value, m = +$('f-month').value;
    var max = lunar ? 30 : new Date(y, m, 0).getDate();
    var s = '';
    for (var d = 1; d <= max; d++) s += opt(d, d + '일', d === Math.min(keep || 1, max));
    $('f-day').innerHTML = s;
  }
  function fillBudget() {
    var sale = checked('mode') !== 'jeonse';
    var steps = sale ? [5, 7, 10, 13, 16, 20, 25] : [3, 4, 5, 6, 8, 10];
    $('f-budget').innerHTML = opt('', '상관없음', true) + steps.map(function (v) { return opt(v, v + '억 이하', false); }).join('');
  }
  function syncUnknown() {
    var off = $('f-unknown').checked;
    $('f-hour').disabled = off; $('f-minute').disabled = off;
    $('time-hint').textContent = off
      ? '시주 없이 연주, 월주, 일주의 여섯 글자로 풉니다. 시각을 알면 풀이가 더 정확해집니다.'
      : '태어난 곳의 시계 시각을 그대로 넣어 주세요. 경도 차와 서머타임은 알아서 보정합니다.';
  }

  /* ---------- 접수 ---------- */
  function readBirth() {
    var unknown = $('f-unknown').checked;
    return {
      name: $('f-name').value.trim().slice(0, 10),
      gender: checked('gender') || 'M',
      calendar: checked('calendar') || 'solar',
      year: +$('f-year').value, month: +$('f-month').value, day: +$('f-day').value,
      leapMonth: $('f-leap').checked,
      unknownTime: unknown, hour: unknown ? null : +$('f-hour').value, minute: unknown ? null : +$('f-minute').value,
      useTrueSolarTime: $('f-tst').checked,
      ziMode: checked('zi') || 'whole'
    };
  }
  function readHome() {
    return {
      homeId: $('f-home').value || null,
      moveYear: +$('f-move-year').value,
      mode: checked('mode') || 'sale',
      budget: $('f-budget').value === '' ? null : +$('f-budget').value
    };
  }
  function showError(id, msg) { var el = $(id); el.textContent = msg; el.hidden = !msg; }
  function analyze(input) {
    try { return A.analyze(input, E, R); }
    catch (err) { if (window.console) console.error(err); return { ok: false, error: { message: '풀이를 만드는 중에 문제가 생겼습니다. 입력을 확인해 주세요.' } }; }
  }
  function twice() { var now = Date.now(); if (scan.active || now - lastSubmit < 500) return true; lastSubmit = now; return false; }

  /* 1단계에서 2단계로: 명식을 세우고 기본 사주를 푼다. */
  function onBirthSubmit(ev) {
    ev.preventDefault();
    if (twice()) return;
    showError('form-error', '');
    if (!E || !A || !C) { showError('form-error', '계산에 필요한 파일을 불러오지 못했습니다. 새로 고친 뒤 다시 시도해 주세요.'); return; }
    var input = merge(readBirth(), readHome());
    var rd = analyze(input);
    if (!rd.ok) {
      showError('form-error', (rd.error && rd.error.message) || '입력을 확인해 주세요.');
      $('form-error').scrollIntoView({ block: 'center' });
      return;
    }
    state.input = input; state.reading = rd; state.homeReady = false; state.tab = 'sum';
    $('home-body').innerHTML = '';
    saveInput(input);
    renderSaju(rd);
    playScan(sajuScan(rd), function () { go('saju'); });
  }

  /* 2단계에서 3단계로: 같은 명식을 방위와 동네, 달력에 견준다. */
  function onHomeSubmit(ev) {
    ev.preventDefault();
    if (twice()) return;
    showError('home-error', '');
    if (!state.input) { go('start'); return; }
    var input = merge(state.input, readHome());
    var rd = analyze(input);
    if (!rd.ok) { showError('home-error', (rd.error && rd.error.message) || '조건을 확인해 주세요.'); return; }
    state.input = input; state.reading = rd; state.tab = 'sum';
    saveInput(input);
    renderHome(rd);
    state.homeReady = true;
    playScan(homeScan(rd), function () { go('home'); });
  }

  /* ---------- 화면 넘기기 ---------- */
  function canShow(s) { return s === 'start' || (s === 'saju' && !!state.reading) || (s === 'home' && state.homeReady); }
  function hashStep() { var h = (location.hash || '').replace('#', ''); return STEPS.indexOf(h) >= 0 ? h : 'start'; }
  function urlFor(step) { return step === 'start' ? location.pathname + location.search : '#' + step; }
  function show(step) {
    state.step = step;
    STEPS.forEach(function (s) { $('s-' + s).hidden = s !== step; });
    each($('steps').querySelectorAll('button'), function (b) {
      var s = b.getAttribute('data-go'), on = s === step;
      b.classList.toggle('is-on', on);
      b.classList.toggle('is-done', !on && STEPS.indexOf(s) < STEPS.indexOf(step));
      if (on) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
      b.disabled = !canShow(s);
    });
    if (step === 'home') showTab(state.tab, false);
    window.scrollTo(0, 0);
    watch($('s-' + step));
    var h = $('s-' + step).querySelector('.who');
    if (h && h.focus) { try { h.focus({ preventScroll: true }); } catch (e) { /* 초점 이동은 없어도 된다 */ } }
  }
  function go(step) {
    if (!canShow(step)) step = state.reading ? 'saju' : 'start';
    var same = state.step === step;
    show(step);
    if (!same) { try { history.pushState({ step: step }, '', urlFor(step)); } catch (e) { /* 끼워 넣은 화면에서는 기록을 못 쓸 수 있다 */ } }
  }
  function onPop(ev) {
    var s = (ev.state && ev.state.step) || hashStep();
    if (scan.active) endScan(false);
    if (!canShow(s)) s = state.reading ? 'saju' : 'start';
    show(s);
  }
  function showTab(key, scroll) {
    state.tab = key;
    each($('tabs').querySelectorAll('[data-tab]'), function (b) {
      var on = b.getAttribute('data-tab') === key;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    each($('home-body').querySelectorAll('[data-panel]'), function (p) { p.hidden = p.getAttribute('data-panel') !== key; });
    if (scroll !== false) {
      var topY = $('s-home').getBoundingClientRect().top + window.pageYOffset;
      window.scrollTo(0, Math.min(window.pageYOffset, topY));
    }
    watch($('home-body'));
  }
  function onTabKey(ev) {
    var d = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    var i = 0;
    TABS.forEach(function (t, k) { if (t[0] === state.tab) i = k; });
    var next = TABS[(i + d + TABS.length) % TABS.length][0];
    showTab(next, false);
    var b = $('tab-' + next); if (b) b.focus();
    ev.preventDefault();
  }
  function onAct(ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest('[data-tab],[data-go],[data-act]') : null;
    if (!t || t.disabled) return;
    if (t.hasAttribute('data-tab')) { if (state.step === 'home') showTab(t.getAttribute('data-tab')); return; }
    if (t.hasAttribute('data-go')) { go(t.getAttribute('data-go')); return; }
    var act = t.getAttribute('data-act');
    if (act === 'save') saveCard();
    else if (act === 'share') shareCard();
    else if (act === 'to-cta') $('tj-home-form').scrollIntoView({ block: 'start', behavior: REDUCE ? 'auto' : 'smooth' });
    else if (act === 'edit-home') { go('saju'); $('tj-home-form').scrollIntoView({ block: 'start' }); }
  }

  /* 화면에 들어온 족자부터 등장 효과를 켠다. */
  var io = null;
  function watch(root) {
    if (!ANIM || !root) return;
    if (!io) {
      io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('seen'); io.unobserve(en.target); } });
      }, { threshold: 0.04 });
    }
    each(root.querySelectorAll('.paper:not(.seen)'), function (el) { io.observe(el); });
  }

  /* ---------- 입력 기억(같은 탭 안에서만) ---------- */
  function saveInput(inp) { try { sessionStorage.setItem(STORE_KEY, JSON.stringify(inp)); } catch (e) { /* 저장이 막힌 화면에서는 기억하지 않는다 */ } }
  function loadInput() {
    try {
      var s = sessionStorage.getItem(STORE_KEY), o = s ? JSON.parse(s) : null;
      return o && typeof o.year === 'number' && typeof o.month === 'number' && typeof o.day === 'number' ? o : null;
    } catch (e) { return null; }
  }
  function setRadio(name, v) { var n = document.querySelector('input[name="' + name + '"][value="' + v + '"]'); if (n) n.checked = true; }
  function setSelect(id, v) { var el = $(id); el.value = String(v == null ? '' : v); if (el.selectedIndex < 0) el.selectedIndex = 0; }
  function applyInput(inp) {
    $('f-name').value = inp.name || '';
    setRadio('gender', inp.gender); setRadio('calendar', inp.calendar);
    $('leap-wrap').hidden = inp.calendar !== 'lunar'; $('f-leap').checked = !!inp.leapMonth;
    setSelect('f-year', inp.year); setSelect('f-month', inp.month); fillDays(inp.day);
    $('f-unknown').checked = !!inp.unknownTime; syncUnknown();
    if (!inp.unknownTime) { setSelect('f-hour', inp.hour); setSelect('f-minute', inp.minute); }
    $('f-tst').checked = inp.useTrueSolarTime !== false; setRadio('zi', inp.ziMode || 'whole');
    setSelect('f-home', inp.homeId || ''); setSelect('f-move-year', inp.moveYear);
    setRadio('mode', inp.mode || 'sale'); fillBudget(); setSelect('f-budget', inp.budget == null ? '' : inp.budget);
  }

  /* ---------- 분석 연출 ---------- */
  var scan = { active: false, timers: [], ivs: [], done: null };
  function later(ms, fn) { scan.timers.push(window.setTimeout(fn, ms)); }
  function countUp(el, dur) {
    var to = parseFloat(el.getAttribute('data-count')), fix = +(el.getAttribute('data-fix') || 0), suf = el.getAttribute('data-suf') || '', t0 = null;
    function frame(ts) {
      if (t0 == null) t0 = ts;
      var k = Math.min(1, (ts - t0) / dur);
      el.textContent = (to * (1 - Math.pow(1 - k, 3))).toFixed(fix) + suf;
      if (k < 1 && scan.active) window.requestAnimationFrame(frame); else el.textContent = to.toFixed(fix) + suf;
    }
    window.requestAnimationFrame(frame);
  }
  function addLog(log, lg) {
    var li = document.createElement('li');
    li.className = 'wait';
    li.innerHTML = '<span class="k">' + esc(lg.k) + '</span><span class="v' + (lg.hj ? ' hj' : '') + '"></span>';
    log.appendChild(li);
    /* 작은 화면에서는 새 줄이 보이도록 위로 밀고, 잘린 윗줄은 흐리게 한다 */
    if (log.scrollHeight > log.clientHeight + 1) log.classList.add('clip');
    log.scrollTop = log.scrollHeight;
    later(340, function () { li.className = 'ok'; li.lastChild.textContent = lg.v; });
  }
  function playScan(spec, done) {
    if (REDUCE) { done(); return; }
    var view = $('scan-view'), log = $('scan-log'), bar = $('scan-bar');
    var total = spec.phases.reduce(function (s, p) { return s + p.dur; }, 0), t = 0;
    scan.active = true; scan.done = done;
    $('scan-title').textContent = spec.title;
    $('scan-phase').textContent = spec.phases[0].label;
    log.innerHTML = ''; log.classList.remove('clip'); view.innerHTML = ''; view.classList.remove('seen');
    bar.style.transition = 'none'; bar.style.width = '0%';
    $('scan').hidden = false; document.body.classList.add('is-scanning');
    void bar.offsetWidth;
    bar.style.transition = 'width ' + total + 'ms linear'; bar.style.width = '100%';
    spec.phases.forEach(function (ph, i) {
      later(t, function () {
        $('scan-phase').textContent = ph.label + ' · ' + (i + 1) + '/' + spec.phases.length;
        view.classList.remove('seen');
        view.innerHTML = ph.html;
        void view.offsetWidth;
        view.classList.add('seen');
        each(view.querySelectorAll('[data-count]'), function (el) { countUp(el, 900); });
        if (ph.after) ph.after(view);
      });
      ph.logs.forEach(function (lg) { later(t + lg.at, function () { addLog(log, lg); }); });
      t += ph.dur;
    });
    later(t, function () { $('scan-phase').textContent = spec.endLabel; });
    later(t + 560, function () { endScan(true); });
  }
  function endScan(run) {
    scan.timers.forEach(function (x) { window.clearTimeout(x); });
    scan.ivs.forEach(function (x) { window.clearInterval(x); });
    scan.timers = []; scan.ivs = [];
    $('scan').hidden = true; document.body.classList.remove('is-scanning');
    var d = scan.done;
    scan.done = null; scan.active = false;
    if (run && d) d();
  }
  /* 여덟 글자를 연주부터 하나씩 돌리다가 실제 글자로 멈춘다. */
  function spinTiles(root) {
    var n = 0;
    Array.prototype.slice.call(root.querySelectorAll('.pillar')).reverse().forEach(function (col) {
      each(col.querySelectorAll('.tile.wait'), function (tile) {
        var pool = tile.getAttribute('data-pool') === 's' ? A.STEM_H : A.BR_H, k = n * 3;
        later(140 + n * 190, function () {
          var iv = window.setInterval(function () { tile.textContent = pool[(k++) % pool.length]; }, 55);
          scan.ivs.push(iv);
          later(360, function () {
            window.clearInterval(iv);
            tile.textContent = tile.getAttribute('data-h');
            tile.className = 'tile lock el-' + tile.getAttribute('data-el');
          });
        });
        n++;
      });
    });
  }

  /* 연출 화면 조각: 풀이 화면과 같은 부품을 작게 쓴다. */
  function vCal(rd) {
    var eng = rd.engine, so = eng.solar || {}, lu = eng.lunar || {};
    var tp = eng.term && eng.term.prev, tn = eng.term && eng.term.next, pos = 50;
    if (tp && tn) {
      var a = Date.parse(tp.utc), b = Date.parse(tn.utc), me = Date.parse(eng.utc || '');
      if (isNaN(me)) me = Date.UTC(so.year, so.month - 1, so.day, 3);
      if (b > a) pos = clamp((me - a) / (b - a) * 100, 3, 97);
    }
    return '<div class="sv"><p class="sv-cap">만세력 대조</p>' +
      '<p class="sv-date"><b>양력 ' + so.year + '년 ' + so.month + '월 ' + so.day + '일' + (so.hour == null ? '' : ' ' + pad2(so.hour) + ':' + pad2(so.minute)) + '</b>' +
      (lu.year ? '<span>음력 ' + lu.year + '년 ' + (lu.leap ? '윤' : '') + lu.month + '월 ' + lu.day + '일</span>' : '') + '</p>' +
      (tp && tn ? '<div class="term"><div class="term-line"><i class="me" style="--x:' + pos.toFixed(1) + '%"></i></div>' +
        '<div class="term-lab"><span><b>' + esc(tp.name) + '</b>' + fmtAt(tp.at) + '</span><span><b>' + esc(tn.name) + '</b>' + fmtAt(tn.at) + '</span></div>' +
        '<p class="sv-note">붉은 표시가 태어난 때입니다. 절기 사이의 자리로 월주를 가립니다.</p></div>' : '') +
      '</div>';
  }
  function vPillars(rd) {
    return '<div class="sv"><p class="sv-cap">여덟 글자 세우기</p><div class="pillars mini">' + rd.chart.map(function (c) {
      if (c.unknown) return '<div class="pillar"><span class="plabel">' + c.label + '</span><span class="tile unknown">모름</span><span class="tile unknown">모름</span></div>';
      return '<div class="pillar' + (c.key === 'day' ? ' is-day' : '') + '"><span class="plabel">' + c.label + '</span>' +
        '<span class="tile wait" data-pool="s" data-h="' + c.stem.hanja + '" data-el="' + c.stem.el + '">·</span>' +
        '<span class="tile wait" data-pool="b" data-h="' + c.branch.hanja + '" data-el="' + c.branch.el + '">·</span></div>';
    }).join('') + '</div></div>';
  }
  function vBars(rd) {
    var max = Math.max.apply(null, rd.forces.concat([40]));
    return '<div class="sv"><p class="sv-cap">오행 세력 · 일간을 뺀 ' + (rd.hourKnown ? '일곱' : '다섯') + ' 자리</p><div class="bars">' + rd.forces.map(function (v, e) {
      return '<div class="bar el-' + e + '" style="--i:' + e + '"><span class="name">' + A.EL_K[e] + '<span class="hj">' + A.EL_H[e] + '</span></span>' +
        '<span class="track"><span class="fill" style="display:block;width:' + Math.max(1, Math.round(v / max * 100)) + '%"></span></span>' +
        '<span class="val num" data-count="' + Math.round(v) + '" data-suf="%">0%</span></div>';
    }).join('') + '</div></div>';
  }
  function vGauge(rd) {
    var dec = rd.decision, S = dec.strength;
    return '<div class="sv"><p class="sv-cap">신강약 · 일간을 돕는 기운의 비중</p>' +
      '<p class="sv-big"><b class="num" data-count="' + S + '" data-fix="1">0.0</b><span>%</span><em>' + C.STRENGTH_SHORT[dec.category] + '</em></p>' +
      '<div class="gauge"><div class="scale"><span class="pin bare" style="--v:' + clamp(S, 1, 99) + '%"></span></div>' +
      '<div class="ticks"><span>태약</span><span>신약</span><span>중화</span><span>신강</span><span>태강</span></div></div></div>';
  }
  function vYong(rd) {
    var dec = rd.decision;
    function need(e, label, i) {
      return '<div class="need el-' + e + '" style="--i:' + i + '"><span class="emblem">' + A.EL_H[e] + '</span><div><small>' + label + '</small><b>' + elName(e) + '</b><span>' + dec.roleByEl[e] + '</span></div></div>';
    }
    return '<div class="sv"><p class="sv-cap">용신 확정</p><div class="needs">' + need(dec.primaryEl, '먼저 쓰는 기운', 0) + need(dec.secondaryEl, '받치는 기운', 1) + '</div>' +
      '<span class="stamp" aria-hidden="true">用</span></div>';
  }
  function vCompass(rd) {
    return '<div class="sv"><p class="sv-cap">패철 위의 여덟 방위</p><div class="sv-compass">' + compassSvg(rd) + '</div></div>';
  }
  function vCells(rd) {
    var rg = rd.regions, byId = {}, rankOf = {}, top = rg.top[0];
    rg.all.forEach(function (r) { byId[r.id] = r; });
    rg.top.forEach(function (t, i) { rankOf[t.id] = i; });
    var cells = R.list.map(function (r, i) {
      var s = byId[r.id], rank = rankOf[r.id];
      var g = s.score >= 85 ? 'a' : s.score >= 72 ? 'b' : s.score >= 58 ? 'c' : 'd';
      return '<i class="c-' + g + (s.inBudget ? '' : ' out') + (rank != null ? ' top' : '') + '" style="--i:' + i + '">' + (rank != null ? HAN_NUM[rank] : s.isHome ? '집' : '') + '</i>';
    }).join('');
    return '<div class="sv"><p class="sv-cap">수도권 ' + rg.total + '곳의 궁합 점수 · 붉을수록 잘 맞음</p><div class="cells">' + cells + '</div>' +
      '<p class="sv-res">' + (top ? '첫손 <b>' + esc(top.name) + '</b> <span class="num" data-count="' + top.score + '">0</span>점' : '조건에 맞는 곳이 없습니다') + '</p></div>';
  }
  function vMonths(rd) {
    var tm = rd.timing;
    return '<div class="sv"><p class="sv-cap">' + tm.year + '년(' + tm.yearGanji + '년) 절기월 열두 달</p><div class="mbars">' + tm.months.map(function (m, i) {
      return '<div class="mb g-' + m.grade + '" style="--i:' + i + ';--h:' + m.score + '%"><i></i><span>' + m.start.m + '</span></div>';
    }).join('') + '</div><p class="sv-note">막대가 높을수록 필요한 기운이 강한 달입니다.</p></div>';
  }

  function sajuScan(rd) {
    var eng = rd.engine, so = eng.solar || {}, lu = eng.lunar || {}, dec = rd.decision, inp = rd.input;
    var tp = eng.term && eng.term.prev, j = dec.johu, p = dec.primaryEl, s = dec.secondaryEl;
    var dm = eng.corrected ? Math.round(eng.corrected.deltaMin || 0) : 0;
    var hiddenN = rd.chart.reduce(function (n, c) { return n + (c.unknown ? 0 : c.branch.hidden.length); }, 0);
    var calV = inp.calendar === 'lunar'
      ? '양력 ' + so.year + '년 ' + so.month + '월 ' + so.day + '일'
      : (lu.year ? '음력 ' + lu.year + '년 ' + (lu.leap ? '윤' : '') + lu.month + '월 ' + lu.day + '일' : '확인');
    var fixV = so.hour == null ? '시각 모름, 건너뜀'
      : dm ? pad2(so.hour) + ':' + pad2(so.minute) + ' → ' + pad2(eng.corrected.hour) + ':' + pad2(eng.corrected.minute) : '보정 없음';
    var ganjiV = rd.hourKnown ? rd.ganji.join(' ') : rd.ganji.slice(0, 3).join(' ');
    var forceV = rd.forces.map(function (v, e) { return A.EL_H[e] + Math.round(v); }).join(' ');
    var johuV = j ? (j.season === 'winter' ? '겨울' : '여름') + ' 출생 · ' + A.EL_K[j.el] + ' ' + j.have + '%' : '해당 없음';
    var d2 = rd.hourKnown ? 2300 : 1950;
    return {
      title: '호선생이 명식을 세우고 있습니다', endLabel: '기본 사주 풀이를 펼칩니다',
      phases: [
        { label: '만세력 대조', dur: 1500, html: vCal(rd), logs: [
          { at: 80, k: '달력 환산', v: calV },
          { at: 520, k: '절입 시각 대조', v: tp ? tp.name + ' ' + fmtAt(tp.at) : '확인' },
          { at: 960, k: '경도와 서머타임 보정', v: fixV }] },
        { label: '여덟 글자 세우기', dur: d2, html: vPillars(rd), after: spinTiles, logs: [
          { at: d2 - 900, k: rd.hourKnown ? '연주 · 월주 · 일주 · 시주' : '연주 · 월주 · 일주', v: ganjiV, hj: true },
          { at: d2 - 470, k: '지장간 펼침', v: hiddenN + '자' }] },
        { label: '오행 세력 재기', dur: 1450, html: vBars(rd), logs: [
          { at: 100, k: '자리별 가중치', v: (rd.hourKnown ? '일곱' : '다섯') + ' 자리 · 월지 중심' },
          { at: 780, k: '오행 세력', v: forceV, hj: true }] },
        { label: '신강약 판정', dur: 1400, html: vGauge(rd), logs: [
          { at: 200, k: '신강약 판정', v: C.STRENGTH_SHORT[dec.category] + ' ' + dec.strength + '%' },
          { at: 820, k: '조후 점검', v: johuV }] },
        { label: '용신 확정', dur: 1250, html: vYong(rd), logs: [
          { at: 380, k: '용신 확정', v: A.EL_K[p] + ' ' + dec.roleByEl[p] + ' · ' + A.EL_K[s] + ' ' + dec.roleByEl[s] }] }
      ]
    };
  }
  function homeScan(rd) {
    var tm = rd.timing, rg = rd.regions, tb = rd.taboo, du = rd.daeun, inp = rd.input, top = rg.top[0];
    var days = 0, clear = 0;
    tm.months.forEach(function (m) { m.days.forEach(function (d) { days++; if (!d.clash) clear++; }); });
    var best = tm.best.map(function (m) { return monthName(m, tm); });
    var cur = du && du.current >= 0 ? du.list[du.current] : null;
    var townLogs = [
      { at: 120, k: '동네 기운 견주기', v: rg.total + '곳 점수 계산' },
      { at: 620, k: '이사 방향', v: rg.origin.isHome ? rg.origin.name + ' 기준' : '사는 곳 미선택' }];
    if (inp.budget != null) townLogs.push({ at: 1080, k: '예산 거르기', v: (inp.mode === 'jeonse' ? '전세 ' : '매매 ') + inp.budget + '억 이하 ' + rg.withinCount + '곳' });
    townLogs.push({ at: 1540, k: '첫손 꼽는 동네', v: top ? top.name + ' ' + top.score + '점' : '해당 없음' });
    return {
      title: '호선생이 패철을 놓고 있습니다', endLabel: '집터 풀이를 펼칩니다',
      phases: [
        { label: '여덟 방위 대조', dur: 1700, html: vCompass(rd), logs: [
          { at: 200, k: '길방 가리기', v: bestDirNames(rd).join(', ') },
          { at: 900, k: tm.year + '년 삼살과 대장군', v: tb ? '삼살 ' + tb.samsalName + '쪽 · 대장군 ' + tb.daejanggunName + '쪽' : '해당 없음' }] },
        { label: '수도권 ' + rg.total + '곳 대조', dur: 2100, html: vCells(rd), logs: townLogs },
        { label: tm.year + '년 열두 달 대조', dur: 1750, html: vMonths(rd), logs: [
          { at: 160, k: '절기월 열두 달', v: best.length ? '좋은 달 ' + best.join(', ') : '뚜렷한 달 없음' },
          { at: 680, k: '손 없는 날 가리기', v: days + '일 가운데 ' + clear + '일' },
          { at: 1200, k: '대운 대조', v: cur ? cur.age + '세 ' + cur.ganji + ' 대운' : (du ? '첫 대운 전' : '해당 없음') }] }
      ]
    };
  }

  /* ---------- 그리기: 기본 사주 ---------- */
  function renderSaju(rd) {
    $('saju-body').innerHTML = [sSajuTop(rd), sChart(rd), sElements(rd), sYong(rd)].join('');
    showError('home-error', '');
  }
  function sSajuTop(rd) {
    var name = rd.input.name, dec = rd.decision, dm = C.DAY_MASTER[rd.dayStem];
    return '<section class="paper verdict rise" aria-label="사주 요약">' +
      '<div class="verdict-top">' +
      '<h2 class="who" tabindex="-1">' + (name ? esc(name) + '님의 ' : '') + '사주 풀이</h2>' +
      '<img class="verdict-art" src="assets/img/mascot-brush.webp" width="760" height="628" alt="붓으로 풀이를 적는 호랑이 도사 호선생">' +
      '<p class="gist">' + esc(C.sajuSummaryText(rd)) + '</p>' +
      '</div>' +
      '<dl class="facts">' +
      '<div class="fact wide"><dt>명식 (연주, 월주, 일주, 시주)</dt><dd><span class="hj">' + rd.ganji.slice(0, 3).join(' ') + '</span> ' + (rd.hourKnown ? '<span class="hj">' + rd.ganji[3] + '</span>' : '시각 모름') + '</dd></div>' +
      '<div class="fact"><dt>일간</dt><dd>' + esc(dm.name) + '<small>' + esc(dm.image) + '</small></dd></div>' +
      '<div class="fact"><dt>신강약</dt><dd>' + C.STRENGTH_SHORT[dec.category] + '<small class="num">돕는 기운 ' + dec.strength + '%</small></dd></div>' +
      '<div class="fact wide"><dt>필요한 기운</dt><dd>' + elChip(dec.primaryEl) + ' ' + elChip(dec.secondaryEl) + '</dd></div>' +
      '</dl>' +
      '<div class="verdict-foot"><button class="again" type="button" data-go="start">입력 고치기</button>' +
      '<button class="again" type="button" data-act="to-cta">집터 풀이로 바로 가기</button></div>' +
      '</section>';
  }
  function sChart(rd) {
    var eng = rd.engine, cols = rd.chart, n = 0;
    var pillars = cols.map(function (c) {
      if (c.unknown) {
        return '<div class="pillar"><span class="plabel">' + c.label + '</span><span class="god top">&nbsp;</span>' +
          '<span class="tile unknown">모름</span><span class="kor">&nbsp;</span><span class="tile unknown">모름</span><span class="kor">&nbsp;</span><span class="god">&nbsp;</span><span class="hidden">&nbsp;</span></div>';
      }
      var s = c.stem, b = c.branch;
      return '<div class="pillar' + (c.key === 'day' ? ' is-day' : '') + '">' +
        '<span class="plabel">' + c.label + '</span>' +
        '<span class="god top">' + (c.key === 'day' ? '일간(나)' : s.god) + '</span>' +
        '<span class="tile el-' + s.el + '" style="--i:' + (n++) + '" title="' + s.kor + ' ' + A.EL_K[s.el] + '">' + s.hanja + '</span>' +
        '<span class="kor">' + s.kor + ' · ' + A.EL_K[s.el] + '</span>' +
        '<span class="tile el-' + b.el + '" style="--i:' + (n++) + '" title="' + b.kor + ' ' + A.EL_K[b.el] + '">' + b.hanja + '</span>' +
        '<span class="kor">' + b.kor + ' · ' + A.EL_K[b.el] + '</span>' +
        '<span class="god">' + b.god + '</span>' +
        '<span class="hidden" title="지장간">' + b.hidden.map(function (h) { return h.hanja; }).join('') + '</span>' +
        '</div>';
    }).join('');

    var so = eng.solar || {}, lu = eng.lunar || {}, meta = [];
    meta.push('<span><b>양력</b> ' + so.year + '년 ' + so.month + '월 ' + so.day + '일' + (so.hour == null ? ' (시각 모름)' : ' ' + pad2(so.hour) + '시 ' + pad2(so.minute) + '분') + '</span>');
    if (lu.year) meta.push('<span><b>음력</b> ' + lu.year + '년 ' + (lu.leap ? '윤' : '') + lu.month + '월 ' + lu.day + '일</span>');
    if (eng.corrected && so.hour != null) {
      var dm = Math.round(eng.corrected.deltaMin || 0);
      meta.push('<span><b>보정 시각</b> ' + pad2(eng.corrected.hour) + '시 ' + pad2(eng.corrected.minute) + '분' +
        (dm ? ' (시계 시각보다 ' + Math.abs(dm) + '분 ' + (dm < 0 ? '이르게' : '늦게') + ' 봄' + (eng.clock && eng.clock.dst ? ', 서머타임 반영' : '') + ')' : '') + '</span>');
    }
    if (eng.term && eng.term.prev && eng.term.next) {
      meta.push('<span><b>절기</b> ' + esc(eng.term.prev.name) + '(' + fmtAt(eng.term.prev.at) + ') 뒤, ' + esc(eng.term.next.name) + '(' + fmtAt(eng.term.next.at) + ') 앞</span>');
    }
    var notes = (eng.warnings || []).map(function (w) { return '<p class="note">' + esc(w.message) + '</p>'; }).join('');
    var dmText = C.DAY_MASTER[rd.dayStem].text;

    return '<section class="paper rise">' + head('命', '명식', '태어난 순간의 여덟 글자') +
      '<div class="pillars">' + pillars + '</div>' +
      '<div class="rule"></div><div class="meta">' + meta.join('') + '</div>' +
      (notes ? '<div class="prose" style="margin-top:12px">' + notes + '</div>' : '') +
      '<div class="rule"></div><div class="prose"><p>' + esc(dmText) + '</p></div>' +
      '</section>';
  }
  function sElements(rd) {
    var dec = rd.decision;
    var max = Math.max.apply(null, rd.forces.concat([40]));
    var bars = rd.forces.map(function (v, e) {
      var role = dec.roleByEl[e];
      return '<div class="bar el-' + e + '" style="--i:' + e + '">' +
        '<span class="name">' + A.EL_K[e] + '<span class="hj">' + A.EL_H[e] + '</span></span>' +
        '<span class="track"><span class="fill" style="display:block;width:' + Math.max(1, Math.round(v / max * 100)) + '%"></span></span>' +
        '<span class="val num">' + Math.round(v) + '%<span class="role' + roleClass(role) + '">' + role + '</span></span>' +
        '</div>';
    }).join('');
    var S = dec.strength;
    var extreme = C.extremeNote(dec);
    return '<section class="paper rise">' + head('氣', '오행과 신강약', '일간을 뺀 ' + (rd.hourKnown ? '일곱' : '다섯') + ' 자리의 세력') +
      '<div class="bars">' + bars + '</div>' +
      '<div class="rule"></div>' +
      '<div class="gauge" style="margin-top:34px"><div class="scale"><span class="pin" style="--v:' + clamp(S, 1, 99) + '%" data-v="' + C.STRENGTH_SHORT[dec.category] + ' ' + S + '"></span></div>' +
      '<div class="ticks"><span>태약</span><span>신약</span><span>중화</span><span>신강</span><span>태강</span></div></div>' +
      '<div class="prose" style="margin-top:16px"><p>' + esc(C.strengthText(dec)) + '</p>' + (extreme ? '<p class="note">' + esc(extreme) + '</p>' : '') + '</div>' +
      '</section>';
  }
  function sYong(rd) {
    var dec = rd.decision, p = dec.primaryEl, s = dec.secondaryEl;
    function need(e, label, i) {
      var g = C.ELEMENT[e];
      return '<div class="need el-' + e + '" style="--i:' + i + '"><span class="emblem">' + A.EL_H[e] + '</span><div><small>' + label + ' · ' + dec.roleByEl[e] + '</small><b>' + elName(e) + '</b><span>' + esc(g.place) + '</span></div></div>';
    }
    var johu = C.johuText(dec, rd.engine.pillars.month.branch);
    var roles = dec.order.map(function (e) { return '<span class="tag"><i class="dot el-' + e + '" style="vertical-align:-1px;margin-right:5px"></i>' + A.EL_K[e] + ' ' + dec.roleByEl[e] + '</span>'; }).join('');
    return '<section class="paper rise">' + head('用', '용신', '내게 필요한 기운') +
      '<div class="needs">' + need(p, '먼저 쓰는 기운', 0) + need(s, '받치는 기운', 1) + '</div>' +
      '<div class="prose" style="margin-top:16px"><p>' + esc(C.yongText(dec)) + '</p>' + (johu ? '<p>' + esc(johu) + '</p>' : '') + '<p>' + esc(C.primaryText(dec)) + '</p></div>' +
      '<div class="tags" style="margin-top:14px">' + roles + '</div>' +
      '</section>';
  }

  /* ---------- 그리기: 집터 풀이 ---------- */
  function pnav(key) {
    var i = 0;
    TABS.forEach(function (t, k) { if (t[0] === key) i = k; });
    var prev = TABS[i - 1], next = TABS[i + 1];
    return '<div class="pnav">' +
      (prev ? '<button class="btn" type="button" data-tab="' + prev[0] + '">‹ ' + prev[1] + '</button>' : '<button class="btn" type="button" data-go="saju">‹ 사주 풀이</button>') +
      (next ? '<button class="btn solid" type="button" data-tab="' + next[0] + '">다음: ' + next[1] + ' ›</button>' : '<button class="btn solid" type="button" data-tab="sum">요약과 카드 저장 ›</button>') +
      '</div>';
  }
  function renderHome(rd) {
    var box = $('home-body');
    function panel(key, html) {
      return '<div class="panel stack" id="panel-' + key + '" role="tabpanel" aria-labelledby="tab-' + key + '" data-panel="' + key + '"' + (key === state.tab ? '' : ' hidden') + '>' + html + '</div>';
    }
    box.innerHTML = panel('sum', sHomeTop(rd) + pnav('sum') + sKeep()) +
      panel('dir', sDirection(rd) + pnav('dir')) +
      panel('town', sTowns(rd) + pnav('town')) +
      panel('house', sHouse(rd) + pnav('house')) +
      panel('time', sTiming(rd) + pnav('time'));
    var share = box.querySelector('[data-act="share"]');
    if (share && !navigator.share) share.hidden = true;
    var draw = function () { drawCard(rd); if (FRAMED) cardToImage(); };
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw); else draw();
  }
  function sHomeTop(rd) {
    var name = rd.input.name, dec = rd.decision, tm = rd.timing, inp = rd.input, rg = rd.regions;
    var top = rg.top[0];
    var months = tm.best.map(function (m) { return monthName(m, tm); });
    var cond = [rg.origin.isHome ? '지금 사는 곳 ' + rg.origin.name : '사는 곳 미선택', tm.year + '년 이사',
      (inp.mode === 'jeonse' ? '전세' : '매매') + (inp.budget != null ? ' ' + inp.budget + '억 이하' : ', 예산 무관')];
    function fact(tab, label, value) {
      return '<button class="fact link" type="button" data-tab="' + tab + '"><span class="dt">' + label + '</span><span class="dd">' + value + '</span></button>';
    }
    return '<section class="paper verdict rise" aria-label="집터 풀이 요약">' +
      '<div class="verdict-top">' +
      '<h2 class="who" tabindex="-1">' + (name ? esc(name) + '님의 ' : '') + '집터 풀이</h2>' +
      '<img class="verdict-art tall" src="assets/img/mascot-compass.webp" width="541" height="760" alt="패철을 든 호랑이 도사 호선생">' +
      '<p class="gist">' + esc(C.summaryText(rd)) + '</p>' +
      '</div>' +
      '<div class="facts">' +
      fact('dir', '길방', bestDirNames(rd).join(', ')) +
      fact('town', '첫손 꼽는 동네', top ? esc(top.name) : '해당 없음') +
      fact('house', '집의 향', esc(C.ELEMENT[dec.primaryEl].facing)) +
      fact('time', tm.year + '년 좋은 달', months.length ? months.join(', ') : '뚜렷한 달 없음') +
      '</div>' +
      '<p class="cond">' + esc(cond.join(' · ')) + '</p>' +
      '<div class="verdict-foot"><button class="again" type="button" data-act="edit-home">조건 고치기</button></div>' +
      '</section>';
  }

  /* 패철 방위도 */
  var GRADE = {
    best: { fill: '#bf3526', ink: '#fff3e3', label: '길방' },
    good: { fill: '#d0a443', ink: '#2a2110', label: '좋음' },
    even: { fill: '#efe4c8', ink: '#5b5244', label: '보통' },
    poor: { fill: '#b9b4a7', ink: '#37322a', label: '낮춤' },
    bad: { fill: '#57524a', ink: '#eee4cd', label: '피함' }
  };
  function compassSvg(rd) {
    var cx = 180, cy = 180, parts = [];
    function pt(r, deg) { var t = deg * Math.PI / 180; return [(cx + r * Math.sin(t)).toFixed(1), (cy - r * Math.cos(t)).toFixed(1)]; }
    function sector(r1, r2, a1, a2) {
      var p1 = pt(r2, a1), p2 = pt(r2, a2), p3 = pt(r1, a2), p4 = pt(r1, a1);
      return 'M' + p1 + 'A' + r2 + ' ' + r2 + ' 0 0 1 ' + p2 + 'L' + p3 + 'A' + r1 + ' ' + r1 + ' 0 0 0 ' + p4 + 'Z';
    }
    parts.push('<circle cx="180" cy="180" r="172" fill="#2a2118"/><circle cx="180" cy="180" r="166" fill="none" stroke="#c8963a" stroke-width="1.5"/>');
    parts.push('<circle cx="180" cy="180" r="160" fill="#e9ddc1"/>');
    for (var i = 0; i < 12; i++) {
      var bp = pt(146, i * 30), lp1 = pt(132, i * 30 + 15), lp2 = pt(160, i * 30 + 15);
      parts.push('<line x1="' + lp1[0] + '" y1="' + lp1[1] + '" x2="' + lp2[0] + '" y2="' + lp2[1] + '" stroke="#b7a57c" stroke-width="1"/>');
      parts.push('<text x="' + bp[0] + '" y="' + bp[1] + '" font-size="14" font-family="\'Noto Serif KR\',serif" font-weight="700" fill="#5b5244" text-anchor="middle" dominant-baseline="central">' + A.BR_H[i] + '</text>');
    }
    var best = null;
    rd.directions.forEach(function (d, k) {
      var g = GRADE[d.grade];
      var np = pt(101, d.deg), rp = pt(78, d.deg);
      parts.push('<g class="sec" style="--i:' + k + '"><path d="' + sector(58, 132, d.deg - 22.5, d.deg + 22.5) + '" fill="' + g.fill + '" stroke="#f5edda" stroke-width="2"/>' +
        '<text x="' + np[0] + '" y="' + np[1] + '" font-size="' + (d.name.length > 1 ? 16 : 19) + '" font-family="\'Yeon Sung\',\'Gowun Batang\',serif" fill="' + g.ink + '" text-anchor="middle" dominant-baseline="central">' + d.name + '</text>' +
        '<text x="' + rp[0] + '" y="' + rp[1] + '" font-size="11.5" font-family="\'Noto Serif KR\',serif" font-weight="700" fill="' + g.ink + '" opacity=".85" text-anchor="middle" dominant-baseline="central">' + A.EL_H[d.el] + '</text></g>');
      if (!best || d.fit > best.fit) best = d;
    });
    // 삼살(붉은 띠)과 대장군(검은 점)
    var tb = rd.taboo;
    if (tb) {
      var a1 = pt(169, tb.samsal - 45), a2 = pt(169, tb.samsal + 45);
      var dj = pt(169, tb.daejanggun);
      parts.push('<g class="mark"><path d="M' + a1 + 'A169 169 0 0 1 ' + a2 + '" fill="none" stroke="#ff6a55" stroke-width="5" stroke-dasharray="3 4"/>' +
        '<circle cx="' + dj[0] + '" cy="' + dj[1] + '" r="6" fill="#f5edda" stroke="#2a2118" stroke-width="2.5"/></g>');
    }
    // 가운데와 바늘
    parts.push('<circle cx="180" cy="180" r="56" fill="#f5edda" stroke="#b7a57c" stroke-width="1"/>');
    if (best) {
      var tip = pt(50, best.deg), tail = pt(50, best.deg + 180), l = pt(7, best.deg - 90), r = pt(7, best.deg + 90);
      parts.push('<g class="needle"><polygon points="' + tip + ' ' + l + ' ' + r + '" fill="#bf3526"/><polygon points="' + tail + ' ' + l + ' ' + r + '" fill="#2a2118"/></g>');
    }
    parts.push('<circle cx="180" cy="180" r="5" fill="#c8963a" stroke="#2a2118" stroke-width="1.5"/>');
    var desc = rd.directions.map(function (d) { return d.name + '쪽 ' + GRADE[d.grade].label; }).join(', ');
    return '<svg class="compass" viewBox="0 0 360 360" role="img" aria-label="패철 방위도. ' + desc + '">' + parts.join('') + '</svg>';
  }
  function sDirection(rd) {
    var legend = ['best', 'good', 'even', 'poor', 'bad'].map(function (k) { return '<span><i style="background:' + GRADE[k].fill + '"></i>' + GRADE[k].label + '</span>'; }).join('') +
      '<span><i style="background:repeating-linear-gradient(90deg,#ff6a55 0 3px,transparent 3px 6px);border:0;height:5px;vertical-align:2px"></i>' + rd.timing.year + '년 삼살방</span>' +
      '<span><i style="background:#f5edda;border:2px solid #2a2118;border-radius:50%"></i>대장군방</span>';
    return '<section class="paper rise">' + head('方', '길방', '패철 위에 올린 여덟 방위') +
      '<div class="compass-wrap">' + compassSvg(rd) + '<div class="legend">' + legend + '</div></div>' +
      '<div class="prose" style="margin-top:16px"><p>' + esc(C.directionText(rd)) + '</p><p class="soft">' + esc(C.tabooText(rd)) + '</p></div>' +
      '</section>';
  }

  function townCard(t, i, rd) {
    var pr = C.priceText(t), mode = rd.input.mode;
    var mix = t.elements.map(function (v, e) { return v ? '<i class="el-' + e + '" style="width:' + (v * 10) + '%" title="' + A.EL_K[e] + ' ' + v + '"></i>' : ''; }).join('');
    var tags = t.terrain.map(function (x) { return '<span class="tag">' + esc(x) + '</span>'; }).join('');
    if (t.samsal) tags += '<span class="tag flag">' + rd.timing.year + '년 삼살방</span>';
    if (t.daejanggun) tags += '<span class="tag flag">' + rd.timing.year + '년 대장군방</span>';
    if (!t.inBudget) tags += '<span class="tag over">예산 초과</span>';
    var why = C.regionReasons(t, rd).map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    var priceLine = mode === 'jeonse'
      ? '전용 84⁠㎡ 평균 <b>전세 ' + pr.jeonse + '</b> · 매매 ' + pr.sale
      : '전용 84⁠㎡ 평균 <b>매매 ' + pr.sale + '</b> · 전세 ' + pr.jeonse;
    return '<article class="town' + (i === 0 ? ' first' : '') + '" style="--i:' + i + '">' +
      '<div class="town-head"><span class="rank" aria-label="' + (i + 1) + '위">' + HAN_NUM[i] + '</span>' +
      '<div><h3>' + esc(t.name) + '<small>' + esc(t.sido) + '</small></h3><p class="hoods">' + esc(t.hoods.join(' · ')) + '</p></div>' +
      '<div class="score"><b class="num">' + t.score + '</b><span>' + C.scoreLabel(t.score) + '</span></div></div>' +
      '<div class="mix" role="img" aria-label="이 동네의 오행 구성">' + mix + '</div>' +
      '<div class="tags">' + tags + '</div>' +
      '<ul class="why">' + why + '</ul>' +
      '<div class="town-foot"><span>' + priceLine + (t.priceNote ? ' (' + esc(t.priceNote) + ')' : '') + '</span></div>' +
      '</article>';
  }
  function sTowns(rd) {
    var rg = rd.regions, inp = rd.input;
    var basis = rg.origin.isHome ? '지금 사는 ' + rg.origin.name + ' 기준 방위' : '동네의 기운 기준';
    if (inp.budget != null) basis += ' · 전용 84⁠㎡ ' + (inp.mode === 'jeonse' ? '전세' : '매매') + ' ' + inp.budget + '억 이하 ' + rg.withinCount + '곳 가운데';
    else basis += ' · 수도권 ' + rg.total + '곳 가운데';
    var cards = rg.top.map(function (t, i) { return townCard(t, i, rd); }).join('');
    var extra = '';
    if (rg.relaxed) extra += '<p class="note">예산 안에서 다섯 곳이 나오지 않아, 예산을 조금 넘는 곳을 함께 보여 드립니다.</p>';
    if (!rg.origin.isHome) extra += '<p class="note">지금 사는 곳을 고르면 이사 방향과 삼살방, 대장군방까지 점수에 반영합니다.</p>';
    if (rg.home) extra += '<p>지금 사는 <b>' + esc(rg.home.name) + '</b>의 궁합은 <b class="num">' + rg.home.score + '점</b>(' + C.scoreLabel(rg.home.score) + ')으로, ' + rg.total + '곳 가운데 ' + rg.home.rankAll + '번째입니다.</p>';
    extra += '<p>이 명식과 기운이 덜 맞는 곳: ' + rg.low.map(function (t) { return esc(t.name) + ' ' + t.score + '점'; }).join(', ') + '</p>';
    extra += '<p>가격은 KB부동산 ' + esc(rd.priceAsOf) + ' 통계의 지역 평균을 전용 84⁠㎡로 환산한 점추정이며, 특정 단지의 시세가 아닙니다.</p>';
    return '<section class="paper rise">' + head('地', '추천 동네', basis) +
      (cards ? '<div class="towns">' + cards + '</div>' : '<p class="note">조건에 맞는 동네를 찾지 못했습니다. 예산을 넓혀 다시 보아 주세요.</p>') +
      '<div class="rule"></div><div class="mini-list">' + extra + '</div>' +
      '</section>';
  }

  function sHouse(rd) {
    var dec = rd.decision;
    function col(e, label) {
      var g = C.ELEMENT[e];
      return '<div class="house-col"><h3><i class="dot el-' + e + '"></i>' + elName(e) + '의 집<small style="font-family:var(--body);font-size:13px;color:var(--ink-faint)">' + label + '</small></h3>' +
        '<dl><dt>향</dt><dd>' + esc(g.facing) + '</dd><dt>층</dt><dd>' + esc(g.floors) + '</dd><dt>환경</dt><dd>' + esc(g.env) + '</dd><dt>꾸밈</dt><dd>' + esc(g.interior) + '</dd><dt>배치</dt><dd>' + esc(g.layout) + '</dd></dl></div>';
    }
    var worst = dec.worstEl;
    return '<section class="paper rise">' + head('家', '집 고르는 법', '향과 층, 환경과 꾸밈') +
      '<div class="house two">' + col(dec.primaryEl, '먼저') + col(dec.secondaryEl, '다음') + '</div>' +
      '<div class="prose" style="margin-top:14px"><p class="note warn">' + esc(dec.roleByEl[worst] + ' ' + elName(worst) + '의 기운이 지나친 조건은 피합니다. 예: ' + C.ELEMENT[worst].avoid + '.') + '</p>' +
      '<p class="soft">향과 층은 채광과 통풍, 소음 같은 실제 조건이 먼저입니다. 오행은 조건이 비슷한 후보 가운데 하나를 고를 때의 기준으로 쓰시기 바랍니다.</p></div>' +
      '</section>';
  }

  function sTiming(rd) {
    var tm = rd.timing;
    var months = tm.months.map(function (m, i) {
      return '<div class="month g-' + m.grade + '" style="--i:' + i + '" title="' + esc(C.monthReason(m, rd)) + '">' +
        '<span class="m">' + (m.start.y !== tm.year ? '’' + String(m.start.y).slice(2) + ' ' : '') + m.start.m + '월</span><span class="gz">' + m.ganji + '</span>' +
        '<span class="range num">' + m.start.m + '.' + m.start.d + '~' + m.end.m + '.' + m.end.d + '</span>' +
        '<span class="lv"><i style="width:' + m.score + '%"></i></span></div>';
    }).join('');
    var picksSrc = tm.best.length ? tm.best : tm.months.slice().sort(function (a, b) { return a.rank - b.rank; }).slice(0, 2);
    var picks = picksSrc.map(function (m) {
      var days = m.days.filter(function (d) { return !d.clash; });
      var chips = days.slice(0, 8).map(function (d) {
        return '<span class="day' + (d.good ? ' good' : '') + '"><b>' + C.dayLabel(d) + '</b>' + C.lunarLabel(d) + ' · <span class="hj">' + d.ganji + '</span>' + (d.good ? ' · 기운 맞음' : '') + '</span>';
      }).join('');
      return '<div class="pick"><h3>' + (m.start.y !== tm.year ? m.start.y + '년 ' : '') + C.monthLabel(m) + '<span class="hj">' + m.ganji + '月</span></h3>' +
        '<p>' + esc(C.monthReason(m, rd)) + '</p>' +
        (chips ? '<div class="days">' + chips + '</div>' : '<p class="soft">이 달의 손 없는 날은 모두 띠나 일지와 충이 되어 권하지 않습니다.</p>') + '</div>';
    }).join('');
    var lead = tm.best.length ? '' : '<p class="note">이 해에는 필요한 기운이 뚜렷하게 살아나는 달이 없습니다. 점수가 높은 달과 손 없는 날을 기준으로 잡으시기 바랍니다.</p>';
    var du = rd.daeun, duHtml = '';
    if (du) {
      duHtml = '<div class="rule"></div><h3 style="font-family:var(--display);font-size:21px;margin-bottom:8px">대운의 흐름</h3>' +
        '<div class="daeun" tabindex="0" aria-label="대운 흐름">' + du.list.map(function (x, i) {
          return '<span class="du ' + x.grade + (i === du.current ? ' now' : '') + '"><span class="num">' + x.age + '세</span><span class="gz">' + x.ganji + '</span><span class="num">' + x.year + '</span><i></i></span>';
        }).join('') + '</div>' +
        '<div class="prose"><p>' + esc(C.daeunText(rd)) + '</p>' + (du.approx ? '<p class="soft">태어난 시각을 몰라 대운이 시작되는 나이는 한 해쯤 다를 수 있습니다.</p>' : '') + '</div>';
    }
    return '<section class="paper rise">' + head('時', '이사 시기', tm.year + '년 ' + tm.yearGanji + '년') +
      '<figure class="banner"><img src="assets/img/moving.jpg" srcset="assets/img/moving-800.jpg 800w, assets/img/moving.jpg 1400w" sizes="(max-width: 600px) 92vw, 520px" width="1400" height="787" loading="lazy" alt="보따리를 실은 수레를 끌고 새집으로 가는 호랑이 도사"></figure>' +
      '<div class="prose"><p>' + esc(C.yearText(rd)) + '</p></div>' +
      '<div class="months" style="margin-top:16px">' + months + '</div>' +
      '<p class="hint" style="margin-top:8px">달은 절기를 기준으로 나눈 절기월입니다. 막대가 길수록 필요한 기운이 강한 달입니다.</p>' +
      '<div class="rule"></div>' + lead +
      '<div class="picks">' + picks + '</div>' +
      '<p class="hint" style="margin-top:10px">날짜는 손 없는 날(음력 끝자리 9와 0) 가운데 띠와 일지에 충이 없는 날입니다. 금빛 표시는 일진의 기운까지 맞는 날입니다.</p>' +
      duHtml + '</section>';
  }

  function sKeep() {
    return '<section class="paper rise keep">' + head('印', '풀이 간직하기', '한 장으로 줄인 풀이') +
      '<canvas class="card-preview" id="tj-card" width="1080" height="1350" role="img" aria-label="풀이 요약 카드"></canvas>' +
      (FRAMED
        ? '<img class="card-preview" id="tj-card-img" alt="풀이 요약 카드" hidden>' +
          '<p class="hint">이 화면에서는 저장 버튼을 쓸 수 없습니다. 카드를 길게 누르거나 마우스 오른쪽 버튼으로 저장해 보시고, 되지 않으면 화면을 캡처해 주세요.</p>'
        : '<div class="keep-row"><button class="btn solid" type="button" data-act="save">이미지로 저장</button><button class="btn" type="button" data-act="share">공유하기</button></div>') +
      '<p class="toast" id="tj-toast" role="status"></p></section>';
  }
  function cardToImage() {
    var cv = $('tj-card'), im = $('tj-card-img');
    if (!cv || !im) return;
    try { im.src = cv.toDataURL('image/png'); im.hidden = false; cv.hidden = true; } catch (e) { /* 그림으로 바꾸지 못하면 캔버스를 그대로 둔다 */ }
  }

  /* ---------- 공유 카드(벡터로만 그림) ---------- */
  function drawCard(rd) {
    var cv = $('tj-card');
    if (!cv || !cv.getContext) return;
    var g = cv.getContext('2d'), W = 1080, H = 1350, dec = rd.decision;
    var DISP = '"Yeon Sung","Gowun Batang",serif', BODY = '"Gowun Batang","Noto Serif KR",serif', HJ = '"Noto Serif KR","Gowun Batang",serif';
    g.fillStyle = '#161c2d'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#f5edda'; g.fillRect(36, 36, W - 72, H - 72);
    g.strokeStyle = '#cfc09b'; g.lineWidth = 2; g.strokeRect(54, 54, W - 108, H - 108);
    // 낙관과 이름
    g.save(); g.translate(120, 128); g.rotate(-0.06); g.fillStyle = '#bf3526'; roundRect(g, -34, -34, 68, 68, 10); g.fill();
    g.fillStyle = '#fff3e3'; g.font = '900 40px ' + HJ; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('宅', 0, 2); g.restore();
    g.fillStyle = '#241f19'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = '50px ' + DISP; g.fillText('터잡이', 172, 130);
    g.fillStyle = '#877c68'; g.font = '26px ' + BODY; g.textAlign = 'right'; g.fillText('사주로 찾는 나의 집터', W - 96, 132);
    // 제목
    g.textAlign = 'left'; g.fillStyle = '#241f19'; g.font = '66px ' + DISP;
    g.fillText((rd.input.name ? rd.input.name + '님의 ' : '') + '집터 풀이', 96, 258);
    g.fillStyle = '#5b5244'; g.font = '30px ' + BODY;
    g.fillText(C.DAY_MASTER[rd.dayStem].name + ' 일간 · ' + C.STRENGTH_SHORT[dec.category], 96, 320);
    // 명식 타일
    var cols = rd.chart, x0 = 96, tw = 136, gap = 20, y0 = 380;
    cols.forEach(function (c, i) {
      var x = x0 + i * (tw + gap);
      g.fillStyle = '#877c68'; g.font = '26px ' + BODY; g.textAlign = 'center'; g.fillText(c.label, x + tw / 2, y0);
      [c.stem, c.branch].forEach(function (cell, k) {
        var y = y0 + 30 + k * (tw + 14);
        if (!cell) { g.strokeStyle = '#cfc09b'; g.lineWidth = 2; roundRect(g, x, y, tw, tw, 12); g.stroke(); g.fillStyle = '#877c68'; g.font = '28px ' + BODY; g.fillText('모름', x + tw / 2, y + tw / 2); return; }
        g.fillStyle = EL_HEX[cell.el]; roundRect(g, x, y, tw, tw, 12); g.fill();
        g.fillStyle = EL_INK[cell.el]; g.font = '900 76px ' + HJ; g.fillText(cell.hanja, x + tw / 2, y + tw / 2 + 4);
      });
    });
    // 오른쪽: 필요한 기운
    var rx = x0 + 4 * (tw + gap) + 24;
    g.textAlign = 'left'; g.fillStyle = '#877c68'; g.font = '26px ' + BODY; g.fillText('필요한 기운', rx, y0);
    [dec.primaryEl, dec.secondaryEl].forEach(function (e, k) {
      var cy = y0 + 30 + tw / 2 + k * (tw + 14);
      g.beginPath(); g.arc(rx + 56, cy, 56, 0, Math.PI * 2); g.fillStyle = EL_HEX[e]; g.fill();
      g.fillStyle = EL_INK[e]; g.font = '900 56px ' + HJ; g.textAlign = 'center'; g.fillText(A.EL_H[e], rx + 56, cy + 3);
      g.textAlign = 'left'; g.fillStyle = '#241f19'; g.font = '34px ' + DISP; g.fillText(A.EL_K[e] + ' ' + (dec.roleByEl[e] === '조후용신' ? '조후' : dec.roleByEl[e]), rx + 128, cy);
    });
    // 아래 정리
    var y = 800;
    function row(label, value) {
      g.strokeStyle = '#cfc09b'; g.lineWidth = 1.5; g.setLineDash([8, 6]); g.beginPath(); g.moveTo(96, y - 44); g.lineTo(W - 96, y - 44); g.stroke(); g.setLineDash([]);
      g.textAlign = 'left'; g.fillStyle = '#877c68'; g.font = '28px ' + BODY; g.fillText(label, 96, y);
      g.fillStyle = '#241f19'; g.font = '40px ' + DISP; fitText(g, value, 300, y, W - 96 - 300);
      y += 100;
    }
    row('길방', bestDirNames(rd).join(', '));
    row('추천 동네', rd.regions.top.slice(0, 3).map(function (t) { return t.name; }).join(', ') || '해당 없음');
    row(rd.timing.year + '년 좋은 달', rd.timing.best.length ? rd.timing.best.map(function (m) { return monthName(m, rd.timing); }).join(', ') + ' 절기월' : '뚜렷한 달 없음');
    row('집의 향', C.ELEMENT[dec.primaryEl].facing);
    g.fillStyle = '#877c68'; g.font = '24px ' + BODY; g.textAlign = 'center';
    g.fillText('전통 명리와 풍수의 관점을 정리한 참고 자료입니다', W / 2, H - 100);
  }
  function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function fitText(g, text, x, y, maxW) {
    var m = /(\d+)px/.exec(g.font), size = m ? +m[1] : 40, base = g.font;
    while (g.measureText(text).width > maxW && size > 22) { size -= 2; g.font = base.replace(/\d+px/, size + 'px'); }
    g.fillText(text, x, y);
  }
  function toast(msg) { var t = $('tj-toast'); if (t) t.textContent = msg; }
  function cardBlob(cb) {
    var cv = $('tj-card');
    try { cv.toBlob(function (b) { cb(b); }, 'image/png'); } catch (e) { cb(null); }
  }
  function saveCard() {
    cardBlob(function (blob) {
      if (!blob) { toast('이 화면에서는 저장이 막혀 있습니다. 카드를 길게 눌러 저장해 주세요.'); return; }
      try {
        var url = URL.createObjectURL(blob), a = document.createElement('a');
        a.href = url; a.download = '터잡이_집터풀이.png'; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        toast('이미지를 저장했습니다. 저장되지 않았다면 카드를 길게 눌러 저장해 주세요.');
      } catch (e) { toast('이 화면에서는 저장이 막혀 있습니다. 카드를 길게 눌러 저장해 주세요.'); }
    });
  }
  function shareCard() {
    cardBlob(function (blob) {
      var data = { title: '터잡이 집터 풀이', text: state.reading ? C.summaryText(state.reading) : '사주로 찾는 나의 집터' };
      try {
        if (blob && window.File) {
          var file = new File([blob], 'teojabi.png', { type: 'image/png' });
          if (navigator.canShare && navigator.canShare({ files: [file] })) data.files = [file];
        }
        navigator.share(data).catch(function () { });
      } catch (e) { toast('이 기기에서는 공유를 쓸 수 없습니다. 이미지로 저장해 주세요.'); }
    });
  }

  /* ---------- 계산 기준(접어 둠) ---------- */
  function renderMethod() {
    var slot = $('method');
    if (!slot || !C) return;
    var rows = C.METHOD.map(function (r) { return '<div><dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd></div>'; }).join('');
    var notice = C.NOTICE.map(function (s) { return '<p class="soft">' + esc(s) + '</p>'; }).join('');
    var src = (R && R.priceBasis) ? '<p class="soft">가격 기준: ' + esc(R.priceBasis) + '</p>' : '';
    slot.innerHTML = '<summary><span class="seal" aria-hidden="true">準</span><span class="fold-title">계산 기준과 고지<small>무엇을 어떻게 따졌는지</small></span></summary>' +
      '<dl class="method">' + rows + '</dl><div class="rule"></div><div class="prose">' + notice + src + '</div>';
  }

  /* ---------- 시작 ---------- */
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  function boot() {
    renderMethod();
    initForm();
    if (!E || !A || !C) { showError('form-error', '계산 엔진을 불러오지 못했습니다. 새로 고친 뒤 다시 시도해 주세요.'); show('start'); return; }
    /* 풀이를 보던 중에 화면이 새로 열리면(앱을 오갔을 때 등) 같은 탭에 남은 입력으로 다시 계산해 그 자리로 돌아간다. */
    var want = hashStep(), saved = want === 'start' ? null : loadInput();
    if (saved) {
      var rd = analyze(saved);
      if (rd.ok) {
        applyInput(saved);
        state.input = saved; state.reading = rd;
        renderSaju(rd);
        if (want === 'home') { renderHome(rd); state.homeReady = true; }
        try { history.replaceState({ step: want }, '', urlFor(want)); } catch (e) { /* 기록을 못 써도 화면은 보여 준다 */ }
        show(want);
        return;
      }
    }
    if (want !== 'start') { try { history.replaceState({ step: 'start' }, '', urlFor('start')); } catch (e) { /* 위와 같음 */ } }
    show('start');
  }
})();
