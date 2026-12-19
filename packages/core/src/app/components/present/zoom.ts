export type Zoom = { scale: number; cx: number; cy: number };
export type ViewPoint = { x: number; y: number };
export type ZoomView = { zoom: Zoom; glide: boolean };

export const MAX_ZOOM = 8;
const ZOOM_KEY_STEP = 1.5;
const ZOOM_TOGGLE_SCALE = 2;
// Below this a zoom is the full page: repeated steps in and out do not land
// on exactly 1.
const FULL_PAGE_SCALE = 1.001;
export const ZOOM_GLIDE_MS = 200;
const PAN_KEY_STEP = 0.25;
const VIEW_CENTER: ViewPoint = { x: 0.5, y: 0.5 };

// cx and cy are the page point at the centre of the view, as fractions of the
// page, so two windows of different sizes show the same region.
export const NO_ZOOM: Zoom = { scale: 1, cx: 0.5, cy: 0.5 };
export const NO_ZOOM_VIEW: ZoomView = { zoom: NO_ZOOM, glide: false };

export const isZoomed = (zoom: Zoom) => zoom.scale > FULL_PAGE_SCALE;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export function clampZoom(zoom: Zoom): Zoom {
  const scale = clamp(Number.isFinite(zoom.scale) ? zoom.scale : 1, 1, MAX_ZOOM);
  if (scale <= FULL_PAGE_SCALE) return NO_ZOOM;
  const half = 0.5 / scale;
  return {
    scale,
    cx: clamp(Number.isFinite(zoom.cx) ? zoom.cx : 0.5, half, 1 - half),
    cy: clamp(Number.isFinite(zoom.cy) ? zoom.cy : 0.5, half, 1 - half),
  };
}

export function zoomAt(zoom: Zoom, scale: number, at: ViewPoint = VIEW_CENTER): Zoom {
  const next = clamp(scale, 1, MAX_ZOOM);
  const pageX = zoom.cx + (at.x - 0.5) / zoom.scale;
  const pageY = zoom.cy + (at.y - 0.5) / zoom.scale;
  return clampZoom({
    scale: next,
    cx: pageX - (at.x - 0.5) / next,
    cy: pageY - (at.y - 0.5) / next,
  });
}

export function panBy(zoom: Zoom, dx: number, dy: number): Zoom {
  return clampZoom({
    scale: zoom.scale,
    cx: zoom.cx - dx / zoom.scale,
    cy: zoom.cy - dy / zoom.scale,
  });
}

type ZoomKey = Pick<KeyboardEvent, 'key' | 'shiftKey' | 'altKey' | 'ctrlKey' | 'metaKey'>;

// An arrow shows what lies in its direction, so the page moves the other way.
const PAN_KEYS: Record<string, [number, number]> = {
  ArrowLeft: [1, 0],
  ArrowRight: [-1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

// Null when the key is not a zoom key, so the caller's own shortcuts run.
// Ctrl and Cmd with + or - stay with the browser's own page zoom.
export function zoomForKey(e: ZoomKey, zoom: Zoom, at?: ViewPoint): Zoom | null {
  if (e.altKey || e.ctrlKey || e.metaKey) return null;
  if (e.key === '+' || e.key === '=') return zoomAt(zoom, zoom.scale * ZOOM_KEY_STEP, at);
  if (e.key === '-') return zoomAt(zoom, zoom.scale / ZOOM_KEY_STEP, at);
  if (e.key === 'z' || e.key === 'Z') {
    return isZoomed(zoom) ? NO_ZOOM : zoomAt(zoom, ZOOM_TOGGLE_SCALE, at);
  }
  const pan = PAN_KEYS[e.key];
  if (pan && e.shiftKey && isZoomed(zoom)) {
    return panBy(zoom, pan[0] * PAN_KEY_STEP, pan[1] * PAN_KEY_STEP);
  }
  if (e.key === 'Escape' && isZoomed(zoom)) return NO_ZOOM;
  return null;
}

export function zoomTransform(zoom: Zoom, width: number, height: number): string | undefined {
  if (!isZoomed(zoom)) return undefined;
  const x = width * (0.5 - zoom.cx * zoom.scale);
  const y = height * (0.5 - zoom.cy * zoom.scale);
  return `translate(${x}px, ${y}px) scale(${zoom.scale})`;
}
