import { type RefObject, useEffect, useRef } from 'react';
import { isZoomed, panBy, type ViewPoint, type Zoom, zoomAt } from './zoom';

const WHEEL_ZOOM_RATE = 0.01;
const WHEEL_LINE_PX = 16;
const WHEEL_PAGE_PX = 800;
// A drag that starts on these stays theirs: slide content keeps its clicks.
const DRAG_PASSTHROUGH =
  'a, button, input, textarea, select, label, summary, iframe, video, audio, embed, object, [role="button"], [role="link"], [contenteditable="true"], [data-osd-interactive], [data-osd-chrome]';

type Options = {
  /** Takes the gestures. The element itself, so they attach when it mounts. */
  area: HTMLElement | null;
  /** The zoom layer; its parent is the unzoomed page frame. */
  layerRef: RefObject<HTMLElement | null>;
  zoom: Zoom;
  /** When false a pinch is still kept from zooming the browser tab. */
  enabled?: boolean;
  onZoom: (zoom: Zoom) => void;
};

export function useZoomInput({ area, layerRef, zoom, enabled = true, onZoom }: Options) {
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const onZoomRef = useRef(onZoom);
  onZoomRef.current = onZoom;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const cursorRef = useRef<ViewPoint | null>(null);

  useEffect(() => {
    if (!area) return;

    const frameRect = () => {
      const rect = layerRef.current?.parentElement?.getBoundingClientRect();
      return rect && rect.width > 0 && rect.height > 0 ? rect : null;
    };
    const viewPoint = (e: { clientX: number; clientY: number }): ViewPoint | null => {
      const rect = frameRect();
      if (!rect) return null;
      return {
        x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
        y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
      };
    };
    const within = (target: EventTarget | null, selector: string) =>
      target instanceof Element && target.closest(selector) !== null;

    // A trackpad pinch arrives as a wheel event with ctrlKey set.
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      if (!enabledRef.current || within(e.target, '[data-osd-chrome]')) return;
      const at = viewPoint(e);
      if (!at) return;
      const unit =
        e.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? WHEEL_LINE_PX
          : e.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? WHEEL_PAGE_PX
            : 1;
      const current = zoomRef.current;
      onZoomRef.current(
        zoomAt(current, current.scale * Math.exp(-e.deltaY * unit * WHEEL_ZOOM_RATE), at),
      );
    };

    let drag: { id: number; x: number; y: number; from: Zoom } | null = null;
    const onPointerDown = (e: PointerEvent) => {
      if (!enabledRef.current || e.pointerType === 'touch' || e.button > 1) return;
      if (within(e.target, DRAG_PASSTHROUGH) || !isZoomed(zoomRef.current)) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, from: zoomRef.current };
      area.setPointerCapture(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      cursorRef.current = viewPoint(e);
      if (!drag || drag.id !== e.pointerId) return;
      const current = zoomRef.current;
      // The zoom was dropped or changed under the drag (a page change, Escape,
      // a key): the old starting point no longer describes this page.
      if (!isZoomed(current)) {
        drag = null;
        return;
      }
      if (current.scale !== drag.from.scale) {
        drag = { id: drag.id, x: e.clientX, y: e.clientY, from: current };
        return;
      }
      const rect = frameRect();
      if (!rect) return;
      // From where the drag began, so a late echo of an earlier position from
      // the other window cannot pull the page back.
      onZoomRef.current(
        panBy(drag.from, (e.clientX - drag.x) / rect.width, (e.clientY - drag.y) / rect.height),
      );
    };
    const endDrag = (e: PointerEvent) => {
      if (drag?.id === e.pointerId) drag = null;
    };
    const onDragStart = (e: DragEvent) => {
      if (drag) e.preventDefault();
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
    area.addEventListener('dragstart', onDragStart);
    return () => {
      area.removeEventListener('wheel', onWheel, { capture: true });
      area.removeEventListener('pointerdown', onPointerDown);
      area.removeEventListener('pointermove', onPointerMove);
      area.removeEventListener('pointerup', endDrag);
      area.removeEventListener('pointercancel', endDrag);
      area.removeEventListener('pointerleave', onLeave);
      area.removeEventListener('dragstart', onDragStart);
    };
  }, [area, layerRef]);

  return cursorRef;
}
