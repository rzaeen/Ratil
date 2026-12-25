#!/usr/bin/env python
"""اختبار شامل لتطبيق رتّل عبر Playwright (Edge headless).

التشغيل:
    python -m http.server 8811 --bind 127.0.0.1
    python tests/e2e.py

يمكن تغيير العنوان عبر متغير البيئة RATIL_URL.
"""
import json
import os
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = os.environ.get('RATIL_URL', 'http://127.0.0.1:8811/')
errors, failed = [], []


def watch(page):
    page.on('pageerror', lambda e: errors.append('PAGE: ' + str(e)))
    page.on('console', lambda m: errors.append('CONSOLE: ' + m.text) if m.type == 'error' else None)
    page.on('requestfailed', lambda r: failed.append(r.url + ' ' + str(r.failure)))


def finish_remaining(page, remaining):
    for _ in range(remaining):
        page.click('#testNewBtn')
        page.wait_for_selector('#revealBtn')
        page.click('#revealBtn')
        page.wait_for_selector('.grade-btn[data-grade="good"]')
        page.click('.grade-btn[data-grade="good"]')
        page.wait_for_timeout(120)


with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
    tmp = Path(tmp)
    browser = p.chromium.launch(headless=True, channel='msedge')
    ctx = browser.new_context(viewport={'width': 1440, 'height': 1000}, locale='ar', accept_downloads=True)
    page = ctx.new_page()
    watch(page)

    # الرئيسية والترحيب
    page.goto(BASE, wait_until='networkidle')
    page.wait_for_selector('.hero')
    assert page.locator('.feature-card').count() == 3
    assert '٦٢٣٦' in page.locator('.hero-meta').inner_text()

    # الخطة: الافتراضي جزء عمّ ثم خطة مخصصة 2:255..257
    page.click('.hero a.btn-primary')
    page.wait_for_selector('.preset-grid')
    est = page.locator('.plan-estimate').inner_text()
    assert '٥٦٤' in est and '١١٣' in est, est
    page.click('[data-preset="custom"]')
    page.wait_for_selector('.custom-panel')
    page.click('[data-dir="forward"]')
    page.select_option('#startSurah', '2')
    page.select_option('#endSurah', '2')
    page.select_option('#startAyah', '255')
    page.select_option('#endAyah', '257')
    page.wait_for_timeout(120)
    vals = page.locator('.plan-estimate strong').all_inner_texts()
    assert vals[:2] == ['٣', '١'], vals

    # اعتماد جزء عمّ والورد اليومي
    page.click('[data-preset="juzAmma"]')
    page.wait_for_timeout(120)
    page.click('#savePlanBtn')
    page.wait_for_selector('.today-card')
    assert page.locator('.count-box .num').all_inner_texts() == ['٥', '٠']
    assert 'جزء عمّ' in page.locator('.plan-mini h3').inner_text()

    # جلسة جديدة: قراءة، اختبار مخفي، تلميح، كشف، تقييم
    page.click('#startSessionBtn')
    page.wait_for_selector('#testNewBtn')
    assert page.locator('.sp-count').inner_text() == 'الآية ١ من ٥'
    assert page.locator('#ayahText').inner_text().strip().startswith('قُلْ')
    page.click('#testNewBtn')
    page.wait_for_selector('.veil')
    page.click('#hintBtn')
    page.wait_for_selector('.hint-word')
    page.click('#revealBtn')
    page.wait_for_selector('.grade-grid')
    assert page.locator('.grade-btn').count() == 4
    assert page.locator('.grade-btn[data-grade="good"] small').inner_text() == 'بعد ٤ أيام'
    page.keyboard.press('3')  # جيدة
    page.wait_for_timeout(150)
    assert page.locator('.sp-count').inner_text() == 'الآية ٢ من ٥'
    finish_remaining(page, 4)
    page.wait_for_selector('.session-complete')
    assert page.locator('.session-complete h1').inner_text() == 'أتممت ورد اليوم'
    assert page.locator('.complete-stat strong').all_inner_texts()[:2] == ['٥', '٠']

    # التقدم والتصدير
    page.click('#completeProgress')
    page.wait_for_selector('.stat-grid')
    assert page.locator('.stat-card strong').all_inner_texts() == ['٥', '٠', '٠', '١']
    assert page.locator('.mem-item').count() == 5
    assert page.locator('.bar-col').count() == 14
    with page.expect_download() as dl:
        page.click('#exportBtn')
    backup = tmp / 'ratil-backup.json'
    dl.value.save_as(str(backup))
    data = json.loads(backup.read_text(encoding='utf-8'))
    assert len(data['items']) == 5 and data['plan']['title'] == 'جزء عمّ'

    # الوضع الليلي
    page.click('#themeToggle')
    page.wait_for_timeout(200)
    assert page.evaluate("document.documentElement.getAttribute('data-theme')") == 'dark'
    page.click('#themeToggle')

    # جاهزية عامل الخدمة والعمل دون إنترنت
    assert page.evaluate("navigator.serviceWorker.ready.then(r => !!r.active)")
    page.wait_for_timeout(700)
    assert page.evaluate('!!navigator.serviceWorker.controller')

    # مراجعة مستحقة: نجعل الآية الأولى مستحقة اليوم
    page.evaluate("""() => { const st = JSON.parse(localStorage.getItem('ratil_state_v1')); const d = RatilCore.dayKey(new Date()); st.items['114:1'].due = d; localStorage.setItem('ratil_state_v1', JSON.stringify(st)); }""")
    page.evaluate("location.hash = '#/today'")
    page.reload(wait_until='networkidle')
    page.wait_for_selector('.today-card')
    assert page.locator('.count-box .num').all_inner_texts() == ['٠', '١']
    page.click('#startSessionBtn')
    page.wait_for_selector('.veil')
    assert 'مراجعة' in page.locator('.kind-badge').inner_text()
    page.click('#revealBtn')
    page.wait_for_selector('.grade-grid')
    labels = page.locator('.grade-btn small').all_inner_texts()
    assert labels == ['غدًا', 'بعد ٥ أيام', 'بعد ١٠ أيام', 'بعد ١٣ يومًا'], labels
    page.click('.grade-btn[data-grade="easy"]')
    page.wait_for_selector('.session-complete')
    page.click('#completeHome')
    page.wait_for_selector('.today-card')
    assert page.locator('#streakChip').inner_text().strip() == '١ يوم'

    # حذف التقدم بعد إلغاء أول ثم تأكيد
    page.goto(BASE + '#/progress', wait_until='networkidle')
    page.wait_for_selector('#resetBtn')
    page.click('#resetBtn')
    page.wait_for_selector('.modal')
    page.click('[data-modal-action="0"]')
    assert page.locator('.modal-root.open').count() == 0
    page.click('#resetBtn')
    page.wait_for_selector('.modal')
    page.click('[data-modal-action="1"]')
    page.wait_for_timeout(250)
    assert page.locator('.stat-card strong').all_inner_texts() == ['٠', '٠', '٠', '٠']
    assert page.locator('.empty-box').count() == 1

    # استيراد النسخة الاحتياطية
    page.set_input_files('#importFile', str(backup))
    page.wait_for_selector('.modal')
    page.click('[data-modal-action="1"]')
    page.wait_for_timeout(300)
    assert page.locator('.stat-card strong').all_inner_texts()[0] == '٥'
    assert page.locator('.mem-item').count() == 5

    # إعادة تحميل دون اتصال
    ctx.set_offline(True)
    try:
        page.reload(wait_until='domcontentloaded', timeout=15000)
        page.wait_for_selector('.stat-grid', timeout=10000)
        assert page.locator('.stat-card strong').all_inner_texts()[0] == '٥'
        offline_ok = True
    except Exception:
        offline_ok = False
    finally:
        ctx.set_offline(False)
    assert offline_ok, 'فشل العمل دون إنترنت'

    # ملف تالف يُرفض برسالة واضحة
    bad = tmp / 'bad.json'
    bad.write_text('{"version":1,"plan":{"direction":"forward","startSurah":114,"endSurah":1,"dailyNew":5}}', encoding='utf-8')
    page.set_input_files('#importFile', str(bad))
    page.wait_for_timeout(300)
    assert 'تعذّر الاستيراد' in page.locator('#toast').inner_text()

    # الجوال: لا تمرير أفقي
    mctx = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, locale='ar')
    mp = mctx.new_page()
    watch(mp)
    mp.goto(BASE, wait_until='networkidle')
    mp.wait_for_selector('.hero')
    for view in ['#/today', '#/plan', '#/progress']:
        mp.goto(BASE + view, wait_until='networkidle')
        mp.wait_for_timeout(250)
        assert mp.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), view
    mctx.close()
    ctx.close()
    browser.close()

assert not errors, errors
assert not failed, failed
print('PASS — اختبار المتصفح الشامل ناجح: الخطة، الجلسة، المراجعة، التصدير/الاستيراد، دون إنترنت، والجوال')
