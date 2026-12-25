#!/usr/bin/env python
"""يلتقط لقطات موثقة لتطبيق رتّل عبر Playwright.
التشغيل: python -m http.server 8811 --bind 127.0.0.1  (من جذر المستودع)
ثم: python tools/screenshots.py
"""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = os.environ.get('RATIL_URL', 'http://127.0.0.1:8811/')
OUT = Path(__file__).resolve().parent.parent / 'docs' / 'screenshots'
OUT.mkdir(parents=True, exist_ok=True)


def clear_toast(page):
    page.wait_for_timeout(250)
    page.evaluate("document.getElementById('toast').classList.remove('show')")
    page.wait_for_timeout(380)


def finish_remaining(page, remaining):
    for i in range(remaining):
        page.click('#testNewBtn')
        page.wait_for_selector('#revealBtn')
        page.click('#revealBtn')
        page.wait_for_selector('.grade-btn[data-grade="good"]')
        page.click('.grade-btn[data-grade="good"]')
        page.wait_for_timeout(120)


def desktop(browser):
    ctx = browser.new_context(viewport={'width': 1440, 'height': 1000}, locale='ar')
    page = ctx.new_page()
    page.goto(BASE, wait_until='networkidle')
    page.wait_for_selector('.hero')
    page.screenshot(path=str(OUT / '01-home.png'), full_page=True)

    page.click('.hero a.btn-primary')
    page.wait_for_selector('.preset-grid')
    page.screenshot(path=str(OUT / '02-plan.png'), full_page=True)

    page.click('[data-preset="mulk"]')
    page.wait_for_timeout(120)
    page.click('[data-preset="juzAmma"]')
    page.wait_for_timeout(120)
    page.click('#savePlanBtn')
    page.wait_for_selector('.today-card')
    clear_toast(page)
    page.screenshot(path=str(OUT / '03-today.png'), full_page=True)

    page.click('#startSessionBtn')
    page.wait_for_selector('#testNewBtn')
    clear_toast(page)
    page.screenshot(path=str(OUT / '04-session-study.png'), full_page=True)

    page.click('#testNewBtn')
    page.wait_for_selector('#revealBtn')
    page.click('#hintBtn')
    page.wait_for_selector('.hint-word')
    page.screenshot(path=str(OUT / '05-session-veil.png'), full_page=True)

    page.click('#revealBtn')
    page.wait_for_selector('.grade-grid')
    page.screenshot(path=str(OUT / '06-session-grade.png'), full_page=True)

    page.click('.grade-btn[data-grade="good"]')
    finish_remaining(page, 4)
    page.wait_for_selector('.session-complete')
    clear_toast(page)
    page.screenshot(path=str(OUT / '07-complete.png'), full_page=True)

    page.click('#completeProgress')
    page.wait_for_selector('.stat-grid')
    page.screenshot(path=str(OUT / '08-progress.png'), full_page=True)

    page.click('#themeToggle')
    page.wait_for_timeout(350)
    page.screenshot(path=str(OUT / '09-progress-dark.png'), full_page=True)
    ctx.close()


def mobile(browser):
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='ar')
    page = ctx.new_page()
    page.goto(BASE, wait_until='networkidle')
    page.wait_for_selector('.hero')
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    page.screenshot(path=str(OUT / '10-mobile-home.png'))

    page.click('.hero a.btn-primary')
    page.wait_for_selector('.preset-grid')
    page.screenshot(path=str(OUT / '11-mobile-plan.png'))

    page.click('#savePlanBtn')
    page.wait_for_selector('.today-card')
    clear_toast(page)
    page.screenshot(path=str(OUT / '12-mobile-today.png'))

    page.click('#startSessionBtn')
    page.wait_for_selector('#testNewBtn')
    clear_toast(page)
    page.screenshot(path=str(OUT / '13-mobile-study.png'))

    page.click('#testNewBtn')
    page.wait_for_selector('#revealBtn')
    page.click('#revealBtn')
    page.wait_for_selector('.grade-grid')
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    page.screenshot(path=str(OUT / '14-mobile-session.png'))

    page.click('.grade-btn[data-grade="good"]')
    finish_remaining(page, 4)
    page.wait_for_selector('.session-complete')
    clear_toast(page)
    page.screenshot(path=str(OUT / '15-mobile-complete.png'))

    page.click('#completeProgress')
    page.wait_for_selector('.stat-grid')
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    page.screenshot(path=str(OUT / '16-mobile-progress.png'))
    ctx.close()


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, channel='msedge')
    desktop(browser)
    mobile(browser)
    browser.close()
print('screenshots saved to', OUT)
