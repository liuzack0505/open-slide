import { describe, expect, it } from 'vitest';
import { clampZoom, MAX_ZOOM, NO_ZOOM, panBy, zoomAt, zoomForKey, zoomTransform } from './zoom.ts';

const key = (
  k: string,
  mods: Partial<Record<'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey', boolean>> = {},
) => ({
  key: k,
  shiftKey: false,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  ...mods,
});

describe('zoomAt', () => {
  it('keeps the page point under the cursor in place', () => {
    const at = { x: 0.7, y: 0.4 };
    const once = zoomAt(NO_ZOOM, 2, at);
    const pageX = once.cx + (at.x - 0.5) / once.scale;
    expect(pageX).toBeCloseTo(0.7);
    const twice = zoomAt(once, 4, at);
    expect(twice.cx + (at.x - 0.5) / twice.scale).toBeCloseTo(0.7);
    expect(twice.cy + (at.y - 0.5) / twice.scale).toBeCloseTo(0.4);
  });

  it('stops at the full page and at the largest zoom', () => {
    expect(zoomAt(NO_ZOOM, 0.5)).toEqual(NO_ZOOM);
    expect(zoomAt(NO_ZOOM, 100).scale).toBe(MAX_ZOOM);
  });

  it('never shows past the edge of the page when zooming at a corner', () => {
    const z = zoomAt(NO_ZOOM, 4, { x: 0, y: 1 });
    expect(z.cx - 0.5 / z.scale).toBeGreaterThanOrEqual(0);
    expect(z.cy + 0.5 / z.scale).toBeLessThanOrEqual(1);
  });

  it('returns to the centred full page when zoomed all the way out', () => {
    const z = zoomAt(zoomAt(NO_ZOOM, 3, { x: 0.9, y: 0.9 }), 1, { x: 0.1, y: 0.1 });
    expect(z).toEqual(NO_ZOOM);
  });
});

describe('panBy', () => {
  it('moves the page with the hand, by less the deeper the zoom', () => {
    const z = panBy({ scale: 2, cx: 0.5, cy: 0.5 }, 0.2, 0);
    expect(z.cx).toBeCloseTo(0.4);
  });

  it('stops at the edge of the page', () => {
    const z = panBy({ scale: 2, cx: 0.5, cy: 0.5 }, 5, -5);
    expect(z.cx).toBeCloseTo(0.25);
    expect(z.cy).toBeCloseTo(0.75);
  });

  it('does nothing on the full page', () => {
    expect(panBy(NO_ZOOM, 0.3, 0.3)).toEqual(NO_ZOOM);
  });
});

describe('clampZoom', () => {
  it('turns a broken value from another window into a usable one', () => {
    expect(clampZoom({ scale: Number.NaN, cx: 9, cy: -9 })).toEqual(NO_ZOOM);
    expect(clampZoom({ scale: 2, cx: Number.NaN, cy: 9 })).toEqual({ scale: 2, cx: 0.5, cy: 0.75 });
  });
});

describe('zoomForKey', () => {
  it('zooms in and out in steps and toggles with z', () => {
    const inOnce = zoomForKey(key('+'), NO_ZOOM);
    expect(inOnce?.scale).toBeCloseTo(1.5);
    expect(zoomForKey(key('='), NO_ZOOM)?.scale).toBeCloseTo(1.5);
    expect(zoomForKey(key('-'), inOnce ?? NO_ZOOM)).toEqual(NO_ZOOM);
    const toggled = zoomForKey(key('z'), NO_ZOOM, { x: 0.25, y: 0.25 });
    expect(toggled).toEqual({ scale: 2, cx: 0.375, cy: 0.375 });
    expect(zoomForKey(key('Z'), toggled ?? NO_ZOOM)).toEqual(NO_ZOOM);
  });

  it('pans with Shift and an arrow only while zoomed', () => {
    const zoomed = { scale: 4, cx: 0.5, cy: 0.5 };
    expect(zoomForKey(key('ArrowRight', { shiftKey: true }), zoomed)?.cx).toBeGreaterThan(0.5);
    expect(zoomForKey(key('ArrowUp', { shiftKey: true }), zoomed)?.cy).toBeLessThan(0.5);
    expect(zoomForKey(key('ArrowRight'), zoomed)).toBeNull();
    expect(zoomForKey(key('ArrowRight', { shiftKey: true }), NO_ZOOM)).toBeNull();
  });

  it('takes Escape only while zoomed', () => {
    expect(zoomForKey(key('Escape'), { scale: 2, cx: 0.5, cy: 0.5 })).toEqual(NO_ZOOM);
    expect(zoomForKey(key('Escape'), NO_ZOOM)).toBeNull();
    expect(zoomForKey(key('_'), { scale: 2, cx: 0.5, cy: 0.5 })).toBeNull();
  });

  it('leaves the browser its own zoom keys', () => {
    expect(zoomForKey(key('+', { metaKey: true }), NO_ZOOM)).toBeNull();
    expect(zoomForKey(key('-', { ctrlKey: true }), NO_ZOOM)).toBeNull();
  });
});

describe('zoomTransform', () => {
  it('is absent on the full page and centres the chosen point otherwise', () => {
    expect(zoomTransform(NO_ZOOM, 1920, 1080)).toBeUndefined();
    expect(zoomTransform({ scale: 2, cx: 0.25, cy: 0.25 }, 1920, 1080)).toBe(
      'translate(0px, 0px) scale(2)',
    );
  });
});
