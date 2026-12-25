/* رتّل — واجهة التطبيق (بلا اعتماديات خارجية) */
(function () {
  'use strict';

  const Core = window.RatilCore;
  const QURAN = window.RATIL_QURAN;
  const chapters = QURAN ? QURAN.chapters : [];
  const chapterMap = new Map(chapters.map(function (c) { return [Number(c.id), c]; }));
  const STORAGE_KEY = 'ratil_state_v1';
  const THEME_KEY = 'ratil_theme';
  const FONT_KEY = 'ratil_font_size';
  const ROUTES = ['today', 'plan', 'progress', 'session'];
  const SHORT_DAYS = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'];
  const LONG_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const AMOUNTS = [3, 5, 10, 15, 20];

  const appEl = document.getElementById('app');
  const modalRoot = document.getElementById('modalRoot');
  const toastEl = document.getElementById('toast');
  const themeBtn = document.getElementById('themeToggle');
  const streakChip = document.getElementById('streakChip');

  let state = loadState();
  let route = 'today';
  let previousRoute = '';
  let session = null;
  let planForm = null;
  let pendingImport = null;
  let toastTimer = null;
  let lastFocused = null;
  let fontSize = loadFontSize();

  // ===== أدوات عامة =====
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }
  function icon(name, cls) {
    return '<svg class="icon ' + (cls || '') + '" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
  }
  function ar(n) { return Core.toAr(n); }
  function fmt(n) { return Core.formatAr(n); }
  function today() { return Core.dayKey(new Date()); }

  function todayDateLine() {
    const d = new Date();
    const greg = d.getDate() + ' ' + MONTHS_AR[d.getMonth()] + ' ' + d.getFullYear();
    let line = LONG_DAYS[d.getDay()] + '، ' + Core.toAr(greg);
    try {
      const hijri = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
      line += ' • ' + hijri.replace(/\s*هـ?$/, '') + ' هـ';
    } catch (e) { /* التقويم الهجري غير متاح في المتصفح */ }
    return line;
  }

  function dayMonth(dayKey) {
    const d = Core.parseDay(dayKey);
    if (!d) return '';
    return Core.toAr(d.getDate()) + ' ' + MONTHS_AR[d.getMonth()];
  }

  function dueLabel(dayKey) {
    const todayKey = today();
    const diff = Core.diffDays(todayKey, dayKey);
    if (diff <= 0) return 'اليوم';
    if (diff === 1) return 'غدًا';
    if (diff === 2) return 'بعد يومين';
    if (diff <= 10) return 'بعد ' + ar(diff) + ' أيام';
    return 'في ' + dayMonth(dayKey);
  }

  function intervalLabel(days) {
    if (days === 1) return 'غدًا';
    if (days === 2) return 'بعد يومين';
    if (days <= 10) return 'بعد ' + ar(days) + ' أيام';
    if (days < 30) return 'بعد ' + ar(days) + ' يومًا';
    if (days < 60) return 'بعد شهر تقريبًا';
    if (days < 365) return 'بعد ' + ar(Math.round(days / 30)) + ' أشهر تقريبًا';
    return 'بعد سنة تقريبًا';
  }

  function surahLabel(id) {
    const c = chapterMap.get(Number(id));
    return c ? c.name : 'سورة ' + id;
  }

  function ayahText(s, a) {
    const c = chapterMap.get(Number(s));
    if (!c || !c.verses || !c.verses[Number(a) - 1]) return '';
    return String(c.verses[Number(a) - 1].t || '').trim();
  }

  function planTitle(plan) {
    if (!plan) return '';
    if (plan.title && plan.title.trim()) return plan.title;
    if (plan.direction === 'backward') return 'من ' + surahLabel(plan.startSurah) + ' إلى ' + surahLabel(plan.endSurah);
    if (Number(plan.startSurah) === Number(plan.endSurah)) return 'سورة ' + surahLabel(plan.startSurah);
    return 'من ' + surahLabel(plan.startSurah) + ' إلى ' + surahLabel(plan.endSurah);
  }

  function planDesc(plan) {
    if (!plan) return '';
    const dir = plan.direction === 'backward' ? 'صعودًا من جزء عمّ' : 'تقدمًا في المصحف';
    return dir + ' • ' + ar(plan.dailyNew) + ' آيات يوميًا';
  }

  function planSummarySentence(plan) {
    if (!plan) return '';
    const from = 'سورة ' + surahLabel(plan.startSurah);
    const to = 'سورة ' + surahLabel(plan.endSurah);
    if (Number(plan.startSurah) === Number(plan.endSurah)) return from;
    return plan.direction === 'backward' ? ('من ' + from + ' صعودًا إلى ' + to) : ('من ' + from + ' إلى ' + to);
  }

  // ===== التخزين =====
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const res = Core.validateState(parsed, chapters);
      return res.ok ? res.state : null;
    } catch (e) { return null; }
  }
  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { showToast('تعذّر حفظ التقدم على هذا المتصفح'); }
  }
  function loadFontSize() {
    const n = Number(localStorage.getItem(FONT_KEY));
    return Number.isFinite(n) && n >= 26 && n <= 48 ? n : 38;
  }
  function applyFontSize() {
    document.documentElement.style.setProperty('--ayah-size', fontSize + 'px');
  }

  // ===== الثيم =====
  function initTheme() {
    let saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch (e) {}
    const dark = saved ? saved === 'dark' : (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    setTheme(dark ? 'dark' : 'light', false);
  }
  function setTheme(theme, persist) {
    document.documentElement.setAttribute('data-theme', theme);
    if (persist) { try { localStorage.setItem(THEME_KEY, theme); } catch (e) {} }
    const dark = theme === 'dark';
    if (themeBtn) {
      themeBtn.setAttribute('aria-label', dark ? 'تبديل الوضع الفاتح' : 'تبديل الوضع الليلي');
      themeBtn.setAttribute('title', dark ? 'الوضع الفاتح' : 'الوضع الليلي');
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#0b1612' : '#123D32');
  }
  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      const cur = document.documentElement.getAttribute('data-theme');
      setTheme(cur === 'dark' ? 'light' : 'dark', true);
    });
  }

  // ===== نافذة منبثقة وتنبيه =====
  function showToast(msg, ms) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, ms || 2600);
  }

  function openModal(opts) {
    lastFocused = document.activeElement;
    modalRoot.innerHTML =
      '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="modalTitle" tabindex="-1">' +
        '<h2 id="modalTitle">' + esc(opts.title) + '</h2>' +
        '<div class="modal-body">' + opts.body + '</div>' +
        '<div class="modal-actions">' +
          (opts.actions || []).map(function (a, i) {
            return '<button type="button" class="btn ' + esc(a.cls || 'btn-outline') + '" data-modal-action="' + i + '">' +
              (a.icon ? icon(a.icon) : '') + esc(a.label) + '</button>';
          }).join('') +
        '</div>' +
      '</div>';
    modalRoot.classList.add('open');
    modalRoot.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    $all('[data-modal-action]', modalRoot).forEach(function (btn) {
      btn.addEventListener('click', function () {
        const action = (opts.actions || [])[Number(btn.getAttribute('data-modal-action'))];
        closeModal();
        if (action && typeof action.onClick === 'function') action.onClick();
      });
    });
    const first = $('.modal-actions .btn', modalRoot);
    if (first) first.focus();
    else { const m = $('.modal', modalRoot); if (m) m.focus(); }
  }

  function closeModal() {
    if (!modalRoot.classList.contains('open')) return;
    modalRoot.classList.remove('open');
    modalRoot.setAttribute('aria-hidden', 'true');
    modalRoot.innerHTML = '';
    document.body.style.overflow = '';
    if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus();
    lastFocused = null;
  }

  modalRoot.addEventListener('click', function (e) { if (e.target === modalRoot) closeModal(); });

  document.addEventListener('keydown', function (e) {
    if (modalRoot.classList.contains('open')) {
      if (e.key === 'Escape') { e.preventDefault(); closeModal(); return; }
      if (e.key === 'Tab') {
        const focusables = $all('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', modalRoot)
          .filter(function (el) { return el.offsetParent !== null && !el.disabled; });
        if (!focusables.length) return;
        const first = focusables[0], last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
      return;
    }
    if (route !== 'session' || !session) return;
    const entry = session.queue[session.idx];
    if (!entry) return;
    const tag = (e.target && e.target.tagName) || '';
    const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(tag);
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (session.revealed && ['1', '2', '3', '4'].indexOf(e.key) !== -1) {
      e.preventDefault();
      gradeCurrent(Core.GRADES[Number(e.key) - 1]);
    } else if (!session.revealed && !e.repeat && (e.key === ' ' || e.key === 'Enter') && tag !== 'BUTTON' && tag !== 'A') {
      e.preventDefault();
      if (session.phase === 'study') { session.phase = 'test'; session.revealed = false; renderSession(); }
      else if (session.phase === 'test') { session.revealed = true; renderSession(); }
    }
  });

  // ===== الترويسة =====
  function updateChrome() {
    $all('.main-nav a').forEach(function (a) {
      if (a.getAttribute('data-nav') === route) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    document.body.classList.toggle('in-session', route === 'session');
    const stats = state ? Core.getStats(state, chapters, today()) : null;
    if (stats && stats.streak > 0) {
      const n = stats.streak;
      let word = 'يومًا';
      if (n === 1) word = 'يوم';
      else if (n === 2) word = 'يومان';
      else if (n <= 10) word = 'أيام';
      streakChip.innerHTML = icon('flame') + '<span>' + ar(n) + ' ' + word + '</span>';
      streakChip.hidden = false;
      streakChip.title = 'أيام متتالية من الورد: ' + ar(n);
    } else {
      streakChip.hidden = true;
    }
  }

  // ===== الراوتر =====
  function parseRoute() {
    const h = (location.hash || '').replace(/^#\/?/, '').split('?')[0];
    return ROUTES.indexOf(h) !== -1 ? h : 'today';
  }

  function onRoute() {
    const next = parseRoute();
    if (previousRoute === 'session' && next !== 'session') session = null;
    if (next === 'plan' && previousRoute !== 'plan') {
      planForm = state ? formFromPlan(state.plan) : defaultForm();
    }
    route = next;
    previousRoute = route;
    render();
    window.scrollTo(0, 0);
  }

  function navigate(hash) {
    if (location.hash === hash) { onRoute(); return; }
    location.hash = hash;
  }

  function render() {
    updateChrome();
    if (!QURAN || !chapters.length) {
      appEl.innerHTML = '<div class="card section-pad"><h2>تعذّر تحميل بيانات القرآن</h2><p>تأكد من وجود الملف <code>data/quran.js</code> بجانب الموقع ثم أعد التحميل.</p></div>';
      return;
    }
    if (route === 'today') renderToday();
    else if (route === 'plan') renderPlan();
    else if (route === 'progress') renderProgress();
    else if (route === 'session') renderSession();
  }

  // ===== الرئيسية: الترحيب =====
  function onboardingHTML() {
    const verse = ayahText(54, 17);
    return (
      '<section class="hero" aria-labelledby="heroTitle">' +
        '<div>' +
          '<div class="hero-eyebrow">' + icon('book') + '<span>رفيقك في رحلة الحفظ</span></div>' +
          '<h1 id="heroTitle">احفظ كتاب الله… <span>آيةً آية</span></h1>' +
          '<p>خطة هادئة تناسب وقتك، ومراجعة ذكية تعيد عليك ما تحتاجه قبل أن تنساه. اقرأ، اختبر نفسك، وثبّت حفظك خطوة بخطوة.</p>' +
          '<div class="hero-actions">' +
            '<a class="btn btn-primary btn-lg" href="#/plan">' + icon('book') + ' ابدأ خطتك الآن</a>' +
            '<a class="btn btn-ghost" href="#/plan">اختر مسارًا يناسبك</a>' +
          '</div>' +
          '<div class="hero-meta">' +
            '<span>' + icon('shield') + ' بياناتك على جهازك فقط</span>' +
            '<span>' + icon('eye-off') + ' دون حساب أو إنترنت</span>' +
            '<span>' + icon('book') + ' ٦٢٣٦ آية بالرسم العثماني</span>' +
          '</div>' +
        '</div>' +
        '<div class="hero-art">' +
          '<figure class="verse-note" style="margin:0">' +
            '<p class="quran">' + esc(verse) + '</p>' +
            '<cite>سورة القمر • الآية ١٧</cite>' +
          '</figure>' +
        '</div>' +
      '</section>' +
      '<section class="feature-grid" aria-label="لماذا رتّل">' +
        '<article class="feature-card">' +
          '<span class="feature-ico">' + icon('book') + '</span>' +
          '<h3>خطة تناسبك</h3>' +
          '<p>ابدأ من جزء عمّ، أو سورة الملك، أو أي نطاق تختاره. حدّد وردك اليومي ونرتّب الباقي.</p>' +
        '</article>' +
        '<article class="feature-card">' +
          '<span class="feature-ico gold">' + icon('refresh') + '</span>' +
          '<h3>مراجعة ذكية</h3>' +
          '<p>التكرار المتباعد يعيد الآية في الوقت المناسب: كلما ثبتت لديك باعدنا بين المراجعات.</p>' +
        '</article>' +
        '<article class="feature-card">' +
          '<span class="feature-ico">' + icon('shield') + '</span>' +
          '<h3>خصوصية تامة</h3>' +
          '<p>لا حساب ولا تتبّع ولا إعلانات. تقدمك محفوظ في متصفحك، ويمكنك نسخه احتياطيًا متى شئت.</p>' +
        '</article>' +
      '</section>'
    );
  }

  // ===== الرئيسية: لوحة اليوم =====
  function renderToday() {
    if (!state) {
      appEl.innerHTML = onboardingHTML();
      return;
    }
    const day = today();
    const stats = Core.getStats(state, chapters, day);
    const q = Core.buildQueue(state, chapters, day);
    const log = (state.daily && state.daily[day]) || { new: 0, reviews: 0 };
    const plan = state.plan;

    let mainHtml;
    if (q.queue.length > 0) {
      const doneSome = stats.activityToday > 0;
      let lead;
      if (q.dueCount && q.newCount) lead = 'راجع ما حفظته أولًا، ثم ابدأ آياتك الجديدة بذهن صافٍ.';
      else if (q.dueCount) lead = 'اليوم موعد تثبيت ما حفظته. راجع ما استحق من آياتك.';
      else lead = 'آيات جديدة بانتظارك. اقرأها بتأنٍّ ثم اختبرها من حفظك.';
      mainHtml =
        '<div class="today-card">' +
          '<div>' +
            '<div class="eyebrow">ورد اليوم</div>' +
            '<h2>' + (doneSome ? 'أكمل ورد اليوم' : 'جاهز لورد اليوم؟') + '</h2>' +
            '<p class="lead">' + lead + '</p>' +
          '</div>' +
          '<div class="count-pair">' +
            '<div class="count-box gold"><span class="num">' + ar(q.newCount) + '</span><span class="lbl">' + icon('book') + ' آيات جديدة</span></div>' +
            '<div class="count-box"><span class="num">' + ar(q.dueCount) + '</span><span class="lbl">' + icon('refresh') + ' مراجعات مستحقة</span></div>' +
          '</div>' +
          '<div class="today-cta-row">' +
            '<button type="button" class="btn btn-primary btn-lg" id="startSessionBtn">' + icon('eye-off') + ' ' + (doneSome ? 'أكمل الورد' : 'ابدأ ورد اليوم') + '</button>' +
            '<a class="btn btn-ghost" href="#/plan">تعديل الخطة</a>' +
          '</div>' +
        '</div>';
    } else {
      const planDone = stats.remaining === 0 && stats.due === 0;
      let msg, title;
      if (planDone) {
        title = 'أتممت خطة الحفظ';
        msg = 'ما شاء الله. أتممت آيات خطتك، ولا توجد مراجعات مستحقة اليوم. عد غدًا لمراجعاتك القادمة.';
      } else if (stats.activityToday > 0) {
        title = 'أنجزت ورد اليوم';
        msg = 'بارك الله فيك. عد غدًا لوردك الجديد، وإن استجدّت مراجعة اليوم فستجدها في «تقدمي».';
      } else {
        title = 'لا واجب اليوم';
        msg = 'لا توجد آيات جديدة ضمن حصتك اليوم ولا مراجعات مستحقة. استرح، وعد غدًا.';
      }
      mainHtml =
        '<div class="today-card">' +
          '<div>' +
            '<div class="eyebrow">ورد اليوم</div>' +
            '<h2>' + title + '</h2>' +
            '<p class="lead">' + msg + '</p>' +
          '</div>' +
          '<div class="done-note">' + icon('check') + '<span>جديد اليوم: ' + iconless(ar(log.new)) + ' آية • مراجعات اليوم: ' + iconless(ar(log.reviews)) + '</span></div>' +
          '<div class="today-cta-row">' +
            '<a class="btn btn-primary" href="#/progress">' + icon('chart') + ' عرض تقدمي</a>' +
            '<a class="btn btn-ghost" href="#/plan">تعديل الخطة</a>' +
          '</div>' +
        '</div>';
    }

    const recent7 = Core.recentDays(state, day, 7);
    const max7 = Math.max(1, ...recent7.map(function (d) { return d.total; }));
    const weekBars = recent7.map(function (d) {
      const dt = Core.parseDay(d.day);
      const pct = d.total > 0 ? Math.max(12, Math.round((d.total / max7) * 100)) : 0;
      return '<div class="mb' + (d.total === 0 ? ' zero' : '') + '" title="' + LONG_DAYS[dt.getDay()] + ': ' + ar(d.total) + ' مراجعة">' +
        '<i style="height:' + (d.total > 0 ? pct : 8) + '%"></i><small>' + SHORT_DAYS[dt.getDay()] + '</small></div>';
    }).join('');
    const weekTotal = recent7.reduce(function (s, d) { return s + d.total; }, 0);

    appEl.innerHTML =
      '<div class="today-top">' +
        '<div>' +
          '<h1>السلام عليكم</h1>' +
          '<div class="today-date">' + icon('calendar') + '<span>' + todayDateLine() + '</span></div>' +
        '</div>' +
      '</div>' +
      '<div class="today-grid">' +
        mainHtml +
        '<aside class="side-stack">' +
          '<section class="card plan-mini">' +
            '<div class="mini-label">' + icon('target') + ' خطتك الحالية</div>' +
            '<h3>' + esc(planTitle(plan)) + '</h3>' +
            '<p class="mini-desc">' + esc(planDesc(plan)) + '</p>' +
            '<div>' +
              '<div class="progress-track"><i style="width:' + stats.percent + '%"></i></div>' +
              '<div class="progress-meta" style="margin-top:7px"><span>حفظت ' + ar(stats.introduced) + ' من ' + ar(stats.total) + ' آية</span><span>' + ar(stats.percent) + '٪</span></div>' +
            '</div>' +
            '<a class="btn btn-soft btn-sm" href="#/plan" style="align-self:flex-start">' + icon('refresh') + ' تعديل الخطة</a>' +
          '</section>' +
          '<section class="card week-mini">' +
            '<div class="wm-head"><h3>' + icon('chart') + ' آخر ٧ أيام</h3><span class="wm-total">' + ar(weekTotal) + ' مراجعة</span></div>' +
            '<div class="mini-bars" role="img" aria-label="نشاطك في آخر سبعة أيام: ' + ar(weekTotal) + ' مراجعة">' + weekBars + '</div>' +
          '</section>' +
        '</aside>' +
      '</div>';

    const startBtn = document.getElementById('startSessionBtn');
    if (startBtn) startBtn.addEventListener('click', startSession);
  }

  function iconless(s) { return s; }

  function startSession() {
    if (!state) { navigate('#/plan'); return; }
    const q = Core.buildQueue(state, chapters, today());
    if (!q.queue.length) { showToast('لا توجد آيات جديدة أو مراجعات مستحقة اليوم'); renderToday(); return; }
    session = { queue: q.queue, idx: 0, phase: 'test', revealed: false, hint: false, graded: 0, summary: { new: 0, reviews: 0, again: 0 } };
    enterCurrent();
    navigate('#/session');
  }

  function enterCurrent() {
    if (!session) return;
    const entry = session.queue[session.idx];
    if (!entry) return;
    session.phase = entry.kind === 'new' ? 'study' : 'test';
    session.revealed = false;
    session.hint = false;
  }

  // ===== الخطة =====
  function defaultForm() {
    const p = Core.PRESETS.juzAmma;
    return { preset: 'juzAmma', direction: p.direction, startSurah: p.startSurah, endSurah: p.endSurah, startAyah: 1, endAyah: 40, dailyNew: 5 };
  }

  function formFromPlan(plan) {
    const preset = Core.PRESETS[plan.id] ? plan.id : 'custom';
    const base = defaultForm();
    return {
      preset: preset,
      direction: plan.direction,
      startSurah: Number(plan.startSurah),
      endSurah: Number(plan.endSurah),
      startAyah: Number(plan.startAyah || 1),
      endAyah: Number(plan.endAyah || (chapterMap.get(Number(plan.endSurah)) || { count: 1 }).count),
      dailyNew: Number(plan.dailyNew) || 5
    };
  }

  function formToPlan() {
    if (planForm.preset !== 'custom') {
      const p = Object.assign({}, Core.PRESETS[planForm.preset]);
      p.dailyNew = Number(planForm.dailyNew);
      return p;
    }
    const p = {
      id: 'custom',
      title: 'خطة مخصصة',
      direction: planForm.direction,
      startSurah: Number(planForm.startSurah),
      endSurah: Number(planForm.endSurah),
      dailyNew: Number(planForm.dailyNew)
    };
    if (p.direction === 'forward') {
      p.startAyah = Number(planForm.startAyah);
      p.endAyah = Number(planForm.endAyah);
    }
    return p;
  }

  function sameRange(a, b) {
    if (!a || !b) return false;
    if (a.direction !== b.direction || Number(a.startSurah) !== Number(b.startSurah) || Number(a.endSurah) !== Number(b.endSurah)) return false;
    if (a.direction === 'forward') {
      const bc = chapterMap.get(Number(b.endSurah)) || { count: 1 };
      return Number(a.startAyah || 1) === Number(b.startAyah || 1) && Number(a.endAyah || bc.count) === Number(b.endAyah || bc.count);
    }
    return true;
  }

  function surahOptions(selected) {
    return chapters.map(function (c) {
      return '<option value="' + c.id + '"' + (Number(selected) === c.id ? ' selected' : '') + '>' +
        ar(c.id) + ' — ' + esc(c.name) + ' (' + ar(c.count) + ' ' + (c.count <= 10 ? 'آيات' : 'آية') + ')</option>';
    }).join('');
  }

  function ayahOptions(surahId, selected) {
    const c = chapterMap.get(Number(surahId)) || { count: 1 };
    let out = '';
    for (let i = 1; i <= c.count; i++) out += '<option value="' + i + '"' + (Number(selected) === i ? ' selected' : '') + '>' + ar(i) + '</option>';
    return out;
  }

  function renderPlan() {
    if (!planForm) planForm = state ? formFromPlan(state.plan) : defaultForm();
    const previewPlan = formToPlan();
    const err = Core.validatePlan(previewPlan, chapters);
    const count = err ? 0 : Core.sequenceCount(previewPlan, chapters);
    const days = err ? 0 : Core.estimateDays(count, planForm.dailyNew);
    const isCustom = planForm.preset === 'custom';
    const startChapter = chapterMap.get(Number(planForm.startSurah)) || { count: 1, name: '' };
    const endChapter = chapterMap.get(Number(planForm.endSurah)) || { count: 1, name: '' };
    const curStats = state ? Core.getStats(state, chapters, today()) : null;

    const presetIds = ['juzAmma', 'mulk', 'fatiha', 'full', 'custom'];
    const presetLabels = {
      custom: { title: 'خطة مخصصة', note: 'اختر السور والاتجاه بنفسك', icon: 'target' }
    };
    const presetCards = presetIds.map(function (id) {
      const p = id === 'custom' ? presetLabels.custom : Core.PRESETS[id];
      let meta;
      if (id === 'custom') meta = previewPlan && !err && planForm.preset === 'custom' ? ar(count) + ' آية' : 'حسب اختيارك';
      else {
        const c = Core.sequenceCount(Object.assign({}, Core.PRESETS[id], { dailyNew: 5 }), chapters);
        meta = ar(c) + ' آية';
      }
      return '<button type="button" class="preset-card" data-preset="' + id + '" aria-pressed="' + (planForm.preset === id) + '">' +
        '<span class="p-check">' + icon('check') + '</span>' +
        '<span class="p-ico">' + icon(p.icon || (id === 'full' ? 'book' : id === 'mulk' ? 'shield' : id === 'fatiha' ? 'book' : 'book')) + '</span>' +
        '<strong>' + esc(p.title) + '</strong>' +
        '<small>' + esc(p.note) + ' • ' + meta + '</small>' +
      '</button>';
    }).join('');

    let customHtml = '';
    if (isCustom) {
      const backward = planForm.direction === 'backward';
      customHtml =
        '<div class="custom-panel">' +
          '<div class="field" style="margin-bottom:16px">' +
            '<span class="field-label">اتجاه الحفظ</span>' +
            '<div class="segmented" role="group" aria-label="اتجاه الحفظ">' +
              '<button type="button" data-dir="backward" aria-pressed="' + backward + '">' + icon('arrow-left') + ' من جزء عمّ صعودًا</button>' +
              '<button type="button" data-dir="forward" aria-pressed="' + (!backward) + '">' + icon('arrow-right') + ' تقدمًا في المصحف</button>' +
            '</div>' +
            '<span class="field-hint">' + (backward ? 'نبدأ من سورة الناس ثم الفلق… وننتهي عند سورة النبأ.' : 'نسير بترتيب المصحف من سورة البداية إلى سورة النهاية.') + '</span>' +
          '</div>' +
          '<div class="field-row">' +
            '<div class="field"><label for="startSurah">سورة البداية</label><select id="startSurah">' + surahOptions(planForm.startSurah) + '</select></div>' +
            '<div class="field"><label for="endSurah">سورة النهاية</label><select id="endSurah">' + surahOptions(planForm.endSurah) + '</select></div>' +
          '</div>' +
          (backward ? '' :
            '<div class="field-row">' +
              '<div class="field"><label for="startAyah">من الآية</label><select id="startAyah">' + ayahOptions(planForm.startSurah, Math.min(planForm.startAyah, startChapter.count)) + '</select></div>' +
              '<div class="field"><label for="endAyah">إلى الآية</label><select id="endAyah">' + ayahOptions(planForm.endSurah, Math.min(planForm.endAyah, endChapter.count)) + '</select></div>' +
            '</div>') +
        '</div>';
    }

    const amountBtns = AMOUNTS.map(function (n) {
      return '<button type="button" class="amount-btn" data-amount="' + n + '" aria-pressed="' + (Number(planForm.dailyNew) === n) + '">' + ar(n) + ' <small>آية</small></button>';
    }).join('');

    const summaryHtml = err
      ? '<div class="form-error" role="alert">' + icon('info') + '<span>' + esc(err) + '</span></div>'
      : '<div class="plan-summary">' +
          '<div class="plan-estimate">' +
            '<span>' + icon('book') + ' <strong>' + ar(count) + '</strong> آية</span>' +
            '<span>' + icon('calendar') + ' نحو <strong>' + ar(days) + '</strong> يومًا</span>' +
            '<span>' + icon('target') + ' بمعدل <strong>' + ar(planForm.dailyNew) + '</strong> آيات يوميًا</span>' +
          '</div>' +
          '<button type="button" class="btn btn-primary btn-lg" id="savePlanBtn">' + (state ? 'احفظ الخطة' : 'ابدأ الخطة') + '</button>' +
        '</div>';

    appEl.innerHTML =
      '<div class="page-head">' +
        '<div class="eyebrow">خطتك</div>' +
        '<h1>اختر مسار حفظك</h1>' +
        '<p>حدّد ما تريد حفظه ومقدار وردك اليومي، وسنرتّب لك الآيات والمراجعات تلقائيًا. يمكنك تغيير الخطة لاحقًا.</p>' +
      '</div>' +
      (state && curStats && curStats.introduced > 0 ?
        '<div class="current-plan-bar">' +
          '<div class="cp-info">' +
            '<span class="cp-ico">' + icon('book') + '</span>' +
            '<div><strong>خطتك الحالية: ' + esc(planTitle(state.plan)) + '</strong>' +
            '<small>حفظت ' + ar(curStats.introduced) + ' من ' + ar(curStats.total) + ' آية • ' + esc(planDesc(state.plan)) + '</small></div>' +
          '</div>' +
          '<a class="btn btn-soft btn-sm" href="#/today">' + icon('home') + ' العودة إلى وردي</a>' +
        '</div>' : '') +
      '<div class="plan-layout">' +
        '<section class="card form-card">' +
          '<h2>١. ما الذي تريد حفظه؟</h2>' +
          '<p class="sub">اختر جزءًا كاملًا أو سورة أو نطاقًا مخصصًا.</p>' +
          '<div class="preset-grid" role="group" aria-label="اختر نطاق الحفظ">' + presetCards + '</div>' +
          customHtml +
          '<h2>٢. كم آية جديدة تحفظ يوميًا؟</h2>' +
          '<p class="sub">ابدأ بمقدار تستطيع الالتزام به، ثم زده تدريجيًا إن أردت. المراجعات تُضاف تلقائيًا.</p>' +
          '<div class="amount-row" role="group" aria-label="عدد الآيات اليومية">' + amountBtns + '</div>' +
          summaryHtml +
        '</section>' +
      '</div>';

    // ربط الأحداث
    $all('[data-preset]', appEl).forEach(function (btn) {
      btn.addEventListener('click', function () {
        const id = btn.getAttribute('data-preset');
        planForm.preset = id;
        if (id !== 'custom') {
          const p = Core.PRESETS[id];
          planForm.direction = p.direction;
          planForm.startSurah = p.startSurah;
          planForm.endSurah = p.endSurah;
          planForm.startAyah = p.startAyah || 1;
          planForm.endAyah = p.endAyah || (chapterMap.get(Number(p.endSurah)) || { count: 1 }).count;
        } else if (planForm.direction === 'backward' && planForm.startSurah < planForm.endSurah) {
          planForm.startSurah = planForm.endSurah;
        } else if (planForm.direction === 'forward' && planForm.startSurah > planForm.endSurah) {
          const tmp = planForm.startSurah; planForm.startSurah = planForm.endSurah; planForm.endSurah = tmp;
        }
        renderPlan();
      });
    });
    $all('[data-dir]', appEl).forEach(function (btn) {
      btn.addEventListener('click', function () {
        const dir = btn.getAttribute('data-dir');
        planForm.direction = dir;
        if (dir === 'backward' && Number(planForm.startSurah) < Number(planForm.endSurah)) {
          planForm.startSurah = 114; planForm.endSurah = 78;
        } else if (dir === 'forward' && Number(planForm.startSurah) > Number(planForm.endSurah)) {
          planForm.startSurah = 1; planForm.endSurah = 114;
        }
        if (dir === 'forward') {
          planForm.startAyah = Math.min(Number(planForm.startAyah) || 1, (chapterMap.get(Number(planForm.startSurah)) || { count: 1 }).count);
          planForm.endAyah = Math.min(Number(planForm.endAyah) || 1, (chapterMap.get(Number(planForm.endSurah)) || { count: 1 }).count);
        }
        renderPlan();
      });
    });
    const bindSelect = function (id, key, isAyah) {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('change', function () {
        planForm[key] = Number(el.value);
        if (key === 'startSurah') {
          const c = chapterMap.get(Number(el.value));
          if (c && Number(planForm.startAyah) > c.count) planForm.startAyah = 1;
        }
        if (key === 'endSurah') {
          const c = chapterMap.get(Number(el.value));
          if (c && Number(planForm.endAyah) > c.count) planForm.endAyah = c.count;
        }
        renderPlan();
      });
    };
    bindSelect('startSurah', 'startSurah');
    bindSelect('endSurah', 'endSurah');
    bindSelect('startAyah', 'startAyah');
    bindSelect('endAyah', 'endAyah');
    $all('[data-amount]', appEl).forEach(function (btn) {
      btn.addEventListener('click', function () {
        planForm.dailyNew = Number(btn.getAttribute('data-amount'));
        renderPlan();
      });
    });
    const saveBtn = document.getElementById('savePlanBtn');
    if (saveBtn) saveBtn.addEventListener('click', function () { savePlan(previewPlan, err); });
  }

  function savePlan(plan, err) {
    if (err) { showToast(err); return; }
    // تأكد أن الخطة صالحة قبل الحفظ
    const check = Core.validatePlan(plan, chapters);
    if (check) { showToast(check); return; }
    plan.title = plan.id === 'custom' ? 'خطة مخصصة' : Core.PRESETS[plan.id].title;

    if (state) {
      const stats = Core.getStats(state, chapters, today());
      if (sameRange(plan, state.plan)) {
        const changed = Number(plan.dailyNew) !== Number(state.plan.dailyNew);
        state.plan.dailyNew = Number(plan.dailyNew);
        state.plan.title = plan.title;
        state.plan.id = plan.id;
        saveState();
        showToast(changed ? 'تم تحديث وردك اليومي' : 'الخطة كما هي');
        navigate('#/today');
        return;
      }
      const applyNew = function () {
        state = Core.createState(plan);
        saveState();
        session = null;
        planForm = null;
        navigate('#/today');
        showToast('جاهزة! وردك الجديد يبدأ اليوم');
      };
      if (stats.introduced === 0) { applyNew(); return; }
      openModal({
        title: 'تغيير خطة الحفظ؟',
        body: '<p>لديك <strong>' + ar(stats.introduced) + ' آية</strong> محفوظة في خطتك الحالية.</p>' +
              '<p>اعتماد خطة جديدة سيبدأ التقدم من الصفر، وسيُستبدل جدول مراجعاتك الحالي. لا يمكن التراجع عن هذا الإجراء.</p>',
        actions: [
          { label: 'أبقِ خطتي الحالية', cls: 'btn-outline', onClick: function () {} },
          { label: 'ابدأ الخطة الجديدة', cls: 'btn-danger', icon: 'refresh', onClick: applyNew }
        ]
      });
      return;
    }
    state = Core.createState(plan);
    saveState();
    planForm = null;
    navigate('#/today');
    showToast('جاهزة! وردك يبدأ اليوم');
  }

  // ===== الجلسة =====
  function renderSession() {
    if (!state || !session || !session.queue.length) { navigate('#/today'); return; }
    if (session.idx >= session.queue.length) { renderComplete(); return; }
    const entry = session.queue[session.idx];
    const chapter = chapterMap.get(entry.s);
    const text = ayahText(entry.s, entry.a);
    const isNew = entry.kind === 'new';
    const revealed = session.phase === 'study' || session.revealed;
    const total = session.queue.length;
    const done = session.idx;
    const pct = total ? Math.round((done / total) * 100) : 0;

    let stageHtml = '';
    let actionsHtml = '';

    if (session.phase === 'study') {
      stageHtml =
        '<p class="ayah-text" id="ayahText">' + esc(text) + '</p>' +
        '<p class="ayah-caption"><strong>آية جديدة</strong> — اقرأها بتأنٍّ، وردّدها مرتين أو ثلاثًا، ثم اختبر حفظك.</p>';
      actionsHtml =
        '<div class="reveal-actions">' +
          '<button type="button" class="btn btn-primary btn-lg" id="testNewBtn">' + icon('eye-off') + ' اختبرني فيها</button>' +
        '</div>';
    } else if (!session.revealed) {
      const firstWord = text.split(/\s+/)[0];
      stageHtml =
        '<div class="veil">' +
          '<span class="veil-ico">' + icon(isNew ? 'eye-off' : 'refresh') + '</span>' +
          '<p>' + (isNew ? 'هل ضبطتها من حفظك؟' : 'اقرأ الآية من حفظك ثم أظهرها للمقارنة') + '</p>' +
          '<small>سورة ' + esc(chapter ? chapter.name : '') + ' • الآية ' + ar(entry.a) + '</small>' +
          (session.hint ? '<span class="hint-word"><small>أول كلمة</small> ' + esc(firstWord) + '</span>' : '') +
          '<div class="reveal-row">' +
            '<button type="button" class="btn btn-primary" id="revealBtn">' + icon('eye') + ' أظهر الآية</button>' +
            (session.hint ? '' : '<button type="button" class="btn btn-ghost" id="hintBtn">' + icon('info') + ' تلميح: أول كلمة</button>') +
          '</div>' +
        '</div>';
      actionsHtml = '';
    } else {
      stageHtml =
        '<p class="ayah-text" id="ayahText">' + esc(text) + '</p>' +
        '<p class="ayah-caption">قارن ما قرأته بما حفظت، ثم اختر تقييمك بصدق.</p>';
      const prevItem = state.items[entry.key] || null;
      const labels = {
        again: { title: 'لم أتذكر', icon: 'refresh', cls: 'again' },
        hard: { title: 'صعبة', icon: 'minus', cls: 'hard' },
        good: { title: 'جيدة', icon: 'check', cls: 'good' },
        easy: { title: 'متينة', icon: 'flame', cls: 'easy' }
      };
      const gradeBtns = Core.GRADES.map(function (g, i) {
        const days = Core.previewInterval(prevItem, g, isNew);
        return '<button type="button" class="grade-btn ' + labels[g].cls + '" data-grade="' + g + '" aria-keyshortcuts="' + (i + 1) + '">' +
          '<span class="g-ico">' + icon(labels[g].icon) + '</span>' +
          '<span>' + labels[g].title + '</span>' +
          '<small>' + intervalLabel(days) + '</small>' +
          '<kbd>' + ar(i + 1) + '</kbd>' +
        '</button>';
      }).join('');
      actionsHtml =
        '<div class="ayah-actions">' +
          '<p class="grade-title">كيف كان حفظك لهذه الآية؟</p>' +
          '<div class="grade-grid">' + gradeBtns + '</div>' +
          '<p class="grade-hint">موعد المراجعة القادم يظهر تحت كل اختيار، ويمكنك أيضًا الضغط على <strong>' + ar(1) + '–' + ar(4) + '</strong>.</p>' +
        '</div>';
    }

    appEl.innerHTML =
      '<div class="session" aria-labelledby="sessionHeading">' +
        '<h1 id="sessionHeading" class="sr-only" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">ورد اليوم</h1>' +
        '<div class="session-top">' +
          '<span class="session-title">' + icon('book') + ' ورد اليوم' + (isNew ? ' • حفظ جديد' : ' • مراجعة') + '</span>' +
          '<div class="session-tools">' +
            '<span class="size-label">حجم الخط</span>' +
            '<button type="button" class="icon-btn" id="fontMinus" aria-label="تصغير خط الآية" style="width:34px;height:34px;border-radius:10px"' + (fontSize <= 26 ? ' disabled' : '') + '>' + icon('minus') + '</button>' +
            '<button type="button" class="icon-btn" id="fontPlus" aria-label="تكبير خط الآية" style="width:34px;height:34px;border-radius:10px"' + (fontSize >= 48 ? ' disabled' : '') + '>' + icon('plus') + '</button>' +
            '<button type="button" class="btn btn-ghost btn-sm exit-btn" id="exitSessionBtn">إنهاء الجلسة</button>' +
          '</div>' +
        '</div>' +
        '<div class="session-progress-row"><span class="sp-count">الآية ' + ar(done + 1) + ' من ' + ar(total) + '</span><span>' + (isNew ? 'آية جديدة' : 'مراجعة') + '</span></div>' +
        '<div class="session-progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + total + '" aria-valuenow="' + done + '" aria-label="تقدم الجلسة"><i style="width:' + pct + '%"></i></div>' +
        '<article class="ayah-card" aria-live="polite">' +
          '<div class="ayah-head">' +
            '<span class="surah-pill">' + esc(chapter ? chapter.name : '') + ' <span class="ayah-index">الآية ' + ar(entry.a) + '</span></span>' +
            '<span class="kind-badge ' + (isNew ? 'new' : 'review') + '">' + icon(isNew ? 'book' : 'refresh') + (isNew ? 'جديدة' : 'مراجعة') + '</span>' +
          '</div>' +
          '<div class="ayah-stage">' + stageHtml + '</div>' +
          (actionsHtml ? actionsHtml : '') +
        '</article>' +
        '<div class="session-note"><span>' + icon('shield') + ' تقدمك يُحفظ تلقائيًا على جهازك بعد كل آية</span></div>' +
      '</div>';

    applyFontSize();
    bindSessionEvents(entry);
  }

  function bindSessionEvents(entry) {
    const exitBtn = document.getElementById('exitSessionBtn');
    if (exitBtn) exitBtn.addEventListener('click', function () {
      const had = session && session.graded > 0;
      navigate('#/today');
      if (had) showToast('حفظنا ما أنجزته، ويمكنك إكمال وردك متى شئت');
    });
    const minus = document.getElementById('fontMinus');
    const plus = document.getElementById('fontPlus');
    if (minus) minus.addEventListener('click', function () {
      fontSize = Math.max(26, fontSize - 2);
      try { localStorage.setItem(FONT_KEY, String(fontSize)); } catch (e) {}
      renderSession();
    });
    if (plus) plus.addEventListener('click', function () {
      fontSize = Math.min(48, fontSize + 2);
      try { localStorage.setItem(FONT_KEY, String(fontSize)); } catch (e) {}
      renderSession();
    });
    const testBtn = document.getElementById('testNewBtn');
    if (testBtn) testBtn.addEventListener('click', function () {
      session.phase = 'test'; session.revealed = false; session.hint = false;
      renderSession();
    });
    const revealBtn = document.getElementById('revealBtn');
    if (revealBtn) revealBtn.addEventListener('click', function () {
      session.revealed = true; session.hint = false;
      renderSession();
      requestAnimationFrame(function () {
        const actions = $('.ayah-actions', appEl);
        if (actions && actions.scrollIntoView) actions.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    });
    const hintBtn = document.getElementById('hintBtn');
    if (hintBtn) hintBtn.addEventListener('click', function () {
      session.hint = true; renderSession();
    });
    $all('[data-grade]', appEl).forEach(function (btn) {
      btn.addEventListener('click', function () { gradeCurrent(btn.getAttribute('data-grade')); });
    });
  }

  function gradeCurrent(grade) {
    if (!session || session.idx >= session.queue.length) return;
    const entry = session.queue[session.idx];
    if (!entry || !session.revealed) return;
    if (Core.GRADES.indexOf(grade) === -1) return;
    let res;
    try { res = Core.gradeItem(state, chapters, entry.key, entry.kind, grade, today()); }
    catch (e) { showToast('تعذّر تسجيل النتيجة'); return; }
    saveState();
    session.graded++;
    if (entry.kind === 'new') session.summary.new++;
    else session.summary.reviews++;
    if (grade === 'again') session.summary.again++;
    session.idx++;
    if (session.idx < session.queue.length) enterCurrent();
    updateChrome();
    renderSession();
    window.scrollTo(0, 0);
    if (session.idx >= session.queue.length) showToast('أتممت ورد اليوم');
    else if (grade === 'again') showToast('لا بأس، سنعيدها عليك قريبًا');
  }

  function renderComplete() {
    const s = session.summary;
    const stats = Core.getStats(state, chapters, today());
    const n = stats.streak;
    let word = 'يومًا';
    if (n === 1) word = 'يوم';
    else if (n === 2) word = 'يومان';
    else if (n <= 10) word = 'أيام';
    appEl.innerHTML =
      '<div class="card session session-complete">' +
        '<div class="complete-mark">' + icon('check') + '</div>' +
        '<h1>أتممت ورد اليوم</h1>' +
        '<p>بارك الله في حفظك. راجع غدًا ما تستحق مراجعته، وعد لوردك الجديد بنية صادقة.</p>' +
        '<div class="complete-stats">' +
          '<div class="complete-stat"><strong>' + ar(s.new) + '</strong><small>آية جديدة</small></div>' +
          '<div class="complete-stat"><strong>' + ar(s.reviews) + '</strong><small>مراجعة</small></div>' +
          '<div class="complete-stat"><strong>' + ar(stats.streak) + '</strong><small>' + word + ' متتالية</small></div>' +
        '</div>' +
        '<div class="complete-actions">' +
          '<button type="button" class="btn btn-primary btn-lg" id="completeHome">' + icon('home') + ' العودة إلى وردي</button>' +
          '<button type="button" class="btn btn-outline btn-lg" id="completeProgress">' + icon('chart') + ' عرض تقدمي</button>' +
        '</div>' +
      '</div>';
    const home = document.getElementById('completeHome');
    const prog = document.getElementById('completeProgress');
    if (home) home.addEventListener('click', function () { navigate('#/today'); });
    if (prog) prog.addEventListener('click', function () { navigate('#/progress'); });
  }

  // ===== التقدم =====
  function renderProgress() {
    if (!state) {
      appEl.innerHTML =
        '<div class="page-head"><div class="eyebrow">تقدمك</div><h1>خطواتك في الحفظ</h1><p>هنا يظهر ما حفظته، ومواعيد مراجعاتك، ونشاطك اليومي بعد أن تبدأ خطتك.</p></div>' +
        '<div class="card empty-box" style="padding:38px 20px">' +
          '<p style="margin:0 0 14px">لم تبدأ رحلتك بعد. اختر خطة تناسبك وسنُظهر لك تقدمك هنا.</p>' +
          '<a class="btn btn-primary" href="#/plan">' + icon('book') + ' ابدأ خطتك</a>' +
        '</div>';
      return;
    }
    const day = today();
    const stats = Core.getStats(state, chapters, day);
    const seq = Core.buildSequence(state.plan, chapters);
    const seqByKey = new Map(seq.map(function (e) { return [e.key, e]; }));

    const recent = Core.recentDays(state, day, 14);
    const max = Math.max(1, ...recent.map(function (d) { return d.total; }));
    let barsHtml = '', labelsHtml = '';
    recent.forEach(function (d) {
      const dt = Core.parseDay(d.day);
      const label = LONG_DAYS[dt.getDay()] + ' ' + dayMonth(d.day);
      const title = label + ': ' + ar(d.new) + ' جديدة، ' + ar(d.reviews) + ' مراجعة';
      const hNew = d.new > 0 ? Math.max(4, Math.round((d.new / max) * 100)) : 0;
      const hRev = d.reviews > 0 ? Math.max(4, Math.round((d.reviews / max) * 100)) : 0;
      if (d.total === 0) {
        barsHtml += '<div class="bar-col empty" title="' + title + '" aria-label="' + title + '"><span class="bar-empty"></span></div>';
      } else {
        barsHtml += '<div class="bar-col" title="' + title + '" aria-label="' + title + '">' +
          '<span class="bar-num">' + ar(d.total) + '</span>' +
          '<span class="bar-stack">' +
            (hRev ? '<i class="b-rev" style="height:' + hRev + '%"></i>' : '') +
            (hNew ? '<i class="b-new" style="height:' + hNew + '%"></i>' : '') +
          '</span></div>';
      }
      labelsHtml += '<span>' + ar(Number(d.day.slice(8))) + '</span>';
    });
    const sum14 = recent.reduce(function (a, d) { return a + d.total; }, 0);

    const C = 2 * Math.PI * 52;
    const offset = C * (1 - stats.percent / 100);
    const remainingDays = stats.remaining > 0 ? Core.estimateDays(stats.remaining, state.plan.dailyNew) : 0;

    // قائمة المحفوظات مرتبة بالأحدث
    const items = Object.keys(state.items).map(function (k) {
      const it = state.items[k];
      const se = seqByKey.get(k);
      if (!se) return null;
      return { key: k, s: se.s, a: se.a, item: it };
    }).filter(Boolean).sort(function (x, y) {
      if (x.item.introducedOn !== y.item.introducedOn) return x.item.introducedOn < y.item.introducedOn ? 1 : -1;
      return x.key < y.key ? -1 : x.key > y.key ? 1 : 0;
    });
    let listHtml;
    if (!items.length) {
      listHtml = '<div class="empty-box">لم تحفظ أول آية بعد. ابدأ ورد اليوم وستظهر محفوظاتك هنا.</div>';
    } else {
      listHtml = '<div class="mem-list list-scroll">' + items.map(function (x) {
        const it = x.item;
        const isDue = it.due <= day;
        let cls, label;
        if (isDue) { cls = 'due'; label = 'مستحقة اليوم'; }
        else if (it.interval >= 21) { cls = 'strong'; label = 'متقن'; }
        else { cls = 'learning'; label = 'قيد التثبيت'; }
        const text = ayahText(x.s, x.a);
        const span = Core.diffDays(day, it.due);
        let dueTxt;
        if (isDue) dueTxt = 'موعدها: ' + (it.due === day ? 'اليوم' : dayMonth(it.due));
        else if (span === 1) dueTxt = 'غدًا';
        else if (span === 2) dueTxt = 'بعد يومين';
        else if (span <= 10) dueTxt = 'بعد ' + ar(span) + ' أيام';
        else dueTxt = 'المراجعة ' + dayMonth(it.due);
        return '<div class="mem-item">' +
          '<div class="mem-ref"><strong>' + esc(surahLabel(x.s)) + '</strong><small>الآية ' + ar(x.a) + ' • ' + dueTxt + '</small></div>' +
          '<div class="mem-text" title="' + esc(text) + '">' + esc(text) + '</div>' +
          '<div class="mem-status"><span class="status-dot ' + cls + '">' + label + '</span></div>' +
        '</div>';
      }).join('') + '</div>';
    }

    appEl.innerHTML =
      '<div class="page-head">' +
        '<div class="eyebrow">تقدمك</div>' +
        '<h1>خطواتك في الحفظ</h1>' +
        '<p>نظرة هادئة على ما حفظته، وما يستحق مراجعة اليوم، ونشاطك خلال الأسبوعين الماضيين.</p>' +
      '</div>' +
      '<div class="stat-grid">' +
        '<div class="stat-card"><div class="sc-top"><span>محفوظك</span><span class="sc-ico">' + icon('book') + '</span></div><strong>' + ar(stats.introduced) + '</strong><small>من أصل ' + ar(stats.total) + ' آية في خطتك</small></div>' +
        '<div class="stat-card"><div class="sc-top"><span>المتقن</span><span class="sc-ico gold">' + icon('shield') + '</span></div><strong>' + ar(stats.strong) + '</strong><small>آيات ثبتت وتباعدت مراجعتها</small></div>' +
        '<div class="stat-card"><div class="sc-top"><span>مستحق اليوم</span><span class="sc-ico gold">' + icon('refresh') + '</span></div><strong>' + ar(stats.due) + '</strong><small>آيات تحتاج مراجعة الآن</small></div>' +
        '<div class="stat-card"><div class="sc-top"><span>أيام متتالية</span><span class="sc-ico">' + icon('flame') + '</span></div><strong>' + ar(stats.streak) + '</strong><small>يومًا من الورد المتواصل</small></div>' +
      '</div>' +
      '<div class="progress-grid">' +
        '<section class="card chart-card">' +
          '<h2>نشاطك في آخر ١٤ يومًا</h2>' +
          '<p class="sub">الآيات الجديدة والمراجعات التي أنجزتها كل يوم.</p>' +
          '<div class="chart-legend"><span><i class="lg-new"></i> آيات جديدة</span><span><i class="lg-rev"></i> مراجعات</span></div>' +
          '<div class="bars-wrap">' +
            '<div class="bars-grid" role="img" aria-label="رسم أعمدة لنشاط آخر ١٤ يومًا، المجموع ' + ar(sum14) + ' مراجعة">' + barsHtml + '</div>' +
            '<div class="bar-labels" aria-hidden="true">' + labelsHtml + '</div>' +
          '</div>' +
          '<p class="chart-foot">' + icon('chart') + ' إجمالي آخر ١٤ يومًا: ' + ar(sum14) + ' مراجعة وحفظة جديدة' + (sum14 === 0 ? ' — ابدأ اليوم لتظهر أول نقطة.' : '.') + '</p>' +
        '</section>' +
        '<section class="card plan-progress-card">' +
          '<h2>خطتك</h2>' +
          '<p class="sub">' + esc(planTitle(state.plan)) + ' • ' + esc(planDesc(state.plan)) + '</p>' +
          '<div class="big-progress">' +
            '<div class="ring-wrap" role="img" aria-label="أنجزت ' + ar(stats.percent) + ' بالمئة من خطتك">' +
              '<svg viewBox="0 0 126 126" aria-hidden="true"><circle class="ring-bg" cx="63" cy="63" r="52"/><circle class="ring-fg" cx="63" cy="63" r="52" stroke-dasharray="' + C.toFixed(1) + '" stroke-dashoffset="' + offset.toFixed(1) + '"/></svg>' +
              '<div class="ring-label"><strong>' + ar(stats.percent) + '٪</strong><small>من الخطة</small></div>' +
            '</div>' +
            '<div class="big-progress-info">' +
              '<p>حفظت <strong>' + ar(stats.introduced) + '</strong> من <strong>' + ar(stats.total) + '</strong> آية في خطة «' + esc(planTitle(state.plan)) + '».</p>' +
              '<div class="kv-row">' +
                '<span>المتبقي: <b>' + ar(stats.remaining) + ' آية</b></span>' +
                '<span>المتقن: <b>' + ar(stats.strong) + ' آية</b></span>' +
                (stats.remaining > 0 ? '<span>بمعدلك الحالي: <b>' + ar(remainingDays) + ' يومًا</b></span>' : '<span>أتممت الخطة، واصل المراجعة</span>') +
              '</div>' +
              '<a class="btn btn-soft btn-sm" href="#/plan" style="align-self:flex-start">' + icon('refresh') + ' تعديل الخطة</a>' +
            '</div>' +
          '</div>' +
        '</section>' +
      '</div>' +
      '<section class="card list-card">' +
        '<h2>محفوظاتي</h2>' +
        '<p class="sub">' + (items.length ? 'أحدث ما حفظته أولًا، مع حالة التثبيت وموعد المراجعة.' : 'ستظهر هنا الآيات التي تحفظها.') + '</p>' +
        listHtml +
      '</section>' +
      '<section class="card data-card">' +
        '<h2>بياناتك</h2>' +
        '<div class="data-grid">' +
          '<div>' +
            '<p class="sub" style="margin-bottom:10px">خذ نسخة احتياطية من تقدمك وخطتك، أو انقلها إلى جهاز آخر.</p>' +
            '<div class="privacy-note">' + icon('shield') + '<span>كل شيء محفوظ في متصفح هذا الجهاز فقط. لا نرسل أي بيانات إلى خادم، ولا تحتاج إلى حساب.</span></div>' +
            '<div class="data-actions">' +
              '<button type="button" class="btn btn-outline btn-sm" id="exportBtn">' + icon('download') + ' تصدير نسخة احتياطية</button>' +
              '<button type="button" class="btn btn-outline btn-sm" id="importBtn">' + icon('upload') + ' استيراد نسخة</button>' +
              '<input type="file" id="importFile" accept="application/json,.json" hidden>' +
            '</div>' +
          '</div>' +
          '<div class="danger-zone" style="border-top:0;padding-top:0;margin-top:0">' +
            '<h3>بدء صفحة جديدة</h3>' +
            '<p>حذف تقدم الحفظ في خطتك الحالية والبدء من جديد. تبقى خطتك كما اخترتها.</p>' +
            '<button type="button" class="btn btn-danger-soft btn-sm" id="resetBtn"' + (stats.introduced === 0 ? ' disabled' : '') + '>' + icon('trash') + ' حذف التقدم</button>' +
          '</div>' +
        '</div>' +
      '</section>';

    const exportBtn = document.getElementById('exportBtn');
    const importBtn = document.getElementById('importBtn');
    const importFile = document.getElementById('importFile');
    const resetBtn = document.getElementById('resetBtn');
    if (exportBtn) exportBtn.addEventListener('click', exportBackup);
    if (importBtn && importFile) importBtn.addEventListener('click', function () { importFile.click(); });
    if (importFile) importFile.addEventListener('change', function () {
      const file = importFile.files && importFile.files[0];
      importFile.value = '';
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () { handleImportText(String(reader.result || '')); };
      reader.onerror = function () { showToast('تعذّر قراءة الملف'); };
      reader.readAsText(file);
    });
    if (resetBtn) resetBtn.addEventListener('click', confirmReset);
  }

  function exportBackup() {
    if (!state) return;
    try {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ratil-backup-' + today() + '.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      showToast('تم تجهيز النسخة الاحتياطية وتنزيلها');
    } catch (e) { showToast('تعذّر تصدير النسخة الاحتياطية'); }
  }

  function handleImportText(text) {
    let raw;
    try { raw = JSON.parse(text); }
    catch (e) { showToast('تعذّر الاستيراد: الملف ليس JSON صالحًا', 3600); return; }
    const res = Core.validateState(raw, chapters);
    if (!res.ok) { showToast('تعذّر الاستيراد: ' + res.error, 4200); return; }
    pendingImport = res.state;
    openModal({
      title: 'استيراد نسخة احتياطية؟',
      body: '<p>النسخة سليمة وتحتوي خطة <strong>' + esc(planTitle(res.state.plan)) + '</strong> مع <strong>' + ar(Object.keys(res.state.items).length) + ' آية</strong>.</p>' +
            '<p>سيستبدل الاستيراد خطتك وتقدمك الحاليين. هل تريد المتابعة؟</p>',
      actions: [
        { label: 'إلغاء', cls: 'btn-outline', onClick: function () { pendingImport = null; } },
        { label: 'استيراد النسخة', cls: 'btn-primary', icon: 'upload', onClick: function () {
          if (!pendingImport) return;
          state = pendingImport;
          pendingImport = null;
          saveState();
          session = null;
          planForm = null;
          render();
          window.scrollTo(0, 0);
          showToast('تم استيراد النسخة الاحتياطية بنجاح');
        } }
      ]
    });
  }

  function confirmReset() {
    const stats = Core.getStats(state, chapters, today());
    if (!stats.introduced) return;
    openModal({
      title: 'حذف تقدّم الحفظ؟',
      body: '<p>سيُحذف تقدمك في <strong>' + ar(stats.introduced) + ' آية</strong> مع سجل المراجعات، وتبدأ خطتك «' + esc(planTitle(state.plan)) + '» من جديد.</p>' +
            '<p>يبقى اختيار الخطة كما هو. لا يمكن التراجع عن الحذف، ويمكنك تصدير نسخة احتياطية أولًا.</p>',
      actions: [
        { label: 'إلغاء', cls: 'btn-outline', onClick: function () {} },
        { label: 'حذف التقدم', cls: 'btn-danger', icon: 'trash', onClick: function () {
          const plan = Object.assign({}, state.plan);
          const created = state.createdAt;
          state = Core.createState(plan, created);
          saveState();
          session = null;
          planForm = null;
          render();
          window.scrollTo(0, 0);
          showToast('تم حذف التقدم، وخطتك جاهزة من جديد');
        } }
      ]
    });
  }

  // ===== الإقلاع =====
  function init() {
    initTheme();
    applyFontSize();
    window.addEventListener('hashchange', onRoute);
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () {});
      });
    }
    if (!location.hash) {
      try { history.replaceState(null, '', '#/today'); } catch (e) {}
    }
    onRoute();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
