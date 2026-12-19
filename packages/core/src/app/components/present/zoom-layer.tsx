import type { ReactNode, Ref } from 'react';
import { CANVAS_HEIGHT, CANVAS_WIDTH } from '../../lib/sdk';
import { usePrefersReducedMotion } from '../../lib/use-prefers-reduced-motion';
import { isZoomed, ZOOM_GLIDE_MS, type Zoom, zoomTransform } from './zoom';

type Props = {
  zoom: Zoom;
  glide: boolean;
  children: ReactNode;
  ref?: Ref<HTMLDivElement>;
};

export function ZoomLayer({ zoom, glide, children, ref }: Props) {
  const reducedMotion = usePrefersReducedMotion();
  return (
    <div
      ref={ref}
      data-osd-zoom={isZoomed(zoom) ? zoom.scale.toFixed(3) : undefined}
      style={{
        width: CANVAS_WIDTH,
        height: CANVAS_HEIGHT,
        transform: zoomTransform(zoom, CANVAS_WIDTH, CANVAS_HEIGHT),
        transformOrigin: '0 0',
        transition:
          glide && !reducedMotion
            ? `transform ${ZOOM_GLIDE_MS}ms cubic-bezier(0.2, 0.8, 0.3, 1)`
            : undefined,
      }}
    >
      {children}
    </div>
  );
}
