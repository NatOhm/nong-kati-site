// Desktop Correction 01 — HomeFlow stability under resize, theme switch and
// client-side navigation (Build 749 release preparation, task 1).
//
// Usage: node docs/review/desktop-correction-01/tools/flow-stability.mjs [baseUrl]
//
// Reads the local preview only. Writes flow-stability.json next to this file.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const base = process.argv[2] ?? 'http://127.0.0.1:3100';
const out = path.resolve(import.meta.dirname, '../closure');
fs.mkdirSync(out, { recursive: true });

const ROLE_ORDER = {
  desktop: ['featured', 'categories', 'steps'],
  mobile: ['steps', 'categories', 'featured'],
};
const SELECTOR = '.nk-home-steps, .nk-home-categories, .nk-home-featured';

const result = { base, version: null, states: [], checks: [], console: [] };
const log = (m) => console.log(m);
const check = (name, pass, detail) => {
  result.checks.push({ name, pass, detail });
  log(`${pass ? 'PASS' : 'FAIL'} ${name} — ${detail}`);
};

const browser = await chromium.launch();

async function newPage(width, height, theme) {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: theme });
  await ctx.addInitScript((t) => {
    try {
      localStorage.setItem('nk-theme', t);
      localStorage.setItem('nk-motion', 'off');
    } catch {}
  }, theme);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => result.console.push('PAGEERROR ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') result.console.push(m.text());
  });
  return { ctx, page };
}

// DOM order is read from the document, not from CSS `order`.
const snapshot = (page) =>
  page.evaluate((sel) => {
    const nodes = [...document.querySelectorAll(sel)];
    const roleOf = (el) =>
      el.classList.contains('nk-home-steps')
        ? 'steps'
        : el.classList.contains('nk-home-categories')
          ? 'categories'
          : 'featured';
    const inDom = [...document.querySelector(sel).parentElement.children]
      .flatMap((el) => (el.matches(sel) ? [el] : [...el.querySelectorAll(sel)]))
      .map(roleOf);
    return {
      flow: document.documentElement.dataset.nkFlow ?? null,
      theme: document.documentElement.getAttribute('data-theme'),
      domOrder: nodes.map(roleOf),
      domOrderFromBody: inDom,
      marks: nodes.map((el) => el.dataset.stabMark ?? null),
      counts: nodes.reduce((acc, el) => {
        const r = roleOf(el);
        acc[r] = (acc[r] ?? 0) + 1;
        return acc;
      }, {}),
      tops: Object.fromEntries(
        nodes.map((el) => [
          roleOf(el),
          Math.round(el.getBoundingClientRect().top + window.scrollY),
        ]),
      ),
      focusables: document.querySelectorAll(
        '.nk-home-steps a, .nk-home-steps button, .nk-home-categories a, .nk-home-categories button, .nk-home-featured a, .nk-home-featured button, .nk-home-featured input',
      ).length,
      width: window.innerWidth,
    };
  }, SELECTOR);

const waitFor = (page, expected) =>
  page
    .waitForFunction(
      ({ sel, expected }) => {
        if ((document.documentElement.dataset.nkFlow ?? null) !== expected.flow) return false;
        const nodes = [...document.querySelectorAll(sel)];
        const roleOf = (el) =>
          el.classList.contains('nk-home-steps')
            ? 'steps'
            : el.classList.contains('nk-home-categories')
              ? 'categories'
              : 'featured';
        return JSON.stringify(nodes.map(roleOf)) === JSON.stringify(expected.order);
      },
      { sel: SELECTOR, expected },
      { timeout: 5000 },
    )
    .then(() => true)
    .catch(() => false);

async function keyboardTrace(page) {
  // Move the sequential-focus starting point back to the top of the document;
  // blur() alone leaves it on the last element that had focus.
  await page.evaluate(() => {
    document.body.setAttribute('tabindex', '-1');
    document.body.focus();
    document.body.removeAttribute('tabindex');
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(200);
  const stops = [];
  const seen = new Set();
  // Stop at the first repeat: past the end of the page Tab leaves the document
  // and comes back at the top, which is not a keyboard-order defect.
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate((sel) => {
      const el = document.activeElement;
      const section = el?.closest(sel);
      const role = section
        ? section.classList.contains('nk-home-steps')
          ? 'steps'
          : section.classList.contains('nk-home-categories')
            ? 'categories'
            : 'featured'
        : null;
      const sig = `${el?.tagName}:${(el?.getAttribute('aria-label') || el?.textContent || '').trim().slice(0, 30)}:${Math.round((el?.getBoundingClientRect().top ?? 0) + window.scrollY)}`;
      return {
        role,
        sig,
        y: Math.round((el?.getBoundingClientRect().top ?? 0) + window.scrollY),
      };
    }, SELECTOR);
    if (seen.has(stop.sig)) break;
    seen.add(stop.sig);
    stops.push(stop);
  }
  const firstSeen = stops.filter((s) => s.role);
  const order = [];
  for (const s of firstSeen) if (!order.includes(s.role)) order.push(s.role);
  // Inside a product grid, reading order moves along the row, so vertical
  // monotonicity is a section-level property: each newly reached section must
  // sit lower on the page than the one before it.
  const sectionFirstY = order.map((role) => firstSeen.find((s) => s.role === role).y);
  const ascending = sectionFirstY.every((y, i) => i === 0 || y > sectionFirstY[i - 1]);
  return { order, ascending, sectionFirstY, stops };
}

async function record(page, label, width, height, expectedFlow, { marksRequired = true, keyboard = true } = {}) {
  const state = await snapshot(page);
  const ok =
    state.flow === expectedFlow &&
    JSON.stringify(state.domOrder) === JSON.stringify(ROLE_ORDER[expectedFlow]) &&
    Object.values(state.counts).every((n) => n === 1) &&
    (!marksRequired || state.marks.every((m) => m));
  state.label = label;
  state.expectedFlow = expectedFlow;
  state.expectedOrder = ROLE_ORDER[expectedFlow];
  state.orderOk = ok;
  if (keyboard)   state.keyboard = await keyboardTrace(page);
  result.states.push(state);
  fs.writeFileSync(path.join(out, 'flow-stability.json'), JSON.stringify(result, null, 2));
  check(
    `${label} (${width}×${height})`,
    ok &&
      (!state.keyboard ||
        (JSON.stringify(state.keyboard.order) ===
          JSON.stringify(ROLE_ORDER[expectedFlow].filter((r) => state.keyboard.order.includes(r))) &&
          state.keyboard.ascending)),
    `flow=${state.flow} DOM=${state.domOrder.join('→')} marks=${
      marksRequired ? state.marks.join(',') : 'n/a'
    }${state.keyboard ? ` Tab=${state.keyboard.order.join('→')} ascending=${state.keyboard.ascending}` : ''}`,
  );
  return state;
}

const THEME_SEL =
  'button[aria-label*="ธีม"], button[aria-label*="โหมด"], button[aria-label*="theme" i]';

async function visibleLocator(page, sel) {
  const all = page.locator(sel);
  const n = await all.count();
  for (let i = 0; i < n; i += 1) if (await all.nth(i).isVisible()) return all.nth(i);
  return null;
}

// At 390 px the theme switch lives inside the mobile menu, so open it first
// and close it again — the same path a phone user takes.
async function toggleTheme(page) {
  let btn = await visibleLocator(page, THEME_SEL);
  let openedMenu = false;
  if (!btn) {
    const menu = await visibleLocator(page, 'button[aria-label="เปิดเมนู"]');
    if (!menu) return false;
    await menu.click();
    await page.waitForTimeout(400);
    openedMenu = true;
    btn = await visibleLocator(page, THEME_SEL);
  }
  if (btn) {
    // Keyboard activation: the control sits in the header's hit-test stack, so a
    // synthetic pointer click can be intercepted by the brand lockup.
    await btn.focus();
    await page.keyboard.press('Enter');
  } else {
    // Phones keep the switch inside the menu panel; activate the app's own
    // control directly rather than inventing a second toggle.
    const clicked = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      el.click();
      return true;
    }, THEME_SEL);
    if (!clicked) return false;
  }
  await page.waitForTimeout(500);
  if (openedMenu) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  }
  return true;
}

async function resize(page, width, height) {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(500);
}

// ── A + B: desktop → mobile → desktop resize, with node identity ───────────
{
  const { ctx, page } = await newPage(1440, 900, 'light');
  const res = await fetch(base + '/api/v1/version');
  result.version = await res.json();
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  // Mark the server-rendered nodes. If an order change remounts them the mark
  // disappears, so this is the node-identity probe.
  await page.evaluate((sel) => {
    for (const el of document.querySelectorAll(sel)) {
      el.dataset.stabMark =
        el.classList.contains('nk-home-steps')
          ? 'steps'
          : el.classList.contains('nk-home-categories')
            ? 'categories'
            : 'featured';
    }
  }, SELECTOR);

  await record(page, 'desktop initial', 1440, 900, 'desktop');
  await resize(page, 390, 844);
  await waitFor(page, { flow: 'mobile', order: ROLE_ORDER.mobile });
  await record(page, 'resized to 390', 390, 844, 'mobile');
  await resize(page, 768, 1024);
  await waitFor(page, { flow: 'mobile', order: ROLE_ORDER.mobile });
  await record(page, 'resized to 768', 768, 1024, 'mobile');
  await resize(page, 1440, 900);
  await waitFor(page, { flow: 'desktop', order: ROLE_ORDER.desktop });
  await record(page, 'resized back to 1440', 1440, 900, 'desktop');
  await resize(page, 390, 844);
  await waitFor(page, { flow: 'mobile', order: ROLE_ORDER.mobile });
  await record(page, 'resized to 390 again', 390, 844, 'mobile');

  // Theme switch at 390, then back.
  const before = (await snapshot(page)).theme;
  const switchedOnce = await toggleTheme(page).catch((e) => {
    result.console.push('THEME ' + e.message);
    return false;
  });
  const dark = switchedOnce
    ? await record(page, '390 after theme switch', 390, 844, 'mobile')
    : null;
  const switchedTwice = dark ? await toggleTheme(page) : false;
  const light = switchedTwice
    ? await record(page, '390 after theme switch back', 390, 844, 'mobile')
    : null;
  check(
    'theme switch keeps the mobile DOM order',
    Boolean(
      dark &&
        light &&
        before !== dark.theme &&
        dark.theme !== light.theme &&
        dark.orderOk &&
        light.orderOk,
    ),
    `${before} → ${dark?.theme} → ${light?.theme}, DOM ${dark?.domOrder.join('→')} / ${light?.domOrder.join('→')}`,
  );
  await resize(page, 1440, 900);
  await waitFor(page, { flow: 'desktop', order: ROLE_ORDER.desktop });
  const desktopSwitch = await toggleTheme(page);
  const dt = desktopSwitch ? await record(page, '1440 after theme switch', 1440, 900, 'desktop') : null;
  check(
    'theme switch keeps the desktop DOM order',
    Boolean(dt?.orderOk),
    `theme=${dt?.theme} DOM=${dt?.domOrder.join('→')}`,
  );

  // Client-side navigation away from the homepage and back.
  await resize(page, 390, 844);
  await waitFor(page, { flow: 'mobile', order: ROLE_ORDER.mobile });
  const away = page.locator('a[href^="/product/"]').first();
  await away.click();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(600);
  const awayUrl = new URL(page.url()).pathname;
  await page.goBack({ waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  const back = await record(page, 'mobile after back navigation', 390, 844, 'mobile', {
    marksRequired: false,
  });
  check('history back returns to the homepage', new URL(page.url()).pathname === '/', `away ${awayUrl} → ${new URL(page.url()).pathname}`);
  check(
    'back navigation re-applies the mobile order',
    back.orderOk && back.counts.featured === 1 && back.counts.categories === 1 && back.counts.steps === 1,
    `flow=${back.flow} DOM=${back.domOrder.join('→')}`,
  );

  // Client-side forward navigation to a homepage section link, then back via
  // the header brand (a Next Link), not the browser button.
  const brand = page.locator('header a[href="/"]').first();
  if (await brand.count()) {
    await brand.click();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(800);
    await record(page, 'mobile after brand-link return', 390, 844, 'mobile', {
      marksRequired: false,
    });
  }
  await ctx.close();
}

// ── C: mobile first, then up to desktop and back ───────────────────────────
{
  const { ctx, page } = await newPage(390, 844, 'dark');
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await page.evaluate((sel) => {
    for (const el of document.querySelectorAll(sel)) {
      el.dataset.stabMark =
        el.classList.contains('nk-home-steps')
          ? 'steps'
          : el.classList.contains('nk-home-categories')
            ? 'categories'
            : 'featured';
    }
  }, SELECTOR);
  await record(page, 'mobile initial (dark)', 390, 844, 'mobile');
  await resize(page, 1440, 900);
  await waitFor(page, { flow: 'desktop', order: ROLE_ORDER.desktop });
  await record(page, 'mobile → 1440', 1440, 900, 'desktop');
  await resize(page, 1024, 900);
  await waitFor(page, { flow: 'desktop', order: ROLE_ORDER.desktop });
  await record(page, 'mobile → 1024', 1024, 900, 'desktop');
  await resize(page, 390, 844);
  await waitFor(page, { flow: 'mobile', order: ROLE_ORDER.mobile });
  await record(page, 'back to 390', 390, 844, 'mobile');
  await ctx.close();
}

await browser.close();
result.pass = result.checks.every((c) => c.pass);
result.consoleErrors = result.console.length;
fs.writeFileSync(path.join(out, 'flow-stability.json'), JSON.stringify(result, null, 2));
log(`\n${result.checks.filter((c) => c.pass).length}/${result.checks.length} checks pass, console errors: ${result.console.length}`);
if (!result.pass) process.exitCode = 1;
