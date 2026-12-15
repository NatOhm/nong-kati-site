'use client';

/**
 * Living Hero — production storefront motion layer.
 *
 * Typed port of the client-accepted prototype (experiments/client-acceptance-01/hero,
 * 2026-12-15), complete with its four motion levels: Original, Enhanced,
 * Hyper Alive and Extreme. Extreme is the production default. The customer's
 * choice lives in `nk-living-hero-mode` (see src/lib/livingHero/preference.ts)
 * and is announced through a window event, so the footer control switches the
 * layer without a reload.
 *
 * What the layer paints:
 *  - the rig mascot (breathing, blink, ears, gesture reactions, pointer follow);
 *  - atmospheric particles and the soft light field (Enhanced / Hyper Alive);
 *  - the accepted Extreme WebGL shader with its canvas fallback and dust;
 *  - category artwork, product cards, promo sections, navigation and the
 *    footer/farewell surfaces (`.ha-surface`, `ha-inview`, `ha-section-active`).
 *
 * Boundaries kept from the prototype:
 *  - no prototype controls, fake cart, search interception or link rewriting;
 *  - theme follows the site's `data-theme` owner (ThemeProvider), never set here;
 *  - motion follows the site's single motion owner (`useMotionReduced`); with
 *    reduced motion the layer is fully absent and the approved static hero stays;
 *  - the layer pauses off-screen and while the tab is hidden;
 *  - every node, class, CSS variable, observer and listener is removed on
 *    unmount so client-side navigation leaves no residue behind.
 */

import { useEffect, useState } from 'react';

import { useMotionReduced } from '@/components/layout/MotionToggle';
import { prefersReducedMotion } from '@/lib/motionPreference';
import {
  DEFAULT_LIVING_HERO_MODE,
  readStoredLivingHeroMode,
  subscribeLivingHeroMode,
  type LivingHeroMode,
} from '@/lib/livingHero/preference';
import { createNongKatiExtreme, type ExtremeLayer } from '@/lib/livingHero/extreme';
import { HYPER_RIG, type RigKey, type RigPart } from '@/lib/livingHero/rigAtlas';

const RIG_BASE = '/brand/living-hero/rig';
const FRONT_PARTS = [
  'cloud',
  'ribbon',
  'reflection',
  'cushion',
  'body',
  'head',
  'ear-left',
  'ear-right',
] as const;
const SURFACE_SELECTOR =
  '.product-stage,.category-tile,.nk-promo,.nk-v2-farewell-stage,nav';
const FLOAT_SELECTOR = '.nk-promo-badge,.nk-v2-step-art';

interface Particle {
  x: number;
  y: number;
  z: number;
  phase: number;
  i: number;
  dx: number;
  dy: number;
}

const clamp = (n: number, min: number, max: number): number => Math.max(min, Math.min(max, n));
const mix = (a: number, b: number, m: number): number => a + (b - a) * m;
const rand = (a: number, b: number): number => mix(a, b, Math.random());

function rigKeyFor(theme: 'light' | 'dark', phone: boolean, mobileFlow: boolean): RigKey {
  if (phone) return theme === 'dark' ? 'dark-phone' : 'light-phone';
  if (theme === 'dark') return mobileFlow ? 'dark-tablet' : 'dark-wide';
  return 'light-wide';
}

function makeSprite(color: string, star: boolean): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 40;
  const x = c.getContext('2d');
  if (!x) return c;
  const g = x.createRadialGradient(20, 20, 0, 20, 20, 20);
  g.addColorStop(0, color);
  g.addColorStop(0.28, color);
  g.addColorStop(1, 'transparent');
  x.fillStyle = g;
  x.fillRect(0, 0, 40, 40);
  if (star) {
    x.fillStyle = '#fff8de';
    x.beginPath();
    x.moveTo(20, 4);
    x.lineTo(22, 17);
    x.lineTo(32, 20);
    x.lineTo(22, 22);
    x.lineTo(20, 36);
    x.lineTo(18, 22);
    x.lineTo(8, 20);
    x.lineTo(18, 17);
    x.fill();
  }
  return c;
}

export function LivingHeroLayer(): React.JSX.Element | null {
  const reduced = useMotionReduced();
  const [mode, setMode] = useState<LivingHeroMode>(DEFAULT_LIVING_HERO_MODE);

  useEffect(() => {
    setMode(readStoredLivingHeroMode());
    return subscribeLivingHeroMode(setMode);
  }, []);

  useEffect(() => {
    // The hook settles on its mount effect; read the single motion owner again
    // so reduced-motion users never get one frame of the live layer.
    if (reduced || prefersReducedMotion()) return;
    if (mode === 'original') return;
    const heroNode = document.querySelector<HTMLElement>('.nk-hero');
    if (!heroNode) return;
    const hero: HTMLElement = heroNode;
    const root = document.documentElement;
    const phone = window.matchMedia('(max-width:767px)');
    const mobileFlow = window.matchMedia('(max-width:1023px)');
    const extreme = mode === 'extreme';
    const intensity = mode === 'enhanced' ? 0.53 : 1;
    const driftFactor = extreme ? 2.65 : 1;
    const environment = extreme ? 2.3 : 1;

    let extremeLayer: ExtremeLayer | null = null;
    let raf = 0;
    let last = 0;
    let clock = 0;
    let w = 1;
    let h = 1;
    let heroW = 1;
    let heroH = 1;
    let ox = 0;
    let oy = 0;
    let key: RigKey = 'light-wide';
    let rig: RigPart | null = null;
    let seed: Particle[] = [];
    let pointer = { x: 0.73, y: 0.43 };
    let aim = { x: 0.73, y: 0.43 };
    let touch = 0;
    let reactUntil = 0;
    let blinkAt = 2.6;
    let nextGesture = 5;
    let scrollVelocity = 0;
    let lastScroll = window.scrollY;
    let visible = true;

    const sprites = ['#fff4cd', '#ffd276', '#ffa95c', '#fff7df', '#f9c1ae'].map((color, i) =>
      makeSprite(color, i === 1),
    );
    const tiles = Array.from(document.querySelectorAll<HTMLElement>('.nk-hero-tile'));
    const images = new Map<string, HTMLImageElement>();

    const paint = document.createElement('canvas');
    const air = document.createElement('canvas');
    paint.className = 'ha-paint';
    air.className = 'ha-atmosphere';
    for (const c of [paint, air]) {
      c.setAttribute('aria-hidden', 'true');
      hero.append(c);
    }
    const px = paint.getContext('2d');
    const ax = air.getContext('2d');

    const theme = (): 'light' | 'dark' =>
      root.dataset['theme'] === 'dark' ? 'dark' : 'light';
    const dark = (): boolean => theme() === 'dark';
    const current = (): boolean => !document.hidden;

    function load(name: string): HTMLImageElement {
      let image = images.get(name);
      if (!image) {
        image = new Image();
        image.src = `${RIG_BASE}/${name}.webp`;
        images.set(name, image);
      }
      return image;
    }

    function fit(): void {
      if (!px || !ax) return;
      const active = Array.from(document.querySelectorAll<HTMLElement>('.nk-v2-hero-scene')).find(
        (el) => getComputedStyle(el).display !== 'none',
      );
      if (!active) {
        rig = null;
        return;
      }
      const heroBox = hero.getBoundingClientRect();
      const sceneBox = active.getBoundingClientRect();
      heroW = heroBox.width;
      heroH = heroBox.height;
      ox = sceneBox.left - heroBox.left;
      oy = sceneBox.top - heroBox.top;
      key = rigKeyFor(theme(), phone.matches, mobileFlow.matches);
      rig = HYPER_RIG[key];
      const artRatio = phone.matches
        ? dark()
          ? 750 / 780
          : 674 / 780
        : dark() && !mobileFlow.matches
          ? 788 / 1920
          : 630 / 1536;
      w = sceneBox.width;
      h = w * artRatio;
      const ratio = Math.min(1, 1100 / w);
      paint.width = Math.round(w * ratio);
      paint.height = Math.round(h * ratio);
      Object.assign(paint.style, { width: `${w}px`, height: `${h}px`, left: `${ox}px`, top: `${oy}px` });
      px.setTransform(paint.width / w, 0, 0, paint.height / h, 0, 0);
      const airRatio = Math.min(1, 1060 / heroW);
      air.width = Math.round(heroW * airRatio);
      air.height = Math.round(heroH * airRatio);
      Object.assign(air.style, { width: `${heroW}px`, height: `${heroH}px`, left: '0', top: '0' });
      ax.setTransform(air.width / heroW, 0, 0, air.height / heroH, 0, 0);
      if (current()) {
        [...FRONT_PARTS, 'lid-0', 'lid-1'].forEach((part) => load(`${key}-${part}`));
      }
    }

    function setSeeds(): void {
      const amount = mode === 'enhanced' ? 45 : phone.matches ? 100 : 158;
      seed = Array.from({ length: amount }, (_, i) => ({
        x: rand(0.33, 1),
        y: Math.random(),
        z: rand(0.05, 1),
        phase: rand(0, 7),
        i,
        dx: 0,
        dy: 0,
      }));
    }

    function paintPart(part: string, x: number, y: number, grow = 1, alpha = 1): void {
      if (!rig || !px) return;
      const image = load(`${key}-${part}`);
      if (!image.complete || !image.naturalWidth) return;
      const box = (rig as unknown as Record<string, [number, number, number, number]>)[part];
      if (!box) return;
      const [l, t, bw, bh] = box;
      const pw = w * bw;
      const ph = h * bh;
      px.globalAlpha = alpha;
      px.drawImage(image, w * l + x - ((grow - 1) * pw) / 2, h * t + y - ((grow - 1) * ph) / 2, pw * grow, ph * grow);
      px.globalAlpha = 1;
    }

    function eyes(dx: number, dy: number, eyeIntensity: number): void {
      if (!rig || !px) return;
      const elapsed = clock - blinkAt;
      const closure = elapsed >= 0 && elapsed < 0.2 ? Math.sin((elapsed / 0.2) * Math.PI) ** 0.65 : 0;
      rig.eyes.forEach(([x, y, rx, ry], i) => {
        const blink = load(`${key}-lid-${i}`);
        const cx = w * x + dx * 0.65;
        const cy = h * y + dy * 0.65;
        if (closure > 0.06 && blink.complete && blink.naturalWidth) {
          px.globalAlpha = Math.min(1, closure * 1.55);
          px.drawImage(blink, cx - w * rx, cy - h * ry, w * rx * 2, h * ry * 2);
        } else {
          const steer = clamp((pointer.x - x) * 0.18, -0.038, 0.038);
          px.globalAlpha = (dark() ? 0.77 : 0.56) * eyeIntensity;
          px.drawImage(
            sprites[0] as HTMLCanvasElement,
            cx + w * steer * 0.13 - 2,
            cy - h * ry * 0.35 + (pointer.y - y) * 3 - 2,
            4.2,
            4.2,
          );
        }
      });
      px.globalAlpha = 1;
    }

    /** Soft light field behind the mascot — Enhanced and Hyper Alive. */
    function lightField(t: number, fieldIntensity: number): void {
      if (!ax) return;
      const x = heroW * (0.73 + 0.095 * Math.sin(t * 0.35) + (pointer.x - 0.69) * 0.12);
      const y = heroH * (0.31 + 0.1 * Math.cos(t * 0.44) + (pointer.y - 0.45) * 0.07);
      const radius = heroW * (phone.matches ? 0.41 : 0.28);
      ax.globalCompositeOperation = 'multiply';
      const shade = ax.createRadialGradient(heroW * 0.77, heroH * 0.77, 0, heroW * 0.77, heroH * 0.77, radius * 0.73);
      shade.addColorStop(0, dark() ? '#502c1c32' : '#c27b4132');
      shade.addColorStop(1, 'transparent');
      ax.fillStyle = shade;
      ax.fillRect(heroW * 0.42, 0, heroW * 0.58, heroH);
      ax.globalCompositeOperation = 'screen';
      const glow = ax.createRadialGradient(x, y, 0, x, y, radius);
      glow.addColorStop(0, dark() ? '#ffac5262' : '#ffc66c5e');
      glow.addColorStop(0.37, dark() ? '#d97b292d' : '#ffd9913e');
      glow.addColorStop(1, 'transparent');
      ax.globalAlpha = fieldIntensity;
      ax.fillStyle = glow;
      ax.fillRect(heroW * 0.38, 0, heroW * 0.62, heroH);
      ax.save();
      ax.translate(x, y);
      ax.rotate((dark() ? -0.32 : 0.58) + 0.13 * Math.sin(t * 0.32));
      ax.scale(1, 0.24);
      const beam = ax.createRadialGradient(0, 0, 0, 0, 0, radius * 1.6);
      beam.addColorStop(0, dark() ? '#ffc4763e' : '#fff5c86a');
      beam.addColorStop(0.37, dark() ? '#ffc27a21' : '#fff5c838');
      beam.addColorStop(1, 'transparent');
      ax.fillStyle = beam;
      ax.fillRect(-radius * 1.6, -radius * 1.6, radius * 3.2, radius * 3.2);
      ax.restore();
      ax.globalAlpha = 1;
      ax.globalCompositeOperation = 'source-over';
    }

    function drawDrift(t: number, dt: number, particleIntensity: number): void {
      if (!rig || !ax) return;
      const [headX, headY, headW, headH] = rig.head;
      for (const p of seed) {
        const sx = ox + p.x * w;
        const sy = oy + p.y * h;
        const wave = Math.sin(p.y * 10 + p.phase + t * 0.36) + Math.cos(p.x * 9 - t * 0.49);
        const pullX = pointer.x - p.x;
        const pullY = pointer.y - p.y;
        const proximity = Math.hypot(pullX, pullY);
        const drift = (1 - clamp(proximity / 0.15, 0, 1)) * (touch > t ? 1.6 : 0.38);
        p.dx = mix(p.dx, -pullX * drift, 0.12);
        p.dy = mix(p.dy, -pullY * drift, 0.12);
        p.x += (0.0032 * wave + p.dx * 0.18 + scrollVelocity * 0.00003 * (p.z + 0.25)) * dt;
        p.y += ((dark() ? -0.008 : -0.005) * (0.25 + p.z) + 0.003 * Math.cos(p.x * 12 + t + p.phase) + p.dy * 0.22) * dt;
        if (p.x < 0.34) p.x = 1;
        if (p.x > 1) p.x = 0.34;
        if (p.y < 0) p.y = 1;
        if (p.y > 1) p.y = 0;
        if (sx < heroW * 0.34 || sy > heroH) continue;
        const centerX = headX + headW / 2;
        const centerY = headY + headH / 2;
        const hidden =
          Math.hypot((p.x - centerX) / (headW * 0.63), (p.y - centerY) / (headH * 0.67)) < 1 &&
          p.z < 0.47;
        if (hidden) continue;
        const glow = 0.5 + 0.5 * Math.sin(t * (0.7 + p.z) + p.phase);
        const size = (p.z * p.z * 7.5 + 1.5) * (p.i % 14 === 0 ? 1.75 : 1) * (phone.matches ? 0.83 : 1);
        const opacity = (0.15 + p.z * 0.65) * (0.3 + glow * 0.7) * particleIntensity * clamp((p.x - 0.32) * 5, 0, 1);
        ax.globalAlpha = opacity * (sy > heroH * 0.91 ? 0.5 : 1);
        if (!dark() && p.i % 7 === 0) {
          ax.save();
          ax.translate(sx, sy);
          ax.rotate(t * 0.5 + p.phase);
          ax.fillStyle = p.i % 2 ? '#bd794b' : '#fff2c0';
          ax.beginPath();
          ax.ellipse(0, 0, size * 0.45, size * 0.17, 0, 0, Math.PI * 2);
          ax.fill();
          ax.restore();
        } else {
          const sprite = sprites[dark() ? (p.i % 15 === 0 ? 1 : p.i % 3 === 0 ? 2 : 0) : 3 + (p.i % 2)] as HTMLCanvasElement;
          ax.drawImage(sprite, sx - size / 2, sy - size / 2, size, size);
        }
      }
      ax.globalAlpha = 1;
    }

    function animate(now: number): void {
      raf = 0;
      if (!current() || !visible || !px || !ax) return;
      const dt = last ? Math.min(0.055, (now - last) / 1000) : 0.016;
      if (last && now - last < 29) {
        raf = requestAnimationFrame(animate);
        return;
      }
      last = now;
      clock += dt;
      const t = clock;
      const amplitude = (phone.matches ? 0.72 : 1) * intensity;
      const reacts = touch > t;
      pointer.x = mix(pointer.x, aim.x, 0.11);
      pointer.y = mix(pointer.y, aim.y, 0.11);
      scrollVelocity *= 0.89;
      if (t > blinkAt + 0.22) blinkAt = t + rand(3.2, 6.4);
      if (t > nextGesture) {
        reactUntil = t + 1.3;
        nextGesture = t + rand(6.3, 11);
        blinkAt = t + 0.34;
      }
      const reaction = reactUntil > t ? Math.sin(clamp((reactUntil - t) / 1.3, 0, 1) * Math.PI) : 0;
      const breathe = Math.sin(t * 1.65) * 0.5 + 0.5;
      const bodyX = (pointer.x - 0.72) * 4.4 * amplitude;
      const bodyY = (-1.5 * breathe + 2.6 * reaction) * amplitude;
      const headX = bodyX * 1.33 + Math.sin(t * 0.83) * 0.6;
      const headY = bodyY - 1.8 * breathe * amplitude;
      px.clearRect(0, 0, w, h);
      ax.clearRect(0, 0, heroW, heroH);
      if (rig) {
        if (extreme && !extremeLayer) extremeLayer = createNongKatiExtreme(hero);
        paintPart(
          'cloud',
          (Math.sin(t * 0.64) * 8 + (pointer.x - 0.71) * 13) * amplitude * environment,
          Math.cos(t * 0.45) * 2.8 * amplitude * environment,
          extreme ? 1.047 : 1.019,
          0.78,
        );
        paintPart(
          'ribbon',
          Math.sin(t * 1.16) * 3.5 * amplitude * environment,
          Math.cos(t * 0.93) * 2.4 * amplitude * environment,
          extreme ? 1.045 : 1,
          0.86,
        );
        paintPart(
          'reflection',
          Math.cos(t * 0.88) * 3.4 * amplitude * environment,
          Math.cos(t * 0.7) * 1.4 * amplitude * environment,
          extreme ? 1.034 : 1,
          0.65,
        );
        paintPart('cushion', bodyX * 0.26, amplitude * (2.3 * reaction + 0.52 * breathe), 1 + 0.021 * reaction * amplitude);
        paintPart('body', bodyX, bodyY, 1 + (0.037 * breathe + 0.018 * reaction) * amplitude);
        paintPart('head', headX, headY, 1 + 0.011 * breathe * amplitude, 0.97);
        paintPart('ear-left', headX + Math.sin(t * 2.1) * 1.17 * amplitude, headY - 2.7 * reaction * amplitude, 1 + 0.033 * reaction * amplitude);
        paintPart('ear-right', headX + Math.sin(t * 1.64 + 2) * 1.8 * amplitude, headY + 2.5 * reaction * amplitude, 1 + 0.047 * reaction * amplitude);
        eyes(headX, headY, intensity);
        if (!extreme) lightField(t, intensity);
        drawDrift(t, dt, intensity);
        if (extreme) {
          extremeLayer?.render({
            t,
            dt,
            night: dark(),
            heroW,
            heroH,
            artW: w,
            artH: h,
            artX: ox,
            artY: oy,
            aim: pointer,
            react: reacts,
            scroll: scrollVelocity,
            rig,
          });
        }
      }
      tiles.forEach((tile, i) => {
        const period = [1.18, 0.91, 1.37, 0.76][i] ?? 1;
        const depth = [13, 19, 15, 21][i] ?? 13;
        const x = (Math.cos(t * period * 0.56 + i) * 3.5 + (pointer.x - 0.64) * depth) * amplitude * driftFactor;
        const y = (Math.sin(t * period + i * 2.1) * 5.8 + (pointer.y - 0.48) * depth * 0.45) * amplitude * driftFactor;
        tile.style.setProperty('--ha-tile-x', `${x}px`);
        tile.style.setProperty('--ha-tile-y', `${y}px`);
        tile.style.setProperty('--ha-tilt', `${Math.sin(t * period * 0.79 + i) * 3.2 * amplitude * (extreme ? 1.9 : 1)}deg`);
      });
      raf = requestAnimationFrame(animate);
    }

    function wake(): void {
      if (current() && visible && !raf) {
        last = 0;
        raf = requestAnimationFrame(animate);
      }
    }

    function refresh(): void {
      root.dataset['haMode'] = mode;
      root.toggleAttribute('data-ha-live', current());
      if (!extreme || !current()) {
        extremeLayer?.clear();
        cancelAnimationFrame(raf);
        raf = 0;
        px?.clearRect(0, 0, w, h);
        ax?.clearRect(0, 0, heroW, heroH);
      }
      fit();
      setSeeds();
      wake();
    }

    const observer = new IntersectionObserver(
      (items) =>
        items.forEach((item) => {
          if (item.target.matches('.nk-home-flow > *')) {
            item.target.classList.toggle('ha-section-active', item.isIntersecting);
            return;
          }
          item.target.classList.toggle('ha-inview', item.isIntersecting);
          if (item.target === hero) {
            visible = item.isIntersecting;
            if (visible) wake();
            else extremeLayer?.clear();
          }
        }),
      { rootMargin: '24px' },
    );
    observer.observe(hero);
    document.querySelectorAll('.nk-home-flow > *').forEach((el) => observer.observe(el));

    const surfaces: HTMLElement[] = [];
    document.querySelectorAll<HTMLElement>(SURFACE_SELECTOR).forEach((el, i) => {
      if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
      const effect = document.createElement('span');
      effect.className = 'ha-surface';
      effect.setAttribute('aria-hidden', 'true');
      el.append(effect);
      el.style.setProperty('--ha-duration', `${7 + (i % 5) * 1.6}s`);
      el.style.setProperty('--ha-phase', `${-((i * 2.41) % 12)}s`);
      el.addEventListener('pointermove', onSurfacePointer);
      surfaces.push(el);
      observer.observe(el);
    });
    function onSurfacePointer(event: PointerEvent): void {
      if (!current()) return;
      const el = event.currentTarget as HTMLElement;
      const b = el.getBoundingClientRect();
      el.style.setProperty('--ha-x', `${(100 * (event.clientX - b.x)) / b.width}%`);
      el.style.setProperty('--ha-y', `${(100 * (event.clientY - b.y)) / b.height}%`);
    }

    const floats = Array.from(document.querySelectorAll<HTMLElement>(FLOAT_SELECTOR));
    floats.forEach((el) => {
      el.classList.add('ha-art-float');
      if (el.parentElement) observer.observe(el.parentElement);
    });

    function onHeroPointer(event: PointerEvent): void {
      const b = hero.getBoundingClientRect();
      aim = {
        x: clamp((event.clientX - b.left - ox) / w, 0.32, 0.98),
        y: clamp((event.clientY - b.top - oy) / h, 0.1, 0.9),
      };
    }
    function onHeroLeave(): void {
      aim = { x: 0.73, y: 0.43 };
    }
    hero.addEventListener('pointermove', onHeroPointer, { passive: true });
    hero.addEventListener('pointerleave', onHeroLeave);

    const mascotHit = document.querySelector<HTMLElement>('.nk-v2-mascot-hit');
    function onMascotClick(): void {
      touch = clock + 1.2;
      reactUntil = clock + 1.3;
      blinkAt = clock + 0.24;
    }
    mascotHit?.addEventListener('click', onMascotClick);

    function onVisibility(): void {
      if (document.hidden) {
        extremeLayer?.clear();
        cancelAnimationFrame(raf);
        raf = 0;
        root.removeAttribute('data-ha-live');
      } else {
        refresh();
      }
    }
    function onScroll(): void {
      const delta = window.scrollY - lastScroll;
      lastScroll = window.scrollY;
      scrollVelocity = clamp(scrollVelocity + delta, -80, 80);
    }
    function onBreakpoint(): void {
      refresh();
    }

    const resizeObserver = new ResizeObserver(() => fit());
    resizeObserver.observe(hero);

    const themeObserver = new MutationObserver(() => refresh());
    themeObserver.observe(root, { attributes: true, attributeFilter: ['data-theme'] });

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('scroll', onScroll, { passive: true });
    phone.addEventListener('change', onBreakpoint);
    mobileFlow.addEventListener('change', onBreakpoint);
    window.addEventListener('resize', onBreakpoint, { passive: true });

    refresh();

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      resizeObserver.disconnect();
      themeObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('scroll', onScroll);
      phone.removeEventListener('change', onBreakpoint);
      mobileFlow.removeEventListener('change', onBreakpoint);
      window.removeEventListener('resize', onBreakpoint);
      hero.removeEventListener('pointermove', onHeroPointer);
      hero.removeEventListener('pointerleave', onHeroLeave);
      mascotHit?.removeEventListener('click', onMascotClick);
      surfaces.forEach((el) => {
        el.removeEventListener('pointermove', onSurfacePointer);
        el.style.removeProperty('--ha-duration');
        el.style.removeProperty('--ha-phase');
        el.style.removeProperty('--ha-x');
        el.style.removeProperty('--ha-y');
        el.classList.remove('ha-inview');
        el.querySelector('.ha-surface')?.remove();
      });
      floats.forEach((el) => el.classList.remove('ha-art-float'));
      document
        .querySelectorAll('.nk-home-flow > *')
        .forEach((el) => el.classList.remove('ha-section-active'));
      tiles.forEach((tile) => {
        tile.style.removeProperty('--ha-tile-x');
        tile.style.removeProperty('--ha-tile-y');
        tile.style.removeProperty('--ha-tilt');
      });
      extremeLayer?.clear();
      hero
        .querySelectorAll('.ha-paint,.ha-atmosphere,.ha-extreme')
        .forEach((node) => node.remove());
      root.removeAttribute('data-ha-live');
      root.removeAttribute('data-ha-mode');
    };
  }, [reduced, mode]);

  return null;
}
