/* رتّل — منطق الخطة والمراجعة المتباعدة (يعمل في المتصفح وفي Node للاختبار) */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.RatilCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = 1;
  const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  const GRADES = ['again', 'hard', 'good', 'easy'];

  const PRESETS = {
    juzAmma: {
      id: 'juzAmma', title: 'جزء عمّ', note: 'من سورة الناس صعودًا إلى النبأ',
      direction: 'backward', startSurah: 114, endSurah: 78, dailyNew: 5
    },
    mulk: {
      id: 'mulk', title: 'سورة الملك', note: 'ثلاثون آية تحفظك وتشفع لك',
      direction: 'forward', startSurah: 67, endSurah: 67, startAyah: 1, endAyah: 30, dailyNew: 5
    },
    fatiha: {
      id: 'fatiha', title: 'سورة الفاتحة', note: 'بداية هادئة لسبع آيات',
      direction: 'forward', startSurah: 1, endSurah: 1, startAyah: 1, endAyah: 7, dailyNew: 5
    },
    full: {
      id: 'full', title: 'المصحف كاملًا', note: 'من الفاتحة إلى الناس',
      direction: 'forward', startSurah: 1, endSurah: 114, startAyah: 1, endAyah: 6, dailyNew: 5
    }
  };

  function chaptersById(chapters) {
    const map = new Map();
    for (const c of chapters || []) map.set(Number(c.id), c);
    return map;
  }

  function pad2(n) { return String(n).padStart(2, '0'); }

  function dayKey(date) {
    const d = date instanceof Date ? date : new Date(date);
    if (isNaN(d.getTime())) throw new Error('تاريخ غير صالح');
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function parseDay(key) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
    if (!m) return null;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0, 0);
    return d;
  }

  function addDays(key, days) {
    const d = parseDay(key);
    if (!d) throw new Error('يوم غير صالح: ' + key);
    d.setDate(d.getDate() + Number(days || 0));
    return dayKey(d);
  }

  function diffDays(a, b) {
    const da = parseDay(a), db = parseDay(b);
    if (!da || !db) return 0;
    return Math.round((db.getTime() - da.getTime()) / 86400000);
  }

  function toAr(n) {
    return String(n).replace(/\d/g, function (d) { return AR_DIGITS[Number(d)]; });
  }

  function formatAr(n) {
    return toAr(Number(n || 0).toLocaleString('en-US').replace(/,/g, '٬'));
  }

  function validatePlan(plan, chapters) {
    if (!plan || typeof plan !== 'object') return 'الخطة غير مكتملة';
    const dir = plan.direction;
    if (dir !== 'forward' && dir !== 'backward') return 'اتجاه الخطة غير صالح';
    const start = Number(plan.startSurah), end = Number(plan.endSurah);
    if (!Number.isInteger(start) || !Number.isInteger(end)) return 'اختر السور بشكل صحيح';
    const byId = chaptersById(chapters);
    if (!byId.has(start) || !byId.has(end)) return 'السورة غير موجودة في المصحف';
    if (dir === 'forward' && start > end) return 'سورة البداية يجب أن تسبق سورة النهاية';
    if (dir === 'backward' && start < end) return 'في الاتجاه الصعودي اختر سورة بداية أعلى من سورة النهاية';
    const daily = Number(plan.dailyNew);
    if (!Number.isInteger(daily) || daily < 1 || daily > 100) return 'عدد الآيات اليومية يجب أن يكون بين ١ و١٠٠';
    if (dir === 'forward') {
      const sa = Number(plan.startAyah || 1), ea = Number(plan.endAyah || byId.get(end).count);
      const maxStart = byId.get(start).count, maxEnd = byId.get(end).count;
      if (!Number.isInteger(sa) || sa < 1 || sa > maxStart) return 'رقم آية البداية غير صالح';
      if (!Number.isInteger(ea) || ea < 1 || ea > maxEnd) return 'رقم آية النهاية غير صالح';
      if (start === end && sa > ea) return 'آية البداية يجب أن تسبق آية النهاية';
    }
    return '';
  }

  /** يبني قائمة الآيات بالترتيب المطلوب في الخطة */
  function buildSequence(plan, chapters) {
    const err = validatePlan(plan, chapters);
    if (err) throw new Error(err);
    const byId = chaptersById(chapters);
    const out = [];
    const pushSurah = function (s, from, to) {
      for (let a = from; a <= to; a++) out.push({ s: s, a: a, key: s + ':' + a });
    };
    if (plan.direction === 'forward') {
      const start = Number(plan.startSurah), end = Number(plan.endSurah);
      for (let s = start; s <= end; s++) {
        const c = byId.get(s);
        const from = s === start ? Number(plan.startAyah || 1) : 1;
        const to = s === end ? Number(plan.endAyah || c.count) : c.count;
        pushSurah(s, from, to);
      }
    } else {
      const start = Number(plan.startSurah), end = Number(plan.endSurah);
      for (let s = start; s >= end; s--) {
        const c = byId.get(s);
        pushSurah(s, 1, c.count);
      }
    }
    return out;
  }

  function sequenceCount(plan, chapters) {
    try { return buildSequence(plan, chapters).length; } catch (e) { return 0; }
  }

  function estimateDays(total, dailyNew) {
    const d = Math.max(1, Number(dailyNew) || 1);
    return Math.ceil(total / d);
  }

  function makePlan(presetId, chapters, overrides) {
    const base = PRESETS[presetId] ? Object.assign({}, PRESETS[presetId]) : Object.assign({}, PRESETS.juzAmma);
    const plan = Object.assign({}, base, overrides || {});
    plan.id = plan.id || presetId || 'custom';
    if (plan.direction === 'forward') {
      const byId = chaptersById(chapters);
      const end = byId.get(Number(plan.endSurah));
      if (plan.startAyah == null) plan.startAyah = 1;
      if (plan.endAyah == null) plan.endAyah = end ? end.count : 1;
    } else {
      delete plan.startAyah;
      delete plan.endAyah;
    }
    plan.dailyNew = Math.max(1, Number(plan.dailyNew) || 5);
    const err = validatePlan(plan, chapters);
    if (err) throw new Error(err);
    return plan;
  }

  function createState(plan, nowIso) {
    return {
      version: VERSION,
      createdAt: nowIso || new Date().toISOString(),
      plan: Object.assign({}, plan),
      cursor: 0,
      items: {},
      daily: {}
    };
  }

  function newIntroducedOn(state, day) {
    let n = 0;
    for (const k in state.items) {
      if (Object.prototype.hasOwnProperty.call(state.items, k) && state.items[k].introducedOn === day) n++;
    }
    return n;
  }

  function dueKeys(state, today) {
    const due = [];
    for (const k in state.items) {
      if (!Object.prototype.hasOwnProperty.call(state.items, k)) continue;
      const it = state.items[k];
      if (it && it.due && it.due <= today) due.push(k);
    }
    due.sort(function (a, b) {
      const x = state.items[a], y = state.items[b];
      if (x.due !== y.due) return x.due < y.due ? -1 : 1;
      return a < b ? -1 : a > b ? 1 : 0;
    });
    return due;
  }

  /** قائمة اليوم: المراجعات المستحقة أولًا ثم الآيات الجديدة ضمن حصة اليوم */
  function buildQueue(state, chapters, today) {
    today = today || dayKey(new Date());
    if (!state || !state.plan) return { queue: [], dueCount: 0, newCount: 0, remainingNew: 0 };
    let seq;
    try { seq = buildSequence(state.plan, chapters); } catch (e) { return { queue: [], dueCount: 0, newCount: 0, remainingNew: 0 }; }
    const byKey = new Map();
    for (const e of seq) byKey.set(e.key, e);
    const due = dueKeys(state, today).filter(function (k) { return byKey.has(k); });
    const quota = Math.max(0, Number(state.plan.dailyNew) - newIntroducedOn(state, today));
    const newOnes = [];
    for (let i = Math.max(0, state.cursor); i < seq.length && newOnes.length < quota; i++) {
      if (!state.items[seq[i].key]) newOnes.push(seq[i]);
    }
    const queue = [];
    for (const k of due) {
      const e = byKey.get(k);
      queue.push({ key: e.key, s: e.s, a: e.a, kind: 'review' });
    }
    for (const e of newOnes) queue.push({ key: e.key, s: e.s, a: e.a, kind: 'new' });
    return { queue: queue, dueCount: due.length, newCount: newOnes.length, remainingNew: Math.max(0, seq.length - state.cursor) };
  }

  /**
   * تسجيل نتيجة مراجعة/حفظ آية.
   * grade: again | hard | good | easy
   * تُحدَّث الحالة مباشرة وتُعاد نتيجة مختصرة للواجهة.
   */
  function gradeItem(state, chapters, key, kind, grade, today) {
    today = today || dayKey(new Date());
    if (GRADES.indexOf(grade) === -1) throw new Error('درجة غير صالحة');
    const seq = buildSequence(state.plan, chapters);
    const idx = seq.findIndex(function (e) { return e.key === key; });
    if (idx === -1) throw new Error('الآية ليست ضمن الخطة');
    const prev = state.items[key];
    let item;
    let isNew = false;
    if (!prev) {
      if (kind !== 'new') throw new Error('هذه الآية غير محفوظة بعد');
      isNew = true;
      const first = { again: 1, hard: 2, good: 4, easy: 7 }[grade];
      item = {
        reps: 1,
        interval: first,
        ease: grade === 'again' ? 2.3 : 2.5,
        lapses: grade === 'again' ? 1 : 0,
        due: addDays(today, first),
        introducedOn: today,
        lastGrade: grade,
        lastReviewedOn: today
      };
      state.items[key] = item;
      state.cursor = Math.max(Number(state.cursor) || 0, idx + 1);
      while (state.cursor < seq.length && state.items[seq[state.cursor].key]) state.cursor++;
    } else {
      const oldInterval = Math.max(1, Number(prev.interval) || 1);
      let ease = Number(prev.ease) || 2.5;
      let interval;
      if (grade === 'again') {
        interval = 1;
        ease = Math.max(1.3, ease - 0.2);
        prev.lapses = (prev.lapses || 0) + 1;
      } else if (grade === 'hard') {
        interval = Math.max(2, Math.round(oldInterval * 1.2));
        ease = Math.max(1.3, ease - 0.15);
      } else if (grade === 'good') {
        interval = Math.max(oldInterval + 1, Math.round(oldInterval * ease));
      } else {
        interval = Math.max(oldInterval + 2, Math.round(oldInterval * ease * 1.3));
        ease = Math.min(3.2, ease + 0.15);
      }
      prev.reps = (prev.reps || 1) + 1;
      prev.interval = interval;
      prev.ease = Math.round(ease * 100) / 100;
      prev.due = addDays(today, interval);
      prev.lastGrade = grade;
      prev.lastReviewedOn = today;
      item = prev;
    }
    if (!state.daily[today]) state.daily[today] = { new: 0, reviews: 0 };
    if (isNew) state.daily[today].new = (state.daily[today].new || 0) + 1;
    else state.daily[today].reviews = (state.daily[today].reviews || 0) + 1;
    return { isNew: isNew, interval: item.interval, due: item.due, item: item };
  }

  /** يحسب الفاصل القادم دون تعديل الحالة (لعرضه على أزرار التقييم) */
  function previewInterval(item, grade, isNew) {
    if (GRADES.indexOf(grade) === -1) return 1;
    if (isNew || !item) return { again: 1, hard: 2, good: 4, easy: 7 }[grade];
    const oldInterval = Math.max(1, Number(item.interval) || 1);
    let ease = Number(item.ease) || 2.5;
    if (grade === 'again') return 1;
    if (grade === 'hard') return Math.max(2, Math.round(oldInterval * 1.2));
    if (grade === 'good') return Math.max(oldInterval + 1, Math.round(oldInterval * ease));
    return Math.max(oldInterval + 2, Math.round(oldInterval * ease * 1.3));
  }

  function dailyActivity(state, day) {
    const d = state && state.daily ? state.daily[day] : null;
    if (!d) return 0;
    return (Number(d.new) || 0) + (Number(d.reviews) || 0);
  }

  function computeStreak(state, today) {
    today = today || dayKey(new Date());
    let day = today;
    if (dailyActivity(state, day) === 0) day = addDays(day, -1);
    let streak = 0;
    while (dailyActivity(state, day) > 0 && streak < 3650) {
      streak++;
      day = addDays(day, -1);
    }
    return streak;
  }

  function getStats(state, chapters, today) {
    today = today || dayKey(new Date());
    let total = 0;
    try { total = buildSequence(state.plan, chapters).length; } catch (e) { total = 0; }
    const items = state.items || {};
    let introduced = 0, strong = 0, learning = 0;
    for (const k in items) {
      if (!Object.prototype.hasOwnProperty.call(items, k)) continue;
      const it = items[k];
      introduced++;
      if (it.interval >= 21) strong++;
      else learning++;
    }
    const due = dueKeys(state, today).length;
    const activityToday = dailyActivity(state, today);
    const days = Object.keys(state.daily || {}).filter(function (d) { return dailyActivity(state, d) > 0; }).length;
    return {
      total: total,
      introduced: introduced,
      strong: strong,
      learning: learning,
      due: due,
      remaining: Math.max(0, total - introduced),
      streak: computeStreak(state, today),
      activityToday: activityToday,
      activeDays: days,
      percent: total ? Math.min(100, Math.round((introduced / total) * 100)) : 0
    };
  }

  function recentDays(state, today, count) {
    const out = [];
    for (let i = count - 1; i >= 0; i--) {
      const d = addDays(today, -i);
      const log = (state.daily && state.daily[d]) || { new: 0, reviews: 0 };
      out.push({ day: d, new: Number(log.new) || 0, reviews: Number(log.reviews) || 0, total: (Number(log.new) || 0) + (Number(log.reviews) || 0) });
    }
    return out;
  }

  function validateState(raw, chapters) {
    if (!raw || typeof raw !== 'object') return { ok: false, error: 'الملف لا يحتوي نسخة احتياطية صالحة' };
    if (raw.version !== VERSION) return { ok: false, error: 'إصدار النسخة الاحتياطية غير مدعوم' };
    const planErr = validatePlan(raw.plan, chapters);
    if (planErr) return { ok: false, error: planErr };
    let seq;
    try { seq = buildSequence(raw.plan, chapters); } catch (e) { return { ok: false, error: 'تعذّر قراءة الخطة' }; }
    if (!seq.length) return { ok: false, error: 'الخطة فارغة' };
    const validKeys = new Set(seq.map(function (e) { return e.key; }));
    const plan = {
      id: typeof raw.plan.id === 'string' ? raw.plan.id.slice(0, 40) : 'custom',
      title: typeof raw.plan.title === 'string' ? raw.plan.title.slice(0, 80) : '',
      direction: raw.plan.direction,
      startSurah: Number(raw.plan.startSurah),
      endSurah: Number(raw.plan.endSurah),
      dailyNew: Number(raw.plan.dailyNew)
    };
    if (plan.direction === 'forward') {
      plan.startAyah = Number(raw.plan.startAyah || 1);
      plan.endAyah = Number(raw.plan.endAyah || chaptersById(chapters).get(plan.endSurah).count);
    }
    const items = {};
    if (raw.items && typeof raw.items === 'object') {
      for (const k of Object.keys(raw.items)) {
        if (!validKeys.has(k)) continue;
        const it = raw.items[k];
        if (!it || typeof it !== 'object') continue;
        const reps = Number(it.reps), interval = Number(it.interval), ease = Number(it.ease);
        const due = String(it.due || '');
        const introducedOn = String(it.introducedOn || '');
        if (!Number.isFinite(reps) || reps < 1) continue;
        if (!Number.isFinite(interval) || interval < 1) continue;
        if (!Number.isFinite(ease) || ease < 1 || ease > 4) continue;
        if (!parseDay(due) || !parseDay(introducedOn)) continue;
        items[k] = {
          reps: Math.round(reps),
          interval: Math.round(interval),
          ease: Math.round(ease * 100) / 100,
          lapses: Math.max(0, Math.round(Number(it.lapses) || 0)),
          due: due,
          introducedOn: introducedOn,
          lastGrade: GRADES.indexOf(it.lastGrade) !== -1 ? it.lastGrade : 'good',
          lastReviewedOn: parseDay(it.lastReviewedOn) ? String(it.lastReviewedOn) : introducedOn
        };
      }
    }
    const daily = {};
    if (raw.daily && typeof raw.daily === 'object') {
      for (const d of Object.keys(raw.daily)) {
        if (!parseDay(d)) continue;
        const log = raw.daily[d];
        if (!log || typeof log !== 'object') continue;
        daily[d] = {
          new: Math.max(0, Math.round(Number(log.new) || 0)),
          reviews: Math.max(0, Math.round(Number(log.reviews) || 0))
        };
      }
    }
    let cursor = Number(raw.cursor);
    if (!Number.isInteger(cursor) || cursor < 0 || cursor > seq.length) cursor = 0;
    // إذا كان المؤشر متأخرًا عن آيات محفوظة فعلًا، قدّمه
    while (cursor < seq.length && items[seq[cursor].key]) cursor++;
    const state = {
      version: VERSION,
      createdAt: typeof raw.createdAt === 'string' && !isNaN(new Date(raw.createdAt).getTime()) ? raw.createdAt : new Date().toISOString(),
      plan: plan,
      cursor: cursor,
      items: items,
      daily: daily
    };
    return { ok: true, state: state };
  }

  return {
    VERSION: VERSION,
    GRADES: GRADES,
    PRESETS: PRESETS,
    dayKey: dayKey,
    parseDay: parseDay,
    addDays: addDays,
    diffDays: diffDays,
    toAr: toAr,
    formatAr: formatAr,
    validatePlan: validatePlan,
    buildSequence: buildSequence,
    sequenceCount: sequenceCount,
    estimateDays: estimateDays,
    makePlan: makePlan,
    createState: createState,
    newIntroducedOn: newIntroducedOn,
    dueKeys: dueKeys,
    buildQueue: buildQueue,
    gradeItem: gradeItem,
    previewInterval: previewInterval,
    dailyActivity: dailyActivity,
    computeStreak: computeStreak,
    getStats: getStats,
    recentDays: recentDays,
    validateState: validateState
  };
});
