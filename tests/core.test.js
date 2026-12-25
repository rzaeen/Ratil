/* اختبارات منطق رتّل — تشغيل: node --test tests/core.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../assets/js/core.js');

const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'data', 'quran.js'), 'utf8'), sandbox);
const chapters = sandbox.window.RATIL_QURAN.chapters;
const TODAY = '2026-12-25';

test('بيانات القرآن كاملة: 114 سورة و6236 آية', () => {
  assert.equal(chapters.length, 114);
  assert.equal(chapters.reduce((s, c) => s + c.count, 0), 6236);
  assert.equal(Core.buildSequence({ direction: 'forward', startSurah: 1, endSurah: 114, startAyah: 1, endAyah: 6, dailyNew: 5 }, chapters).length, 6236);
});

test('جزء عمّ: 564 آية بالترتيب الصعودي وكل سورة بآياتها الصاعدة', () => {
  const plan = Core.makePlan('juzAmma', chapters);
  assert.equal(plan.title, 'جزء عمّ');
  const seq = Core.buildSequence(plan, chapters);
  assert.equal(seq.length, 564);
  assert.deepEqual(seq[0], { s: 114, a: 1, key: '114:1' });
  assert.deepEqual(seq[5], { s: 114, a: 6, key: '114:6' });
  assert.deepEqual(seq[6], { s: 113, a: 1, key: '113:1' });
  assert.deepEqual(seq[seq.length - 1], { s: 78, a: 40, key: '78:40' });
  // الآيات داخل كل سورة تصعد
  for (let s = 79; s <= 114; s++) {
    const first = seq.findIndex(e => e.s === s && e.a === 1);
    assert.ok(first >= 0, 'بداية السورة ' + s);
    assert.equal(seq[first + 1].s, s);
    assert.equal(seq[first + 1].a, 2);
  }
});

test('السور المفردة والنطاق المخصص', () => {
  assert.equal(Core.buildSequence(Core.makePlan('mulk', chapters), chapters).length, 30);
  assert.equal(Core.buildSequence(Core.makePlan('fatiha', chapters), chapters).length, 7);
  const custom = { id: 'custom', title: 'خطة مخصصة', direction: 'forward', startSurah: 2, endSurah: 3, startAyah: 255, endAyah: 2, dailyNew: 5 };
  const seq = Core.buildSequence(custom, chapters);
  assert.deepEqual(seq[0].key, '2:255');
  assert.equal(seq[0].s, 2);
  assert.equal(seq.find(e => e.key === '2:286').s, 2);
  assert.deepEqual(seq[seq.length - 1], { s: 3, a: 2, key: '3:2' });
  assert.equal(Core.validatePlan({ direction: 'forward', startSurah: 3, endSurah: 2, dailyNew: 5 }, chapters) !== '', true);
  assert.equal(Core.validatePlan({ direction: 'backward', startSurah: 2, endSurah: 3, dailyNew: 5 }, chapters) !== '', true);
  assert.equal(Core.validatePlan({ direction: 'forward', startSurah: 2, endSurah: 2, startAyah: 10, endAyah: 5, dailyNew: 5 }, chapters) !== '', true);
  assert.equal(Core.validatePlan({ direction: 'forward', startSurah: 2, endSurah: 2, startAyah: 1, endAyah: 5, dailyNew: 0 }, chapters) !== '', true);
});

test('تقدير المدة', () => {
  assert.equal(Core.estimateDays(564, 5), 113);
  assert.equal(Core.estimateDays(7, 5), 2);
  assert.equal(Core.estimateDays(0, 5), 0);
});

test('قائمة اليوم: الجديد ضمن الحصة والمراجعات المستحقة أولًا', () => {
  const plan = { id: 'custom', title: 'اختبار', direction: 'forward', startSurah: 112, endSurah: 112, startAyah: 1, endAyah: 4, dailyNew: 2 };
  let st = Core.createState(plan);
  let q = Core.buildQueue(st, chapters, TODAY);
  assert.deepEqual(q.queue.map(e => e.key), ['112:1', '112:2']);
  assert.equal(q.newCount, 2);
  assert.equal(q.dueCount, 0);
  Core.gradeItem(st, chapters, '112:1', 'new', 'good', TODAY); // due +4
  Core.gradeItem(st, chapters, '112:2', 'new', 'again', TODAY); // due +1
  q = Core.buildQueue(st, chapters, TODAY);
  assert.equal(q.queue.length, 0, 'اكتملت حصة اليوم');
  // في اليوم التالي: مراجعة الآية التي لم تُتقن أولًا ثم آيتان جديدتان
  const tomorrow = Core.addDays(TODAY, 1);
  q = Core.buildQueue(st, chapters, tomorrow);
  assert.deepEqual(q.queue.map(e => e.key + ':' + e.kind), ['112:2:review', '112:3:new', '112:4:new']);
  assert.equal(q.dueCount, 1);
  assert.equal(q.newCount, 2);
});

test('التكرار المتباعد: فترات الحفظ الجديد والمراجعة', () => {
  const plan = { id: 'custom', title: 'اختبار', direction: 'forward', startSurah: 112, endSurah: 112, startAyah: 1, endAyah: 4, dailyNew: 4 };
  const st = Core.createState(plan);
  const preview = ['again', 'hard', 'good', 'easy'].map(g => Core.previewInterval(null, g, true));
  assert.deepEqual(preview, [1, 2, 4, 7]);
  for (const [i, g] of ['again', 'hard', 'good', 'easy'].entries()) {
    const r = Core.gradeItem(st, chapters, '112:' + (i + 1), 'new', g, TODAY);
    assert.equal(r.interval, preview[i]);
    assert.equal(r.item.due, Core.addDays(TODAY, preview[i]));
    assert.equal(st.items['112:' + (i + 1)].introducedOn, TODAY);
  }
  assert.equal(st.cursor, 4);
  assert.equal(Core.newIntroducedOn(st, TODAY), 4);
  assert.equal(st.daily[TODAY].new, 4);
  assert.equal(st.daily[TODAY].reviews, 0);

  // مراجعة "جيدة": 4 * 2.5 = 10 أيام
  const item = st.items['112:3'];
  assert.equal(Core.previewInterval(item, 'good', false), 10);
  let r = Core.gradeItem(st, chapters, '112:3', 'review', 'good', TODAY);
  assert.equal(r.interval, 10);
  assert.equal(r.item.reps, 2);
  assert.equal(r.item.ease, 2.5);
  assert.equal(r.item.due, Core.addDays(TODAY, 10));
  // مراجعة "متينة": 10 * 2.5 * 1.3 = 32.5 → 33، والسهولة ترتفع إلى 2.65
  const previewEasy = Core.previewInterval(r.item, 'easy', false);
  r = Core.gradeItem(st, chapters, '112:3', 'review', 'easy', TODAY);
  assert.equal(r.interval, previewEasy);
  assert.equal(r.item.ease, 2.65);
  // مراجعة "لم أتذكر": يوم واحد، والانخفاض في السهولة والزيادة في التعثرات
  const lapses = r.item.lapses;
  r = Core.gradeItem(st, chapters, '112:3', 'review', 'again', TODAY);
  assert.equal(r.interval, 1);
  assert.equal(r.item.lapses, lapses + 1);
  assert.equal(r.item.ease, 2.45);
  assert.equal(st.daily[TODAY].reviews, 3);
  assert.equal(st.daily[TODAY].new, 4);
  assert.equal(Core.dueKeys(st, TODAY).includes('112:3'), false);
  assert.equal(Core.dueKeys(st, Core.addDays(TODAY, 1)).includes('112:3'), true);
});

test('تقييم آية غير محفوظة أو درجة غير صالحة يرفض', () => {
  const plan = { id: 'custom', title: 'اختبار', direction: 'forward', startSurah: 112, endSurah: 112, startAyah: 1, endAyah: 2, dailyNew: 2 };
  const st = Core.createState(plan);
  assert.throws(() => Core.gradeItem(st, chapters, '112:1', 'review', 'good', TODAY));
  assert.throws(() => Core.gradeItem(st, chapters, '112:1', 'new', 'meh', TODAY));
  assert.throws(() => Core.gradeItem(st, chapters, '112:3', 'new', 'good', TODAY));
  assert.throws(() => Core.gradeItem(Core.createState(Core.makePlan('fatiha', chapters)), chapters, '112:1', 'new', 'good', TODAY));
});

test('السلسلة اليومية والإحصاءات', () => {
  const plan = { id: 'custom', title: 'اختبار', direction: 'forward', startSurah: 112, endSurah: 112, startAyah: 1, endAyah: 4, dailyNew: 4 };
  const st = Core.createState(plan);
  Core.gradeItem(st, chapters, '112:1', 'new', 'good', TODAY); // 4
  Core.gradeItem(st, chapters, '112:2', 'new', 'easy', TODAY); // 7
  Core.gradeItem(st, chapters, '112:3', 'new', 'hard', TODAY); // 2
  const stats = Core.getStats(st, chapters, TODAY);
  assert.equal(stats.total, 4);
  assert.equal(stats.introduced, 3);
  assert.equal(stats.remaining, 1);
  assert.equal(stats.percent, 75);
  assert.equal(stats.strong, 0);
  assert.equal(stats.due, 0);
  assert.equal(stats.streak, 1);
  assert.equal(Core.computeStreak(st, Core.addDays(TODAY, 1)), 1, 'تسلسل الأمس يبقى محسوبًا قبل ورد اليوم');
  assert.equal(Core.computeStreak(st, Core.addDays(TODAY, 2)), 0);
  // إضافة نشاط لأمس ولليوم التالي
  st.daily[Core.addDays(TODAY, -1)] = { new: 1, reviews: 0 };
  st.daily[Core.addDays(TODAY, 1)] = { new: 0, reviews: 2 };
  assert.equal(Core.computeStreak(st, TODAY), 2);
  assert.equal(Core.computeStreak(st, Core.addDays(TODAY, 1)), 3);
  const days = Core.recentDays(st, TODAY, 14);
  assert.equal(days.length, 14);
  assert.equal(days[13].day, TODAY);
  assert.equal(days[13].total, 3);
  assert.equal(days[12].day, Core.addDays(TODAY, -1));
  assert.equal(days[12].total, 1);
  assert.equal(days[0].day, Core.addDays(TODAY, -13));
});

test('النطق والأرقام والتواريخ', () => {
  assert.equal(Core.toAr(123), '١٢٣');
  assert.equal(Core.formatAr(6236), '٦٬٢٣٦');
  assert.equal(Core.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(Core.addDays('2024-02-28', 1), '2024-02-29');
  assert.equal(Core.addDays('2025-03-01', -1), '2025-02-28');
  assert.equal(Core.diffDays('2026-12-25', '2026-12-28'), 3);
  assert.equal(Core.dayKey(new Date(2026, 11, 25, 23, 59, 0)), '2026-12-25');
});

test('الاستيراد: يقبل النسخة السليمة ويرفض التالفة وينقّي الحقول', () => {
  const plan = { id: 'juzAmma', title: 'جزء عمّ', direction: 'backward', startSurah: 114, endSurah: 78, dailyNew: 5 };
  const st = Core.createState(plan);
  Core.gradeItem(st, chapters, '114:1', 'new', 'good', TODAY);
  const round = JSON.parse(JSON.stringify(st));
  let res = Core.validateState(round, chapters);
  assert.equal(res.ok, true);
  assert.equal(Object.keys(res.state.items).length, 1);
  assert.equal(res.state.cursor, 1);
  assert.equal(Core.validateState({ version: 99 }, chapters).ok, false);
  assert.equal(Core.validateState(JSON.parse('{"version":1,"plan":{"direction":"forward","startSurah":114,"endSurah":1,"dailyNew":5}}'), chapters).ok, false);
  // مفتاح ليس ضمن الخطة يُهمل
  const bad = JSON.parse(JSON.stringify(st));
  bad.items['1:1'] = { reps: 2, interval: 5, ease: 2.5, due: '2027-01-01', introducedOn: TODAY };
  bad.daily['not-a-date'] = { new: 999 };
  bad.plan.title = '<script>alert(1)</script>';
  res = Core.validateState(bad, chapters);
  assert.equal(res.ok, true);
  assert.equal(res.state.items['1:1'], undefined);
  assert.equal(res.state.items['114:1'].reps, 1);
  assert.equal(res.state.daily['not-a-date'], undefined);
  assert.equal(Object.keys(res.state.items).length, 1);
  // مؤشر متأخر يُقدَّم
  const lag = JSON.parse(JSON.stringify(st));
  lag.cursor = 0;
  res = Core.validateState(lag, chapters);
  assert.equal(res.ok, true);
  assert.equal(res.state.cursor, 1);
});
