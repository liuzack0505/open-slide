import { type RefObject, useEffect, useRef } from 'react';
import { isZoomed, panBy, type ViewPoint, type Zoom, zoomAt } from './zoom';

const WHEEL_ZOOM_RATE = 0.01;
const SKIP = 'input, textarea, select, [contenteditable="true"], [data-osd-chrome]';

type Options = {
  /** Takes the gestures. */
  areaRef: RefObject<HTMLElement | null>;
  /** The zoom layer; its parent is the unzoomed page frame. */
  layerRef: RefObject<HTMLElement | null>;
  zoom: Zoom;
  enabled?: boolean;
  onZoom: (zoom: Zoom) => void;
};

export function useZoomInput({ areaRef, layerRef, zoom, enabled = true, onZoom }: Options) {
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const onZoomRef = useRef(onZoom);
  onZoomRef.current = onZoom;
  const cursorRef = useRef<ViewPoint | null>(null);

  useEffect(() => {
    const area = areaRef.current;
    if (!area || !enabled) return;

    const viewPoint = (e: { clientX: number; clientY: number }): ViewPoint | null => {
      const rect = layerRef.current?.parentElement?.getBoundingClientRect();
      if (!rect || rect.width === 0 || rect.height === 0) return null;
      return {
        x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
        y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
      };
    };
    const skipped = (target: EventTarget | null) =>
      target instanceof Element && target.closest(SKIP) !== null;

    // A trackpad pinch arrives as a wheel event with ctrlKey set.
    const onWheel = (e: WheelEvent) => {
      if (skipped(e.target)) return;
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const at = viewPoint(e);
      if (!at) return;
      const delta = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 16 : e.deltaY;
      const current = zoomRef.current;
      onZoomRef.current(zoomAt(current, current.scale * Math.exp(-delta * WHEEL_ZOOM_RATE), at));
    };

    let drag: { id: number; x: number; y: number; from: Zoom } | null = null;
    const onPointerDown = (e: PointerEvent) => {
      if (e.button > 1 || skipped(e.target) || !isZoomed(zoomRef.current)) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, from: zoomRef.current };
      area.setPointerCapture?.(e.pointerId);
      e.preventDefault();
    };
    const onPointerMove = (e: PointerEvent) => {
      cursorRef.current = viewPoint(e);
      if (!drag || drag.id !== e.pointerId) return;
      const rect = layerRef.current?.parentElement?.getBoundingClientRect();
      if (!rect || rect.width === 0) return;
      // From where the drag began, so a late echo of an earlier position from
      // the other window cannot pull the page back.
      onZoomRef.current(
        panBy(drag.from, (e.clientX - drag.x) / rect.width, (e.clientY - drag.y) / rect.height),
      );
    };
    const endDrag = (e: PointerEvent) => {
      if (drag?.id === e.pointerId) drag = null;
    };
    const onLeave = () => {
      cursorRef.current = null;
    };

    area.addEventListener('wheel', onWheel, { passive: false, capture: true });
    area.addEventListener('pointerdown', onPointerDown);
    area.addEventListener('pointermove', onPointerMove);
    area.addEventListener('pointerup', endDrag);
    area.addEventListener('pointercancel', endDrag);
    area.addEventListener('pointerleave', onLeave);
    return () => {
      area.removeEventListener('wheel', onWheel, { capture: true });
      area.removeEventListener('pointerdown', onPointerDown);
      area.removeEventListener('pointermove', onPointerMove);
      area.removeEventListener('pointerup', endDrag);
      area.removeEventListener('pointercancel', endDrag);
      area.removeEventListener('pointerleave', onLeave);
    };
  }, [areaRef, layerRef, enabled]);

  return cursorRef;
}
